-- Two-way absence reporting: a parent explains an absence, the office sees it.
--
-- Until now attendance was one-way. The register recorded a child as absent and
-- texted the family, and the family had no way to answer. The only route was a
-- phone call to the office, which means the reason for an absence was usually
-- never recorded at all — the school knew a child was away, but not why.
--
-- This closes that loop:
--
--   absence_reports  a parent's explanation of a specific day, carrying the
--                    reason they gave. A parent creates these for themselves,
--                    for a learner they are already linked to.
--
-- The office reads the queue and acknowledges a report. That is the whole
-- workflow on purpose: the report is information for a human to act on, not a
-- request that mutates attendance. Whether an absence gets excused is a separate
-- decision this table deliberately does not make.
--
-- Trust boundary, stated plainly:
--
--   A report is a claim, not a fact. It records that a parent said something,
--   exactly as the link request records that a parent claimed a relationship.
--   Nothing here verifies the reason is true, and nothing should read it as if
--   it were. What is verified is narrower and more useful: that the reporter is
--   linked to the learner they are reporting about. A parent cannot explain an
--   absence for a child who is not theirs.

create table if not exists public.absence_reports (
  id           uuid primary key default gen_random_uuid(),

  -- references profiles, not auth.users, because parent_students does the same:
  -- a report can only come from an account that actually has a profile row.
  student_id   uuid not null references public.students(id) on delete cascade,
  parent_id    uuid not null references public.profiles(id) on delete cascade,

  -- The day this report is about. Not necessarily today: a parent may be explaining
  -- an absence that has already happened, or flagging one that is coming.
  report_date  date not null,

  -- What the parent said. Kept verbatim so a reviewer sees the actual words.
  reason       text not null,

  status       text not null default 'pending'
               check (status in ('pending', 'noted')),

  reviewed_by  uuid references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.absence_reports is
  'A parent''s explanation of a specific day''s absence. A claim for the office to see, not a fact and not a change to attendance.';

-- One open report per learner per day. A parent explaining the same absence twice
-- creates noise for the office, and the second report carries no information the
-- first did not. A report can be re-submitted once it has been noted.
create unique index if not exists absence_reports_one_open_per_student_date
  on public.absence_reports (student_id, report_date)
  where status = 'pending';

-- The office queue reads pending reports newest-first; the parent reads their own.
create index if not exists absence_reports_pending_idx
  on public.absence_reports (created_at desc)
  where status = 'pending';

create index if not exists absence_reports_parent_idx
  on public.absence_reports (parent_id, created_at desc);

alter table public.absence_reports enable row level security;

-- There is intentionally no INSERT policy. All inserts go through
-- report_absence(), which verifies the caller is linked to the learner. A direct
-- insert is refused by RLS rather than allowed and then trusted.

-- A parent sees their own reports; the office sees the whole queue.
drop policy if exists absence_reports_select_own on public.absence_reports;
create policy absence_reports_select_own
  on public.absence_reports
  for select
  to authenticated
  using (
    parent_id = auth.uid()
    or has_role(auth.uid(), 'admin'::app_role)
  );

-- Only the office may change a report's status. A parent cannot mark their own
-- report as noted — that would make the acknowledgment meaningless.
drop policy if exists absence_reports_update_admin on public.absence_reports;
create policy absence_reports_update_admin
  on public.absence_reports
  for update
  to authenticated
  using (has_role(auth.uid(), 'admin'::app_role))
  with check (has_role(auth.uid(), 'admin'::app_role));

-- Withdraw your own report while it is still open. Once the office has noted it,
-- it stays as the record that they saw it.
drop policy if exists absence_reports_delete_own_pending on public.absence_reports;
create policy absence_reports_delete_own_pending
  on public.absence_reports
  for delete
  to authenticated
  using (parent_id = auth.uid() and status = 'pending');

-- Keep updated_at honest.
drop trigger if exists absence_reports_updated_at on public.absence_reports;
create trigger absence_reports_updated_at
  before update on public.absence_reports
  for each row
  execute function public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- Submitting a report.
--
-- SECURITY DEFINER is required, not incidental. Verifying the link means reading
-- parent_students, and while a parent can read their own links, doing the check
-- inside the function keeps the whole rule in one place that can be read and
-- tested, rather than spread across a policy and a trigger. The function
-- returns no learner data to the caller — only the row it created.
-- ---------------------------------------------------------------------------

create or replace function public.report_absence(
  p_student_id uuid,
  p_report_date date,
  p_reason      text
)
returns public.absence_reports
language plpgsql
security definer
set search_path = 'public'
as $fn$
declare
  v_report public.absence_reports;
begin
  -- Only an approved parent may report. The account-approval gate is what keeps
  -- this from being open to any account: a caller has to be one an administrator
  -- already approved before they can explain an absence at all.
  if not (has_role(auth.uid(), 'parent'::app_role)
          and exists (select 1 from public.profiles p
                       where p.id = auth.uid() and p.account_status = 'approved')) then
    raise exception 'Only an approved parent account can report an absence'
      using errcode = '42501';
  end if;

  -- The reporter must be linked to this learner. This is the whole security
  -- property of the table: a parent can explain an absence for their own child
  -- and nobody else's.
  if not exists (select 1 from public.parent_students ps
                 where ps.parent_id = auth.uid()
                   and ps.student_id = p_student_id) then
    raise exception 'You are not linked to this learner'
      using errcode = '42501';
  end if;

  if p_report_date is null then
    raise exception 'A date is required';
  end if;

  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'A reason is required';
  end if;

  insert into public.absence_reports (student_id, parent_id, report_date, reason)
  values (p_student_id, auth.uid(), p_report_date, p_reason)
  returning * into v_report;

  return v_report;
end;
$fn$;

comment on function public.report_absence(uuid, date, text) is
  'Submits an absence report for a linked learner. Parent-only; verifies the link and the account-approval gate.';

revoke execute on function public.report_absence(uuid, date, text) from public, anon;
grant execute on function public.report_absence(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Acknowledging a report.
--
-- The office's only action: mark a report as noted. This records that a human
-- saw it, which is the entire point of the queue — a report nobody acknowledges
-- is a message into the void. reviewed_by is taken from the session, never from
-- the caller, so the record says who actually looked at it.
-- ---------------------------------------------------------------------------

create or replace function public.review_absence_report(
  p_report_id uuid,
  p_status    text
)
returns void
language plpgsql
security definer
set search_path = 'public'
as $fn$
declare
  target public.absence_reports;
begin
  if not has_role(auth.uid(), 'admin'::app_role) then
    raise exception 'Only an administrator can acknowledge an absence report'
      using errcode = '42501';
  end if;

  if p_status not in ('pending', 'noted') then
    raise exception 'status must be pending or noted';
  end if;

  select * into target
  from public.absence_reports r
  where r.id = p_report_id
  for update;

  if not found then
    raise exception 'No such absence report';
  end if;

  if target.status = 'noted' and p_status = 'noted' then
    raise exception 'That report has already been noted';
  end if;

  update public.absence_reports
  set status      = p_status,
      reviewed_by  = auth.uid(),
      reviewed_at  = now()
  where id = p_report_id;
end;
$fn$;

comment on function public.review_absence_report(uuid, text) is
  'Marks an absence report as noted. Admin-only; records who acknowledged it.';

revoke execute on function public.review_absence_report(uuid, text) from public, anon;
grant execute on function public.review_absence_report(uuid, text) to authenticated;
