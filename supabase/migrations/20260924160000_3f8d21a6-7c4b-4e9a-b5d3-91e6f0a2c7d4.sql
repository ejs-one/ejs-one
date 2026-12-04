-- =====================================================================
-- Merge core: register app (authoritative) + Sunnydale parent access
-- =====================================================================

-- 1. profiles.id mirrors the auth user id (Sunnydale queries profiles by auth uid)
UPDATE public.profiles SET id = user_id WHERE id <> user_id;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_id_is_user;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_is_user CHECK (id = user_id);
UPDATE public.profiles SET full_name = coalesce(full_name, '') WHERE full_name IS NULL;

-- 2. columns Sunnydale expects on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role public.app_role,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS avatar_url text;

-- 3. Sunnydale enum types
CREATE TYPE public.attendance_status AS ENUM ('present','absent','late','excused');
CREATE TYPE public.meeting_status AS ENUM ('requested','confirmed','declined','cancelled','completed');
CREATE TYPE public.rsvp_status AS ENUM ('going','maybe','not_going');

-- 4. parent <-> learner links
CREATE TABLE public.parent_students (
  parent_id   uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  student_id  uuid NOT NULL REFERENCES public.students (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (parent_id, student_id)
);
CREATE INDEX parent_students_parent_idx ON public.parent_students (parent_id);
CREATE INDEX parent_students_student_idx ON public.parent_students (student_id);
ALTER TABLE public.parent_students ENABLE ROW LEVEL SECURITY;

-- 5. profiles.role cache: user_roles remains the source of truth
UPDATE public.profiles p
SET role = (
  SELECT ur.role FROM public.user_roles ur
  WHERE ur.user_id = p.user_id
  ORDER BY CASE ur.role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1
                        WHEN 'prefect' THEN 2 WHEN 'parent' THEN 3 ELSE 4 END
  LIMIT 1
);

CREATE OR REPLACE FUNCTION public.sync_profile_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_uid uuid; v_role public.app_role;
BEGIN
  v_uid := coalesce(NEW.user_id, OLD.user_id);
  SELECT ur.role INTO v_role
  FROM public.user_roles ur
  WHERE ur.user_id = v_uid
  ORDER BY CASE ur.role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1
                        WHEN 'prefect' THEN 2 WHEN 'parent' THEN 3 ELSE 4 END
  LIMIT 1;
  UPDATE public.profiles
  SET role = v_role
  WHERE user_id = v_uid AND role IS DISTINCT FROM v_role;
  RETURN coalesce(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS trg_sync_profile_role ON public.user_roles;
CREATE TRIGGER trg_sync_profile_role
AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.sync_profile_role();

-- guard: only admins may change profiles.role through the API
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger LANGUAGE plpgsql
AS $$
BEGIN
  IF new.role IS DISTINCT FROM old.role
     AND auth.uid() IS NOT NULL
     AND NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only an administrator can change account roles';
  END IF;
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS protect_role ON public.profiles;
CREATE TRIGGER protect_role BEFORE UPDATE OF role ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

-- 6. students: full_name generated for Sunnydale + date_of_birth
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS full_name text
    GENERATED ALWAYS AS (initcap(lower(first_name)) || ' ' || initcap(lower(last_name))) STORED;

-- 7. parent access policies on register tables
DROP POLICY IF EXISTS "Parents view linked students" ON public.students;
CREATE POLICY "Parents view linked students" ON public.students
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'parent'::public.app_role)
  AND EXISTS (
    SELECT 1 FROM public.parent_students ps
    WHERE ps.parent_id = auth.uid() AND ps.student_id = students.id
  )
);

DROP POLICY IF EXISTS "Parents view linked attendance" ON public.attendance_records;
CREATE POLICY "Parents view linked attendance" ON public.attendance_records
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'parent'::public.app_role)
  AND EXISTS (
    SELECT 1 FROM public.parent_students ps
    WHERE ps.parent_id = auth.uid() AND ps.student_id = attendance_records.student_id
  )
);

DROP POLICY IF EXISTS "Parents view linked classes" ON public.classes;
CREATE POLICY "Parents view linked classes" ON public.classes
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'parent'::public.app_role)
  AND EXISTS (
    SELECT 1 FROM public.parent_students ps
    JOIN public.students s ON s.id = ps.student_id
    WHERE ps.parent_id = auth.uid() AND s.class_id = classes.id
  )
);

-- parent directory: own row, admins, and staff teaching my children's classes
DROP POLICY IF EXISTS "Parents view directory" ON public.profiles;
CREATE POLICY "Parents view directory" ON public.profiles
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'parent'::public.app_role)
  AND (
    profiles.id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.parent_students ps
      JOIN public.students s ON s.id = ps.student_id
      JOIN public.class_teachers ct ON ct.class_id = s.class_id
      WHERE ps.parent_id = auth.uid() AND ct.user_id = profiles.id
    )
    OR EXISTS (
      SELECT 1 FROM public.parent_students ps
      JOIN public.students s ON s.id = ps.student_id
      JOIN public.class_subject_teachers cst ON cst.class_id = s.class_id
      WHERE ps.parent_id = auth.uid() AND cst.teacher_id = profiles.id
    )
  )
);

-- 8. parent link management (admin manages; parent sees own; class teacher sees links)
DROP POLICY IF EXISTS "parent_links_select" ON public.parent_students;
CREATE POLICY "parent_links_select" ON public.parent_students
FOR SELECT TO authenticated
USING (
  parent_id = auth.uid()
  OR public.has_role(auth.uid(), 'admin'::public.app_role)
  OR EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.class_teachers ct ON ct.class_id = s.class_id
    WHERE s.id = parent_students.student_id AND ct.user_id = auth.uid()
  )
);
DROP POLICY IF EXISTS "parent_links_insert" ON public.parent_students;
CREATE POLICY "parent_links_insert" ON public.parent_students
FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "parent_links_update" ON public.parent_students;
CREATE POLICY "parent_links_update" ON public.parent_students
FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "parent_links_delete" ON public.parent_students;
CREATE POLICY "parent_links_delete" ON public.parent_students
FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 9. profile write policies (Sunnydale conventions; register admin flows unchanged)
DROP POLICY IF EXISTS "profiles_insert" ON public.profiles;
CREATE POLICY "profiles_insert" ON public.profiles
FOR INSERT TO authenticated
WITH CHECK (
  (profiles.id = auth.uid() AND profiles.role IN ('parent','teacher'))
  OR public.has_role(auth.uid(), 'admin'::public.app_role)
);
DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
CREATE POLICY "profiles_update" ON public.profiles
FOR UPDATE TO authenticated
USING (profiles.id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (profiles.id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "profiles_delete" ON public.profiles;
CREATE POLICY "profiles_delete" ON public.profiles
FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 10. parent-facing attendance: daily rollup view over the register's records
--     (security_invoker => underlying attendance_records RLS applies to the reader)
CREATE OR REPLACE VIEW public.attendance
WITH (security_invoker = true) AS
SELECT
  md5(ar.student_id::text || '|' || ar.date::text)::uuid AS id,
  ar.student_id,
  ar.class_id,
  ar.date AS attendance_date,
  CASE
    WHEN count(*) FILTER (WHERE ar.status IN ('present','late')) = 0
      THEN 'absent'::public.attendance_status
    WHEN bool_or(ar.status = 'late')
      THEN 'late'::public.attendance_status
    ELSE 'present'::public.attendance_status
  END AS status,
  NULL::text AS notes,
  (array_agg(ar.teacher_id ORDER BY ar.created_at ASC))[1] AS recorded_by,
  min(ar.created_at) AS created_at,
  max(ar.updated_at) AS updated_at
FROM public.attendance_records ar
GROUP BY ar.student_id, ar.class_id, ar.date;
GRANT SELECT ON public.attendance TO authenticated;

-- 11. unified signup trigger: portal whitelist/ces + register roles + parent
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  admin_exists boolean;
  signup_role text;
  assigned_role public.app_role;
  v_profile_role public.app_role;
BEGIN
  IF EXISTS (SELECT 1 FROM public.admin_whitelist WHERE email = NEW.email) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  IF EXISTS (SELECT 1 FROM public.ces_accounts WHERE lower(trim(email)) = lower(NEW.email)) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'ces')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') INTO admin_exists;
  signup_role := NEW.raw_user_meta_data->>'signup_role';

  IF NOT admin_exists THEN
    assigned_role := 'admin'::public.app_role;
  ELSIF signup_role = 'prefect' THEN
    assigned_role := 'prefect'::public.app_role;
  ELSIF lower(coalesce(NEW.raw_user_meta_data->>'role', '')) = 'parent'
     OR signup_role = 'parent' THEN
    assigned_role := 'parent'::public.app_role;
  ELSE
    assigned_role := 'teacher'::public.app_role;
  END IF;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, assigned_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  SELECT ur.role INTO v_profile_role
  FROM public.user_roles ur
  WHERE ur.user_id = NEW.id
  ORDER BY CASE ur.role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1
                        WHEN 'prefect' THEN 2 WHEN 'parent' THEN 3 ELSE 4 END
  LIMIT 1;

  INSERT INTO public.profiles (id, user_id, email, full_name, account_status, role)
  VALUES (
    NEW.id, NEW.id, NEW.email,
    coalesce(NEW.raw_user_meta_data->>'full_name', ''),
    CASE WHEN NOT admin_exists THEN 'approved' ELSE 'pending' END,
    v_profile_role
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;
