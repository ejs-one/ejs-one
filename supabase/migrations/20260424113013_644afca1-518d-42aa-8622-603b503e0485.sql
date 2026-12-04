-- uniform_logs table
CREATE TABLE public.uniform_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID NOT NULL,
  prefect_id UUID NOT NULL,
  incident_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.uniform_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access uniform_logs"
  ON public.uniform_logs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Prefects can insert own uniform_logs"
  ON public.uniform_logs FOR INSERT TO authenticated
  WITH CHECK (prefect_id = auth.uid() AND public.has_role(auth.uid(), 'prefect'::app_role));

CREATE POLICY "Prefects view own uniform_logs"
  ON public.uniform_logs FOR SELECT TO authenticated
  USING (prefect_id = auth.uid());

CREATE POLICY "Prefects update own uniform_logs"
  ON public.uniform_logs FOR UPDATE TO authenticated
  USING (prefect_id = auth.uid());

CREATE POLICY "Prefects delete own uniform_logs"
  ON public.uniform_logs FOR DELETE TO authenticated
  USING (prefect_id = auth.uid());

CREATE TRIGGER update_uniform_logs_updated_at
  BEFORE UPDATE ON public.uniform_logs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- late_comers table
CREATE TABLE public.late_comers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID NOT NULL,
  prefect_id UUID NOT NULL,
  incident_date DATE NOT NULL DEFAULT CURRENT_DATE,
  arrival_time TIME NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.late_comers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access late_comers"
  ON public.late_comers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Prefects can insert own late_comers"
  ON public.late_comers FOR INSERT TO authenticated
  WITH CHECK (prefect_id = auth.uid() AND public.has_role(auth.uid(), 'prefect'::app_role));

CREATE POLICY "Prefects view own late_comers"
  ON public.late_comers FOR SELECT TO authenticated
  USING (prefect_id = auth.uid());

CREATE POLICY "Prefects update own late_comers"
  ON public.late_comers FOR UPDATE TO authenticated
  USING (prefect_id = auth.uid());

CREATE POLICY "Prefects delete own late_comers"
  ON public.late_comers FOR DELETE TO authenticated
  USING (prefect_id = auth.uid());

CREATE TRIGGER update_late_comers_updated_at
  BEFORE UPDATE ON public.late_comers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Allow prefects to view all students & classes so they can pick from list
CREATE POLICY "Prefects view all students"
  ON public.students FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'prefect'::app_role));

CREATE POLICY "Prefects view all classes"
  ON public.classes FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'prefect'::app_role));