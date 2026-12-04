-- Add configurable start/end times to periods for auto-selecting the current
-- period based on device local time. Times are stored as TIME (wall-clock).
-- NULL means the period has no scheduled window and will not be auto-selected.

ALTER TABLE public.periods
  ADD COLUMN IF NOT EXISTS start_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS end_time TIME WITHOUT TIME ZONE;

COMMENT ON COLUMN public.periods.start_time IS 'Scheduled start time (local school time) for this period; used to auto-select the current period.';
COMMENT ON COLUMN public.periods.end_time IS 'Scheduled end time (local school time) for this period; used to auto-select the current period.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'periods_time_window_check'
      AND conrelid = 'public.periods'::regclass
  ) THEN
    ALTER TABLE public.periods
      ADD CONSTRAINT periods_time_window_check
      CHECK (
        (start_time IS NULL AND end_time IS NULL)
        OR (start_time IS NOT NULL AND end_time IS NOT NULL AND start_time < end_time)
      );
  END IF;
END $$;
