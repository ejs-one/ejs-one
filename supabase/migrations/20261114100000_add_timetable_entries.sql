-- Teacher timetables: every lesson slot in the school week — which class and
-- subject a teacher is teaching in a given period. The period register reads
-- this to auto-select period + class + subject for the current time, so a
-- teacher lands on the right register without picking anything.
--
-- weekday: 1 = Monday ... 7 = Sunday (the school week is 1-5).

CREATE TABLE IF NOT EXISTS public.timetable_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL,
  period_id UUID NOT NULL REFERENCES public.periods(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A teacher teaches one lesson at a time, and a class sits in one lesson at
  -- a time: both sides of a slot are unique so the auto-selection is always
  -- unambiguous and no two registers can claim the same class+period.
  UNIQUE (teacher_id, period_id, weekday),
  UNIQUE (class_id, period_id, weekday)
);

CREATE INDEX IF NOT EXISTS timetable_entries_lookup_idx
  ON public.timetable_entries (teacher_id, weekday, period_id);

ALTER TABLE public.timetable_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage timetable entries" ON public.timetable_entries
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Teachers view own timetable entries" ON public.timetable_entries
  FOR SELECT TO authenticated
  USING (teacher_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.timetable_entries TO authenticated;
