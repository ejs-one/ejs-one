-- School follow-up migration TEMPLATE.
--
-- WHAT THIS IS
-- The migration sets seed Sunnydale's values. This file rewrites every
-- school-specific value for a new school in one pass. It lives OUTSIDE
-- supabase/migrations on purpose so it can never auto-run.
--
-- HOW TO USE
--   1. Copy this file next to the school's provisioning notes.
--   2. Replace every {{UPPERCASE}} placeholder with the school's value
--      (see provisioning/03_client_intake_sheet.md). If any {{ remains
--      when you are done, STOP - do not run it.
--   3. Pass 1, right after both migration sets and the drizzle file:
--        psql -v ON_ERROR_STOP=0 -f <this file>
--      The only acceptable error is section G's "No auth.users row for ..."
--      (no accounts exist yet). Everything before G must be clean.
--   4. Pass 2, after the first admin account has signed up (phase F):
--      run section G alone. It is idempotent and safe to re-run.
--
-- Two kinds of placeholder exist in the SMS texts below:
--   {{UPPERCASE}}  - yours to replace.
--   {{refNumber}}, {{learnerName}}, {{applicationLink}}, {{decisionNote}},
--   {{previousRefNumber}} - replaced by the code at send time. NEVER rename
--   these.
--
-- Geofence, EFT details and admissions deadlines are entered in the Admin
-- UI (phase F), not here.

-- ===========================================================================
-- A. Application reference prefix
-- Both branches of the trigger: new applications and re-applications.
-- Sunnydale uses SDS- and SDS-R-; pick the pair from the intake sheet.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.generate_reference_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  seq_val integer;
  ref_year text;
BEGIN
  ref_year := to_char(now(), 'YYYY');
  IF NEW.application_type = 'reapplication' THEN
    seq_val := nextval('public.reapplication_ref_seq');
    NEW.reference_number := '{{APP_PREFIX}}-R-' || ref_year || '-' || lpad(seq_val::text, 4, '0');
  ELSE
    seq_val := nextval('public.application_ref_seq');
    NEW.reference_number := '{{APP_PREFIX}}-' || ref_year || '-' || lpad(seq_val::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

-- ===========================================================================
-- B. SMS templates - all 12 rows
-- School name, phone, deposit, domain, dates. The lowercase runtime
-- placeholders inside the texts stay exactly as they are.
-- ===========================================================================

INSERT INTO public.sms_templates (sms_type, template_text, description)
VALUES
  ('approved',
   '{{SCHOOL_SHORT}}: Application {{refNumber}} has been APPROVED. Register here: {{ADMISSIONS_DOMAIN}}/register?ref={{refNumber}} For further instructions click on {{INSTRUCTIONS_LINK}}. Enquiries: {{SCHOOL_PHONE}}',
   'Application approved - registration link'),
  ('duplicate_notice',
   '{{SCHOOL_SHORT}}: Another application was found for {{learnerName}}. The most recent application (Ref: {{refNumber}}) will be taken into account. Earlier application(s) (Ref: {{previousRefNumber}}) have been set aside. Enquiries: {{SCHOOL_PHONE}}',
   'Duplicate application found'),
  ('late_submission',
   '{{SCHOOL_SHORT}}: Late application request received for {{learnerName}}. Ref: {{refNumber}}. You are on the waiting list; the school will contact you if space becomes available. Enquiries: {{SCHOOL_PHONE}}',
   'Late application - waiting list'),
  ('payment_required',
   '{{SCHOOL_SHORT}}: {{learnerName}} ({{refNumber}}) - before your application can be finalised, upload proof of payment of the {{DEPOSIT}} registration fee here: {{applicationLink}} Enquiries: {{SCHOOL_PHONE}}',
   'Registration fee proof of payment requested'),
  ('reapp_approved',
   '{{SCHOOL_SHORT}}: Re-registration APPROVED for {{learnerName}} (Ref {{refNumber}}). Enquiries: {{SCHOOL_PHONE}}',
   'Re-registration approved'),
  ('reapp_rejected',
   '{{SCHOOL_SHORT}}: Re-registration for {{learnerName}} (Ref {{refNumber}}) was not approved. {{decisionNote}}Please contact the school: {{SCHOOL_PHONE}}',
   'Re-registration rejected'),
  ('reapp_submission',
   '{{SCHOOL_SHORT}}: Re-application received for {{learnerName}}. Ref: {{refNumber}}. To finalise re-registration, a deposit of {{DEPOSIT}} must be paid before {{PAYMENT_DEADLINE}}. Enquiries: {{SCHOOL_PHONE}}',
   'Re-application received - deposit deadline'),
  ('referral_accepted',
   '{{SCHOOL_SHORT}}: {{refNumber}} - {{learnerName}}''s referral has been ACCEPTED. Please complete the late application and upload the required documents here: {{applicationLink}}',
   'Referral accepted - complete late application'),
  ('referral_submission',
   '{{SCHOOL_SHORT}}: {{learnerName}} has been referred for admission to the school. Your referral reference is {{refNumber}}. The school will contact you shortly. Enquiries: {{SCHOOL_PHONE}}',
   'Referral received'),
  ('rejected',
   '{{SCHOOL_SHORT}}: Application {{refNumber}} for {{learnerName}} has not been successful. {{decisionNote}}For enquiries, Tel: {{SCHOOL_PHONE}}.',
   'Application not successful'),
  ('resubmitted',
   '{{SCHOOL_SHORT}}: Your application (Ref: {{refNumber}}) for {{learnerName}} has been resubmitted and is now under review again. Enquiries: {{SCHOOL_PHONE}}',
   'Application resubmitted'),
  ('submission',
   '{{SCHOOL_SHORT}}: Application received for {{learnerName}}. Your reference number is {{refNumber}}. Keep this for future enquiries. Feedback from {{FEEDBACK_DATE}}.',
   'First acknowledgement - reference number')
ON CONFLICT (sms_type) DO UPDATE
SET template_text = EXCLUDED.template_text,
    description   = EXCLUDED.description,
    updated_at    = now();

-- ===========================================================================
-- C. Admin whitelist
-- The migration seeds admin@sunnydale.co.za; remove it and add the school's
-- admins. This must be in place BEFORE the first account signs up: the
-- signup trigger turns a whitelisted email into an admin automatically.
-- Add one row per admin email.
-- ===========================================================================

DELETE FROM public.admin_whitelist WHERE email = 'admin@sunnydale.co.za';

INSERT INTO public.admin_whitelist (email)
VALUES ('{{ADMIN_EMAIL}}')
ON CONFLICT (email) DO NOTHING;

-- ===========================================================================
-- D. Clerk read policies (parity with live Sunnydale)
-- Live has these two SELECT policies; no migration creates them (they were
-- added by hand). Without them clerks see blank finance screens. The clerk
-- WRITE policies stay dropped - that was the Oct 25 authorization cull.
-- ===========================================================================

DROP POLICY IF EXISTS "Admins and clerks can read learner_balances" ON public.learner_balances;
CREATE POLICY "Admins and clerks can read learner_balances"
  ON public.learner_balances FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()));

DROP POLICY IF EXISTS "Admins and clerks can read enrolled_learners" ON public.enrolled_learners;
CREATE POLICY "Admins and clerks can read enrolled_learners"
  ON public.enrolled_learners FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()) OR public.is_clerk(auth.uid()));

-- ===========================================================================
-- E. Push trigger URL
-- Migration 20261011120000 hardcodes Sunnydale's project URL inside
-- app.queue_notification_push(). Re-run it here with the new project ref,
-- or school #2's notifications would be POSTed at Sunnydale's endpoint.
--
-- Also seed the vault with the SAME value as the CRON_SECRET function
-- secret (the trigger sends it as x-cron-secret; send-notification-push
-- compares it against CRON_SECRET):
--   select vault.create_secret('{{CRON_SECRET}}', 'notification_push_secret');
-- Without the vault secret the trigger skips quietly: the in-app bell still
-- works, pushes do not.
-- ===========================================================================

create or replace function app.queue_notification_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notification_push_secret';

  if v_secret is null then
    -- Secret not seeded on this database. Bell still works; skip the push
    -- rather than spamming the logs on every insert.
    return new;
  end if;

  begin
    perform net.http_post(
      url := 'https://{{PROJECT_REF}}.supabase.co/functions/v1/send-notification-push',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', v_secret
      ),
      body := jsonb_build_object('notification_id', new.id)
    );
  exception when others then
    -- Never let a transport failure reach the caller's transaction.
    raise warning 'queue_notification_push failed for %: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

-- ===========================================================================
-- F. Daily absence SMS cron job
-- Exists only in Sunnydale's live database - no migration creates it.
-- pg_cron runs in UTC: 08:10 UTC = 10:10 SAST. Change the schedule if the
-- school wants a different hour. {{ANON_KEY}} and {{CRON_SECRET}} are the
-- NEW school's values - never copy Sunnydale's.
-- The function checks x-cron-secret against its CRON_SECRET env secret and
-- send-daily-absence-sms is verify_jwt = false in config.toml, so the cron
-- does not need an Authorization header.
-- ===========================================================================

DO $$
DECLARE v_jobid bigint;
BEGIN
  SELECT jobid INTO v_jobid FROM cron.job WHERE jobname = 'daily-absence-sms' LIMIT 1;
  IF v_jobid IS NOT NULL THEN
    PERFORM cron.unschedule(v_jobid);
  END IF;
END $$;

SELECT cron.schedule(
  'daily-absence-sms',
  '10 8 * * 1-5',
  $job$
  SELECT net.http_post(
    url:='https://{{PROJECT_REF}}.supabase.co/functions/v1/send-daily-absence-sms',
    headers:='{"Content-Type": "application/json", "apikey": "{{ANON_KEY}}", "x-cron-secret": "{{CRON_SECRET}}"}'::jsonb,
    body:=concat('{"trigger":"cron","time":"', now(), '"}')::jsonb
  );
  $job$
);

-- ===========================================================================
-- G. Super-admin grant - RUN AFTER THE FIRST ADMIN SIGNS UP (phase F)
-- The migration 20261025184000 fails on a fresh database on purpose; this
-- is the real grant. It fails loudly if an account does not exist yet -
-- that is section G's expected pass-1 error. Only SQL can do this:
-- 20261025185000 blocks every admin from granting privileged roles.
-- Keep at least one super_admin: if the school has only one lead, delete
-- the second line rather than leaving the array empty.
-- ===========================================================================

DO $$
DECLARE
  v_email text;
  v_id    uuid;
BEGIN
  FOREACH v_email IN ARRAY ARRAY[
    '{{SUPER_ADMIN_EMAIL_1}}',
    '{{SUPER_ADMIN_EMAIL_2}}'
  ] LOOP
    SELECT id INTO v_id FROM auth.users WHERE lower(email) = lower(v_email);

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'No auth.users row for %, so super_admin would have no holder', v_email;
    END IF;

    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_id, 'super_admin')
    ON CONFLICT (user_id, role) DO NOTHING;

    RAISE NOTICE 'super_admin granted to %', v_email;
  END LOOP;
END $$;
