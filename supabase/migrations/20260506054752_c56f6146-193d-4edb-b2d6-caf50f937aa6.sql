CREATE POLICY "Teachers view late_comers"
ON public.late_comers
FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'teacher'::app_role));