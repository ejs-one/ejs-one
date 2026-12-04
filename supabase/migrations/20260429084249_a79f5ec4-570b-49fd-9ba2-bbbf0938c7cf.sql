-- Helper function: is the user a prefect leader (HB/HG/DHB/DHG)?
CREATE OR REPLACE FUNCTION public.is_prefect_leader(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = _user_id
      AND prefect_title IN ('head_boy','head_girl','deputy_head_boy','deputy_head_girl')
  ) AND public.has_role(_user_id, 'prefect'::app_role)
$$;

-- Duty points (locations around the school)
CREATE TABLE public.duty_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.duty_points ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can view duty_points"
  ON public.duty_points FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage duty_points"
  ON public.duty_points FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "Prefect leaders manage duty_points"
  ON public.duty_points FOR ALL TO authenticated
  USING (is_prefect_leader(auth.uid()))
  WITH CHECK (is_prefect_leader(auth.uid()));

-- Teams (Team A, Team B, ...)
CREATE TABLE public.duty_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.duty_teams ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can view duty_teams"
  ON public.duty_teams FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage duty_teams"
  ON public.duty_teams FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "Prefect leaders manage duty_teams"
  ON public.duty_teams FOR ALL TO authenticated
  USING (is_prefect_leader(auth.uid()))
  WITH CHECK (is_prefect_leader(auth.uid()));

-- Roster: per team, per prefect, per weekday → duty point
CREATE TABLE public.duty_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.duty_teams(id) ON DELETE CASCADE,
  prefect_id uuid NOT NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 5), -- 1=Mon..5=Fri
  duty_point_id uuid NOT NULL REFERENCES public.duty_points(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, prefect_id, weekday)
);
ALTER TABLE public.duty_assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated view duty_assignments"
  ON public.duty_assignments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage duty_assignments"
  ON public.duty_assignments FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "Prefect leaders manage duty_assignments"
  ON public.duty_assignments FOR ALL TO authenticated
  USING (is_prefect_leader(auth.uid()))
  WITH CHECK (is_prefect_leader(auth.uid()));

CREATE TRIGGER update_duty_assignments_updated_at
  BEFORE UPDATE ON public.duty_assignments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Daily sign-in (signature column)
CREATE TABLE public.duty_signins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.duty_assignments(id) ON DELETE CASCADE,
  prefect_id uuid NOT NULL,
  signed_date date NOT NULL DEFAULT CURRENT_DATE,
  signed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, signed_date)
);
ALTER TABLE public.duty_signins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated view duty_signins"
  ON public.duty_signins FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage duty_signins"
  ON public.duty_signins FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "Prefects sign their own duty"
  ON public.duty_signins FOR INSERT TO authenticated
  WITH CHECK (prefect_id = auth.uid() AND has_role(auth.uid(),'prefect'::app_role));
CREATE POLICY "Prefects delete their own signin"
  ON public.duty_signins FOR DELETE TO authenticated
  USING (prefect_id = auth.uid());
CREATE POLICY "Prefect leaders manage signins"
  ON public.duty_signins FOR ALL TO authenticated
  USING (is_prefect_leader(auth.uid()))
  WITH CHECK (is_prefect_leader(auth.uid()));

-- Seed duty points from photo
INSERT INTO public.duty_points (name, sort_order) VALUES
  ('Gate/Leader', 10),
  ('Grounds Middle', 20),
  ('Girls Toilet', 30),
  ('Quad Office', 40),
  ('Gate/Ground', 50),
  ('Block C', 60),
  ('Tuck Shop', 70),
  ('Block A', 80),
  ('Block B', 90),
  ('Boys Toilet', 100),
  ('Feeding Scheme', 110),
  ('Car Park', 120)
ON CONFLICT (name) DO NOTHING;

-- Seed two starter teams
INSERT INTO public.duty_teams (name, sort_order) VALUES
  ('Team A', 1),
  ('Team B', 2)
ON CONFLICT (name) DO NOTHING;