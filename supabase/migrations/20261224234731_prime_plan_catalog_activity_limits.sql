-- Expose non-sensitive plan quota and availability settings to the authenticated plan comparison UI.
create or replace function public.premium_plan_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public
as $function$
  select case when auth.uid() is null then '{}'::jsonb else jsonb_build_object(
    'plan_features', coalesce((select value from public.admin_settings where key='premium_plan_features'), '{}'::jsonb),
    'feature_flags', coalesce((select value from public.admin_settings where key='premium_feature_flags'), '{}'::jsonb),
    'activity_limits', coalesce((select value from public.admin_settings where key='premium_activity_limits'), '{}'::jsonb)
  ) end;
$function$;

revoke all on function public.premium_plan_catalog() from public, anon;
grant execute on function public.premium_plan_catalog() to authenticated;
