-- Let an announcement target several classes at once.
--
-- `class_id` could only name one class (or null for the whole school), so an
-- admin sending to, say, Grade 8A and Grade 8B had to post twice - which
-- produced two announcements, two bell entries and two pushes per audience.
--
-- Replaced with a `class_ids` array: one row, one notification fan-out, one
-- push. NULL still means whole school, so existing whole-school rows keep
-- behaving exactly as before.
--
-- Ordering matters here: the RLS policies reference `class_id`, so they have
-- to go before the column does, and the fan-out trigger has to start reading
-- `class_ids` before the old column disappears.

-- ---------------------------------------------------------------------------
-- 1. Column and backfill
-- ---------------------------------------------------------------------------
alter table public.announcements add column if not exists class_ids uuid[];

update public.announcements
set class_ids = array[class_id]
where class_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Retire the policies that still mention class_id
-- ---------------------------------------------------------------------------
drop policy if exists announcements_select on public.announcements;
drop policy if exists announcements_insert on public.announcements;
drop policy if exists announcements_update on public.announcements;

-- ---------------------------------------------------------------------------
-- 3. Fan-out: notify the parents of every targeted class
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
         case when new.class_ids is null or array_length(new.class_ids, 1) is null
              then 'School announcement'
              else 'Class announcement'
         end,
         new.title,
         '/announcements'
  from public.profiles p
  where p.role = 'parent'
    and p.id is distinct from new.author_id
    and (
      new.class_ids is null
      or array_length(new.class_ids, 1) is null
      or exists (
        select 1
        from unnest(new.class_ids) as tgt(class_id)
        where exists (
          select 1
          from public.parent_students ps
          join public.students s on s.id = ps.student_id
          where ps.parent_id = p.id
            and s.class_id = tgt.class_id
        )
      )
    );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Drop the old column
-- ---------------------------------------------------------------------------
alter table public.announcements drop constraint if exists announcements_class_id_fkey;
alter table public.announcements drop column if exists class_id;

-- Reject an empty array outright. NULL and only NULL means "whole school",
-- so callers can never be unsure whether [] or NULL is the broadcast form.
alter table public.announcements
  drop constraint if exists announcements_class_ids_not_empty;

alter table public.announcements
  add constraint announcements_class_ids_not_empty
  check (class_ids is null or coalesce(array_length(class_ids, 1), 0) > 0);

-- ---------------------------------------------------------------------------
-- 5. RLS
--
-- A teacher may only announce to classes they actually teach, so the insert
-- check requires every selected class to pass `teaches_class`, not just one.
-- Visibility stays "you are in at least one of the targeted classes".
-- ---------------------------------------------------------------------------
create policy announcements_select on public.announcements
  for select
  using (
    class_ids is null
    or author_id = (select auth.uid())
    or app.is_admin()
    or exists (select 1 from unnest(class_ids) as cid where app.teaches_class(cid))
    or exists (select 1 from unnest(class_ids) as cid where app.is_my_students_class(cid))
  );

create policy announcements_insert on public.announcements
  for insert
  with check (
    author_id = (select auth.uid())
    and (
      app.is_admin()
      or (
        coalesce(array_length(class_ids, 1), 0) > 0
        and not exists (
          select 1 from unnest(class_ids) as cid where not app.teaches_class(cid)
        )
      )
    )
  );

create policy announcements_update on public.announcements
  for update
  using (author_id = (select auth.uid()) or app.is_admin())
  with check (
    app.is_admin()
    or (
      author_id = (select auth.uid())
      and coalesce(array_length(class_ids, 1), 0) > 0
      and not exists (
        select 1 from unnest(class_ids) as cid where not app.teaches_class(cid)
      )
    )
  );
