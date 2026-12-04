
CREATE TABLE public.extra_lessons (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  teacher_id UUID NOT NULL,
  subject_id UUID,
  title TEXT NOT NULL,
  lesson_date DATE NOT NULL DEFAULT CURRENT_DATE,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  location TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.extra_lessons ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access extra_lessons"
ON public.extra_lessons FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers manage own extra_lessons"
ON public.extra_lessons FOR ALL TO authenticated
USING (teacher_id = auth.uid())
WITH CHECK (teacher_id = auth.uid());

CREATE POLICY "Authenticated view extra_lessons"
ON public.extra_lessons FOR SELECT TO authenticated
USING (true);

CREATE TRIGGER trg_extra_lessons_updated_at
BEFORE UPDATE ON public.extra_lessons
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_extra_lessons_teacher ON public.extra_lessons(teacher_id);
CREATE INDEX idx_extra_lessons_date ON public.extra_lessons(lesson_date);

CREATE TABLE public.extra_lesson_students (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lesson_id UUID NOT NULL REFERENCES public.extra_lessons(id) ON DELETE CASCADE,
  student_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (lesson_id, student_id)
);

ALTER TABLE public.extra_lesson_students ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access extra_lesson_students"
ON public.extra_lesson_students FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers manage own extra_lesson_students"
ON public.extra_lesson_students FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.extra_lessons l WHERE l.id = extra_lesson_students.lesson_id AND l.teacher_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.extra_lessons l WHERE l.id = extra_lesson_students.lesson_id AND l.teacher_id = auth.uid()));

CREATE POLICY "Authenticated view extra_lesson_students"
ON public.extra_lesson_students FOR SELECT TO authenticated
USING (true);

CREATE INDEX idx_extra_lesson_students_lesson ON public.extra_lesson_students(lesson_id);
CREATE INDEX idx_extra_lesson_students_student ON public.extra_lesson_students(student_id);
