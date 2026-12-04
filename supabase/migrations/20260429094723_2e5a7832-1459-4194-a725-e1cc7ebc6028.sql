CREATE POLICY "Prefect leaders can view prefect roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (
  role = 'prefect'::public.app_role
  AND public.is_prefect_leader(auth.uid())
);