
ALTER TABLE public.staff_attendance ADD COLUMN check_in_ip text;

CREATE TABLE public.staff_attendance_anomalies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anomaly_type text NOT NULL,
  device_id text,
  ip text,
  user_ids uuid[] NOT NULL,
  attendance_ids uuid[] NOT NULL,
  window_start timestamptz NOT NULL,
  window_end timestamptz NOT NULL,
  resolved boolean NOT NULL DEFAULT false,
  resolved_at timestamptz,
  resolved_by uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_staff_anomalies_unresolved ON public.staff_attendance_anomalies (created_at DESC) WHERE resolved = false;
CREATE INDEX idx_staff_attendance_device_time ON public.staff_attendance (device_id, check_in_at);
CREATE INDEX idx_staff_attendance_ip_time ON public.staff_attendance (check_in_ip, check_in_at);

ALTER TABLE public.staff_attendance_anomalies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage anomalies"
  ON public.staff_attendance_anomalies FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Detector: runs after each check-in, looks back 15 minutes
CREATE OR REPLACE FUNCTION public.detect_staff_attendance_anomaly()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  win_start timestamptz := NEW.check_in_at - interval '15 minutes';
  dev_users uuid[];
  dev_ids uuid[];
  ip_users uuid[];
  ip_ids uuid[];
BEGIN
  -- Same device, multiple users
  IF NEW.device_id IS NOT NULL THEN
    SELECT array_agg(DISTINCT user_id), array_agg(id)
      INTO dev_users, dev_ids
      FROM public.staff_attendance
     WHERE device_id = NEW.device_id
       AND check_in_at >= win_start
       AND check_in_at <= NEW.check_in_at;

    IF dev_users IS NOT NULL AND array_length(dev_users, 1) >= 2 THEN
      INSERT INTO public.staff_attendance_anomalies
        (anomaly_type, device_id, user_ids, attendance_ids, window_start, window_end)
      VALUES ('shared_device', NEW.device_id, dev_users, dev_ids, win_start, NEW.check_in_at);
    END IF;
  END IF;

  -- Same IP, 3+ users (less strict, IPs can legitimately be shared on school WiFi)
  IF NEW.check_in_ip IS NOT NULL THEN
    SELECT array_agg(DISTINCT user_id), array_agg(id)
      INTO ip_users, ip_ids
      FROM public.staff_attendance
     WHERE check_in_ip = NEW.check_in_ip
       AND check_in_at >= win_start
       AND check_in_at <= NEW.check_in_at;

    IF ip_users IS NOT NULL AND array_length(ip_users, 1) >= 3 THEN
      INSERT INTO public.staff_attendance_anomalies
        (anomaly_type, ip, user_ids, attendance_ids, window_start, window_end)
      VALUES ('shared_ip', NEW.check_in_ip, ip_users, ip_ids, win_start, NEW.check_in_at);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_detect_staff_attendance_anomaly
  AFTER INSERT ON public.staff_attendance
  FOR EACH ROW EXECUTE FUNCTION public.detect_staff_attendance_anomaly();

ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_attendance_anomalies;
