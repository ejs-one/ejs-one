-- Automatic staff check-out at a configured end-of-day time (no overtime).
-- Schools can enable this in Admin Geofence and set the cutoff time (SAST).
-- Open check-ins for the day are closed at the configured time with no
-- location/signature and marked as auto_checked_out for auditability.

ALTER TABLE public.school_geofence
  ADD COLUMN IF NOT EXISTS auto_checkout_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_checkout_time time without time zone;

ALTER TABLE public.staff_attendance
  ADD COLUMN IF NOT EXISTS auto_checked_out boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.auto_checkout_staff_attendance()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  fence RECORD;
  today_sa date;
  cutoff timestamptz;
  closed_count integer := 0;
BEGIN
  SELECT auto_checkout_enabled, auto_checkout_time
    INTO fence
    FROM public.school_geofence
   WHERE is_active = true
   ORDER BY updated_at DESC
   LIMIT 1;

  IF fence IS NULL
     OR COALESCE(fence.auto_checkout_enabled, false) = false
     OR fence.auto_checkout_time IS NULL THEN
    RETURN 0;
  END IF;

  today_sa := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
  cutoff := (today_sa + fence.auto_checkout_time) AT TIME ZONE 'Africa/Johannesburg';

  -- Only close once the configured end-of-day time has passed (SAST).
  IF now() < cutoff THEN
    RETURN 0;
  END IF;

  UPDATE public.staff_attendance
     SET check_out_at = cutoff,
         auto_checked_out = true,
         updated_at = now()
   WHERE check_out_at IS NULL
     AND attendance_date = today_sa
     AND auto_checked_out = false;

  GET DIAGNOSTICS closed_count = ROW_COUNT;
  RETURN closed_count;
END;
$$;

REVOKE ALL ON FUNCTION public.auto_checkout_staff_attendance() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auto_checkout_staff_attendance() TO postgres, service_role;

-- Run frequently so open sessions are closed shortly after the configured time.
-- Idempotent: the function only closes records still open for today.
DO $$
DECLARE
  jid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR jid IN
      SELECT jobid FROM cron.job WHERE jobname = 'auto-checkout-staff-attendance'
    LOOP
      PERFORM cron.unschedule(jid);
    END LOOP;

    PERFORM cron.schedule(
      'auto-checkout-staff-attendance',
      '*/5 * * * *',
      $cmd$select public.auto_checkout_staff_attendance();$cmd$
    );
  END IF;
END;
$$;
