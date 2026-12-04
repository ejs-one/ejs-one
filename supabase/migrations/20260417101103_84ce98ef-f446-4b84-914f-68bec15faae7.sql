
CREATE TABLE public.learner_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID NOT NULL,
  teacher_id UUID NOT NULL,
  class_id UUID NOT NULL,
  category TEXT NOT NULL DEFAULT 'behaviour',
  description TEXT NOT NULL,
  incident_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.learner_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access learner_logs"
  ON public.learner_logs FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers can insert own learner_logs"
  ON public.learner_logs FOR INSERT
  TO authenticated
  WITH CHECK (teacher_id = auth.uid());

CREATE POLICY "Teachers view own learner_logs"
  ON public.learner_logs FOR SELECT
  TO authenticated
  USING (teacher_id = auth.uid());

CREATE POLICY "Teachers update own learner_logs"
  ON public.learner_logs FOR UPDATE
  TO authenticated
  USING (teacher_id = auth.uid());

CREATE POLICY "Teachers delete own learner_logs"
  ON public.learner_logs FOR DELETE
  TO authenticated
  USING (teacher_id = auth.uid());

CREATE TRIGGER update_learner_logs_updated_at
  BEFORE UPDATE ON public.learner_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_learner_logs_teacher ON public.learner_logs(teacher_id);
CREATE INDEX idx_learner_logs_student ON public.learner_logs(student_id);
CREATE INDEX idx_learner_logs_date ON public.learner_logs(incident_date DESC);
