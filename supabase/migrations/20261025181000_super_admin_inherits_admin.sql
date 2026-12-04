-- super_admin inherits admin, and the rule lives in exactly one place.
--
-- Why a new role needs work at all: 'admin' is checked by roughly forty RLS
-- policies, every one of them through has_role(), is_admin() or app.is_admin().
-- Adding an enum value teaches none of them anything -- a super_admin would
-- start out with *less* access than an admin until each check was rewritten,
-- and forty rewrites is forty chances to miss one. So the inheritance is put
-- inside the three helpers instead, and the policies inherit it for free.
--
-- What super_admin inherits, stated narrowly: it satisfies an admin check and
-- nothing else. It does not gain teacher, clerk, parent or prefect powers.
-- clerk is not folded in either -- every guard that wants a clerk also takes an
-- admin in the same OR, so is_admin() already covers it.
--
-- RISK NOTE -- this changes no behaviour yet. There are no super_admin rows in
-- user_roles (70 rows: admin 10, teacher 26, prefect 28, parent 4, clerk 1,
-- ces 1), so every one of these functions returns exactly what it returned
-- before. Verified after applying: production role counts unchanged. The tier
-- only starts acting once someone is promoted to it, which is a separate,
-- deliberate step.
--
-- app.current_role() needed the same treatment, and it is easy to miss. It
-- returns the caller's *primary* role by ranking the rows with a CASE, and its
-- ranks are used by app.is_admin(). Left alone, a super_admin who also holds a
-- teacher row would be reported as a teacher, because 'super_admin' fell into
-- the ELSE branch and lost to teacher. super_admin now ranks first, and the
-- relative order of the six existing values is untouched -- each simply shifts
-- up by one, so no user's primary role changes.

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND ( role = _role
            OR ( role = 'super_admin' AND _role = 'admin' ) )
  )
$function$;

CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN ('admin', 'super_admin')
  )
$function$;

CREATE OR REPLACE FUNCTION app."current_role"()
RETURNS app_role
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select ur.role from public.user_roles ur
  where ur.user_id = auth.uid()
  order by case ur.role
             when 'super_admin' then 0
             when 'admin'       then 1
             when 'teacher'     then 2
             when 'prefect'     then 3
             when 'parent'      then 4
             else 5
           end
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION app.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select coalesce(app.current_role() in ('admin', 'super_admin'), false);
$function$;

-- New predicate for gating things super_admin alone should control -- most
-- importantly, granting or revoking admin itself. Created rather than reusing
-- has_role(uid, 'super_admin') so callers read as intent, and so the pair
-- public.is_super_admin / app.is_super_admin matches the is_admin pair already
-- in the codebase.
CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'super_admin'
  )
$function$;

CREATE OR REPLACE FUNCTION app.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select coalesce(app.current_role() = 'super_admin', false);
$function$;

-- Lock the two new functions down from the start. Postgres grants EXECUTE to
-- PUBLIC on every function it creates, which hands it to anon -- the exact path
-- set_user_role was promoted through. Nothing can depend on these yet, so
-- revoking here is free, and unlike is_clerk there is no existing grant to
-- argue with. Named anon explicitly: an explicit grant survives the loss of the
-- inherited one, which is how set_user_role stayed callable after revoking
-- PUBLIC alone.
REVOKE EXECUTE ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_super_admin(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION app.is_super_admin() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION app.is_super_admin() FROM anon;
GRANT EXECUTE ON FUNCTION app.is_super_admin()
  TO authenticated, service_role;
