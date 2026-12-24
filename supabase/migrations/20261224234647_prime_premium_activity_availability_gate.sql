-- Make the activity availability switch visible to all page-level entitlement checks.
create or replace function public.prime_premium_feature_allowed(p_feature_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  uid uuid := auth.uid();
  status jsonb;
  feature_config jsonb := '{}'::jsonb;
  launch_mode text := 'off';
  global_flags jsonb := '{}'::jsonb;
  plan_features jsonb := '{}'::jsonb;
  profile_plan text;
  profile_plan_code text;
  profile_expires_at timestamptz;
  tier text := 'pro';
begin
  if uid is null or p_feature_key is null then return false; end if;
  select coalesce(value -> p_feature_key, '{}'::jsonb) into feature_config
    from public.admin_settings where key = 'premium_activity_limits';
  if coalesce((feature_config ->> 'enabled')::boolean, true) = false then
    return false;
  end if;

  status := public.premium_access_status();
  if coalesce((status -> 'feature_flags' ->> p_feature_key)::boolean, false) then
    return true;
  end if;

  if coalesce(feature_config ->> 'expiry_behavior', 'block') <> 'grace_24h' then
    return false;
  end if;

  select p.plan, p.plan_code, p.plan_expires_at
    into profile_plan, profile_plan_code, profile_expires_at
    from public.profiles p where p.id = uid;
  tier := case when profile_plan_code = 'premium_3m' then 'elite' else 'pro' end;
  select coalesce(value #>> '{}', 'off') into launch_mode
    from public.admin_settings where key = 'premium_launch_mode';
  select coalesce(value, '{}'::jsonb) into global_flags
    from public.admin_settings where key = 'premium_feature_flags';
  select coalesce(value, '{}'::jsonb) into plan_features
    from public.admin_settings where key = 'premium_plan_features';

  return profile_plan = 'pro'
    and profile_expires_at is not null
    and profile_expires_at <= now()
    and profile_expires_at > now() - interval '24 hours'
    and launch_mode in ('test','live')
    and coalesce((global_flags ->> p_feature_key)::boolean, false)
    and coalesce((plan_features -> tier ->> p_feature_key)::boolean, false);
end;
$function$;

revoke all on function public.prime_premium_feature_allowed(text) from public, anon;
grant execute on function public.prime_premium_feature_allowed(text) to authenticated;
