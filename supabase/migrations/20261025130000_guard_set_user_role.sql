-- Guard set_user_role: it was an unauthenticated privilege escalation.
--
-- The function was SECURITY DEFINER (so it ran as the owner, straight past
-- RLS) with no caller check of any kind, while EXECUTE was still granted to
-- anon. Its body looks up a user by email, deletes every role that account
-- holds, and inserts whatever role the caller asked for.
--
-- That combination meant a single POST /rpc/set_user_role with the public anon
-- key -- which ships inside every APK and every web bundle -- could promote any
-- account, including the caller's own, to admin. Verified on the live database
-- before this change: called as anon the function reached its user lookup and
-- raised 'No user found with email ...' rather than an authorisation error,
-- and called over HTTP with the real Supabase client it returned P0001 for the
-- same reason. A function that was actually guarded would have refused first.
--
-- Nothing in this repository calls the function -- only the generated
-- src/integrations/supabase/types.ts mentions it -- so restricting it breaks no
-- feature. It is kept rather than dropped in case an external tool depends on
-- it; the guard makes it safe for an admin to use deliberately.
--
-- Two independent defences, because one is a single future edit away from being
-- removed:
--   1. an authorisation check in the body, which covers anon and authenticated;
--   2. EXECUTE revoked from PUBLIC/anon, which covers callers who never reach
--      the body at all.
--
-- auth.uid() IS NULL is tested first on purpose: anon has no uid, and while
-- public.is_admin() is built on EXISTS() and therefore returns false rather
-- than NULL for a null argument, spelling out the anonymous case means the
-- guard does not depend on that detail staying true.

CREATE OR REPLACE FUNCTION public.set_user_role(p_email text, p_role app_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_user_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = lower(p_email);
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No user found with email %', p_email;
  END IF;

  DELETE FROM public.user_roles WHERE user_id = v_user_id;
  INSERT INTO public.user_roles (user_id, role) VALUES (v_user_id, p_role)
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$function$;

-- Postgres grants EXECUTE to PUBLIC on every new function, which is how anon
-- and authenticated (both members of PUBLIC) inherited it in the first place.
-- Revoking from PUBLIC alone is not enough, though: this project also carries an
-- explicit GRANT to anon (the "grant everything in public to anon" pattern), and
-- an explicit grant survives the loss of the inherited one. Verified after the
-- first attempt -- has_function_privilege('anon', ...) was still true -- so anon
-- is named directly.
REVOKE EXECUTE ON FUNCTION public.set_user_role(text, app_role) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.set_user_role(text, app_role) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_user_role(text, app_role)
  TO authenticated, service_role;
