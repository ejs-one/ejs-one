-- Bridge three ledger rows the office queue could not resolve, so their
-- families can see -- and claim -- the money they owe.
--
-- WHY THEY WERE STUCK
--
-- These six hold R13,400 but point at no student, so the chain
-- learner_balances -> enrolled_learners -> students breaks at the last join
-- and parent_fee_balances() returns nothing for them. The orphan fallback
-- added in 20261107120000 cannot help: it only fires where
-- enrolled_learner_id IS NULL (line 130), and these rows *have* an enrolled
-- row -- it is enrolled_learners.student_id that is NULL.
--
-- The office queue at /admin/learner-links ranks candidates by name but a
-- person has to confirm them, and trigram scoring finds nothing for half of
-- these. Only three of the six have a plausible counterpart in the register
-- at all:
--
--   NGEMA Sthembele    08  R5,250  -> Ngema , Sthembile   8A   sim 0.68
--   ZULU Yandisa       09  R3,250  -> ZULU , Yandiswa     9C   sim 0.69
--   MKHWANAZI Asanda   08  R2,550  -> Mkwanazi, Asanda Asibonge 8A  sim 0.54
--
-- The first two are the same shape as the matches the fallback already
-- trusts: surname identical, first name one letter out, same grade, and
-- exactly one learner in that grade answers to the name.
--
-- WHY MKHWANAZI ASANDA GOES TO 8A AND NOT 12C
--
-- Two students answer to this name, and the nearer one on string similarity
-- is the wrong one:
--
--   Mkwanazi, Asanda Asibonge   8A   student 12848  phone 0733384407  0.54
--   MKHWANAZI, Asanda N        12C   student 12042  phone 0721987764  0.89
--
-- The 12C row wins on similarity only because its surname is spelled
-- exactly as the ledger spelled it and its first name is shorter. Those are
-- cosmetic. The ledger carries two substantive fields that both say grade 8:
--
--   * current_grade is '08', and 12C is not grade 8.
--   * id_number 1211226207084 opens with YYMMDD = 121122, so the child was
--     born 2012-11-22 and is 14 in November 2026 -- grade 8 age. Grade 12
--     needs a child born around 2008.
--
-- For 12C to be right, both the grade and the ID on the ledger row would
-- have to be wrong at once. For 8A to be right, only the spelling differs.
-- Mkwanazi and Mkhwanazi are the same name with the h dropped, which is the
-- ordinary way it gets written down.
--
-- A wrong bridge here cannot leak money to the wrong family: self-linking
-- needs the phone on file *and* the ID number, and those belong to
-- different people if this call is wrong -- so the wrong family fails at
-- step 4 or step 7 and is sent to the office, exactly as they are today.
-- The upside is asymmetric, which is why this one is bridged rather than
-- parked.
--
-- WHAT THIS DOES NOT DO
--
-- It does not make money appear on a screen by itself: none of the three
-- target students has a linked parent yet. What it buys is that
-- request_parent_link() step 5 -- which requires el.student_id = p_student
-- -- now passes for these three, and all three have an id_number and a
-- parent_phone on file, so those families can confirm themselves with the
-- learner's ID instead of being told to phone the office.
--
-- The other three of the six have no counterpart in the register and are
-- left alone: GUMBI Asiphesona (08, R0), GUMBI Sibonelelo (10, R0) and
-- QWABE Ayamaah (09, R2,350). QWABE Ayamaah holds real money and answers to
-- no student anywhere in the register, so that one is a school-side gap,
-- not a bridging gap.

-- 1. Bridge. Each guard makes a re-run a no-op, and each target was checked
--    to hold no bridge at all beforehand, so none of these creates a
--    duplicate.

UPDATE enrolled_learners
SET student_id = '45cb0c8a-fc50-4e96-b688-74af73f3a6ef'  -- Ngema Sthembile, 8A
WHERE id = 'd80afb3f-1900-41eb-ba20-5e301516f26b'        -- NGEMA Sthembele, 08
  AND student_id IS NULL;

UPDATE enrolled_learners
SET student_id = '7f1b5adf-84e4-486f-89ca-224dda7ab8a5'  -- Zulu Yandiswa, 9C
WHERE id = '56422cd8-68b1-4b88-8ff3-57c3b68e4f05'        -- ZULU Yandisa, 09
  AND student_id IS NULL;

UPDATE enrolled_learners
SET student_id = '7c70bcd3-166d-4f57-adea-ac513a90cfc6'  -- Mkwanazi Asanda Asibonge, 8A
WHERE id = 'add5b978-42ee-48c3-bb80-357abada48ca'        -- MKHWANAZI Asanda, 08
  AND student_id IS NULL;

-- 2. Refuse to finish on a bridge that is one-to-many. enrolled_learners has
--    no UNIQUE on student_id -- which is how the first duplicate in this
--    database got in -- so the check has to be explicit. Same guard the
--    previous migration closed with, re-run here because we are adding
--    bridges rather than repointing existing ones.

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
