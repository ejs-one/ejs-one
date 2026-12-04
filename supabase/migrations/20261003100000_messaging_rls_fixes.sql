-- Parent-teacher messaging: defects found by end-to-end testing (2026-10-03),
-- all three fixed at the database layer so web + mobile are repaired together.
--
-- 1) participants_insert was:
--        with_check (user_id = auth.uid() OR app.is_conversation_member(conversation_id))
--    Two consequences, both proven live:
--      a) SECURITY: any authenticated user could add THEMSELVES to ANY conversation
--         (user_id = auth.uid() passes unconditionally) and then read the whole
--         thread. A conversation UUID was the only protection.
--      b) CORRECTNESS: both apps insert [self, contact] in ONE statement. RLS WITH
--         CHECK evaluates row 2 against the statement snapshot, where row 1 is not
--         yet visible, so is_conversation_member() was false -> 403 42501 -> the
--         whole insert rolled back. The error is ignored in the apps, leaving a
--         phantom conversation the creator cannot even see in their list. This is
--         why zero messages have ever been sent.
--    New rule: only an existing member, or the conversation's CREATOR, may add
--    participants. The creator clause passes both rows of the apps' array insert
--    (the conversations row is committed in the prior request) and closes the
--    self-join hole (a non-member cannot add anyone, not even themselves).
--
--    Note: the apps send Prefer: return=minimal (no RETURNING) so only WITH CHECK
--    applies to them. Any client that asks for the inserted rows back
--    (return=representation) additionally runs those rows through participants_select,
--    because PostgreSQL applies the SELECT/USING policy to RETURNING output too -
--    proven live: with with_check = true, INSERT..RETURNING still raised 42501 while
--    the identical INSERT without RETURNING succeeded. That is fixed in 3) below.
--
-- 2) The parent directory policy ("Parents view directory" on profiles) reaches a
--    teacher through EXISTS subqueries over class_teachers / class_subject_teachers,
--    but neither table had a parent-readable SELECT policy. Policy subqueries run
--    under the caller's RLS, so for every parent those EXISTS were false and the
--    message contact list was empty: a parent could never start a chat with a
--    teacher. Add narrowly scoped policies - a parent may see only the classes of
--    their own linked students - which makes the directory chain resolve without
--    widening anything else.
--
-- 3) participants_select only allowed a participant to see their OWN row plus rows
--    of conversations they had already joined. For the creator's very first
--    statement - inserting [self, contact] - the self row is visible but the contact
--    row is not (the self row is not yet visible to is_conversation_member within the
--    same command), so any representation-shaped insert failed 403 42501. Add a third
--    leg: the CREATOR of a conversation may see its participants. That leg reads only
--    the conversations table, which was committed in the previous request, so it is
--    true for both rows. Outsiders gain nothing: they created nothing and joined
--    nothing.

drop policy if exists "participants_insert" on public.conversation_participants;
create policy "participants_insert" on public.conversation_participants
  for insert to authenticated
  with check (
    app.is_conversation_member(conversation_id)
    or exists (
      select 1
      from public.conversations c
      where c.id = conversation_participants.conversation_id
        and c.created_by = auth.uid()
    )
  );

drop policy if exists "participants_select" on public.conversation_participants;
create policy "participants_select" on public.conversation_participants
  for select to authenticated
  using (
    user_id = auth.uid()
    or app.is_conversation_member(conversation_id)
    or exists (
      select 1
      from public.conversations c
      where c.id = conversation_participants.conversation_id
        and c.created_by = auth.uid()
    )
  );

drop policy if exists "Parents view teachers of linked students" on public.class_teachers;
create policy "Parents view teachers of linked students" on public.class_teachers
  for select to authenticated
  using (
    exists (
      select 1
      from public.parent_students ps
      join public.students s on s.id = ps.student_id
      where ps.parent_id = auth.uid()
        and s.class_id = class_teachers.class_id
    )
  );

drop policy if exists "Parents view subject teachers of linked students" on public.class_subject_teachers;
create policy "Parents view subject teachers of linked students" on public.class_subject_teachers
  for select to authenticated
  using (
    exists (
      select 1
      from public.parent_students ps
      join public.students s on s.id = ps.student_id
      where ps.parent_id = auth.uid()
        and s.class_id = class_subject_teachers.class_id
    )
  );
