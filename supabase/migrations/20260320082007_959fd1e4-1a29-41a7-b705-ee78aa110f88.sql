
DROP POLICY IF EXISTS "Teachers view assigned student_subjects" ON public.student_subjects;

CREATE POLICY "Teachers view assigned student_subjects"
ON public.student_subjects
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM students s
    JOIN class_teachers ct ON ct.class_id = s.class_id
    WHERE s.id = student_subjects.student_id AND ct.user_id = auth.uid()
  )
  OR
  EXISTS (
    SELECT 1 FROM students s
    JOIN class_subject_teachers cst ON cst.class_id = s.class_id AND cst.subject_id = student_subjects.subject_id
    WHERE s.id = student_subjects.student_id AND cst.teacher_id = auth.uid()
  )
);
