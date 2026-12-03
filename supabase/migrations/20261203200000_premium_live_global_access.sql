-- Make the single PRIME Premium Live switch the sole public-release gate.
-- Private mode grants Premium access only to the server-side preview allowlist.
-- Live mode grants all authenticated students access to enabled Premium features.
create or replace function public.premium_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  launch_mode text;
  preview_allowed boolean := false;
  paid_access boolean := false;
  flags jsonb;
begin
  select coalesce(value #>> '{}', 'off') into launch_mode
    from public.admin_settings where key = 'premium_launch_mode';
  launch_mode := coalesce(launch_mode, 'off');
  select coalesce(value, '{}'::jsonb) into flags
    from public.admin_settings where key = 'premium_feature_flags';
  flags := coalesce(flags, '{}'::jsonb);
  if uid is not null and launch_mode = 'private' and em <> '' then
    preview_allowed := exists (
      select 1 from jsonb_array_elements_text(
        coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)
      ) as emails(allowed_email) where lower(emails.allowed_email) = em
    );
  end if;
  if uid is not null and launch_mode = 'live' then
    paid_access := public.is_pro(uid);
  end if;
  return jsonb_build_object(
    'launch_mode', launch_mode,
    'is_preview', preview_allowed,
    'is_paid', paid_access,
    'can_view_premium', (uid is not null and (launch_mode = 'live' or preview_allowed)),
    'has_premium_access', (uid is not null and (launch_mode = 'live' or preview_allowed)),
    'feature_flags', flags
  );
end;
$function$;
revoke all on function public.premium_access_status() from public, anon;
grant execute on function public.premium_access_status() to authenticated;
