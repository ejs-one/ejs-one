-- Record the learner name a parent claimed, so a pending request is legible.
--
-- A parent can only read a `students` row for a learner they are already linked
-- to, which is the point of the link. The consequence is that a request they
-- have just made cannot show them a name: the learner is not linked yet, so the
-- row is invisible to them, and the pending list reads "a learner" on every
-- line. The parent has already seen the name — find_learners_by_phone returns
-- it to anyone holding the number on file — so recording it on their own claim
-- discloses nothing new.
--
-- A snapshot rather than a join, which is the correct shape for an audit record:
-- if the learner is renamed later, what was claimed at the time still reads as
-- what was claimed at the time.
--
-- No policy change is needed. A parent already selects their own requests, and
-- the office reads them as admin.

alter table public.parent_link_requests
  add column if not exists learner_name text;

comment on column public.parent_link_requests.learner_name is
  'The learner name as shown to the parent when they made the claim. Their own words, not a guarantee - the office still confirms it.';

-- Backfill the two requests' names from the learners they name, so the column is
-- not left half-populated on any database that had rows before this migration.
-- Nullable afterwards, deliberately: a new claim supplies it, but the database
-- should not insist on it and block a legitimate insert from an older client.
update public.parent_link_requests r
set learner_name = s.full_name
from public.students s
where s.id = r.student_id
  and r.learner_name is null;
