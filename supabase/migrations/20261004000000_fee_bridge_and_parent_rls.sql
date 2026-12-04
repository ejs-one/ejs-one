-- Bridge students <-> enrolled_learners so parents can see fee balances.
--
-- The register/attendance system runs on `students`; the fee ledger runs on
-- `enrolled_learners`. They had no join key, so a parent linked to a student
-- had no reliable way to find that child's balance. This adds the bridge,
-- populates it with the matches that are unambiguous, and exposes a
-- parent-facing function the portal calls.

-- 1. The bridge column
ALTER TABLE enrolled_learners
  ADD COLUMN IF NOT EXISTS student_id uuid REFERENCES students(id);

CREATE INDEX IF NOT EXISTS enrolled_learners_student_id_idx
  ON enrolled_learners(student_id);

-- 2. Populate with name + grade matches that are 1:1 on both sides.
--    The class name ("8A") gives the grade, which must equal current_grade.
WITH matches AS (
  SELECT el.id AS enrolled_id, s.id AS student_id,
         count(*) OVER (PARTITION BY el.id)  AS per_enrolled,
         count(*) OVER (PARTITION BY s.id)   AS per_student
  FROM enrolled_learners el
  JOIN students s
    ON lower(trim(s.first_name)) = lower(trim(el.first_name))
   AND lower(trim(s.last_name))  = lower(trim(el.surname))
  JOIN classes c ON c.id = s.class_id
  WHERE el.current_grade = substring(c.name from '^[0-9]+')
)
UPDATE enrolled_learners el
SET student_id = m.student_id
FROM matches m
WHERE el.student_id IS NULL
  AND el.id = m.enrolled_id
  AND m.per_enrolled = 1
  AND m.per_student = 1;

-- 3. What a parent sees: their children's latest fee balance, with names.
--    SECURITY DEFINER so it can read across the tables the parent cannot.
CREATE OR REPLACE FUNCTION public.parent_fee_balances()
RETURNS TABLE (
  student_id   uuid,
  full_name    text,
  class_name   text,
  total_owing  numeric,
  total_paid   numeric,
  balance      numeric,
  as_of_date   date
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ON (s.id)
    s.id,
    s.full_name,
    c.name,
    lb.total_owing,
    lb.total_paid,
    lb.balance,
    lb.as_of_date
  FROM learner_balances lb
  JOIN enrolled_learners el ON el.id = lb.enrolled_learner_id
  JOIN students s           ON s.id = el.student_id
  LEFT JOIN classes c       ON c.id = s.class_id
  WHERE el.student_id IN (SELECT public.linked_student_ids(auth.uid()))
  ORDER BY s.id, lb.as_of_date DESC
$$;

GRANT EXECUTE ON FUNCTION public.parent_fee_balances() TO authenticated;

-- 4. Close a pre-existing hole: learner_fees_current ran as its owner and so
--    bypassed row-level security, exposing every balance to the anon key.
--    Admins and clerks keep full access through their own policies.
ALTER VIEW learner_fees_current SET (security_invoker = true);
