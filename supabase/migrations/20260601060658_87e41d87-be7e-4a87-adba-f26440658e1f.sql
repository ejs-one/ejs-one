CREATE POLICY "Prefects view prefect profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'prefect'::app_role)
  AND has_role(user_id, 'prefect'::app_role)
);