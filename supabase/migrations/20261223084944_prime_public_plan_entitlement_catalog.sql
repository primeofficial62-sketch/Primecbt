-- Read-only plan comparison payload for Manage Your Plan.
-- The student UI uses this to display the same features that Premium Management
-- actually grants, rather than stale marketing-only benefit strings.

create or replace function public.premium_plan_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public
as $function$
  select case when auth.uid() is null then '{}'::jsonb else jsonb_build_object(
    'plan_features', coalesce((select value from public.admin_settings where key='premium_plan_features'), '{}'::jsonb),
    'feature_flags', coalesce((select value from public.admin_settings where key='premium_feature_flags'), '{}'::jsonb)
  ) end;
$function$;

revoke all on function public.premium_plan_catalog() from public, anon;
grant execute on function public.premium_plan_catalog() to authenticated;
