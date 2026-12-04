-- Nobody can remove the last privileged role.
--
-- Before this, nothing stopped an administrator from removing every admin.
-- user_roles carried only `Admins can do everything with roles` (ALL) plus
-- `Admins can insert roles`, so one administrator could delete the other nine
-- and then delete their own -- or have their own row deleted by a colleague --
-- leaving the school with no account able to grant a role, reset anybody, or
-- reach any admin-only policy. Recovering would mean hand-editing user_roles
-- over psql. It is a lockout, and it was reachable by an ordinary mistake as
-- easily as by intent: set_user_role() deletes every role a user holds before
-- inserting the new one, so promoting an admin down to teacher removes their
-- admin row in the same call.
--
-- super_admin is folded into the same check rather than given one of its own.
-- Because super_admin inherits admin (20261025181000), an account holding only
-- super_admin is still an admin-capable account, so counting them as admins is
-- what keeps the guarantee true. Two rules, both evaluated on the row leaving:
--
--   1. an admin-capable row may not be removed if it was the last one;
--   2. a super_admin row may not be removed if it was the last one.
--
-- Rule 2 is what makes the new tier real: an owner cannot quietly downgrade
-- themselves out of existence either. There is no path out once a school is
-- down to its final super_admin except SQL -- deliberately, because that is the
-- state this function exists to make unreachable. Hand-editing user_roles as
-- postgres still works: auth.uid() is null there, and the guard steps aside,
-- which is the escape hatch and the same convention protect_privileged_profile_fields
-- already uses for migrations and service_role.
--
-- SECURITY DEFINER is required, not a style choice. The count has to see every
-- row in user_roles, but a caller only sees the rows its own RLS policies
-- allow: a teacher's SELECT policy is `Users can view own role`, so a teacher
-- counting admin rows over their own view would count zero and conclude the
-- school has no admins left. Running as the owner makes the count true.

CREATE OR REPLACE FUNCTION public.protect_last_privileged_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_removed_admin boolean;
  v_removed_super boolean;
  v_admins_left   integer;
  v_supers_left   integer;
BEGIN
  -- Migrations and service_role run without a JWT. Stepping aside for them
  -- keeps every emergency path open while still binding real users, which is
  -- exactly how protect_privileged_profile_fields behaves.
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(new, old);
  END IF;

  -- What this row loses by the change about to happen.
  v_removed_admin := old.role IN ('admin', 'super_admin')
                     AND (TG_OP = 'DELETE'
                          OR new.role NOT IN ('admin', 'super_admin'));
  v_removed_super := old.role = 'super_admin'
                     AND (TG_OP = 'DELETE' OR new.role <> 'super_admin');

  IF NOT (v_removed_admin OR v_removed_super) THEN
    RETURN COALESCE(new, old);
  END IF;

  -- Count every row except the one being changed or replaced, then put back
  -- what the UPDATE will write. Excluding by the full key is what makes an
  -- UPDATE that keeps the same role (a no-op) come out even.
  SELECT
    count(*) FILTER (WHERE role IN ('admin', 'super_admin')),
    count(*) FILTER (WHERE role = 'super_admin')
  INTO v_admins_left, v_supers_left
  FROM public.user_roles
  WHERE NOT (user_id = old.user_id AND role = old.role);

  IF TG_OP = 'UPDATE' THEN
    IF new.role IN ('admin', 'super_admin') THEN
      v_admins_left := v_admins_left + 1;
    END IF;
    IF new.role = 'super_admin' THEN
      v_supers_left := v_supers_left + 1;
    END IF;
  END IF;

  -- app.raise_if_not is the house guard: stable code, and the attempt is
  -- logged with the caller's uid where only staff can read it.
  IF v_removed_admin THEN
    PERFORM app.raise_if_not(
      v_admins_left > 0,
      'last_admin',
      'Cannot remove the final admin-capable role: no account would be left able to grant roles'
    );
  END IF;

  IF v_removed_super THEN
    PERFORM app.raise_if_not(
      v_supers_left > 0,
      'last_super_admin',
      'Cannot remove the final super_admin: only SQL could restore it'
    );
  END IF;

  RETURN COALESCE(new, old);
END;
$function$;

DROP TRIGGER IF EXISTS protect_last_privileged_role ON public.user_roles;
CREATE TRIGGER protect_last_privileged_role
  BEFORE DELETE OR UPDATE OF role ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_last_privileged_role();

-- EXECUTE is needed by whoever performs the DELETE or UPDATE that fires it --
-- authenticated and service_role. PUBLIC is revoked so the function is not
-- callable directly by anon, and anon is named explicitly for the reason
-- set_user_role taught: an explicit grant outlives the inherited one.
REVOKE EXECUTE ON FUNCTION public.protect_last_privileged_role() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.protect_last_privileged_role() FROM anon;
GRANT EXECUTE ON FUNCTION public.protect_last_privileged_role()
  TO authenticated, service_role;
