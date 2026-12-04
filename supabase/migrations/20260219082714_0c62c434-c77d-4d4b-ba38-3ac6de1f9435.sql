
-- New tables
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin full access subjects" ON public.subjects FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Teachers view subjects" ON public.subjects FOR SELECT TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.languages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.languages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin full access languages" ON public.languages FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Teachers view languages" ON public.languages FOR SELECT TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.student_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(student_id, subject_id)
);
ALTER TABLE public.student_subjects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin full access student_subjects" ON public.student_subjects FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Teachers view assigned student_subjects" ON public.student_subjects FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.students s JOIN public.class_teachers ct ON ct.class_id = s.class_id WHERE s.id = student_id AND ct.user_id = auth.uid())
);

CREATE TABLE IF NOT EXISTS public.student_languages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  language_id UUID NOT NULL REFERENCES public.languages(id) ON DELETE CASCADE,
  language_type TEXT NOT NULL DEFAULT 'home',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(student_id, language_id, language_type)
);
ALTER TABLE public.student_languages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin full access student_languages" ON public.student_languages FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Teachers view assigned student_languages" ON public.student_languages FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.students s JOIN public.class_teachers ct ON ct.class_id = s.class_id WHERE s.id = student_id AND ct.user_id = auth.uid())
);

CREATE TABLE IF NOT EXISTS public.class_subject_teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(class_id, subject_id, teacher_id)
);
ALTER TABLE public.class_subject_teachers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin full access class_subject_teachers" ON public.class_subject_teachers FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Teachers view own class_subject_teachers" ON public.class_subject_teachers FOR SELECT TO authenticated USING (teacher_id = auth.uid());

-- Auto-create profile + role on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email) VALUES (NEW.id, NEW.email);
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'teacher');
  RETURN NEW;
EXCEPTION WHEN unique_violation THEN
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Seed languages (new table, so no conflict)
INSERT INTO public.languages (name) VALUES ('IsiZulu'), ('English'), ('Afrikaans');

-- Add unique constraint to periods name if missing, then seed
ALTER TABLE public.periods ADD CONSTRAINT periods_name_unique UNIQUE (name);

-- Seed periods
INSERT INTO public.periods (name, sort_order) VALUES ('Period 1',1),('Period 2',2),('Period 3',3),('Period 4',4),('Period 5',5),('Period 6',6) ON CONFLICT (name) DO NOTHING;
