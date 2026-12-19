create table public.serafina_chats (
  user_id uuid primary key
    references auth.users(id) on delete cascade,

  messages jsonb not null default '[]'::jsonb,

  updated_at timestamptz not null default now(),

  constraint serafina_messages_array
    check (jsonb_typeof(messages) = 'array'),

  constraint serafina_messages_limit
    check (jsonb_array_length(messages) <= 100),

  constraint serafina_storage_limit
    check (octet_length(messages::text) <= 150000)
);

alter table public.serafina_chats
enable row level security;

revoke all on public.serafina_chats
from public, anon, authenticated;

grant select, insert, update, delete
on public.serafina_chats to authenticated;

create policy "Own Serafina chat"
on public.serafina_chats
for all
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
