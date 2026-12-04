ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS login_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.record_login()
RETURNS TABLE(login_count integer, must_change_password boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  cnt integer;
BEGIN
  IF uid IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.profiles p
     SET login_count = p.login_count + 1
   WHERE p.user_id = uid
  RETURNING p.login_count INTO cnt;

  IF cnt IS NULL THEN
    RETURN;
  END IF;

  IF cnt >= 2 AND public.has_role(uid, 'prefect'::app_role) THEN
    UPDATE public.profiles p
       SET must_change_password = true
     WHERE p.user_id = uid;
  END IF;

  RETURN QUERY
    SELECT p.login_count, p.must_change_password
      FROM public.profiles p
     WHERE p.user_id = uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_login() TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_password_changed()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  UPDATE public.profiles
     SET must_change_password = false,
         login_count = 0
   WHERE user_id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.mark_password_changed() TO authenticated;