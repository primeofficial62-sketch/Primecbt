-- Persistent owner-scoped feedback for AI Tutor responses.
create table if not exists public.ai_message_feedback (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rating smallint not null check (rating in (-1, 1)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_message_feedback_message_owner_fkey
    foreign key (message_id, user_id) references public.ai_messages(id, user_id) on delete cascade,
  constraint ai_message_feedback_message_user_unique unique (message_id, user_id)
);
alter table public.ai_message_feedback enable row level security;
grant select, insert, update, delete on public.ai_message_feedback to authenticated;
create policy "ai feedback select own" on public.ai_message_feedback for select to authenticated using ((select auth.uid()) = user_id);
create policy "ai feedback insert own" on public.ai_message_feedback for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "ai feedback update own" on public.ai_message_feedback for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "ai feedback delete own" on public.ai_message_feedback for delete to authenticated using ((select auth.uid()) = user_id);
create index if not exists ai_message_feedback_user_idx on public.ai_message_feedback(user_id, created_at desc);
