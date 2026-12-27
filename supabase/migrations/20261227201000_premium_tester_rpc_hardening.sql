-- Close legacy Premium paths that could bypass the tester-only entitlement gate.

create or replace function public.prime_premium_feature_allowed(p_feature_key text)
returns boolean
language plpgsql
stable
security definer
set search_path to ''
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

  -- Legacy 24-hour expiry grace must never grant Premium to a non-tester.
  if coalesce((status ->> 'is_preview')::boolean, false) is not true then
    return false;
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

create or replace function public.join_pro_waitlist()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if coalesce((public.premium_access_status()->>'is_preview')::boolean,false) is not true then
    return jsonb_build_object('ok',false,'reason','not_allowed');
  end if;
  insert into public.pro_waitlist(user_id, email)
    values (uid, auth.jwt() ->> 'email')
    on conflict (user_id) do nothing;
  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.pro_test_purchase(p_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  pk record;
begin
  if uid is null then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if public.pro_mode() <> 'test'
    or coalesce((public.premium_access_status()->>'is_preview')::boolean,false) is not true then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  select * into pk from public.pro_packages where code = p_code and active;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_package'); end if;
  return public.activate_pro_package(uid, 'TEST-' || replace(gen_random_uuid()::text, '-', ''),
    p_code, pk.price_kobo, jsonb_build_object('test', true));
end;
$function$;

revoke all on function public.prime_premium_feature_allowed(text) from public, anon;
grant execute on function public.prime_premium_feature_allowed(text) to authenticated, service_role;
revoke all on function public.join_pro_waitlist() from public, anon;
grant execute on function public.join_pro_waitlist() to authenticated, service_role;
revoke all on function public.pro_test_purchase(text) from public, anon;
grant execute on function public.pro_test_purchase(text) to authenticated, service_role;
