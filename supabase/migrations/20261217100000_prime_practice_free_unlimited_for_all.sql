-- PRIME CBT: make the entire Practice section free and unlimited for every signed-in student.
-- This deliberately does not grant unrelated AI, offline, analytics, or other Premium features.

create or replace function public.prime_full_practice_access()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select auth.uid() is not null;
$function$;

revoke all on function public.prime_full_practice_access() from public, anon;
grant execute on function public.prime_full_practice_access() to authenticated;

-- Expose practice-only entitlements so the existing setup and direct-link checks
-- permit every practice mode for every signed-in student.
create or replace function public.premium_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  flags jsonb;
begin
  select coalesce(value, '{}'::jsonb)
    into flags
    from public.admin_settings
   where key = 'premium_feature_flags';
  flags := coalesce(flags, '{}'::jsonb) || jsonb_build_object(
    'unlimited_practice', true,
    'full_mock_exams', true,
    'advanced_practice_modes', true
  );

  return jsonb_build_object(
    'launch_mode', coalesce((select value #>> '{}' from public.admin_settings where key = 'premium_launch_mode'), 'private'),
    'is_preview', false,
    'is_paid', false,
    'is_unlimited', false,
    'can_view_premium', uid is not null,
    'has_premium_access', false,
    'free_access', false,
    'feature_flags', flags
  );
end;
$function$;

revoke all on function public.premium_access_status() from public, anon;
grant execute on function public.premium_access_status() to authenticated;

-- Remove daily practice-session and per-session question ceilings from quota responses.
-- AI quota settings and all non-practice entitlements remain unchanged.
create or replace function public.my_quota_usage()
returns jsonb
language sql
security definer
set search_path = public
as $function$
  select jsonb_build_object(
    'plan', 'basic',
    'unlimited', false,
    'free_access', false,
    'ai_used', (
      select count(*)
        from public.ai_quota_ledger
       where user_id = auth.uid()
         and usage_date = (now() at time zone 'Africa/Lagos')::date
         and (status = 'success' or (status = 'reserved' and created_at > now() - interval '2 minutes'))
    ),
    'sessions', '{}'::jsonb,
    'limits', '{}'::jsonb
  );
$function$;

revoke all on function public.my_quota_usage() from public, anon;
grant execute on function public.my_quota_usage() to authenticated;
