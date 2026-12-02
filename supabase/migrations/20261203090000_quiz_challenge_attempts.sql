-- Official PRIME-CBT Quiz Challenge attempts and waiting-room presence.
alter table public.quiz_challenge_participants
  add column if not exists last_seen_at timestamptz;

create table if not exists public.quiz_challenge_attempts (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.quiz_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'started' check (status in ('started','submitted','expired')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  question_order jsonb not null default '[]'::jsonb,
  option_orders jsonb not null default '{}'::jsonb,
  answers jsonb not null default '{}'::jsonb,
  score integer,
  total_questions integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quiz_challenge_attempts_unique_user unique (challenge_id,user_id),
  constraint quiz_challenge_attempts_score_valid check (score is null or (score >= 0 and score <= total_questions))
);

create index if not exists quiz_challenge_attempts_leaderboard_idx
  on public.quiz_challenge_attempts (challenge_id,status,score desc,submitted_at);
create index if not exists quiz_challenge_participants_presence_idx
  on public.quiz_challenge_participants (challenge_id,last_seen_at desc)
  where status='registered';

alter table public.quiz_challenge_attempts enable row level security;
revoke all on public.quiz_challenge_attempts from anon, authenticated;
revoke all on public.quiz_challenge_participants from anon, authenticated;
