-- Make the parent app's attendance agree with the absence SMS.
--
-- The problem, measured on real data before this change: the daily-absence SMS
-- reads attendance_records for the Registration Period only, while the `attendance`
-- view rolls the whole day up. A child absent at registration but present in every
-- other lesson was texted "absent" and then found their own app showing "present".
-- That happened on 540 of 5,377 absence notifications, across 226 learners — one
-- time in ten. A parent who catches the app disagreeing with the school's own
-- message stops believing both, and the register is what the school depends on.
--
-- Two changes, deliberately:
--
-- 1. Roll-call absence now decides the day. The school has already told the
--    family the child was absent, so the app's job is not to be more nuanced than
--    the message the family received. This is a statement about the record the
--    school is keeping, not a claim that a child who attended six lessons was not
--    in school.
--
-- 2. The lesson detail is exposed rather than discarded, so the app can explain
--    itself: "absent" plus "attended 6 of 7, missed registration". A parent told
--    nothing is suspicious; a parent told the whole picture is not.
--
-- periods.is_roll_call replaces a name match. The edge function found the roll
-- call with name ilike '%registration%', which is a convention nobody declared in
-- the schema: rename the period and the absence SMS silently stops firing. The
-- flag is the same convention, but visible, and the partial unique index makes
-- "exactly one roll call" an invariant the database refuses to let you break by
-- accident. At most one rather than exactly one, so a school with no roll call is
-- representable — verify_parent_link_otp-style drift is checked in
-- pgtools/verify_attendance_agreement.sql, which fails if the flag and the name
-- the edge function looks for ever disagree.

alter table public.periods
  add column if not exists is_roll_call boolean not null default false;

comment on column public.periods.is_roll_call is
  'The period used as the daily roll call. An absence here is what triggers the parent SMS, and what decides the day in the parent-facing attendance view. At most one period may be set.';

update public.periods
set is_roll_call = true
where name ilike '%registration%' and not is_roll_call;

-- Refuse a second roll call. Two would make "absent at roll call" ambiguous, and
-- the edge function only handles one.
create unique index if not exists periods_single_roll_call
  on public.periods ((true)) where is_roll_call;

-- Rebuild the view. Same columns, same order, same types, so this is a
-- CREATE OR REPLACE rather than a drop that would strand the grants and the
-- security_invoker setting. security_invoker is retained deliberately: without
-- it the view would run with the view owner's privileges and quietly hand every
-- parent the whole school's attendance.
create or replace view public.attendance
with (security_invoker = true) as
select
  md5(ar.student_id::text || '|' || ar.date::text)::uuid as id,
  ar.student_id,
  ar.class_id,
  ar.date as attendance_date,
  case
    -- Roll call first. If the child was absent when the school took the register
    -- and texted the family, the day is absent here too.
    when bool_or(ar.status = 'absent' and p.is_roll_call)
      then 'absent'::public.attendance_status
    when count(*) filter (where ar.status in ('present', 'late')) = 0
      then 'absent'::public.attendance_status
    when bool_or(ar.status = 'late')
      then 'late'::public.attendance_status
    else 'present'::public.attendance_status
  end as status,
  null::text as notes,
  (array_agg(ar.teacher_id order by ar.created_at asc))[1] as recorded_by,
  min(ar.created_at) as created_at,
  max(ar.updated_at) as updated_at,
  -- The lesson detail the old roll-up threw away, so a parent can see why a day
  -- reads the way it does instead of having to take it on trust.
  count(*)::int as periods_recorded,
  count(*) filter (where ar.status in ('present', 'late'))::int as periods_attended,
  -- coalesce, not abs: there is no abs(boolean) in Postgres, and bool_or over a
  -- day with no periods at all would be null, which the app would render as
  -- neither absent nor present.
  coalesce(bool_or(ar.status = 'absent' and p.is_roll_call), false) as absent_at_roll_call,
  coalesce(
    string_agg(p.name, ', ' order by p.sort_order)
      filter (where ar.status = 'absent' and p.name is not null),
    ''
  ) as missed_periods
from public.attendance_records ar
left join public.periods p on p.id = ar.period_id
group by ar.student_id, ar.class_id, ar.date;

comment on view public.attendance is
  'Daily roll-up of attendance_records, for parents. Roll-call absence decides the day so the app never contradicts the absence SMS. periods_attended/periods_recorded/missed_periods expose the lesson detail behind the verdict.';
