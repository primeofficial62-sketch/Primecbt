create or replace function public.prime_practice_question_limit()
returns integer language plpgsql stable security definer set search_path = '' as $function$
declare
  uid uuid := auth.uid();
  status jsonb;
  tier text := 'basic';
  config jsonb := '{}'::jsonb;
  plan_config jsonb := '{}'::jsonb;
  profile_plan_code text;
  question_limit integer;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  status := public.premium_access_status();
  if public.prime_premium_feature_allowed('unlimited_practice') then
    if coalesce((status ->> 'is_unlimited')::boolean, false) then return null; end if;
    tier := coalesce(status ->> 'plan_tier', 'basic');
    if tier not in ('pro','elite') then
      select p.plan_code into profile_plan_code from public.profiles p where p.id = uid;
      tier := case when profile_plan_code = 'premium_3m' then 'elite' else 'pro' end;
    end if;
  end if;
  select coalesce(value, '{}'::jsonb) into config from public.admin_settings where key = 'premium_activity_limits';
  plan_config := coalesce(config -> 'unlimited_practice' -> 'plans' -> tier, '{}'::jsonb);
  if plan_config = '{}'::jsonb then return case when tier = 'basic' then 10 else null end; end if;
  if tier = 'basic' then
    question_limit := nullif(plan_config ->> 'limit', '')::integer;
    return greatest(1, least(500, coalesce(question_limit, 10)));
  end if;
  if coalesce((plan_config ->> 'unlimited')::boolean, true) then return null; end if;
  question_limit := nullif(plan_config ->> 'limit', '')::integer;
  return greatest(1, least(500, coalesce(question_limit, 10)));
end;
$function$;

revoke all on function public.prime_practice_question_limit() from public, anon;
grant execute on function public.prime_practice_question_limit() to authenticated;
