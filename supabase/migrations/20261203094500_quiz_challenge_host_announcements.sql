-- Official PRIME-CBT Quiz Challenge host announcements.
-- Writes and reads are mediated by authenticated server handlers using the service role.
create table if not exists public.quiz_challenge_announcements (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.quiz_challenges(id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists quiz_challenge_announcements_challenge_created_idx
  on public.quiz_challenge_announcements (challenge_id, created_at desc);

alter table public.quiz_challenge_announcements enable row level security;
revoke all on public.quiz_challenge_announcements from anon, authenticated;
grant select, insert, update, delete on public.quiz_challenge_announcements to service_role;
