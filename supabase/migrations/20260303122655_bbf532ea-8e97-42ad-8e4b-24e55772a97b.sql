
-- Allow teachers to insert themselves into class_teachers
CREATE POLICY "Teachers can add own registration class"
ON public.class_teachers
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

-- Allow teachers to delete their own registration class assignments
CREATE POLICY "Teachers can remove own registration class"
ON public.class_teachers
FOR DELETE
TO authenticated
USING (user_id = auth.uid());
