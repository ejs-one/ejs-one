-- Demo data for local development.
-- All demo accounts share the password: Password123!
--   admin@school.test   (admin)
--   teacher@school.test (teacher, owns Grade 4A)
--   parent@school.test  (parent of two students in Grade 4A)

-- ---------------------------------------------------------------------------
-- Auth users
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  -- Token columns must be '' not NULL: GoTrue's user lookup cannot scan NULL
  -- into string (supabase docs: 'Scan error on column confirmation_token').
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  u.email,
  extensions.crypt('Password123!', extensions.gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"]}'::jsonb,
  jsonb_build_object('full_name', u.full_name),
  now(),
  now(),
  '', '', '', ''
from (values
  ('admin@school.test',   'Sibusiso Dlamini'),
  ('teacher@school.test', 'Thandi Nkosi'),
  ('parent@school.test',  'Nokuthula Moyo')
) as u(email, full_name);

insert into auth.identities (
  id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
)
select gen_random_uuid(), u.id, u.email, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       now(), now(), now()
from auth.users u
where u.email in ('admin@school.test', 'teacher@school.test', 'parent@school.test');

-- ---------------------------------------------------------------------------
-- Profiles: the on_auth_user_created trigger already created them as
-- 'parent'; promote the demo staff accounts and set their phone numbers.
-- Running as postgres (auth.uid() IS NULL), the protect_role guard allows it.
-- ---------------------------------------------------------------------------
update public.profiles p
set role = case u.email
             when 'admin@school.test' then 'admin'::public.app_role
             when 'teacher@school.test' then 'teacher'::public.app_role
             else 'parent'::public.app_role
           end,
    phone = case u.email
              when 'admin@school.test' then '+268 7600 0001'
              when 'teacher@school.test' then '+268 7600 0002'
              else '+268 7600 0003'
            end
from auth.users u
where u.id = p.id
  and u.email in ('admin@school.test', 'teacher@school.test', 'parent@school.test');

-- ---------------------------------------------------------------------------
-- Classes and students
-- ---------------------------------------------------------------------------
insert into public.classes (id, name, grade_level, teacher_id)
select gen_random_uuid(), 'Grade 4A', '4',
       (select id from public.profiles where email = 'teacher@school.test');

insert into public.classes (id, name, grade_level, teacher_id)
select gen_random_uuid(), 'Grade 5B', '5', null;

insert into public.students (full_name, date_of_birth, class_id)
select 'Lwazi Moyo', date '2016-03-14', id from public.classes where name = 'Grade 4A';

insert into public.students (full_name, date_of_birth, class_id)
select 'Sanele Moyo', date '2018-07-02', id from public.classes where name = 'Grade 4A';

insert into public.students (full_name, date_of_birth, class_id)
select 'Zanele Dlamini', date '2015-11-23', id from public.classes where name = 'Grade 5B';

insert into public.parent_students (parent_id, student_id)
select p.id, s.id
from public.profiles p
cross join lateral (
  select id from public.students where full_name in ('Lwazi Moyo', 'Sanele Moyo')
) s
where p.email = 'parent@school.test';

-- ---------------------------------------------------------------------------
-- Sample content
-- ---------------------------------------------------------------------------
insert into public.announcements (author_id, class_id, title, body)
select p.id, null, 'Welcome to the new term',
       'School reopens on Monday. Learners should arrive by 07:30 with their textbooks.'
from public.profiles p where p.email = 'admin@school.test';

insert into public.announcements (author_id, class_id, title, body)
select p.id, c.id, 'Maths olympiad practice',
       'Extra maths practice every Wednesday after school in Room 12. All Grade 4A learners welcome.'
from public.profiles p
join public.classes c on c.name = 'Grade 4A'
where p.email = 'teacher@school.test';

insert into public.assignments (class_id, teacher_id, title, description, due_date)
select c.id, p.id, 'Fractions worksheet',
       'Complete questions 1-15 on page 42. Show all working.',
       (current_date + interval '5 days')::date
from public.classes c
join public.profiles p on p.email = 'teacher@school.test'
where c.name = 'Grade 4A';

insert into public.events (title, description, location, starts_at, ends_at, class_id, created_by)
select 'Sports day', 'Annual sports day on the school field. Parents welcome.',
       'School field',
       now() + interval '10 days', now() + interval '10 days' + interval '5 hours',
       null, p.id
from public.profiles p where p.email = 'admin@school.test';

insert into public.events (title, description, location, starts_at, ends_at, class_id, created_by)
select 'Grade 4A class visit', 'Open classroom session for Grade 4A parents.',
       'Room 7',
       now() + interval '4 days', now() + interval '4 days' + interval '2 hours',
       c.id, p.id
from public.classes c
join public.profiles p on p.email = 'teacher@school.test'
where c.name = 'Grade 4A';

insert into public.attendance (student_id, class_id, attendance_date, status, recorded_by)
select s.id, s.class_id, current_date - 1, 'present', p.id
from public.students s
join public.classes c on c.id = s.class_id
join public.profiles p on p.email = 'teacher@school.test'
where c.name = 'Grade 4A' and s.full_name = 'Lwazi Moyo';

insert into public.attendance (student_id, class_id, attendance_date, status, recorded_by)
select s.id, s.class_id, current_date - 1, 'late', p.id
from public.students s
join public.classes c on c.id = s.class_id
join public.profiles p on p.email = 'teacher@school.test'
where c.name = 'Grade 4A' and s.full_name = 'Sanele Moyo';

insert into public.conversations (id, created_by)
select gen_random_uuid(), par.id
from public.profiles par
where par.email = 'parent@school.test';

insert into public.conversation_participants (conversation_id, user_id)
select cv.id, u.id
from public.conversations cv
cross join public.profiles u
where u.email in ('parent@school.test', 'teacher@school.test');

insert into public.messages (conversation_id, sender_id, body)
select cv.id, par.id, 'Good morning Mrs Nkosi, may I collect Lwazi early on Friday?'
from public.conversations cv
join public.profiles par on par.email = 'parent@school.test';

insert into public.messages (conversation_id, sender_id, body)
select cv.id, tea.id, 'Good morning! That is fine, please sign him out at the office.'
from public.conversations cv
join public.profiles tea on tea.email = 'teacher@school.test';

update public.conversations cv
set last_message_at = (select max(created_at) from public.messages m where m.conversation_id = cv.id);

insert into public.meetings (student_id, teacher_id, parent_id, scheduled_at, status, notes, created_by)
select s.id, tea.id, par.id,
       date_trunc('day', now()) + interval '3 days' + interval '15 hours',
       'requested', 'Discuss Lwazi''s reading progress.', par.id
from public.students s
join public.profiles tea on tea.email = 'teacher@school.test'
join public.profiles par on par.email = 'parent@school.test'
where s.full_name = 'Lwazi Moyo';
