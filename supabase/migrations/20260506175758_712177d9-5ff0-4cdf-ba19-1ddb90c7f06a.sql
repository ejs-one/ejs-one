CREATE OR REPLACE FUNCTION public.enforce_staff_attendance_single_checkin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  allow_multi boolean;
BEGIN
  SELECT allow_multiple_checkins INTO allow_multi
    FROM public.school_geofence
   WHERE is_active = true
   ORDER BY updated_at DESC
   LIMIT 1;

  IF COALESCE(allow_multi, false) = false THEN
    IF EXISTS (
      SELECT 1 FROM public.staff_attendance
       WHERE user_id = NEW.user_id
         AND attendance_date = NEW.attendance_date
         AND id <> NEW.id
    ) THEN
      RAISE EXCEPTION 'You have already checked in today. Multiple check-ins are not enabled.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_staff_attendance_single_checkin ON public.staff_attendance;
CREATE TRIGGER trg_enforce_staff_attendance_single_checkin
BEFORE INSERT ON public.staff_attendance
FOR EACH ROW EXECUTE FUNCTION public.enforce_staff_attendance_single_checkin();