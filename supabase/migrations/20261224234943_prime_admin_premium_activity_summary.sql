-- Admin-only aggregate view of Premium feature usage over the selected reporting window.
create or replace function public.prime_admin_premium_activity_summary(p_since date default (current_date - 29))
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'feature_key', usage.feature_key,
    'plan_tier', usage.plan_tier,
    'events', usage.events,
    'units', usage.units
  ) order by usage.feature_key, usage.plan_tier), '[]'::jsonb)
  from (
    select u.feature_key, u.plan_tier,
      count(*)::integer as events,
      coalesce(sum(u.usage_units), 0)::integer as units
    from public.premium_activity_usage u
    where u.created_at >= ((coalesce(p_since, current_date - 29)::timestamp) at time zone 'Africa/Lagos')
    group by u.feature_key, u.plan_tier
  ) usage;
$function$;

revoke all on function public.prime_admin_premium_activity_summary(date) from public, anon, authenticated;
grant execute on function public.prime_admin_premium_activity_summary(date) to service_role;
