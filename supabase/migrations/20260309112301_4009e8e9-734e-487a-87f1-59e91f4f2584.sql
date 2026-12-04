
CREATE POLICY "Teachers can delete student_subjects for their classes"
ON public.student_subjects
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM students s
    JOIN class_subject_teachers cst ON cst.class_id = s.class_id AND cst.subject_id = student_subjects.subject_id
    WHERE s.id = student_subjects.student_id AND cst.teacher_id = auth.uid()
  )
);
