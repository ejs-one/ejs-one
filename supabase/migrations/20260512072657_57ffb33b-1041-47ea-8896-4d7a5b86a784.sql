
-- Trigger function: when a late_comer is logged, flip that student's registration attendance from absent to present
CREATE OR REPLACE FUNCTION public.late_comer_marks_present()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reg_period_id uuid;
BEGIN
  SELECT id INTO reg_period_id
    FROM public.periods
   WHERE lower(name) LIKE '%registration%'
   ORDER BY sort_order
   LIMIT 1;

  IF reg_period_id IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.attendance_records
     SET status = 'present', updated_at = now()
   WHERE student_id = NEW.student_id
     AND date = NEW.incident_date
     AND period_id = reg_period_id
     AND status = 'absent';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_late_comer_marks_present ON public.late_comers;
CREATE TRIGGER trg_late_comer_marks_present
AFTER INSERT ON public.late_comers
FOR EACH ROW EXECUTE FUNCTION public.late_comer_marks_present();

-- Backfill: fix all existing absent records that should be present because student was logged late that day
UPDATE public.attendance_records ar
   SET status = 'present', updated_at = now()
  FROM public.late_comers lc, public.periods p
 WHERE ar.student_id = lc.student_id
   AND ar.date = lc.incident_date
   AND ar.period_id = p.id
   AND lower(p.name) LIKE '%registration%'
   AND ar.status = 'absent';
