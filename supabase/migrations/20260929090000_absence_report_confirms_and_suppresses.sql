-- A parent's absence report now answers back, and it silences the text they
-- would otherwise get.
--
-- Two things happen when a report lands:
--
--   1. The reporter gets an in-app notification: the office has it, and the
--      child must come back to school with a signed note. When the office
--      acknowledges the report, the parent gets a second notification, so the
--      loop closes without anyone having to phone.
--
--   2. The daily absentee SMS for that learner and date is suppressed. The
--      parent has already told the school; texting them "your child was absent"
--      an hour later is precisely the redundant, alarming message this feature
--      exists to prevent.
--
-- Suppression rides on the dedupe the deployed batch already performs rather
-- than on a change to it. send-daily-absence-sms skips any learner who already
-- has an sms_logs row for that date — that check exists to stop double-texting,
-- and "the parent told us first" is a better reason to skip than "we already
-- texted". So report_absence() writes a marker row and the 08:10 batch simply
-- never sees that learner. No edge function is touched, nothing needs
-- deploying, and the rule is visible in one place in this file:
--
--   kind = 'suppressed'  a marker: the parent reported first, no text went out
--   kind = 'sent'        an actual SMS, as logged by whoever sent it
--
-- The marker lives and dies with the report. A parent who deletes their own
-- pending report puts the learner back into that day's batch — unless another
-- report still stands for the same learner and date, in which case the
-- suppression is still earned.
--
-- Known limit, stated plainly: this only works if the report lands before the
-- batch runs (08:10, weekdays). A text already gone out cannot be un-sent; a
-- report filed afterwards is confirmed in-app only.
--
-- Nothing here changes attendance. A report remains a claim: it decides what
-- the school says to the parent, never what the register records.

-- Distinguish a real send from a suppression marker. The default keeps every
-- existing row (all 1,279 of them) what it has always been: a text we sent.
alter table public.sms_logs
  add column if not exists kind text not null default 'sent';

alter table public.sms_logs drop constraint if exists sms_logs_kind_check;
alter table public.sms_logs
  add constraint sms_logs_kind_check check (kind in ('sent', 'suppressed'));

comment on column public.sms_logs.kind is
  'sent = an SMS actually went out. suppressed = no SMS went out because the parent reported this absence first; the row exists only so the daily batch skips this learner.';

-- ---------------------------------------------------------------------------
-- Reporting: notify the parent, and mark the day as already handled.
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
  v_name   text;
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

  select coalesce(nullif(btrim(s.full_name), ''),
                  btrim(s.first_name || ' ' || s.last_name))
    into v_name
  from public.students s
  where s.id = p_student_id;

  -- Suppress the absentee text for this learner and date.
  --
  -- ON CONFLICT DO NOTHING matters: if the 08:10 batch has already gone out
  -- today, the real send owns this (student, date) slot and must not be
  -- overwritten. Either way the day ends up with exactly one sms_logs row, which
  -- is the invariant the batch's own dedupe is built on.
  insert into public.sms_logs (student_id, sent_date, phone, message, kind)
  select s.id,
         p_report_date,
         coalesce(s.parent_phone, ''),
         'Absence reported by parent (report ' || v_report.id || '); no absentee SMS sent for this date.',
         'suppressed'
  from public.students s
  where s.id = p_student_id
  on conflict (student_id, sent_date) do nothing;

  -- The in-app confirmation. This is the message the parent needs at the moment
  -- they hit send: the office has it, and the signed note is required on return.
  insert into public.notifications (user_id, type, title, body, link)
  values (
    auth.uid(),
    'absence_reported',
    'Absence reported',
    coalesce(v_name, 'Your child') || ' is reported absent for '
      || to_char(p_report_date, 'Dy DD Mon')
      || '. When they return to school they must bring a signed note from you.',
    '/report-absence'
  );

  return v_report;
end;
$fn$;

comment on function public.report_absence(uuid, date, text) is
  'Submits an absence report for a linked learner. Parent-only; verifies the link and the account-approval gate, notifies the reporter in-app, and suppresses the daily absentee SMS for that date.';

revoke execute on function public.report_absence(uuid, date, text) from public, anon;
grant execute on function public.report_absence(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Withdrawing a report returns the learner to the batch.
--
-- The parent's own pending report can be deleted (RLS allows it). The marker
-- must follow, or a withdrawn claim would keep silencing a text the school
-- still wants to send. It stays only while some report for that learner and
-- date still stands — a second, still-open report for the same day earned it
-- independently — and a real send is never touched.
-- ---------------------------------------------------------------------------

create or replace function public.clear_absence_sms_suppression()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $fn$
begin
  delete from public.sms_logs sl
  where sl.kind = 'suppressed'
    and sl.student_id = old.student_id
    and sl.sent_date   = old.report_date
    and not exists (
      select 1 from public.absence_reports ar
      where ar.student_id = old.student_id
        and ar.report_date = old.report_date
    );
  return old;
end;
$fn$;

drop trigger if exists absence_reports_cleared_suppression on public.absence_reports;
create trigger absence_reports_cleared_suppression
  after delete on public.absence_reports
  for each row execute function public.clear_absence_sms_suppression();

comment on function public.clear_absence_sms_suppression() is
  'After an absence report is withdrawn, remove the SMS suppression marker for that learner and date — unless another report still stands for the same day.';

-- ---------------------------------------------------------------------------
-- Acknowledging: tell the parent the office saw it.
--
-- The queue exists so a report is never a message into the void, and this is
-- the parent''s half of that promise: they find out without phoning in.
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
  target  public.absence_reports;
  v_name  text;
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
      reviewed_at = now()
  where id = p_report_id;

  -- Only the acknowledgment is announced. Flipping a report back to pending is
  -- an internal office action the parent can already see in their list; the
  -- notification is reserved for the moment the report gets its answer.
  if p_status = 'noted' then
    select coalesce(nullif(btrim(s.full_name), ''),
                    btrim(s.first_name || ' ' || s.last_name))
      into v_name
    from public.students s
    where s.id = target.student_id;

    insert into public.notifications (user_id, type, title, body, link)
    values (
      target.parent_id,
      'absence_report_noted',
      'The office has seen your report',
      coalesce(v_name, 'Your child') || ', ' || to_char(target.report_date, 'Dy DD Mon')
        || ': the office acknowledged your absence report.',
      '/report-absence'
    );
  end if;
end;
$fn$;

comment on function public.review_absence_report(uuid, text) is
  'Marks an absence report as noted. Admin-only; records who acknowledged it and notifies the parent in-app.';

revoke execute on function public.review_absence_report(uuid, text) from public, anon;
grant execute on function public.review_absence_report(uuid, text) to authenticated;

-- A new column PostgREST does not know about yet.
notify pgrst, 'reload schema';
