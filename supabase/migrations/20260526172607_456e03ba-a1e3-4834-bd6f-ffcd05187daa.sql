
DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;

CREATE POLICY "Staff view profiles"
ON public.profiles FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR has_role(auth.uid(), 'admin'::app_role)
  OR has_role(auth.uid(), 'teacher'::app_role)
);
