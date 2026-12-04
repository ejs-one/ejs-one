REVOKE ALL ON FUNCTION public.record_login() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_password_changed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_login() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_password_changed() TO authenticated;