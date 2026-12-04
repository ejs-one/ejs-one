-- Add parent_phone column to students table
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS parent_phone TEXT;

-- Add sms_sent_log table to track SMS per learner per day (prevent duplicates)
CREATE TABLE IF NOT EXISTS public.sms_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID NOT NULL,
  sent_date DATE NOT NULL DEFAULT CURRENT_DATE,
  phone TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Unique constraint: one SMS per student per day
ALTER TABLE public.sms_logs ADD CONSTRAINT sms_logs_student_date_unique UNIQUE (student_id, sent_date);

-- Enable RLS on sms_logs
ALTER TABLE public.sms_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access sms_logs"
ON public.sms_logs FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers insert sms_logs"
ON public.sms_logs FOR INSERT
WITH CHECK (true);

CREATE POLICY "Teachers view sms_logs"
ON public.sms_logs FOR SELECT
USING (true);