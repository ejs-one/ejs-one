-- Signatures and admin comments on staff attendance
ALTER TABLE public.staff_attendance
  ADD COLUMN IF NOT EXISTS check_in_signature text,
  ADD COLUMN IF NOT EXISTS check_out_signature text,
  ADD COLUMN IF NOT EXISTS admin_comment text;

-- Track admin-marked absences for staff who did not check in
CREATE TABLE IF NOT EXISTS public.staff_absences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  attendance_date date NOT NULL DEFAULT CURRENT_DATE,
  comment text,
  marked_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, attendance_date)
);

ALTER TABLE public.staff_absences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage staff_absences"
  ON public.staff_absences
  FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users view own staff_absences"
  ON public.staff_absences
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE TRIGGER staff_absences_set_updated_at
  BEFORE UPDATE ON public.staff_absences
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();