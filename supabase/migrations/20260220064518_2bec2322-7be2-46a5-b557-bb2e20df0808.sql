-- Fix overly permissive INSERT policy on sms_logs - restrict to authenticated users only
DROP POLICY IF EXISTS "Teachers insert sms_logs" ON public.sms_logs;

CREATE POLICY "Authenticated insert sms_logs"
ON public.sms_logs FOR INSERT
TO authenticated
WITH CHECK (true);