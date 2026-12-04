-- Push-first absence notifications: push_tokens, and a channel stamp on sms_logs.
--
-- The daily absence batch is the school's recurring SMS bill: one text per
-- absent learner per school day, per family. A lock-screen push says the same
-- thing at zero marginal cost, but it can only reach a parent who installed
-- the app and granted the permission — so push is the primary channel and SMS
-- becomes the fallback, never a replacement. Reach stays exactly as strong as
-- it is today; the bill shrinks as app adoption grows.
--
-- Two additions, deliberately small:
--
-- 1. push_tokens: one row per signed-in device. The app upserts its Expo push
--    token after the user grants permission (no permission, no token, so the
--    absence batch keeps falling back to SMS for that family — the fallback
--    working as designed, not a bug). RLS lets a user manage only their own
--    rows; the edge function reads with the service role and deletes tokens
--    Expo rejects as DeviceNotRegistered so dead devices stop counting.
--
-- 2. sms_logs.channel: 'sms' or 'push', defaulting to 'sms' so every
--    historical row keeps telling the truth. The unique (student_id,
--    sent_date) slot, the kind column and the suppression markers are
--    untouched — a push occupies the same slot an SMS would, which is what
--    keeps "at most one notification per learner per day" true across
--    channels.
--
-- phone loses NOT NULL because the push path can reach a parent who has no
-- number on file (the SMS path never could, and still cannot); their log row
-- records the push with a null phone instead of being skipped.

create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token text not null unique,
  platform text not null default 'unknown',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.push_tokens is
  'One row per signed-in device that granted notification permission. The daily absence batch pushes here first and falls back to SMS when no live token exists, so reach is unchanged while SMS spend falls with app adoption.';

create index if not exists push_tokens_user_id_idx
  on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

create policy "Users manage own push tokens"
  on public.push_tokens
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Admins view push tokens"
  on public.push_tokens
  for select
  to authenticated
  using (has_role(auth.uid(), 'admin'::app_role));

create trigger update_push_tokens_updated_at
  before update on public.push_tokens
  for each row execute function update_updated_at_column();

grant select, insert, update, delete on public.push_tokens to authenticated;
grant all on public.push_tokens to service_role;

alter table public.sms_logs add column if not exists channel text not null default 'sms';

alter table public.sms_logs drop constraint if exists sms_logs_channel_check;

alter table public.sms_logs
  add constraint sms_logs_channel_check check (channel in ('sms', 'push'));

comment on column public.sms_logs.channel is
  'How the notification reached the family: push (Expo, free) or sms (the fallback and every historical row). Only meaningful alongside kind = sent; suppression markers keep the default.';

alter table public.sms_logs alter column phone drop not null;

comment on column public.sms_logs.phone is
  'The number the SMS went to, or null when the notification went by push to a parent with no number on file. SMS always goes to the number already on file — this column never holds a caller-typed number.';
