-- Official PRIME-CBT challenge foundation.
-- The admin workflow publishes these records; students only access them through the Worker API.
create table if not exists public.quiz_challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 3 and 120),
  course_id uuid not null references public.courses(id) on delete restrict,
  question_count integer not null check (question_count between 5 and 100),
  duration_minutes integer not null check (duration_minutes between 1 and 180),
  starts_at timestamptz not null,
  difficulty text not null default 'hard' check (difficulty = 'hard'),
  status text not null default 'draft'
    check (status in ('draft','scheduled','published','cancelled','completed')),
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create table if not exists public.quiz_challenge_questions (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.quiz_challenges(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete restrict,
  position integer not null check (position > 0),
  created_at timestamptz not null default now(),
  unique (challenge_id, question_id),
  unique (challenge_id, position)
);

create index if not exists quiz_challenges_status_start_idx
  on public.quiz_challenges (status, starts_at);
create index if not exists quiz_challenges_course_idx
  on public.quiz_challenges (course_id);
create index if not exists quiz_challenge_questions_challenge_idx
  on public.quiz_challenge_questions (challenge_id);

create table if not exists public.quiz_challenge_participants (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.quiz_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'registered' check (status in ('registered','withdrawn')),
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz,
  constraint quiz_challenge_participants_unique_user unique (challenge_id,user_id)
);

create index if not exists quiz_challenge_participants_challenge_idx
  on public.quiz_challenge_participants (challenge_id,joined_at);
create index if not exists quiz_challenge_participants_user_idx
  on public.quiz_challenge_participants (user_id,joined_at desc);
create index if not exists quiz_challenge_participants_presence_idx
  on public.quiz_challenge_participants (challenge_id,last_seen_at desc)
  where status='registered';

alter table public.quiz_challenges enable row level security;
alter table public.quiz_challenge_questions enable row level security;
alter table public.quiz_challenge_participants enable row level security;
revoke all on public.quiz_challenges from anon,authenticated;
revoke all on public.quiz_challenge_questions from anon,authenticated;
revoke all on public.quiz_challenge_participants from anon,authenticated;
