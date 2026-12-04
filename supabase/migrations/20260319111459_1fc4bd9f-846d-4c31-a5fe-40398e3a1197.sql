
CREATE TABLE public.admin_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  phone text NOT NULL,
  title text NOT NULL DEFAULT '',
  invite_code uuid NOT NULL DEFAULT gen_random_uuid(),
  used boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access admin_invites" ON public.admin_invites
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE UNIQUE INDEX admin_invites_code_idx ON public.admin_invites (invite_code);
