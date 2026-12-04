CREATE POLICY "Teachers can delete students in assigned classes"
ON public.students
FOR DELETE
TO authenticated
USING (is_teacher_of_class(auth.uid(), class_id));