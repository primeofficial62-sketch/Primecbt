create table if not exists public.connect_campus_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists connect_campus_messages_created_at_idx
  on public.connect_campus_messages (created_at desc);

alter table public.connect_campus_messages enable row level security;

drop policy if exists connect_campus_messages_read on public.connect_campus_messages;
create policy connect_campus_messages_read
  on public.connect_campus_messages for select to authenticated
  using (connect_can_access());

drop policy if exists connect_campus_messages_send on public.connect_campus_messages;
create policy connect_campus_messages_send
  on public.connect_campus_messages for insert to authenticated
  with check (sender_id = auth.uid() and connect_can_access());

drop policy if exists connect_campus_messages_delete_own on public.connect_campus_messages;
create policy connect_campus_messages_delete_own
  on public.connect_campus_messages for delete to authenticated
  using (sender_id = auth.uid() and connect_can_access());

grant select, insert, delete on public.connect_campus_messages to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'connect_campus_messages'
  ) then
    alter publication supabase_realtime add table public.connect_campus_messages;
  end if;
end $$;
