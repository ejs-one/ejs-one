-- Hardening from RLS/security audit (2026-09-25)
-- Findings addressed:
--  1) anon role held TRUNCATE/TRIGGER/REFERENCES/DELETE/UPDATE on all public
--     tables. RLS gates row access today, but these privileges turn any RLS
--     misconfiguration into a catastrophic blast radius. Revoke them all;
--     anon SELECT + INSERT grants are retained (INSERT is required for the
--     admissions submit flows; SELECT is inert wherever RLS denies it and
--     keeps anonymous REST responses stable at 200-[]).
--  2) registrations "Public can lookup registration" was SELECT USING(true)
--     for {anon,authenticated} -> ANY anonymous caller could read the entire
--     registrations table (learner/parent PII). Restricted to authenticated.
--  3) registrations "Service can update registration" was UPDATE USING(true)
--     for {anon,authenticated} -> any anonymous caller could EDIT any row.
--     Restricted to authenticated.
--  4) Policy role hygiene: several ELIGIBLE roles were {public}, which also
--     executes for anon. Gated on has_role(auth.uid(),'admin') so anon got no
--     rows, but targeting {authenticated} is correct and future-proof.
-- Public *submit* (INSERT) policies on registrations/applications are UNCHANGED.

REVOKE TRUNCATE   ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRIGGER    ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE REFERENCES ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE DELETE     ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE UPDATE     ON ALL TABLES IN SCHEMA public FROM anon;

ALTER POLICY "Public can lookup registration by reference" ON public.registrations TO authenticated;
ALTER POLICY "Service can update registration" ON public.registrations TO authenticated;

ALTER POLICY "Admins can delete profiles"    ON public.profiles  TO authenticated;
ALTER POLICY "Admins can update all profiles" ON public.profiles  TO authenticated;
ALTER POLICY "Admins full access sms_logs"   ON public.sms_logs  TO authenticated;