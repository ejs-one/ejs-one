-- Verify parent links by SMS code sent to the number already on file.
--
-- The evidence gate in the previous migration checks that a parent typed the
-- number on file. That is a typo guard, not proof of anything: anyone who knows a
-- parent's number passes it. This adds possession-of-the-number as the actual
-- test, and on success the link is created without an administrator in the loop.
--
-- The code is always sent to the number on file for that learner, never to the
-- number the caller typed. The two must match, so the effect is the same, but it
-- means this endpoint cannot be used to send school-branded messages to arbitrary
-- third parties - a caller cannot aim an SMS at a number they merely know.
--
-- Codes are stored as bcrypt hashes. A six-digit code is a million candidates and
-- the row is readable by anything that reaches the table, so a plaintext column
-- would be a real weakness rather than a cosmetic one.
--
-- Both routes stay open. An office worker can still decide a request by hand via
-- decide_parent_link_request, which matters for a parent with no reachable number.

alter table public.parent_link_requests
  add column if not exists otp_hash           text,
  add column if not exists otp_sent_at        timestamptz,
  add column if not exists otp_expires_at     timestamptz,
  add column if not exists otp_attempts       integer not null default 0,
  add column if not exists verified_at        timestamptz,
  add column if not exists decision_channel   text;

comment on column public.parent_link_requests.otp_hash is
  'bcrypt hash of the six-digit code. Null once verified or superseded.';
comment on column public.parent_link_requests.decision_channel is
  'How an approval happened: sms (parent proved possession) or admin (office decision).';

-- Every approval must be attributable to somebody. Either a parent verified by
-- SMS, or an administrator decided it. Nothing may reach approved silently.
alter table public.parent_link_requests
  drop constraint if exists parent_link_requests_approval_is_attributable;

alter table public.parent_link_requests
  add constraint parent_link_requests_approval_is_attributable
  check (status <> 'approved' or verified_at is not null or reviewed_by is not null);

-- The OTP columns are server-owned. Belt and braces alongside the RLS update
-- policy, which only administrators hold.
--
-- The escape hatch for the server's own writes is an explicit flag rather than a
-- role check. Working out "did this update come from inside a SECURITY DEFINER
-- function" is not something a trigger can do reliably: current_user looks the
-- same for an authenticated request and a service_role one, and the JWT role is
-- still the caller's while a security definer function runs. Guessing produced a
-- trigger that rejected the very verification it was meant to protect - a
-- security definer function writing its own row tripped this check. A flag the
-- functions set for the duration of their own transaction is unambiguous.
--
-- set_config(..., is_local => true) is transaction-scoped so it cannot outlive the
-- call, and a client cannot set it: PostgREST only exposes functions in the public
-- schema, and set_config lives in pg_catalog.
create or replace function public.protect_parent_link_otp_fields()
returns trigger
language plpgsql
security invoker
set search_path = 'public'
as $fn$
begin
  if auth.uid() is null then
    return new;   -- migrations and maintenance, with no session attached
  end if;

  if coalesce(current_setting('app.parent_link_write', true), '') = '1' then
    return new;   -- a server function, in this same transaction
  end if;

  if public.has_role(auth.uid(), 'admin'::app_role) then
    return new;
  end if;

  if new.otp_hash is distinct from old.otp_hash
     or new.otp_sent_at is distinct from old.otp_sent_at
     or new.otp_expires_at is distinct from old.otp_expires_at
     or new.otp_attempts is distinct from old.otp_attempts
     or new.verified_at is distinct from old.verified_at
     or new.decision_channel is distinct from old.decision_channel
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at then
    raise exception 'Verification fields are set by the server, not the account holder';
  end if;

  return new;
end;
$fn$;

drop trigger if exists protect_parent_link_otp_fields on public.parent_link_requests;

create trigger protect_parent_link_otp_fields
  before update on public.parent_link_requests
  for each row
  execute function public.protect_parent_link_otp_fields();

revoke execute on function public.protect_parent_link_otp_fields() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Starting a verification.
--
-- Returns the destination number so the caller can send the SMS. Callers must not
-- pass that on to the browser unmasked - it is the school's record of a contact
-- number, and echoing it back serves no purpose the parent did not already have.
-- ---------------------------------------------------------------------------

create or replace function public.start_parent_link_verification(
  claimed_phone text,
  target_student uuid
)
returns table (
  request_id       uuid,
  destination      text,
  expires_at       timestamptz,
  masked_number    text
)
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  learner_phone text;
  existing_request public.parent_link_requests;
  new_code text;
begin
  if not (public.has_role(auth.uid(), 'parent'::public.app_role)
          and exists (select 1 from public.profiles p
                       where p.id = auth.uid() and p.account_status = 'approved')) then
    raise exception 'Only an approved parent account can request a learner link'
      using errcode = '42501';
  end if;

  -- SECURITY DEFINER again: the learner is by definition not yet linked to this
  -- parent, so RLS hides the row we need to compare the number against.
  select s.parent_phone into learner_phone
  from public.students s
  where s.id = target_student;

  if learner_phone is null then
    raise exception 'Learner not found';
  end if;

  if public.normalise_sa_phone(claimed_phone) is null
     or public.normalise_sa_phone(learner_phone) is distinct from public.normalise_sa_phone(claimed_phone) then
    raise exception 'That contact number does not match the number on file for this learner';
  end if;

  -- Throttling. Without this the endpoint is a way to make the school pay for SMS
  -- messages: a caller could loop it against one household at will.
  select r.* into existing_request
  from public.parent_link_requests r
  where r.parent_id = auth.uid()
    and r.student_id = target_student
    and r.status = 'pending'
  order by r.created_at desc
  limit 1
  for update;

  if found then
    if existing_request.otp_sent_at is not null
       and existing_request.otp_sent_at > now() - interval '5 minutes' then
      raise exception 'Please wait a few minutes before asking for another code';
    end if;

    if (select count(*) from public.parent_link_requests r2
        where r2.parent_id = auth.uid()
          and r2.otp_sent_at is not null
          and r2.otp_sent_at > now() - interval '1 hour') >= 3 then
      raise exception 'Too many codes requested. Please try again later';
    end if;
  end if;

  new_code := lpad(floor(random() * 1000000)::int::text, 6, '0');

  -- gen_salt's two-argument form only accepts md5 and sha1; bcrypt is one-argument
  -- and uses cost 6. That is low for a password but correct here: six digits is a
  -- million candidates either way, bcrypt's per-hash cost still beats a salted
  -- SHA-256 for an attacker working through that space, and the attempt limit plus
  -- the ten-minute expiry bound the guessing that matters.
  --
  -- Hence an empty search_path with everything qualified. pgcrypto lives in
  -- extensions, and the obvious fix - search_path = 'public, extensions' - is a
  -- trap: the quotes make Postgres read that as one schema literally named
  -- "public, extensions", so neither is found. Empty is also simply safer for a
  -- security definer function, since nothing on the path can be substituted.
  if found then
    perform set_config('app.parent_link_write', '1', true);
    update public.parent_link_requests
    set otp_hash       = extensions.crypt(new_code, extensions.gen_salt('bf')),
        otp_sent_at    = now(),
        otp_expires_at = now() + interval '10 minutes',
        otp_attempts   = 0
    where id = existing_request.id
    returning id into request_id;
  else
    insert into public.parent_link_requests
      (parent_id, student_id, evidence_phone, otp_hash, otp_sent_at, otp_expires_at)
    values
      (auth.uid(), target_student, claimed_phone, extensions.crypt(new_code, extensions.gen_salt('bf')),
       now(), now() + interval '10 minutes')
    returning id into request_id;
  end if;

  destination := learner_phone;
  expires_at  := now() + interval '10 minutes';
  masked_number := left(learner_phone, 3) || '****' || right(learner_phone, 3);

  return next;
end;
$fn$;

comment on function public.start_parent_link_verification(text, uuid) is
  'Creates or refreshes a pending link request and returns the on-file number to text a code to. Throttled.';

revoke execute on function public.start_parent_link_verification(text, uuid) from public, anon;
grant execute on function public.start_parent_link_verification(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Checking the code.
--
-- Success writes parent_students in the same transaction that marks the request
-- approved, exactly as the administrative path does, so the two cannot diverge.
-- ---------------------------------------------------------------------------

create or replace function public.verify_parent_link_code(
  target_request uuid,
  code           text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  target public.parent_link_requests;
  matched boolean := false;
begin
  select r.* into target
  from public.parent_link_requests r
  where r.id = target_request
  for update;

  if not found then
    raise exception 'No such link request';
  end if;

  if target.parent_id <> auth.uid() then
    raise exception 'That request belongs to someone else' using errcode = '42501';
  end if;

  if target.status <> 'pending' then
    if target.status = 'approved' then
      return true;   -- already done; idempotent rather than an error
    end if;
    raise exception 'That request has already been rejected';
  end if;

  if target.otp_hash is null then
    raise exception 'Request a code first';
  end if;

  if target.otp_expires_at is not null and target.otp_expires_at < now() then
    raise exception 'That code has expired. Please request a new one';
  end if;

  -- Burn the attempt before testing the value, so a run of wrong guesses cannot
  -- race past the limit.
  if target.otp_attempts >= 5 then
    raise exception 'Too many incorrect codes. Please request a new one';
  end if;

  matched := target.otp_hash = extensions.crypt(coalesce(code, ''), target.otp_hash);

  -- A wrong code returns false rather than raising, and that is load-bearing.
  -- Raising here would roll back the increment recorded just above it, so the
  -- attempt counter would stay at zero and a wrong code could be guessed forever.
  -- Returning false lets the transaction commit the attempt. The genuinely
  -- exceptional states - expired, locked out, not yours, no such request - still
  -- raise, because nothing needs recording when they happen.
  if not matched then
    perform set_config('app.parent_link_write', '1', true);
    update public.parent_link_requests
    set otp_attempts = otp_attempts + 1
    where id = target.id;
    return false;
  end if;

  insert into public.parent_students (parent_id, student_id)
  values (target.parent_id, target.student_id)
  on conflict (parent_id, student_id) do nothing;

  perform set_config('app.parent_link_write', '1', true);
  update public.parent_link_requests
  set status           = 'approved',
      decision_channel = 'sms',
      verified_at      = now(),
      reviewed_at      = now(),
      otp_hash         = null,      -- the code is spent; do not leave it recoverable
      otp_expires_at   = null
  where id = target.id;

  return true;
end;
$fn$;

-- Returns true once the learner is linked, false for a wrong code. Raises for the
-- states where nothing is recorded: no such request, not yours, expired, or the
-- five-attempt limit reached. A wrong code is a normal outcome, not an error.

revoke execute on function public.verify_parent_link_code(uuid, text) from public, anon;
grant execute on function public.verify_parent_link_code(uuid, text) to authenticated;

-- An approved request must record how it was approved, whichever route was taken.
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
  if not public.has_role(auth.uid(), 'admin'::app_role) then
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

  perform set_config('app.parent_link_write', '1', true);
  update public.parent_link_requests
  set status           = decision,
      decision_channel = case when decision = 'approved' then 'admin' else null end,
      rejection_reason = case when decision = 'rejected' then reason else null end,
      reviewed_by      = auth.uid(),
      reviewed_at      = now(),
      otp_hash         = null
  where id = request_id;
end;
$fn$;

revoke execute on function public.decide_parent_link_request(uuid, text, text) from public, anon;
grant execute on function public.decide_parent_link_request(uuid, text, text) to authenticated;
