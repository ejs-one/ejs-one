-- Fix infinite RLS recursion introduced by the Sunnydale merge.
-- Parent-linked policies on students/parent_students/classes/profiles referenced each
-- other's tables directly, so every authenticated PostgREST query aborted with
-- "infinite recursion detected in policy". Lookups now go through SECURITY DEFINER
-- helpers (postgres superuser bypasses RLS inside), breaking the cycle.

CREATE OR REPLACE FUNCTION public.linked_student_ids(p_parent uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT student_id FROM public.parent_students WHERE parent_id = p_parent
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_of_student(p_student uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.class_teachers ct ON ct.class_id = s.class_id
    WHERE s.id = p_student AND ct.user_id = p_user
  )
$$;

DROP POLICY IF EXISTS "Parents view linked students" ON public.students;
CREATE POLICY "Parents view linked students" ON public.students
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'parent'::app_role) AND EXISTS (
    SELECT 1 FROM public.linked_student_ids(auth.uid()) s WHERE s = students.id
  ));

DROP POLICY IF EXISTS parent_links_select ON public.parent_students;
CREATE POLICY parent_links_select ON public.parent_students
  FOR SELECT TO authenticated
  USING (
    parent_id = auth.uid()
    OR has_role(auth.uid(), 'admin'::app_role)
    OR public.is_teacher_of_student(student_id, auth.uid())
  );