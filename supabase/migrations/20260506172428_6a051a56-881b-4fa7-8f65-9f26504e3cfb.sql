
-- Geofence config (single-row pattern, but allow multiple campuses just in case)
CREATE TABLE public.school_geofence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'Main Campus',
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  radius_meters INTEGER NOT NULL DEFAULT 150 CHECK (radius_meters > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.school_geofence ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated view geofence"
ON public.school_geofence FOR SELECT TO authenticated
USING (true);

CREATE POLICY "Admins manage geofence"
ON public.school_geofence FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_school_geofence_updated_at
BEFORE UPDATE ON public.school_geofence
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Staff attendance
CREATE TABLE public.staff_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  check_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  check_out_at TIMESTAMPTZ,
  check_in_latitude DOUBLE PRECISION NOT NULL,
  check_in_longitude DOUBLE PRECISION NOT NULL,
  check_in_distance_m DOUBLE PRECISION,
  check_out_latitude DOUBLE PRECISION,
  check_out_longitude DOUBLE PRECISION,
  check_out_distance_m DOUBLE PRECISION,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_staff_attendance_user_date ON public.staff_attendance(user_id, attendance_date);

ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access staff_attendance"
ON public.staff_attendance FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users insert own staff_attendance"
ON public.staff_attendance FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users update own staff_attendance"
ON public.staff_attendance FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users view own staff_attendance"
ON public.staff_attendance FOR SELECT TO authenticated
USING (user_id = auth.uid());

CREATE TRIGGER update_staff_attendance_updated_at
BEFORE UPDATE ON public.staff_attendance
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Haversine distance (meters)
CREATE OR REPLACE FUNCTION public.haversine_m(
  lat1 DOUBLE PRECISION, lon1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION, lon2 DOUBLE PRECISION
) RETURNS DOUBLE PRECISION
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT 2 * 6371000 * asin(
    sqrt(
      sin(radians((lat2 - lat1) / 2)) ^ 2 +
      cos(radians(lat1)) * cos(radians(lat2)) *
      sin(radians((lon2 - lon1) / 2)) ^ 2
    )
  )
$$;

-- Geofence enforcement trigger
CREATE OR REPLACE FUNCTION public.enforce_staff_attendance_geofence()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  fence RECORD;
  dist_in DOUBLE PRECISION;
  dist_out DOUBLE PRECISION;
BEGIN
  SELECT * INTO fence FROM public.school_geofence
  WHERE is_active = true
  ORDER BY updated_at DESC
  LIMIT 1;

  IF fence IS NULL THEN
    RAISE EXCEPTION 'No active school geofence configured. Please contact an administrator.';
  END IF;

  IF TG_OP = 'INSERT' OR NEW.check_in_latitude IS DISTINCT FROM OLD.check_in_latitude
     OR NEW.check_in_longitude IS DISTINCT FROM OLD.check_in_longitude THEN
    dist_in := public.haversine_m(NEW.check_in_latitude, NEW.check_in_longitude, fence.latitude, fence.longitude);
    NEW.check_in_distance_m := dist_in;
    IF dist_in > fence.radius_meters THEN
      RAISE EXCEPTION 'Check-in rejected: you are % m from school (allowed % m). Move closer to campus and try again.',
        round(dist_in::numeric, 0), fence.radius_meters;
    END IF;
  END IF;

  IF NEW.check_out_latitude IS NOT NULL AND NEW.check_out_longitude IS NOT NULL THEN
    dist_out := public.haversine_m(NEW.check_out_latitude, NEW.check_out_longitude, fence.latitude, fence.longitude);
    NEW.check_out_distance_m := dist_out;
    IF dist_out > fence.radius_meters THEN
      RAISE EXCEPTION 'Check-out rejected: you are % m from school (allowed % m).',
        round(dist_out::numeric, 0), fence.radius_meters;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_enforce_staff_attendance_geofence
BEFORE INSERT OR UPDATE ON public.staff_attendance
FOR EACH ROW EXECUTE FUNCTION public.enforce_staff_attendance_geofence();
