-- Move the code-issuing function behind the service role, and hand back the code.
--
-- The previous revision generated the six-digit code in the database and stored
-- only its bcrypt hash, then granted the function to any signed-in account. That
-- left nothing able to send the SMS: the code existed only as a hash, and nobody
-- could read it. The edge function that has to text it was left with no way to
-- know the value.
--
-- The fix moves the trust boundary rather than weakening the hashing. The function
-- now returns the plaintext once, to the service role, which is the only caller
-- permitted to execute it - the edge function that sends the SMS.
--
-- It is tempting to solve this the other way round and let the client generate the
-- code, passing it in to be hashed. That is not a simplification, it removes the
-- entire control: a caller could request a code of their own choosing, already know
-- it, and verify it immediately, never receiving an SMS. Taking acting_user as an
-- argument costs the function its use of auth.uid(), since a service-role call has
-- none, so every parent check is repeated explicitly against the supplied id. The
-- verification is only worth anything if the code is born where the caller cannot
-- reach it.

-- ---------------------------------------------------------------------------
-- Starting a verification.
--
-- Only the service role may call this, and it takes the acting parent's id as an
-- argument. That is a deliberate inversion of the usual pattern, and it is forced
-- by where the code is born.
--
-- The code is generated here and stored only as a bcrypt hash, so the plaintext
-- has to travel to something that can send an SMS - the edge function. Returning
-- it to an ordinary signed-in parent would hand the code to whoever asked. So the
-- only caller allowed to see it is the service role, which by definition is
-- already trusted with the entire database.
--
-- The obvious alternative is worse: letting the client generate the code and pass
-- it in to be hashed. Then a caller could request a code of their own choosing,
-- know it already, and verify it immediately - no SMS, no proof of anything, and
-- the entire verification reduced to a self-service form. The code must be born
-- where the client cannot reach.
--
-- Taking acting_user as a parameter means the parent checks cannot lean on
-- auth.uid(), since a service-role call has none. So they are all repeated here
-- explicitly, against the supplied id.
-- ---------------------------------------------------------------------------

create or replace function public.start_parent_link_verification(
  claimed_phone text,
  target_student uuid,
  acting_user    uuid
)
returns table (
  request_id       uuid,
  code             text,
  destination      text,
  masked_number    text,
  expires_at       timestamptz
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
  if acting_user is null then
    raise exception 'No acting user' using errcode = '42501';
  end if;

  if not (public.has_role(acting_user, 'parent'::public.app_role)
          and exists (select 1 from public.profiles p
                       where p.id = acting_user and p.account_status = 'approved')) then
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
  where r.parent_id = acting_user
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
        where r2.parent_id = acting_user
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
      (acting_user, target_student, claimed_phone, extensions.crypt(new_code, extensions.gen_salt('bf')),
       now(), now() + interval '10 minutes')
    returning id into request_id;
  end if;

  -- The code is handed back exactly once, to the service role, for the SMS. The
  -- browser never receives it: this function is not executable by authenticated.
  code         := new_code;
  destination  := learner_phone;
  expires_at   := now() + interval '10 minutes';
  masked_number := left(learner_phone, 3) || '****' || right(learner_phone, 3);

  return next;
end;
$fn$;

comment on function public.start_parent_link_verification(text, uuid, uuid) is
  'Creates or refreshes a pending link request, returning the code and the on-file number to text. Service role only - it returns a verification code.';

revoke execute on function public.start_parent_link_verification(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_parent_link_verification(text, uuid, uuid) to service_role;

-- An earlier revision of this migration defined the two-argument form, which
-- authenticated accounts could call. CREATE OR REPLACE with a different argument
-- list creates a second function rather than replacing the first, so that one
-- survives as a live, separately-callable path with its own copy of the logic.
-- A database that applied the earlier revision - including this one, and any
-- restore taken while it was in place - still has it. Drop it explicitly.
drop function if exists public.start_parent_link_verification(text, uuid);
