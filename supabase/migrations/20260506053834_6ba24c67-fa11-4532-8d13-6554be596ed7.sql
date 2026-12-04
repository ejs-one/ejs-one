insert into public.student_subjects (student_id, subject_id)
select st.id, cst.subject_id
from public.profiles p
join public.class_subject_teachers cst on cst.teacher_id = p.user_id
join public.classes c on c.id = cst.class_id
join public.students st on st.class_id = c.id
where lower(coalesce(p.email, '')) = 'vg@sunnydalesecondary.co.za'
  and c.name = '10B'
  and not exists (
    select 1
    from public.student_subjects ss
    where ss.student_id = st.id
      and ss.subject_id = cst.subject_id
  );