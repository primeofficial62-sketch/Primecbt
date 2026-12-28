-- PRIME AI Tutor: durable, owner-scoped conversations and attachment metadata.
-- Existing ai_messages are preserved in one legacy conversation per student.
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  constraint ai_conversations_id_user_unique unique (id, user_id)
);
alter table public.ai_conversations enable row level security;
grant select, insert, update, delete on public.ai_conversations to authenticated;
create policy "ai conversations select own" on public.ai_conversations for select to authenticated using ((select auth.uid()) = user_id);
create policy "ai conversations insert own" on public.ai_conversations for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "ai conversations update own" on public.ai_conversations for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "ai conversations delete own" on public.ai_conversations for delete to authenticated using ((select auth.uid()) = user_id);

alter table public.ai_messages add column if not exists conversation_id uuid;
alter table public.ai_messages add constraint ai_messages_id_user_unique unique (id, user_id);
alter table public.ai_messages add constraint ai_messages_conversation_user_fkey
  foreign key (conversation_id, user_id) references public.ai_conversations(id, user_id) on delete cascade;

insert into public.ai_conversations (user_id, title, created_at, updated_at, last_message_at)
select m.user_id, 'Previous AI Tutor history', min(m.created_at), max(m.created_at), max(m.created_at)
from public.ai_messages m where m.conversation_id is null
group by m.user_id on conflict do nothing;
update public.ai_messages m set conversation_id = c.id
from public.ai_conversations c
where c.user_id = m.user_id and c.title = 'Previous AI Tutor history' and m.conversation_id is null;

create index if not exists ai_conversations_user_updated_idx on public.ai_conversations(user_id, is_archived, last_message_at desc);
create index if not exists ai_messages_conversation_created_idx on public.ai_messages(conversation_id, created_at asc);

create table if not exists public.ai_message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null,
  conversation_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint,
  storage_path text,
  created_at timestamptz not null default now(),
  constraint ai_message_attachments_message_owner_fkey foreign key (message_id, user_id) references public.ai_messages(id, user_id) on delete cascade,
  constraint ai_message_attachments_conversation_owner_fkey foreign key (conversation_id, user_id) references public.ai_conversations(id, user_id) on delete cascade
);
alter table public.ai_message_attachments enable row level security;
grant select, insert, update, delete on public.ai_message_attachments to authenticated;
create policy "ai attachments select own" on public.ai_message_attachments for select to authenticated using ((select auth.uid()) = user_id);
create policy "ai attachments insert own" on public.ai_message_attachments for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "ai attachments update own" on public.ai_message_attachments for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "ai attachments delete own" on public.ai_message_attachments for delete to authenticated using ((select auth.uid()) = user_id);
create index if not exists ai_message_attachments_message_idx on public.ai_message_attachments(message_id);
