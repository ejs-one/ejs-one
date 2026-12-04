
-- 1. sms_logs: restrict reads + tighten inserts
DROP POLICY IF EXISTS "Teachers view sms_logs" ON public.sms_logs;
DROP POLICY IF EXISTS "Authenticated insert sms_logs" ON public.sms_logs;

CREATE POLICY "Teachers and admins view sms_logs"
ON public.sms_logs FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Teachers insert own sms_logs"
ON public.sms_logs FOR INSERT TO authenticated
WITH CHECK (
  has_role(auth.uid(), 'admin'::app_role)
  OR (has_role(auth.uid(), 'teacher'::app_role) AND (teacher_id = auth.uid() OR teacher_id IS NULL))
);

-- 2. class_teachers: require teacher role to self-assign
DROP POLICY IF EXISTS "Teachers can add own registration class" ON public.class_teachers;
CREATE POLICY "Teachers can add own registration class"
ON public.class_teachers FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND has_role(auth.uid(), 'teacher'::app_role));

-- 3. intercom-audio storage: limit read to sender/recipient/admin
DROP POLICY IF EXISTS "Authenticated read intercom audio" ON storage.objects;
CREATE POLICY "Sender recipient or admin read intercom audio"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'intercom-audio'
  AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.intercom_messages m
      WHERE m.audio_path = storage.objects.name
        AND (m.sender_id = auth.uid() OR m.recipient_id = auth.uid() OR m.recipient_id IS NULL)
    )
  )
);

-- 4. Revoke EXECUTE from anon on SECURITY DEFINER functions; restrict trigger-only functions
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_teacher_of_class(uuid, uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_prefect_leader(uuid) FROM anon, PUBLIC;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_staff_attendance_single_checkin() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.late_comer_marks_present() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.auto_approve_first_staff_device() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.detect_staff_attendance_anomaly() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_staff_attendance_device() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_staff_attendance_geofence() FROM anon, authenticated, PUBLIC;
