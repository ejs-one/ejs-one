CREATE POLICY "Prefect leaders view all late_comers"
ON public.late_comers
FOR SELECT
TO authenticated
USING (public.is_prefect_leader(auth.uid()));