-- Add lesson context fields for period-register marking.
-- Daily (roll-call) attendance remains the authoritative "present at school" record.
-- Period registers record the lesson and per-lesson exceptions (e.g. left sick/bunking/excused).

ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS lesson_subject text,
  ADD COLUMN IF NOT EXISTS lesson_note text;

COMMENT ON COLUMN public.attendance_records.lesson_subject IS 'Lesson/subject captured for a period register entry (NULL for daily roll-call).';
COMMENT ON COLUMN public.attendance_records.lesson_note IS 'Optional note for a period register entry (e.g. reason/context for exceptions).';
