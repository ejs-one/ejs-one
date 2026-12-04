CREATE OR REPLACE FUNCTION public.is_teacher_of_class(_user_id uuid, _class_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_teachers
    WHERE user_id = _user_id AND class_id = _class_id
  )
  OR EXISTS (
    SELECT 1 FROM public.class_subject_teachers
    WHERE teacher_id = _user_id AND class_id = _class_id
  )
$$;