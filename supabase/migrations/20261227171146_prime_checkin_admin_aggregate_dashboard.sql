-- Aggregate the check-in admin dashboard in PostgreSQL so the admin view does not
-- silently truncate after 50,000 daily check-ins as the student base grows.
create or replace function public.prime_get_checkin_admin_dashboard(p_period date)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  today_lagos date := (now() at time zone 'Africa/Lagos')::date;
  month_end date;
  result jsonb;
begin
  if p_period is null or extract(day from p_period)<>1 then
    raise exception 'Period must be the first day of a month.';
  end if;
  month_end := (p_period + interval '1 month')::date;

  with month_days as (
    select user_id,checkin_date,points
    from public.daily_checkins
    where checkin_date>=p_period and checkin_date<month_end
  ),
  totals as (
    select user_id,sum(points)::integer as points,count(*)::integer as days,
      max(checkin_date) as attained_at
    from month_days group by user_id
  ),
  streak_groups as (
    select user_id,checkin_date,
      checkin_date-(row_number() over(partition by user_id order by checkin_date))::integer as grp
    from month_days
  ),
  longest as (
    select user_id,max(streak_len)::integer as longest_streak
    from (
      select user_id,grp,count(*) as streak_len
      from streak_groups group by user_id,grp
    ) groups
    group by user_id
  ),
  anchors as (
    select user_id,
      case
        when p_period=date_trunc('month',today_lagos)::date then
          case when bool_or(checkin_date=today_lagos) then today_lagos else today_lagos-1 end
        else month_end-1
      end as anchor
    from month_days group by user_id
  ),
  ranked_days as (
    select user_id,checkin_date,
      (row_number() over(partition by user_id order by checkin_date desc)-1)::integer as day_offset
    from month_days
  ),
  current_streaks as (
    select r.user_id,count(*)::integer as current_streak
    from ranked_days r join anchors a using(user_id)
    where r.checkin_date=a.anchor-r.day_offset
    group by r.user_id
  ),
  leaderboard as (
    select jsonb_agg(jsonb_build_object(
      'user_id',t.user_id,
      'name',coalesce(p.full_name,'Student'),
      'student_id',coalesce(p.student_id,''),
      'department',coalesce(p.department,''),
      'points',t.points,
      'days',t.days,
      'current_streak',coalesce(c.current_streak,0),
      'longest_streak',coalesce(l.longest_streak,0),
      'attained_at',t.attained_at
    ) order by t.points desc,coalesce(l.longest_streak,0) desc,t.attained_at asc) as rows
    from totals t
    left join public.profiles p on p.id=t.user_id
    left join longest l on l.user_id=t.user_id
    left join current_streaks c on c.user_id=t.user_id
  ),
  stats as (
    select count(*)::bigint as total_checkins,
      coalesce(sum(points),0)::bigint as total_points,
      count(distinct user_id)::bigint as active_users,
      count(*) filter(where checkin_date>=today_lagos-29 and checkin_date<=today_lagos)::bigint as checkins_30_days,
      count(distinct user_id) filter(where checkin_date>=today_lagos-29 and checkin_date<=today_lagos)::bigint as active_users_30_days
    from public.daily_checkins
  )
  select jsonb_build_object(
    'stats',(select to_jsonb(stats) from stats),
    'leaderboard',coalesce((select rows from leaderboard),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.prime_get_checkin_admin_dashboard(date) from public,anon,authenticated;
grant execute on function public.prime_get_checkin_admin_dashboard(date) to service_role;
