create table if not exists public.quiz_challenge_notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.quiz_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  created_at timestamptz not null default now(),
  constraint quiz_challenge_notification_deliveries_unique unique (challenge_id, user_id, event_key)
);
create index if not exists quiz_challenge_notification_deliveries_user_idx
  on public.quiz_challenge_notification_deliveries(user_id, created_at desc);
alter table public.quiz_challenge_notification_deliveries enable row level security;
revoke all on public.quiz_challenge_notification_deliveries from anon, authenticated;
grant select, insert, update, delete on public.quiz_challenge_notification_deliveries to service_role;

create or replace function public.send_quiz_challenge_start_reminders()
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_sent integer := 0;
begin
  with due_challenges as (
    select id, title
    from public.quiz_challenges
    where status = 'published'
      and starts_at > now() + interval '9 minutes'
      and starts_at <= now() + interval '10 minutes'
  ),
  claimed as (
    insert into public.quiz_challenge_notification_deliveries(challenge_id, user_id, event_key)
    select d.id, p.user_id, 'reminder_10m'
    from due_challenges d
    join public.quiz_challenge_participants p
      on p.challenge_id = d.id and p.status = 'registered'
    on conflict (challenge_id, user_id, event_key) do nothing
    returning challenge_id, user_id
  ),
  delivered as (
    insert into public.notifications(user_id, title, body, type, is_read, send_email, action_url)
    select c.user_id,
      'Quiz Challenge starts in 10 minutes',
      q.title || ' is starting in 10 minutes. Open PRIME-CBT to enter the waiting room.',
      'exam', false, false, '/practice'
    from claimed c
    join public.quiz_challenges q on q.id = c.challenge_id
    returning id
  )
  select count(*)::integer into v_sent from delivered;
  return v_sent;
end;
$$;
revoke all on function public.send_quiz_challenge_start_reminders() from public, anon, authenticated;
grant execute on function public.send_quiz_challenge_start_reminders() to postgres, service_role;

do $$
declare v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname = 'prime-quiz-challenge-reminders' limit 1;
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule('prime-quiz-challenge-reminders', '* * * * *',
    'select public.send_quiz_challenge_start_reminders();');
end $$;