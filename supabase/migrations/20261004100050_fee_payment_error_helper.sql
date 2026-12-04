-- A single place to refuse bad input with a stable, readable error.
--
-- PostgREST surfaces whatever a function raises, verbatim, to whoever called
-- it. A bare `raise exception 'No fee account matches ' || p_account_no`
-- using the default P0002 carries the account number back to a client that may
-- not be allowed to know it, and a check-constraint violation names the table
-- and column it failed on. Both are a small map of the schema handed to a
-- stranger.
--
-- So: validate, then raise one deliberate message with a caller-usable code.
-- The detailed reason goes to the server log instead, where staff read it and
-- the anon role cannot.

create or replace function app.raise_if_not(
  p_condition boolean,
  p_code      text,
  p_detail    text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_condition is true then
    return;
  end if;

  -- Server-side detail only. If logging fails (anon has no USAGE on schema
  -- app, so this raises) the caller's error must still come back.
  begin
    raise warning '% [%] %', p_code, auth.uid(), p_detail;
  exception
    when others then null;
  end;

  raise exception '%: %', p_code, p_detail
    using errcode = 'P0001';
end;
$$;

revoke execute on function app.raise_if_not(boolean, text, text) from public, anon;
grant execute on function app.raise_if_not(boolean, text, text) to authenticated, service_role;

comment on function app.raise_if_not(boolean, text, text) is
  'Raise a sanitised error when a condition fails. Callers pass a stable code '
  'and a safe detail; the server logs the full reason.';