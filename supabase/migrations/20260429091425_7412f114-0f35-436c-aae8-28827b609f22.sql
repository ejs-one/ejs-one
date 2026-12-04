-- Team members: leaders pick which prefects belong to a team
CREATE TABLE public.duty_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.duty_teams(id) ON DELETE CASCADE,
  prefect_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, prefect_id)
);

ALTER TABLE public.duty_team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated view duty_team_members"
  ON public.duty_team_members FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins manage duty_team_members"
  ON public.duty_team_members FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Prefect leaders manage duty_team_members"
  ON public.duty_team_members FOR ALL TO authenticated
  USING (public.is_prefect_leader(auth.uid()))
  WITH CHECK (public.is_prefect_leader(auth.uid()));

CREATE INDEX idx_duty_team_members_team ON public.duty_team_members(team_id, sort_order);