-- Push notifications for messages and announcements.
--
-- The `notifications` row was already being written by the fan-out triggers,
-- but nothing turned it into a push, so a parent with the app closed never
-- heard from the school. This queues one Expo push per notification row.
--
-- Design notes:
--
-- - Only message and announcement. Assignments, events and meetings stay
--   in-app on purpose: a busy week should not buzz a parent's phone.
-- - The secret lives in Vault, not here. The `app` schema allows USAGE to
--   `authenticated`, so a secret inlined in a function body would be readable
--   by any signed-in user. The trigger reads it at runtime instead.
-- - The HTTP call is wrapped so a push failure can never roll back the
--   notification, let alone the message that caused it. The in-app bell is
--   the source of truth; the push is best-effort on top of it.
-- - pg_net is async and only fires after COMMIT, so a rolled-back insert
--   never sends anything.

create or replace function app.queue_notification_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notification_push_secret';

  if v_secret is null then
    -- Secret not seeded on this database. Bell still works; skip the push
    -- rather than spamming the logs on every insert.
    return new;
  end if;

  begin
    perform net.http_post(
      url := 'https://nkgtkbuvrsmstastevib.supabase.co/functions/v1/send-notification-push',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', v_secret
      ),
      body := jsonb_build_object('notification_id', new.id)
    );
  exception when others then
    -- Never let a transport failure reach the caller's transaction.
    raise warning 'queue_notification_push failed for %: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

drop trigger if exists queue_notification_push on public.notifications;

create trigger queue_notification_push
  after insert on public.notifications
  for each row
  when (new.type in ('message', 'announcement'))
  execute function app.queue_notification_push();

grant execute on function app.queue_notification_push() to postgres, service_role;
