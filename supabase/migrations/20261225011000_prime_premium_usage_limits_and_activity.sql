-- PRIME CBT Premium Phase 4: per-feature usage accounting and plan quotas.
-- Ordinary CBT practice is intentionally excluded and remains unlimited for every signed-in student.

create table if not exists public.premium_usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  feature_key text not null,
  plan_tier text not null check (plan_tier in ('basic','pro','elite')),
  created_at timestamptz not null default now()
);
create index if not exists premium_usage_events_user_feature_time_idx
  on public.premium_usage_events (user_id, feature_key, created_at desc);
create index if not exists premium_usage_events_time_feature_idx
  on public.premium_usage_events (created_at desc, feature_key);
alter table public.premium_usage_events enable row level security;
revoke all on public.premium_usage_events from anon, authenticated;

insert into public.admin_settings(key,value,updated_at)
values ('premium_usage_limits','{}'::jsonb,now())
on conflict (key) do nothing;

create or replace function public.prime_consume_premium_usage(p_feature_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid uuid := auth.uid();
  v_status jsonb;
  v_tier text := 'basic';
  v_flags jsonb := '{}'::jsonb;
  v_limits jsonb := '{}'::jsonb;
  v_rule jsonb := '{}'::jsonb;
  v_limit integer := null;
  v_period text := 'day';
  v_since timestamptz;
  v_used integer := 0;
  v_allowed boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('allowed',false,'code','AUTH_REQUIRED');
  end if;
  if p_feature_key is null or length(p_feature_key) > 80 or p_feature_key !~ '^[a-z][a-z0-9_]*$'
     or p_feature_key in ('unlimited_practice','full_mock_exams','advanced_practice_modes') then
    return jsonb_build_object('allowed',false,'code','INVALID_FEATURE');
  end if;

  v_status := public.premium_access_status();
  v_flags := coalesce(v_status -> 'feature_flags','{}'::jsonb);
  v_tier := case when v_status ->> 'plan_tier' in ('basic','pro','elite') then v_status ->> 'plan_tier' else 'basic' end;
  v_allowed := coalesce((v_flags ->> p_feature_key)::boolean,false);
  if not v_allowed then
    return jsonb_build_object('allowed',false,'code','PREMIUM_FEATURE_RESTRICTED','feature',p_feature_key,'plan_tier',v_tier);
  end if;

  select coalesce(value,'{}'::jsonb) into v_limits
  from public.admin_settings where key='premium_usage_limits';
  v_rule := coalesce(v_limits -> v_tier -> p_feature_key,'{}'::jsonb);
  if jsonb_typeof(v_rule) = 'object' and jsonb_typeof(v_rule -> 'limit') = 'number' then
    v_limit := greatest(0,least(10000,(v_rule ->> 'limit')::integer));
  end if;
  v_period := case when v_rule ->> 'period' = 'month' then 'month' else 'day' end;
  v_since := case when v_period='month'
    then date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'
    else date_trunc('day',now() at time zone 'UTC') at time zone 'UTC' end;

  -- Serialize the same user's same feature so simultaneous requests cannot overspend a quota.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_feature_key,0));
  select count(*)::integer into v_used
  from public.premium_usage_events
  where user_id=v_uid and feature_key=p_feature_key and created_at >= v_since;

  if v_limit is not null and v_used >= v_limit then
    return jsonb_build_object('allowed',false,'code','PREMIUM_USAGE_LIMIT_REACHED',
      'feature',p_feature_key,'plan_tier',v_tier,'used',v_used,'limit',v_limit,'period',v_period,'remaining',0);
  end if;

  insert into public.premium_usage_events(user_id,feature_key,plan_tier)
  values(v_uid,p_feature_key,v_tier);
  v_used := v_used + 1;
  return jsonb_build_object('allowed',true,'code','OK','feature',p_feature_key,'plan_tier',v_tier,
    'used',v_used,'limit',v_limit,'period',v_period,
    'remaining',case when v_limit is null then null else greatest(0,v_limit-v_used) end,
    'unlimited',v_limit is null);
end;
$function$;
revoke all on function public.prime_consume_premium_usage(text) from public, anon;
grant execute on function public.prime_consume_premium_usage(text) to authenticated;
