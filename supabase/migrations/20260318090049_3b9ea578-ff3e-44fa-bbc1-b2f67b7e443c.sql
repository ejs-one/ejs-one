ALTER TABLE public.sms_logs
ADD COLUMN message text,
ADD COLUMN teacher_id uuid;