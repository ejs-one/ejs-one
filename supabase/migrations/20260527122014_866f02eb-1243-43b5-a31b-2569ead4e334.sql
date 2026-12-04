
CREATE POLICY "Prefects insert own learner_logs"
ON public.learner_logs
FOR INSERT TO authenticated
WITH CHECK (teacher_id = auth.uid() AND has_role(auth.uid(), 'prefect'::app_role));

CREATE POLICY "Prefects view own learner_logs"
ON public.learner_logs
FOR SELECT TO authenticated
USING (teacher_id = auth.uid() AND has_role(auth.uid(), 'prefect'::app_role));

CREATE POLICY "Prefects delete own learner_logs"
ON public.learner_logs
FOR DELETE TO authenticated
USING (teacher_id = auth.uid() AND has_role(auth.uid(), 'prefect'::app_role));
