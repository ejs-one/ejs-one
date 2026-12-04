DELETE FROM public.late_comers a
USING public.late_comers b
WHERE a.student_id = b.student_id
  AND a.incident_date = b.incident_date
  AND a.created_at > b.created_at;

DELETE FROM public.late_comers a
USING public.late_comers b
WHERE a.student_id = b.student_id
  AND a.incident_date = b.incident_date
  AND a.created_at = b.created_at
  AND a.id > b.id;

CREATE UNIQUE INDEX IF NOT EXISTS late_comers_student_date_unique
  ON public.late_comers(student_id, incident_date);