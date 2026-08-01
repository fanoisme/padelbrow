-- Realtime delivery for chat and notifications.
--
-- supabase-js postgres_changes subscriptions (useChat.js, useNotifications.js)
-- only receive events for tables that are part of the `supabase_realtime`
-- publication — and no migration ever added any. Chat messages therefore never
-- appeared live (senders didn't even see their own message, since the client
-- relies on the realtime echo) and the notification bell only updated on
-- remount.
--
-- Guarded so the migration is idempotent and safe to run against a project
-- where the tables were already added through the dashboard.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
