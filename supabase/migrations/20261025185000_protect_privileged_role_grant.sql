-- Only a super_admin may grant or revoke a privileged role.
--
-- This is the step that changes what an admin can do, which is why it ships
-- after 20261025184000 rather than with the tier: it needs a holder already in
-- place. With nobody holding super_admin, this trigger would have refused every
-- attempt to create an admin and left the school with no way to promote anyone
-- at all -- role management dead on arrival.
--
-- Before this, `Admins can do everything with roles` on user_roles let any of
-- the ten admins mint another admin, and set_user_role() did it by email from a
-- single RPC. The tier above admin exists precisely to separate "runs the
-- school" from "decides who runs the school".
--
-- Privileged is admin, clerk, ces and super_admin -- the four roles where the
-- grant is a decision about standing rather than a staffing change. teacher,
-- prefect, parent and user stay with admins, so day-to-day role management does
-- not move and nobody has to change how they work.
--
-- A trigger rather than three rewritten policies, for the same reason the
-- inheritance went into the helpers instead of into forty policies: one place
-- that owns the rule. RLS still decides who may touch the row at all, and this
-- decides what the row is allowed to become, and the two compose -- RLS
-- filtering a row away means the trigger never runs, and RLS allowing the write
-- does not let it past here.
--
-- Checked on the row leaving as well as the row arriving. Promoting a teacher
-- to admin writes a privileged NEW, and demoting an admin to teacher writes a
-- privileged OLD, so an UPDATE that only looked at one side would have let an
-- admin quietly remove colleagues from the admin rank.
--
-- auth.uid() IS NULL steps aside, matching protect_last_privileged_role and
-- protect_privileged_profile_fields. That is what keeps migrations and
-- service_role working -- edge functions such as create-teacher write roles
-- with no JWT. It is also the recovery path: a logged-in caller cannot reach it,
-- so there is no in-app way to promote yourself around this.

CREATE OR REPLACE FUNCTION public.protect_privileged_role_grant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_privileged public.app_role[] :=
    ARRAY['admin', 'clerk', 'ces', 'super_admin']::public.app_role[];
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(new, old);
  END IF;

  -- Branch on TG_OP rather than testing NEW/OLD together: NEW is unassigned on
  -- DELETE and OLD is unassigned on INSERT, and touching the unassigned one is
  -- an error rather than a null.
  IF TG_OP = 'INSERT' THEN
    IF new.role = ANY (v_privileged) THEN
      PERFORM app.raise_if_not(
        public.is_super_admin(auth.uid()),
        'not_super_admin',
        'Only a super_admin may grant ' || new.role::text
      );
    END IF;

  ELSIF TG_OP = 'DELETE' THEN
    IF old.role = ANY (v_privileged) THEN
      PERFORM app.raise_if_not(
        public.is_super_admin(auth.uid()),
        'not_super_admin',
        'Only a super_admin may revoke ' || old.role::text
      );
    END IF;

  ELSE -- UPDATE OF role
    IF new.role = ANY (v_privileged) OR old.role = ANY (v_privileged) THEN
      PERFORM app.raise_if_not(
        public.is_super_admin(auth.uid()),
        'not_super_admin',
        'Only a super_admin may change ' || old.role::text || ' to ' || new.role::text
      );
    END IF;
  END IF;

  RETURN COALESCE(new, old);
END;
$function$;

DROP TRIGGER IF EXISTS protect_privileged_role_grant ON public.user_roles;
CREATE TRIGGER protect_privileged_role_grant
  BEFORE INSERT OR UPDATE OF role OR DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_privileged_role_grant();

-- EXECUTE is needed by whoever writes the row: authenticated and service_role.
-- PUBLIC and anon are named explicitly, because an explicit grant survives the
-- loss of the inherited one -- the exact reason set_user_role was still
-- callable by anon after PUBLIC alone was revoked.
REVOKE EXECUTE ON FUNCTION public.protect_privileged_role_grant() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.protect_privileged_role_grant() FROM anon;
GRANT EXECUTE ON FUNCTION public.protect_privileged_role_grant()
  TO authenticated, service_role;
