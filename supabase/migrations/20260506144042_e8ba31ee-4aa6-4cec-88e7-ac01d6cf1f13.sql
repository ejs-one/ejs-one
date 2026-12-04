
CREATE POLICY "Teachers insert extra class attendance"
ON public.attendance_records FOR INSERT TO authenticated
WITH CHECK (
  teacher_id = auth.uid()
  AND has_role(auth.uid(), 'teacher'::app_role)
  AND EXISTS (SELECT 1 FROM public.periods p WHERE p.id = period_id AND p.name = 'Extra Class')
);

CREATE POLICY "Teachers update extra class attendance"
ON public.attendance_records FOR UPDATE TO authenticated
USING (
  teacher_id = auth.uid()
  AND EXISTS (SELECT 1 FROM public.periods p WHERE p.id = period_id AND p.name = 'Extra Class')
)
WITH CHECK (
  teacher_id = auth.uid()
  AND EXISTS (SELECT 1 FROM public.periods p WHERE p.id = period_id AND p.name = 'Extra Class')
);

CREATE POLICY "Teachers view own extra class attendance"
ON public.attendance_records FOR SELECT TO authenticated
USING (
  teacher_id = auth.uid()
  AND EXISTS (SELECT 1 FROM public.periods p WHERE p.id = period_id AND p.name = 'Extra Class')
);
