-- Allow all teachers to view all classes and all students (read-only)
-- so they can log learners outside of their own assigned classes.

CREATE POLICY "Teachers view all classes"
ON public.classes
FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Teachers view all students"
ON public.students
FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'teacher'::app_role));