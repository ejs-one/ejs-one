CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  admin_exists boolean;
  signup_role text;
  assigned_role public.app_role;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE role = 'admin'::app_role
  ) INTO admin_exists;

  signup_role := NEW.raw_user_meta_data->>'signup_role';

  IF NOT admin_exists THEN
    assigned_role := 'admin'::app_role;
  ELSIF signup_role = 'prefect' THEN
    assigned_role := 'prefect'::app_role;
  ELSE
    assigned_role := 'teacher'::app_role;
  END IF;

  INSERT INTO public.profiles (user_id, email, full_name, account_status)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    CASE WHEN NOT admin_exists THEN 'approved' ELSE 'pending' END
  );

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, assigned_role);

  RETURN NEW;
EXCEPTION WHEN unique_violation THEN
  RETURN NEW;
END;
$function$;