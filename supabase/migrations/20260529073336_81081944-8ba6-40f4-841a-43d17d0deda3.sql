
-- Remove prefect ability to update/delete own learner_logs (immutable after submission)
DROP POLICY IF EXISTS "Prefects delete own learner_logs" ON public.learner_logs;

-- Trigger to auto-create admin alert for serious offences
CREATE OR REPLACE FUNCTION public.notify_serious_learner_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_prefect boolean;
  reporter_name text;
  student_name text;
BEGIN
  IF NEW.category IN ('fighting','bullying','vaping_smoking','smoking','dangerous_behaviour','public_misconduct','unauthorized_visitors','vandalism') THEN
    SELECT public.has_role(NEW.teacher_id, 'prefect'::app_role) INTO is_prefect;
    SELECT full_name INTO reporter_name FROM public.profiles WHERE user_id = NEW.teacher_id;
    SELECT first_name || ' ' || last_name INTO student_name FROM public.students WHERE id = NEW.student_id;

    INSERT INTO public.ai_alerts (title, body, severity, alert_type, scope, class_id, learner_id, metadata)
    VALUES (
      'Serious offence: ' || replace(NEW.category, '_', ' '),
      COALESCE(student_name, 'Learner') || ' logged by ' || COALESCE(reporter_name, 'staff') ||
        CASE WHEN is_prefect THEN ' (Prefect)' ELSE '' END ||
        '. ' || NEW.description,
      'high',
      'serious_conduct',
      'school',
      NEW.class_id,
      NEW.student_id,
      jsonb_build_object(
        'learner_log_id', NEW.id,
        'category', NEW.category,
        'reporter_id', NEW.teacher_id,
        'logged_by_prefect', is_prefect,
        'incident_date', NEW.incident_date
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_serious_learner_log ON public.learner_logs;
CREATE TRIGGER trg_notify_serious_learner_log
AFTER INSERT ON public.learner_logs
FOR EACH ROW EXECUTE FUNCTION public.notify_serious_learner_log();
