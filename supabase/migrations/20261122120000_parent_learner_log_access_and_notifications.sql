-- Parents need to see their child's learner log and be told when a new entry is
-- recorded. Two things were missing:
--
--   1. learner_logs had no parent SELECT policy, so a linked parent could not
--      read records for their own child even though the relationship exists in
--      parent_students.
--   2. logging a learner created an admin ai_alert for serious categories only;
--      linked parents were never notified.
--
-- This migration adds read access for linked parents and creates an in-app
-- notification for every linked parent whenever a learner_log row is inserted.
-- The existing notifications -> queue_notification_push trigger handles push
-- delivery where push is configured; in-app delivery is the row itself.

-- 1. Read access: a parent may read learner_logs only for students linked to
--    their account. Mirrors the parent attendance policy shape.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'learner_logs'
      AND policyname = 'Parents view linked learner logs'
  ) THEN
    CREATE POLICY "Parents view linked learner logs"
      ON public.learner_logs
      FOR SELECT
      TO authenticated
      USING (
        public.has_role(auth.uid(), 'parent'::public.app_role)
        AND EXISTS (
          SELECT 1
          FROM public.parent_students ps
          WHERE ps.parent_id = auth.uid()
            AND ps.student_id = learner_logs.student_id
        )
      );
  END IF;
END $$;

-- 2. Notify linked parents on every new learner log entry.
CREATE OR REPLACE FUNCTION public.notify_linked_parents_of_learner_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_name text;
  v_category text;
  v_title text;
  v_body text;
BEGIN
  SELECT COALESCE(NULLIF(trim(s.first_name || ' ' || s.last_name), ''), s.first_name, s.last_name, 'Your child')
    INTO v_student_name
  FROM public.students s
  WHERE s.id = NEW.student_id;

  v_category := COALESCE(NULLIF(replace(NEW.category, '_', ' '), ''), 'log');
  v_title := v_student_name || ': learner log recorded';
  v_body := initcap(v_category)
    || ' on '
    || to_char(NEW.incident_date, 'DD Mon YYYY')
    || '. Open the app to view the full record.';

  INSERT INTO public.notifications (user_id, type, title, body, link)
  SELECT ps.parent_id,
         'learner_log',
         v_title,
         v_body,
         '/learner-log'
  FROM public.parent_students ps
  WHERE ps.student_id = NEW.student_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_linked_parents_of_learner_log ON public.learner_logs;
CREATE TRIGGER trg_notify_linked_parents_of_learner_log
AFTER INSERT ON public.learner_logs
FOR EACH ROW
EXECUTE FUNCTION public.notify_linked_parents_of_learner_log();

GRANT EXECUTE ON FUNCTION public.notify_linked_parents_of_learner_log() TO postgres, service_role;
