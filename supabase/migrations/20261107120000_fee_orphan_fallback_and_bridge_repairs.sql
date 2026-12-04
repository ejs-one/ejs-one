-- Let parents see the fee balances the bridge never reached, and repair the
-- two ledger rows that were attached to the wrong child.
--
-- WHY PARENTS SAW NOTHING
--
-- parent_fee_balances() reached a child only through
-- learner_balances -> enrolled_learners -> students, two INNER JOINs. Grade
-- 12 was never imported into enrolled_learners -- all six grade-12 imports
-- landed with enrolled_learner_id NULL -- so those 76 learners dropped out
-- of the chain entirely, along with ten strays in grades 9/10/11. That is 86
-- people and R348,615 invisible, two of them linked parents who were shown
-- an empty screen while owing R5,250 and R1,550.
--
-- refresh_learner_balances() cannot close this on its own: it links a
-- balance to an enrolled row that already exists, by id_number or account_no,
-- and never creates one. So re-importing grade 12 changes nothing until
-- enrolled_learners has grade-12 rows -- and id_number is NOT NULL with no
-- default, and grade-12 ID numbers exist nowhere in this database.
--
-- WHAT THIS DOES
--
--   1. parent_fee_balances() gains a second path. When a balance has no
--      enrolled row, match it to a child on name + grade, but only when
--      exactly one learner in the whole register answers to that. An
--      ambiguous name is left alone rather than shown wrongly. The two paths
--      are unioned, so every child who reaches the portal today reaches it
--      exactly as before: this only adds rows where there were none.
--
--   2. enrolled 039d0cd5 (XULU Okuhle, grade 08) was bridged to the 10B
--      child. It belongs to the 8C child -- the one a parent has actually
--      linked -- who was therefore shown nothing.
--
--   3. enrolled a935760b (BIYELA Asande, grade 09) was bridged to Asibonge
--      in 12A. It belongs to Asande in 9A. Left alone it would also have
--      made the new fallback choose between two figures for one child.
--
-- WHAT THIS DOES NOT DO
--
-- It does not replace a school import. Eight ledger people still match no
-- student at all (R39,800), and grade 12 still cannot self-link:
-- request_parent_link() needs an enrolled row carrying an id_number, so
-- those parents keep being told to phone the office. The school still owes
-- us a grade-12 re-import that carries ID numbers.

-- 1. Repoint the two ledger rows that are on the wrong child. Both guards
--    make a re-run a no-op, and both targets currently hold no bridge at all,
--    so neither repoint creates a new duplicate.

UPDATE enrolled_learners
SET student_id = '45d3b055-f65c-4bfb-ad98-a461f6cc9739'  -- Okuhle Xulu, 8C
WHERE id = '039d0cd5-e6f1-4d0d-88fe-e42326dfe023'
  AND student_id = '1c531892-c064-48f7-bd9e-24771c443dfa';

UPDATE enrolled_learners
SET student_id = '1455e193-633f-4f78-852d-0dbad1a49156'  -- Asande Biyela, 9A
WHERE id = 'a935760b-1371-4405-88f1-f27869fad224'
  AND student_id = 'cd28db73-6dec-4035-8ab7-04ffae99f550';

-- 2. Refuse to finish on a bridge that is still one-to-many. There is no
--    UNIQUE on enrolled_learners.student_id, which is how the first
--    duplicate got in, so the check has to be explicit.
DO $$
DECLARE v_dups int;
BEGIN
  SELECT count(*) INTO v_dups
  FROM (
    SELECT student_id
    FROM enrolled_learners
    WHERE student_id IS NOT NULL
    GROUP BY student_id
    HAVING count(*) > 1
  ) d;

  IF v_dups <> 0 THEN
    RAISE EXCEPTION
      'enrolled_learners still has % learner(s) bridged to two students',
      v_dups;
  END IF;
END $$;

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
  -- My children, with the grade their class name implies. Grades are text on
  -- both sides and the ledger writes '08' where a class is named '8A', so
  -- both are stripped to bare digits and leading zeros before comparing.
  WITH mine AS (
    SELECT s.id,
           s.first_name,
           s.last_name,
           s.full_name,
           c.name AS class_name,
           nullif(ltrim(regexp_replace(coalesce(c.name, ''), '[^0-9].*$', ''), '0'), '')
             AS grade
    FROM students s
    LEFT JOIN classes c ON c.id = s.class_id
    WHERE s.id IN (SELECT public.linked_student_ids(auth.uid()))
  ),
  reached AS (
      -- The original path, unchanged: balance -> enrolled learner -> student.
      SELECT el.student_id AS sid, lb.*
      FROM learner_balances lb
      JOIN enrolled_learners el ON el.id = lb.enrolled_learner_id
      JOIN mine m ON m.id = el.student_id

    UNION ALL

      -- The path grade 12 never got. Name + grade, and only when exactly one
      -- learner in the whole register answers to that -- an ambiguous name is
      -- not shown rather than shown to the wrong family.
      SELECT m.id, lb.*
      FROM learner_balances lb
      JOIN mine m
        ON lower(btrim(m.first_name)) = lower(btrim(lb.first_name))
       AND lower(btrim(m.last_name))  = lower(btrim(lb.surname))
       AND m.grade = nullif(ltrim(regexp_replace(lb.grade, '[^0-9]', '', 'g'), '0'), '')
      WHERE lb.enrolled_learner_id IS NULL
        AND 1 = (
          SELECT count(*)
          FROM students s2
          JOIN classes c2 ON c2.id = s2.class_id
          WHERE lower(btrim(s2.last_name))  = lower(btrim(lb.surname))
            AND lower(btrim(s2.first_name)) = lower(btrim(lb.first_name))
            AND nullif(ltrim(regexp_replace(coalesce(c2.name, ''), '[^0-9].*$', ''), '0'), '')
              = nullif(ltrim(regexp_replace(lb.grade, '[^0-9]', '', 'g'), '0'), '')
        )
  )
  -- Newest snapshot wins, as before. The two extra sort keys only matter if a
  -- child ever turns up on both paths at once: the bridge is the school's own
  -- record, so it wins a tie, and the row id keeps the answer from being
  -- arbitrary. No child is on both paths today, so nothing changes here.
  SELECT DISTINCT ON (r.sid)
    r.sid,
    m.full_name,
    m.class_name,
    r.total_owing,
    r.total_paid,
    r.balance,
    r.as_of_date
  FROM reached r
  JOIN mine m ON m.id = r.sid
  ORDER BY r.sid,
           r.as_of_date DESC,
           (r.enrolled_learner_id IS NOT NULL) DESC,
           r.id
$$;

GRANT EXECUTE ON FUNCTION public.parent_fee_balances() TO authenticated;
