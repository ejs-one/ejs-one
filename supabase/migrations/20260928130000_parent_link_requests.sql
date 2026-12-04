-- Parent <-> learner linking: a request-and-approval workflow.
--
-- Until now linking existed only as a raw admin form in the One app that inserted
-- a parent_students row directly. That is fine for two rows and hopeless for a
-- school with 521 learners, and it leaves no record of why a parent was given
-- access to a child.
--
-- The split:
--   parent_link_requests  a claim, made by a parent, carrying the evidence they
--                         supplied. A parent can create these for themselves.
--   parent_students       the authority. Still admin-only to write, unchanged.
--
-- So a parent's route to their child's attendance is a request an admin can see,
-- approve or reject - not a silent grant. Which evidence is required is a policy
-- decision; this migration provides the machinery every version of that decision
-- needs, and deliberately does not encode a choice.

create table if not exists public.parent_link_requests (
  id             uuid primary key default gen_random_uuid(),

  -- references profiles, not auth.users, because parent_students does the same:
  -- a link can only exist for an account that actually has a profile row.
  parent_id      uuid not null references public.profiles(id) on delete cascade,
  student_id     uuid not null references public.students(id) on delete cascade,

  -- The proof the parent offered. Kept verbatim so an approver can see what was
  -- actually claimed, not just a boolean saying someone approved it.
  evidence_phone         text,
  evidence_student_number text,

  status          text not null default 'pending'
                  check (status in ('pending', 'approved', 'rejected')),

  -- Why a request was refused. Approvers get the detail, so this is not optional
  -- in practice; the check just stops it being empty rather than meaning anything.
  rejection_reason text,

  reviewed_by     uuid references public.profiles(id) on delete set null,
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now()
);

comment on table public.parent_link_requests is
  'Parent claims of a learner relationship, pending an administrator decision. parent_students remains the authority.';

-- A parent may have several learners, and several parents may share a learner
-- (both parents, a grandparent), so this is deliberately not unique on either
-- column alone. What must not happen is the same pair queueing twice: one open
-- request at a time, re-approvable after a rejection.
create unique index if not exists parent_link_requests_one_open_per_pair
  on public.parent_link_requests (parent_id, student_id)
  where status = 'pending';

-- The admin queue reads pending requests newest-first; the parent reads their own.
create index if not exists parent_link_requests_pending_idx
  on public.parent_link_requests (created_at desc)
  where status = 'pending';

create index if not exists parent_link_requests_parent_idx
  on public.parent_link_requests (parent_id, created_at desc);

alter table public.parent_link_requests enable row level security;

-- A parent may only ask on their own behalf. Without the evidence check below,
-- this would let any account claim any learner; the trigger is the real gate.
drop policy if exists parent_link_requests_insert_self on public.parent_link_requests;
create policy parent_link_requests_insert_self
  on public.parent_link_requests
  for insert
  to authenticated
  with check (
    parent_id = auth.uid()
    and has_role(auth.uid(), 'parent'::app_role)
    and status = 'pending'
  );

-- Parents see their own requests; admins see the whole queue.
drop policy if exists parent_link_requests_select_own on public.parent_link_requests;
create policy parent_link_requests_select_own
  on public.parent_link_requests
  for select
  to authenticated
  using (
    parent_id = auth.uid()
    or has_role(auth.uid(), 'admin'::app_role)
  );

-- Only an admin may change a request's fate. A parent cannot approve, and
-- cannot rewrite the evidence on a request already queued.
drop policy if exists parent_link_requests_update_admin on public.parent_link_requests;
create policy parent_link_requests_update_admin
  on public.parent_link_requests
  for update
  to authenticated
  using (has_role(auth.uid(), 'admin'::app_role))
  with check (has_role(auth.uid(), 'admin'::app_role));

-- Withdraw your own request while it is still open.
drop policy if exists parent_link_requests_delete_own_pending on public.parent_link_requests;
create policy parent_link_requests_delete_own_pending
  on public.parent_link_requests
  for delete
  to authenticated
  using (parent_id = auth.uid() and status = 'pending');

-- ---------------------------------------------------------------------------
-- Phone normalisation
--
-- 520 of 521 learners carry a parent phone, and all of them are stored the same
-- way: 0XXXXXXXXX. A parent typing "+27 73 138 9280" or "27731389280" means the
-- same household, so compare the national significant number: digits only, then
-- drop a 27 country code or a leading 0, leaving 9 digits.
--
-- plpgsql rather than a one-expression sql function so the digit-stripping is
-- written once instead of four times, and so the 27 and 0 branches cannot drift
-- apart - which is exactly how the first version of this dropped the 27 prefix and
-- silently failed to match international numbers.
-- ---------------------------------------------------------------------------

create or replace function public.normalise_sa_phone(raw text)
returns text
language plpgsql
immutable
as $fn$
declare
  digits text := regexp_replace(coalesce(raw, ''), '\D', '', 'g');
begin
  if digits = '' then
    return null;
  end if;

  if digits ~ '^27\d{9}$' then
    return substr(digits, 3);   -- 27ccnnnnnnn -> ccnnnnnnn
  end if;

  if digits ~ '^0\d{9}$' then
    return substr(digits, 2);   -- 0ccnnnnnnn  -> ccnnnnnnn
  end if;

  return digits;
end;
$fn$;

comment on function public.normalise_sa_phone(text) is
  'Reduces a South African phone number to its 9-digit national form, or null if empty.';

-- ---------------------------------------------------------------------------
-- Find the learners a phone number belongs to.
--
-- Restricted to an approved parent, because this returns children's names against
-- a phone number the caller supplies. That is a real, if small, disclosure: a
-- parent account could probe numbers and learn which learners are on file. The
-- account-approval gate is what keeps that from being open to anyone - a caller
-- has to be an account an administrator already approved before they can ask.
-- Requiring a matching student number as well would close the probing entirely,
-- at the cost of a parent having to know their child's student number.
-- ---------------------------------------------------------------------------

create or replace function public.find_learners_by_phone(phone text)
returns table (
  student_id       uuid,
  full_name        text,
  student_number   text,
  class_name       text
)
language plpgsql
stable
security definer
set search_path = 'public'
as $fn$
begin
  if not (has_role(auth.uid(), 'parent'::app_role)
          and exists (select 1 from public.profiles p
                       where p.id = auth.uid() and p.account_status = 'approved')) then
    raise exception 'Only an approved parent account can look up learners by phone'
      using errcode = '42501';
  end if;

  return query
  select s.id, s.full_name, s.student_number, c.name
  from public.students s
  left join public.classes c on c.id = s.class_id
  where public.normalise_sa_phone(s.parent_phone) = public.normalise_sa_phone(phone)
  order by s.last_name, s.first_name;
end;
$fn$;

comment on function public.find_learners_by_phone(text) is
  'Learners whose parent_phone matches, for an approved parent account. Siblings share a number and all are returned.';

revoke execute on function public.find_learners_by_phone(text) from public, anon;
grant execute on function public.find_learners_by_phone(text) to authenticated;

-- ---------------------------------------------------------------------------
-- The evidence gate.
--
-- A parent may queue a request only for a learner whose parent_phone actually
-- matches the phone they supplied. This is what stops an approved parent from
-- claiming any of the 521 learners by guessing ids - and it means the evidence
-- column is checked rather than decorative. Admins bypass it, since an admin
-- linking a parent is the authority path, not a claim.
--
-- What "matching" proves about the relationship is the open policy question
-- (Phase 2 item 8). A shared family number is weak evidence, which is precisely
-- why this creates a request for a human rather than a link.
--
-- SECURITY DEFINER is required, not incidental. Under the invoker's own rights the
-- students table hides any learner this parent is not yet linked to - which is the
-- whole point of the request - so the check would find no row and reject every
-- legitimate request as "learner not found". The function reads one learner's
-- phone number to decide yes or no and returns no data to the caller, so the
-- elevated read is contained.
-- ---------------------------------------------------------------------------

create or replace function public.check_parent_link_evidence()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $fn$
declare
  learner_phone text;
begin
  -- Trusted paths: administrators, service_role and migrations (auth.uid() is null).
  if auth.uid() is null then
    return new;
  end if;

  if has_role(auth.uid(), 'admin'::app_role) then
    return new;
  end if;

  select s.parent_phone into learner_phone
  from public.students s
  where s.id = new.student_id;

  if learner_phone is null then
    raise exception 'Learner not found';
  end if;

  if public.normalise_sa_phone(new.evidence_phone) is null then
    raise exception 'A contact number is required to request a learner link';
  end if;

  if public.normalise_sa_phone(learner_phone) is distinct from public.normalise_sa_phone(new.evidence_phone) then
    raise exception 'That contact number does not match the number on file for this learner';
  end if;

  return new;
end;
$fn$;

drop trigger if exists check_parent_link_evidence on public.parent_link_requests;

create trigger check_parent_link_evidence
  before insert on public.parent_link_requests
  for each row
  execute function public.check_parent_link_evidence();

revoke execute on function public.check_parent_link_evidence() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Keeping the two tables consistent.
--
-- Approving a request writes the authoritative link, in the same transaction, so
-- a request can never read "approved" without the link existing. Rejecting
-- records who decided and when.
-- ---------------------------------------------------------------------------

create or replace function public.decide_parent_link_request(
  request_id uuid,
  decision   text,
  reason     text default null
)
returns void
language plpgsql
security definer
set search_path = 'public'
as $fn$
declare
  target public.parent_link_requests;
begin
  if not has_role(auth.uid(), 'admin'::app_role) then
    raise exception 'Only an administrator can decide a learner link request'
      using errcode = '42501';
  end if;

  if decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected';
  end if;

  select * into target
  from public.parent_link_requests r
  where r.id = request_id
  for update;

  if not found then
    raise exception 'No such link request';
  end if;

  if target.status <> 'pending' then
    raise exception 'That request has already been %', target.status;
  end if;

  if decision = 'rejected' and nullif(btrim(coalesce(reason, '')), '') is null then
    raise exception 'A reason is required when rejecting a request';
  end if;

  if decision = 'approved' then
    insert into public.parent_students (parent_id, student_id)
    values (target.parent_id, target.student_id)
    on conflict (parent_id, student_id) do nothing;
  end if;

  update public.parent_link_requests
  set status         = decision,
      rejection_reason = case when decision = 'rejected' then reason else null end,
      reviewed_by     = auth.uid(),
      reviewed_at     = now()
  where id = request_id;
end;
$fn$;

comment on function public.decide_parent_link_request(uuid, text, text) is
  'Approves (writing parent_students in the same transaction) or rejects a pending request.';

revoke execute on function public.decide_parent_link_request(uuid, text, text) from public, anon;
grant execute on function public.decide_parent_link_request(uuid, text, text) to authenticated;
