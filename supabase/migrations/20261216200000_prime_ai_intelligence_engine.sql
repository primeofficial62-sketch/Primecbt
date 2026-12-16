-- PRIME AI intelligence engine: private semantic knowledge, searchable academic memory, and durable task records.
create extension if not exists vector with schema extensions;

-- The existing event constraint omitted exam_outcome even though the API records it.
alter table public.ai_learning_events drop constraint if exists ai_learning_events_event_type_check;
alter table public.ai_learning_events
  add constraint ai_learning_events_event_type_check
  check (event_type in ('tutor_turn','practice_result','topic_mastery','mistake','revision','plan','exam_outcome'));

create table if not exists public.ai_knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null default 'course_material' check (kind in ('course_material','conversation_memory')),
  source_id text not null,
  source_title text not null,
  course_code text,
  topic text,
  page_number integer check (page_number is null or page_number > 0),
  chunk_index integer not null default 0 check (chunk_index >= 0),
  content text not null check (char_length(content) between 1 and 6000),
  embedding extensions.vector(768) not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, kind, source_id, chunk_index)
);
alter table public.ai_knowledge_chunks enable row level security;
grant select, insert, update, delete on public.ai_knowledge_chunks to authenticated;
drop policy if exists "ai knowledge own select" on public.ai_knowledge_chunks;
create policy "ai knowledge own select" on public.ai_knowledge_chunks for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists "ai knowledge own insert" on public.ai_knowledge_chunks;
create policy "ai knowledge own insert" on public.ai_knowledge_chunks for insert to authenticated with check ((select auth.uid()) = owner_id);
drop policy if exists "ai knowledge own update" on public.ai_knowledge_chunks;
create policy "ai knowledge own update" on public.ai_knowledge_chunks for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
drop policy if exists "ai knowledge own delete" on public.ai_knowledge_chunks;
create policy "ai knowledge own delete" on public.ai_knowledge_chunks for delete to authenticated using ((select auth.uid()) = owner_id);
create index if not exists ai_knowledge_owner_kind_idx on public.ai_knowledge_chunks(owner_id, kind, course_code);
create index if not exists ai_knowledge_embedding_hnsw_idx on public.ai_knowledge_chunks using hnsw (embedding extensions.vector_cosine_ops);

create or replace function public.match_ai_knowledge_chunks(
  query_embedding extensions.vector(768),
  match_count integer default 8,
  filter_kind text default null,
  filter_course_code text default null
)
returns table (
  id uuid,
  source_id text,
  source_title text,
  course_code text,
  topic text,
  page_number integer,
  chunk_index integer,
  content text,
  similarity double precision,
  kind text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    k.id, k.source_id, k.source_title, k.course_code, k.topic,
    k.page_number, k.chunk_index, k.content,
    (1 - (k.embedding <=> query_embedding))::double precision as similarity,
    k.kind
  from public.ai_knowledge_chunks k
  where k.owner_id = (select auth.uid())
    and (filter_kind is null or k.kind = filter_kind)
    and (filter_course_code is null or k.course_code = filter_course_code)
  order by k.embedding <=> query_embedding
  limit least(greatest(coalesce(match_count, 8), 1), 20);
$$;
revoke all on function public.match_ai_knowledge_chunks(extensions.vector, integer, text, text) from public;
grant execute on function public.match_ai_knowledge_chunks(extensions.vector, integer, text, text) to authenticated;

create table if not exists public.ai_agent_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_type text not null check (task_type in ('study_plan','academic_review','research_brief','revision_pack')),
  title text not null,
  status text not null default 'queued' check (status in ('queued','running','completed','failed','cancelled')),
  input jsonb not null default '{}'::jsonb,
  plan jsonb not null default '[]'::jsonb,
  result jsonb not null default '{}'::jsonb,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ai_agent_tasks enable row level security;
grant select, insert, update, delete on public.ai_agent_tasks to authenticated;
drop policy if exists "ai agent tasks own select" on public.ai_agent_tasks;
create policy "ai agent tasks own select" on public.ai_agent_tasks for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists "ai agent tasks own insert" on public.ai_agent_tasks;
create policy "ai agent tasks own insert" on public.ai_agent_tasks for insert to authenticated with check ((select auth.uid()) = owner_id);
drop policy if exists "ai agent tasks own update" on public.ai_agent_tasks;
create policy "ai agent tasks own update" on public.ai_agent_tasks for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
drop policy if exists "ai agent tasks own delete" on public.ai_agent_tasks;
create policy "ai agent tasks own delete" on public.ai_agent_tasks for delete to authenticated using ((select auth.uid()) = owner_id);
create index if not exists ai_agent_tasks_owner_created_idx on public.ai_agent_tasks(owner_id, created_at desc);
