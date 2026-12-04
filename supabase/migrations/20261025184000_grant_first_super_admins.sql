-- Name the first two super_admins.
--
-- tech@luzumaneholdings.co.za and lsd@sunnydalesecondary.co.za gain a
-- super_admin row alongside the admin row they already hold. Additive on
-- purpose: nothing is removed, so the whole change reverses by deleting two
-- rows, and if the new tier ever misbehaves both accounts fall straight back to
-- exactly what they are today. Their admin row stays as well even though
-- super_admin inherits it -- has_role and is_admin answer true either way, and
-- keeping it means no account is ever *dependent* on the tier existing.
--
-- Fails loudly rather than quietly if either address is missing. A super_admin
-- tier with no holder is the one state that must not ship: the grant restriction
-- in the companion migration is built on there being at least one, and an empty
-- tier would leave nobody able to grant admin. There is no "skip if absent"
-- branch here for that reason.
--
-- ---- sync_profile_role needed the same fix as app.current_role -------------
-- This is the second independent copy of the role-ranking CASE in this
-- codebase, and until now neither of them knew about super_admin. This one
-- mirrors user_roles into profiles.role, which is the value the UI displays and
-- the protect_role trigger guards.
--
-- Left alone it ranks admin first and puts super_admin in ELSE, so promoting
-- these two would have written profiles.role = 'admin' straight back -- the
-- tier would exist in user_roles and be invisible everywhere that reads the
-- profile. Ranking super_admin first makes the mirror tell the truth, and the
-- six existing values keep their relative order, so no other user's
-- profiles.role moves.
--
-- The ordering is applied before the rows are inserted, so the
-- trg_sync_profile_role trigger that fires on these very INSERTs already runs
-- against the corrected version and writes 'super_admin' rather than 'admin'.

CREATE OR REPLACE FUNCTION public.sync_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid; v_role public.app_role;
BEGIN
  v_uid := coalesce(NEW.user_id, OLD.user_id);
  SELECT ur.role INTO v_role
  FROM public.user_roles ur
  WHERE ur.user_id = v_uid
  ORDER BY CASE ur.role WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1
                        WHEN 'teacher' THEN 2 WHEN 'prefect' THEN 3
                        WHEN 'parent' THEN 4 ELSE 5 END
  LIMIT 1;
  UPDATE public.profiles
  SET role = v_role
  WHERE user_id = v_uid AND role IS DISTINCT FROM v_role;
  RETURN coalesce(NEW, OLD);
END;
$function$;

DO $$
DECLARE
  v_email text;
  v_id    uuid;
BEGIN
  FOREACH v_email IN ARRAY ARRAY[
    'tech@luzumaneholdings.co.za',
    'lsd@sunnydalesecondary.co.za'
  ] LOOP
    SELECT id INTO v_id FROM auth.users WHERE lower(email) = lower(v_email);

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'No auth.users row for %, so super_admin would have no holder', v_email;
    END IF;

    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_id, 'super_admin')
    ON CONFLICT (user_id, role) DO NOTHING;

    RAISE NOTICE 'super_admin granted to %', v_email;
  END LOOP;
END $$;
