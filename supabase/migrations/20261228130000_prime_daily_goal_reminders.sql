-- Send one daily-goal push/in-app reminder to students with unfinished tasks due today.
-- The notification trigger already routes inserted notifications to the existing Web Push service.
create table if not exists public.daily_goal_reminder_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_date date not null,
  notification_id uuid references public.notifications(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, reminder_date)
);
alter table public.daily_goal_reminder_deliveries enable row level security;
revoke all on public.daily_goal_reminder_deliveries from public, anon, authenticated;
grant all on public.daily_goal_reminder_deliveries to service_role;

create or replace function public.prime_send_daily_goal_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  today_lagos date := (now() at time zone 'Africa/Lagos')::date;
  local_clock text := to_char(now() at time zone 'Africa/Lagos', 'HH24:MI');
  sent_count integer := 0;
begin
  -- Default delivery time is 7:00 PM Lagos time. Cron invokes this every five minutes.
  if local_clock < '19:00' or local_clock > '19:04' then
    return 0;
  end if;

  with eligible as (
    select p.id as user_id
    from public.profiles p
    where coalesce((p.settings ->> 'daily_goal_reminder')::boolean, true)
      and exists (
        select 1
        from public.study_tasks t
        where t.user_id = p.id
          and t.due_date = today_lagos
          and t.is_done = false
      )
  ),
  claimed as (
    insert into public.daily_goal_reminder_deliveries(user_id, reminder_date)
    select e.user_id, today_lagos
    from eligible e
    on conflict (user_id, reminder_date) do nothing
    returning user_id
  ),
  created as (
    insert into public.notifications(user_id, title, body, type, is_read, popup_shown, send_email, action_url)
    select c.user_id,
      'Your daily goal is waiting',
      'You still have study tasks due today. Take a few minutes to make progress before the day ends.',
      'daily_goal_reminder',
      false,
      false,
      false,
      '/my-study-plan'
    from claimed c
    returning id, user_id
  )
  update public.daily_goal_reminder_deliveries d
  set notification_id = created.id
  from created
  where d.user_id = created.user_id
    and d.reminder_date = today_lagos;

  get diagnostics sent_count = row_count;
  return sent_count;
end;
$function$;

revoke all on function public.prime_send_daily_goal_reminders() from public, anon, authenticated;
grant execute on function public.prime_send_daily_goal_reminders() to service_role;

do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'prime-daily-goal-reminders') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'prime-daily-goal-reminders';
  end if;
  perform cron.schedule(
    'prime-daily-goal-reminders',
    '*/5 * * * *',
    'select public.prime_send_daily_goal_reminders();'
  );
end;
$schedule$;
