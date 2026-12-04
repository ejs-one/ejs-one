-- =====================================================================
-- Sunnydale One merge: app schema, parent-comms tables, realtime, storage
-- Adapted from sunnydale-one/20260924090009_initial_schema.sql:
--   * classes.teacher_id does not exist in the register model -> app.teaches_class
--     and can_see_parent_link use class_teachers / class_subject_teachers
--   * app.current_role reads user_roles (single source of truth)
--   * attendance stays a view (migration 1); its RLS comes from the underlying
--     attendance_records policies
--   * anon blanket-revoke omitted (the admissions portal legitimately uses anon)
--   * the Sunnydale signup trigger is omitted (unified public.handle_new_user)
-- =====================================================================

create schema if not exists app;

-- ---------------------------------------------------------------------------
-- updated_at maintenance (new tables only; shared tables keep register triggers)
-- ---------------------------------------------------------------------------
create or replace function app.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Authorization helpers (SECURITY DEFINER, empty search_path)
-- ---------------------------------------------------------------------------
create or replace function app.current_role()
returns public.app_role
language sql stable security definer
set search_path = ''
as $$
  select ur.role from public.user_roles ur
  where ur.user_id = auth.uid()
  order by case ur.role when 'admin' then 0 when 'teacher' then 1
                        when 'prefect' then 2 when 'parent' then 3 else 4 end
  limit 1;
$$;

create or replace function app.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(app.current_role() = 'admin', false);
$$;

create or replace function app.teaches_class(p_class_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_teacher_of_class(auth.uid(), p_class_id);
$$;

create or replace function app.is_parent_of(p_student_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.parent_students ps
    where ps.student_id = p_student_id and ps.parent_id = auth.uid()
  );
$$;

create or replace function app.is_my_students_class(p_class_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.parent_students ps
    join public.students s on s.id = ps.student_id
    where ps.parent_id = auth.uid() and s.class_id = p_class_id
  );
$$;

create or replace function app.can_see_parent_link(p_student_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    join public.class_teachers ct on ct.class_id = s.class_id
    where s.id = p_student_id and ct.user_id = auth.uid()
  );
$$;

revoke all on all functions in schema app from public;
grant execute on all functions in schema app to authenticated, service_role;
grant usage on schema app to authenticated;

-- ---------------------------------------------------------------------------
-- Parent-comms tables
-- ---------------------------------------------------------------------------
create table public.announcements (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid references public.profiles (id) on delete set null,
  class_id    uuid references public.classes (id) on delete cascade, -- null = school-wide
  title       text not null,
  body        text not null,
  attachment_url text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  parent_id       uuid not null references public.profiles (id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, parent_id)
);

create table public.conversations (
  id             uuid primary key default gen_random_uuid(),
  created_by     uuid references public.profiles (id) on delete set null,
  last_message_at timestamptz,
  created_at     timestamptz not null default now()
);

create table public.conversation_participants (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  joined_at       timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.messages (
  id             uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id      uuid references public.profiles (id) on delete set null,
  body           text not null,
  attachment_url text,
  created_at     timestamptz not null default now()
);

create table public.assignments (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references public.classes (id) on delete cascade,
  teacher_id  uuid references public.profiles (id) on delete set null,
  title       text not null,
  description text not null default '',
  due_date    date not null,
  attachment_url text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text not null default '',
  location    text,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  class_id    uuid references public.classes (id) on delete cascade, -- null = school-wide
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.event_rsvps (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  response   public.rsvp_status not null,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table public.meetings (
  id               uuid primary key default gen_random_uuid(),
  student_id       uuid not null references public.students (id) on delete cascade,
  teacher_id       uuid not null references public.profiles (id) on delete cascade,
  parent_id        uuid not null references public.profiles (id) on delete cascade,
  scheduled_at     timestamptz not null,
  duration_minutes integer not null default 15,
  status           public.meeting_status not null default 'requested',
  notes            text,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null,
  title      text not null,
  body       text not null default '',
  link       text not null default '/',
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

-- defined after its table exists (SQL functions are validated at CREATE)
create or replace function app.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = p_conversation_id and cp.user_id = auth.uid()
  );
$$;
grant execute on function app.is_conversation_member(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists students_class_idx on public.students (class_id);
create index if not exists announcements_class_created_idx on public.announcements (class_id, created_at desc);
create index if not exists announcements_author_idx on public.announcements (author_id);
create index if not exists announcement_reads_parent_idx on public.announcement_reads (parent_id);
create index if not exists conversation_participants_user_idx on public.conversation_participants (user_id);
create index if not exists conversation_participants_conv_idx on public.conversation_participants (conversation_id);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at);
create index if not exists assignments_class_due_idx on public.assignments (class_id, due_date);
create index if not exists events_starts_at_idx on public.events (starts_at);
create index if not exists event_rsvps_event_idx on public.event_rsvps (event_id);
create index if not exists meetings_teacher_idx on public.meetings (teacher_id, scheduled_at);
create index if not exists meetings_parent_idx on public.meetings (parent_id, scheduled_at);
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers (new tables only)
-- ---------------------------------------------------------------------------
create trigger set_updated_at before update on public.announcements
  for each row execute function app.set_updated_at();
create trigger set_updated_at before update on public.assignments
  for each row execute function app.set_updated_at();
create trigger set_updated_at before update on public.events
  for each row execute function app.set_updated_at();
create trigger set_updated_at before update on public.meetings
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Guard rail: meeting participants are frozen after insert
-- ---------------------------------------------------------------------------
create or replace function app.protect_meeting_parties()
returns trigger
language plpgsql
as $$
begin
  if (new.student_id, new.teacher_id, new.parent_id)
       is distinct from (old.student_id, old.teacher_id, old.parent_id)
     and auth.uid() is not null
     and not app.is_admin() then
    raise exception 'Meeting participants cannot be changed; cancel and create a new meeting';
  end if;
  return new;
end;
$$;

create trigger protect_parties before update on public.meetings
  for each row execute function app.protect_meeting_parties();

-- ---------------------------------------------------------------------------
-- In-app notification fan-out (database-side so clients cannot spoof)
-- ---------------------------------------------------------------------------
create or replace function app.notify_announcement()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, title, body, link)
  select p.id,
         'announcement',
         case when new.class_id is null then 'School announcement' else 'Class announcement' end,
         new.title,
         '/announcements'
  from public.profiles p
  where p.role = 'parent'
    and p.id is distinct from new.author_id
    and (
      new.class_id is null
      or exists (
        select 1
        from public.parent_students ps
        join public.students s on s.id = ps.student_id
        where ps.parent_id = p.id and s.class_id = new.class_id
      )
    );
  return new;
end;
$$;

create trigger notify_announcement after insert on public.announcements
  for each row execute function app.notify_announcement();

create or replace function app.notify_assignment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, title, body, link)
  select p.id, 'assignment', 'New homework', new.title, '/assignments'
  from public.profiles p
  where p.role = 'parent'
    and exists (
      select 1
      from public.parent_students ps
      join public.students s on s.id = ps.student_id
      where ps.parent_id = p.id and s.class_id = new.class_id
    );
  return new;
end;
$$;

create trigger notify_assignment after insert on public.assignments
  for each row execute function app.notify_assignment();

create or replace function app.notify_event()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, title, body, link)
  select p.id, 'event', 'New event', new.title, '/events'
  from public.profiles p
  where p.id is distinct from new.created_by
    and (
      new.class_id is null
      or (
        p.role = 'parent'
        and exists (
          select 1
          from public.parent_students ps
          join public.students s on s.id = ps.student_id
          where ps.parent_id = p.id and s.class_id = new.class_id
        )
      )
      or (
        p.role = 'teacher'
        and exists (
          select 1 from public.class_teachers ct
          where ct.class_id = new.class_id and ct.user_id = p.id
        )
      )
    );
  return new;
end;
$$;

create trigger notify_event after insert on public.events
  for each row execute function app.notify_event();

create or replace function app.notify_meeting()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_student_name text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  select s.full_name into v_student_name from public.students s where s.id = new.student_id;

  insert into public.notifications (user_id, type, title, body, link)
  select u, 'meeting',
         case
           when tg_op = 'INSERT' then 'New meeting request'
           when new.status = 'confirmed' then 'Meeting confirmed'
           else 'Meeting ' || new.status::text
         end,
         coalesce(v_student_name, 'Student') || ' - ' || to_char(new.scheduled_at, 'Dy DD Mon HH24:MI'),
         '/meetings'
  from unnest(array[new.parent_id, new.teacher_id]) as u
  where u is distinct from coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);

  return new;
end;
$$;

create trigger notify_meeting after insert or update on public.meetings
  for each row execute function app.notify_meeting();

create or replace function app.notify_message()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sender_name text;
begin
  select coalesce(nullif(p.full_name, ''), 'Someone') into v_sender_name
  from public.profiles p where p.id = new.sender_id;

  update public.conversations
  set last_message_at = new.created_at
  where id = new.conversation_id;

  insert into public.notifications (user_id, type, title, body, link)
  select cp.user_id, 'message', 'New message', coalesce(v_sender_name, 'Someone'), '/messages'
  from public.conversation_participants cp
  where cp.conversation_id = new.conversation_id
    and cp.user_id is distinct from new.sender_id;

  return new;
end;
$$;

create trigger notify_message after insert on public.messages
  for each row execute function app.notify_message();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.assignments enable row level security;
alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.meetings enable row level security;
alter table public.notifications enable row level security;

-- announcements
create policy "announcements_select" on public.announcements
  for select to authenticated
  using (
    class_id is null
    or author_id = (select auth.uid())
    or app.teaches_class(class_id)
    or app.is_my_students_class(class_id)
    or app.is_admin()
  );
create policy "announcements_insert" on public.announcements
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      app.is_admin()
      or (class_id is not null and app.teaches_class(class_id))
    )
  );
create policy "announcements_update" on public.announcements
  for update to authenticated
  using (author_id = (select auth.uid()) or app.is_admin())
  with check (
    app.is_admin()
    or (
      author_id = (select auth.uid())
      and class_id is not null
      and app.teaches_class(class_id)
    )
  );
create policy "announcements_delete" on public.announcements
  for delete to authenticated
  using (author_id = (select auth.uid()) or app.is_admin());

-- announcement_reads
create policy "announcement_reads_select" on public.announcement_reads
  for select to authenticated
  using (
    parent_id = (select auth.uid())
    or app.is_admin()
    or exists (
      select 1 from public.announcements a
      where a.id = announcement_id and a.author_id = (select auth.uid())
    )
  );
create policy "announcement_reads_insert" on public.announcement_reads
  for insert to authenticated
  with check (parent_id = (select auth.uid()));
create policy "announcement_reads_update" on public.announcement_reads
  for update to authenticated
  using (parent_id = (select auth.uid()) or app.is_admin())
  with check (parent_id = (select auth.uid()) or app.is_admin());
create policy "announcement_reads_delete" on public.announcement_reads
  for delete to authenticated
  using (parent_id = (select auth.uid()) or app.is_admin());

-- conversations (members only; admin deliberately excluded for privacy)
create policy "conversations_select" on public.conversations
  for select to authenticated
  using (app.is_conversation_member(id) or created_by = (select auth.uid()));
create policy "conversations_insert" on public.conversations
  for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy "conversations_delete" on public.conversations
  for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

-- conversation_participants
create policy "participants_select" on public.conversation_participants
  for select to authenticated
  using (user_id = (select auth.uid()) or app.is_conversation_member(conversation_id));
create policy "participants_insert" on public.conversation_participants
  for insert to authenticated
  with check (user_id = (select auth.uid()) or app.is_conversation_member(conversation_id));
create policy "participants_delete" on public.conversation_participants
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.created_by = (select auth.uid())
    )
    or app.is_admin()
  );

-- messages
create policy "messages_select" on public.messages
  for select to authenticated
  using (app.is_conversation_member(conversation_id));
create policy "messages_insert" on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and app.is_conversation_member(conversation_id)
  );
create policy "messages_update" on public.messages
  for update to authenticated
  using (sender_id = (select auth.uid()))
  with check (sender_id = (select auth.uid()));
create policy "messages_delete" on public.messages
  for delete to authenticated
  using (sender_id = (select auth.uid()));

-- assignments
create policy "assignments_select" on public.assignments
  for select to authenticated
  using (
    app.is_admin()
    or app.teaches_class(class_id)
    or app.is_my_students_class(class_id)
  );
create policy "assignments_insert" on public.assignments
  for insert to authenticated
  with check (
    app.is_admin()
    or (teacher_id = (select auth.uid()) and app.teaches_class(class_id))
  );
create policy "assignments_update" on public.assignments
  for update to authenticated
  using (teacher_id = (select auth.uid()) or app.is_admin())
  with check (
    app.is_admin()
    or (teacher_id = (select auth.uid()) and app.teaches_class(class_id))
  );
create policy "assignments_delete" on public.assignments
  for delete to authenticated
  using (teacher_id = (select auth.uid()) or app.is_admin());

-- events
create policy "events_select" on public.events
  for select to authenticated
  using (
    class_id is null
    or created_by = (select auth.uid())
    or app.teaches_class(class_id)
    or app.is_my_students_class(class_id)
    or app.is_admin()
  );
create policy "events_insert" on public.events
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      app.is_admin()
      or (class_id is not null and app.teaches_class(class_id))
    )
  );
create policy "events_update" on public.events
  for update to authenticated
  using (created_by = (select auth.uid()) or app.is_admin())
  with check (
    app.is_admin()
    or (
      created_by = (select auth.uid())
      and class_id is not null
      and app.teaches_class(class_id)
    )
  );
create policy "events_delete" on public.events
  for delete to authenticated
  using (created_by = (select auth.uid()) or app.is_admin());

-- event_rsvps
create policy "rsvps_select" on public.event_rsvps
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or app.is_admin()
    or exists (
      select 1 from public.events e
      where e.id = event_id and e.created_by = (select auth.uid())
    )
  );
create policy "rsvps_insert" on public.event_rsvps
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "rsvps_update" on public.event_rsvps
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "rsvps_delete" on public.event_rsvps
  for delete to authenticated
  using (user_id = (select auth.uid()) or app.is_admin());

-- meetings
create policy "meetings_select" on public.meetings
  for select to authenticated
  using (app.is_admin() or teacher_id = (select auth.uid()) or parent_id = (select auth.uid()));
create policy "meetings_insert" on public.meetings
  for insert to authenticated
  with check (
    app.is_admin()
    or (
      parent_id = (select auth.uid())
      and created_by = (select auth.uid())
      and app.is_parent_of(student_id)
    )
    or (
      teacher_id = (select auth.uid())
      and created_by = (select auth.uid())
      and exists (
        select 1 from public.students s
        where s.id = student_id and app.teaches_class(s.class_id)
      )
    )
  );
create policy "meetings_update" on public.meetings
  for update to authenticated
  using (app.is_admin() or teacher_id = (select auth.uid()) or parent_id = (select auth.uid()))
  with check (app.is_admin() or teacher_id = (select auth.uid()) or parent_id = (select auth.uid()));
create policy "meetings_delete" on public.meetings
  for delete to authenticated
  using (app.is_admin() or teacher_id = (select auth.uid()) or parent_id = (select auth.uid()));

-- notifications (strictly personal)
create policy "notifications_select" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "notifications_update" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "notifications_delete" on public.notifications
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Data API grants (scoped: the portal keeps its anon grants)
-- ---------------------------------------------------------------------------
grant select, insert, update, delete
  on public.announcements, public.announcement_reads, public.conversations,
     public.conversation_participants, public.messages, public.assignments,
     public.events, public.event_rsvps, public.meetings, public.notifications
  to authenticated;
revoke all
  on public.announcements, public.announcement_reads, public.conversations,
      public.conversation_participants, public.messages, public.assignments,
      public.events, public.event_rsvps, public.meetings, public.notifications
  from anon;

-- ---------------------------------------------------------------------------
-- Realtime: chat + notification bell
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.notifications;

-- ---------------------------------------------------------------------------
-- Storage buckets + policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', false),
       ('attachments', 'attachments', false)
on conflict (id) do nothing;

drop policy if exists "avatars readable" on storage.objects;
create policy "avatars readable" on storage.objects
  for select to authenticated using (bucket_id = 'avatars');

drop policy if exists "avatar upload to own folder" on storage.objects;
create policy "avatar upload to own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatar replace own" on storage.objects;
create policy "avatar replace own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and owner = (select auth.uid()))
  with check (bucket_id = 'avatars' and owner = (select auth.uid()));

drop policy if exists "avatar delete own" on storage.objects;
create policy "avatar delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and owner = (select auth.uid()));

drop policy if exists "attachments readable by school members" on storage.objects;
create policy "attachments readable by school members" on storage.objects
  for select to authenticated using (bucket_id = 'attachments');

drop policy if exists "attachment upload to own folder" on storage.objects;
create policy "attachment upload to own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "attachment replace own" on storage.objects;
create policy "attachment replace own" on storage.objects
  for update to authenticated
  using (bucket_id = 'attachments' and owner = (select auth.uid()))
  with check (bucket_id = 'attachments' and owner = (select auth.uid()));

drop policy if exists "attachment delete own" on storage.objects;
create policy "attachment delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments' and owner = (select auth.uid()));
