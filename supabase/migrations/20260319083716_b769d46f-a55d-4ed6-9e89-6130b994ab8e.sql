CREATE POLICY "Teachers can delete own class_subject_teachers"
ON public.class_subject_teachers
FOR DELETE
TO authenticated
USING (teacher_id = auth.uid());