-- PRIME AI adaptive learning memory, mastery analytics, and spaced revision.
create table if not exists public.ai_learning_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profile jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.ai_learning_profiles enable row level security;
grant select, insert, update, delete on public.ai_learning_profiles to authenticated;
drop policy if exists "ai learning profile own select" on public.ai_learning_profiles;
create policy "ai learning profile own select" on public.ai_learning_profiles for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "ai learning profile own insert" on public.ai_learning_profiles;
create policy "ai learning profile own insert" on public.ai_learning_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "ai learning profile own update" on public.ai_learning_profiles;
create policy "ai learning profile own update" on public.ai_learning_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.ai_learning_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('tutor_turn','practice_result','topic_mastery','mistake','revision','plan')),
  course_code text,
  topic text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.ai_learning_events enable row level security;
grant select, insert, delete on public.ai_learning_events to authenticated;
drop policy if exists "ai learning events own select" on public.ai_learning_events;
create policy "ai learning events own select" on public.ai_learning_events for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "ai learning events own insert" on public.ai_learning_events;
create policy "ai learning events own insert" on public.ai_learning_events for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "ai learning events own delete" on public.ai_learning_events;
create policy "ai learning events own delete" on public.ai_learning_events for delete to authenticated using ((select auth.uid()) = user_id);
create index if not exists ai_learning_events_user_time_idx on public.ai_learning_events(user_id, created_at desc);
create index if not exists ai_learning_events_user_course_idx on public.ai_learning_events(user_id, course_code, created_at desc);

create table if not exists public.ai_revision_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_code text,
  topic text not null,
  front text not null,
  back text not null,
  due_at timestamptz not null default now(),
  interval_days integer not null default 0 check (interval_days >= 0),
  ease_factor numeric(4,2) not null default 2.50 check (ease_factor between 1.30 and 3.00),
  repetitions integer not null default 0 check (repetitions >= 0),
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.ai_revision_cards enable row level security;
grant select, insert, update, delete on public.ai_revision_cards to authenticated;
drop policy if exists "ai revision cards own select" on public.ai_revision_cards;
create policy "ai revision cards own select" on public.ai_revision_cards for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "ai revision cards own insert" on public.ai_revision_cards;
create policy "ai revision cards own insert" on public.ai_revision_cards for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "ai revision cards own update" on public.ai_revision_cards;
create policy "ai revision cards own update" on public.ai_revision_cards for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "ai revision cards own delete" on public.ai_revision_cards;
create policy "ai revision cards own delete" on public.ai_revision_cards for delete to authenticated using ((select auth.uid()) = user_id);
create index if not exists ai_revision_cards_due_idx on public.ai_revision_cards(user_id, due_at);

create table if not exists public.ai_study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'Personal revision plan',
  goal text,
  plan jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active','completed','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ai_study_plans enable row level security;
grant select, insert, update, delete on public.ai_study_plans to authenticated;
drop policy if exists "ai study plans own select" on public.ai_study_plans;
create policy "ai study plans own select" on public.ai_study_plans for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "ai study plans own insert" on public.ai_study_plans;
create policy "ai study plans own insert" on public.ai_study_plans for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "ai study plans own update" on public.ai_study_plans;
create policy "ai study plans own update" on public.ai_study_plans for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "ai study plans own delete" on public.ai_study_plans;
create policy "ai study plans own delete" on public.ai_study_plans for delete to authenticated using ((select auth.uid()) = user_id);
create index if not exists ai_study_plans_user_updated_idx on public.ai_study_plans(user_id, updated_at desc);
