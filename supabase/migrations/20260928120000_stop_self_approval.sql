-- Stop self-approval: a signed-in user could PATCH their own profiles row and set
-- account_status = 'approved', walking straight past the admin-approval gate that
-- self-signup depends on.
--
-- Why a trigger and not a column grant: revoking UPDATE(account_status) from
-- `authenticated` would also revoke it from admins, and column privileges have no
-- per-row escape hatch the way RLS does. The register app's User Management page
-- approves accounts as an ordinary authenticated admin, so the grant has to stay.
-- A trigger can tell who is asking, which is exactly the distinction needed here.
--
-- This mirrors the existing protect_role trigger, so the two now behave alike.

create or replace function public.protect_privileged_profile_fields()
returns trigger
language plpgsql
security invoker
set search_path = 'public'
as $function$
begin
  -- Supabase service_role / SQL runs with auth.uid() null; those are trusted paths
  -- (admin approval, the handle_new_user trigger, migrations) and must not be blocked.
  if auth.uid() is null then
    return new;
  end if;

  if not public.has_role(auth.uid(), 'admin'::public.app_role) then
    if new.account_status is distinct from old.account_status then
      raise exception 'Only an administrator can change account_status';
    end if;

    -- login_count and must_change_password are server-side bookkeeping, not
    -- user-editable fields.
    if new.login_count is distinct from old.login_count then
      raise exception 'Only an administrator can change login_count';
    end if;

    if new.must_change_password is distinct from old.must_change_password then
      raise exception 'Only an administrator can change must_change_password';
    end if;

    -- staff_type drives which staff register a prefect appears on. It is assigned
    -- by an administrator, not chosen by the account holder.
    if new.staff_type is distinct from old.staff_type then
      raise exception 'Only an administrator can change staff_type';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists protect_privileged_profile_fields on public.profiles;

create trigger protect_privileged_profile_fields
  before update on public.profiles
  for each row
  execute function public.protect_privileged_profile_fields();

-- Guard the new function against being called directly by clients.
revoke execute on function public.protect_privileged_profile_fields() from public, anon, authenticated;
