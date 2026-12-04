
-- staff_devices table
CREATE TABLE public.staff_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  device_id text NOT NULL,
  label text,
  user_agent text,
  approved boolean NOT NULL DEFAULT false,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id)
);

ALTER TABLE public.staff_devices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage staff_devices"
  ON public.staff_devices FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users view own staff_devices"
  ON public.staff_devices FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users insert own staff_devices"
  ON public.staff_devices FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users update last_seen on own staff_devices"
  ON public.staff_devices FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE TRIGGER trg_staff_devices_updated_at
  BEFORE UPDATE ON public.staff_devices
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Auto-approve the very first device a user registers
CREATE OR REPLACE FUNCTION public.auto_approve_first_staff_device()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_devices
    WHERE user_id = NEW.user_id AND id <> NEW.id
  ) THEN
    NEW.approved := true;
    NEW.approved_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_auto_approve_first_staff_device
  BEFORE INSERT ON public.staff_devices
  FOR EACH ROW EXECUTE FUNCTION public.auto_approve_first_staff_device();

-- Add device_id to staff_attendance
ALTER TABLE public.staff_attendance ADD COLUMN device_id text;

-- Enforce that check-ins come from an approved registered device
CREATE OR REPLACE FUNCTION public.enforce_staff_attendance_device()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  dev RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.device_id IS NULL OR length(trim(NEW.device_id)) = 0 THEN
      RAISE EXCEPTION 'Device ID is required for staff check-in.';
    END IF;

    SELECT * INTO dev FROM public.staff_devices
      WHERE user_id = NEW.user_id AND device_id = NEW.device_id;

    IF dev IS NULL THEN
      RAISE EXCEPTION 'This device is not registered for your account. Please register it and ask an admin to approve.';
    END IF;

    IF NOT dev.approved THEN
      RAISE EXCEPTION 'This device is pending admin approval. Buddy clocking is not allowed.';
    END IF;

    UPDATE public.staff_devices
       SET last_seen_at = now()
     WHERE id = dev.id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_enforce_staff_attendance_device
  BEFORE INSERT ON public.staff_attendance
  FOR EACH ROW EXECUTE FUNCTION public.enforce_staff_attendance_device();
