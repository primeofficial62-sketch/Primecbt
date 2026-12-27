create or replace function public.prime_get_checkin_dashboard()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := (now() at time zone 'Africa/Lagos')::date;
  total_points bigint := 0; total_days bigint := 0; current_streak bigint := 0; longest_streak bigint := 0; result jsonb; points_value integer := 10;
begin
  if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
  select coalesce(sum(points),0),count(*) into total_points,total_days from public.daily_checkins where user_id=uid;
  select greatest(0,least(10000,coalesce((value->>'points_per_day')::integer,10))) into points_value from public.admin_settings where key='daily_checkin_config';
  points_value:=coalesce(points_value,10);
  with ordered as (select checkin_date,row_number() over(order by checkin_date desc)-1 as n from public.daily_checkins where user_id=uid and checkin_date<=today)
  select count(*) into current_streak from ordered where checkin_date=(case when exists(select 1 from public.daily_checkins where user_id=uid and checkin_date=today) then today else today-1 end)-n::integer;
  with islands as (select checkin_date-row_number() over(order by checkin_date)::integer as grp from public.daily_checkins where user_id=uid)
  select coalesce(max(n),0) into longest_streak from (select count(*) n from islands group by grp) s;
  select jsonb_build_object(
    'checked_in_today',exists(select 1 from public.daily_checkins where user_id=uid and checkin_date=today),'points_per_day',points_value,
    'total_points',total_points,'total_days',total_days,'current_streak',current_streak,'longest_streak',longest_streak,
    'history',coalesce((select jsonb_agg(jsonb_build_object('date',checkin_date,'points',points) order by checkin_date desc) from (select checkin_date,points from public.daily_checkins where user_id=uid order by checkin_date desc limit 120) h),'[]'::jsonb),
    'leaderboard',coalesce((select jsonb_agg(jsonb_build_object('name',name,'points',points,'days',days,'rank',rank) order by rank) from (
      select coalesce(p.full_name,'PRIME CBT student') name,sum(d.points)::bigint points,count(*)::bigint days,
      row_number() over(order by sum(d.points) desc,count(*) desc,min(d.checkin_date) asc) rank
      from public.daily_checkins d left join public.profiles p on p.id=d.user_id group by d.user_id,p.full_name order by sum(d.points) desc,count(*) desc limit 20
    ) ranked),'[]'::jsonb),
    'awards',coalesce((select jsonb_agg(jsonb_build_object('reward_period',reward_period,'reward_title',reward_title,'status',status,'created_at',created_at,'delivered_at',delivered_at) order by reward_period desc)
      from public.daily_checkin_reward_awards where user_id=uid),'[]'::jsonb)
  ) into result;
  return result;
end; $$;
revoke all on function public.prime_get_checkin_dashboard() from public, anon, authenticated;
grant execute on function public.prime_get_checkin_dashboard() to authenticated;
