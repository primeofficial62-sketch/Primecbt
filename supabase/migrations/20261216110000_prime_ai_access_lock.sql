-- Lock student-facing PRIME AI behind approved test accounts and explicit Unlimited grants.
-- This gate is independent of the general Premium launch switch.
create or replace function public.prime_ai_access_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  email_value text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if uid is null then
    return false;
  end if;

  if exists (
    select 1 from public.premium_unlimited_users u where u.user_id = uid
  ) then
    return true;
  end if;

  if email_value <> '' and (
    exists (
      select 1
      from jsonb_array_elements_text(
        coalesce((select value from public.admin_settings where key = 'pro_test_emails'), '[]'::jsonb)
      ) as emails(email)
      where lower(emails.email) = email_value
    )
    or exists (
      select 1
      from jsonb_array_elements_text(
        coalesce((select value from public.admin_settings where key = 'premium_preview_emails'), '[]'::jsonb)
      ) as emails(email)
      where lower(emails.email) = email_value
    )
  ) then
    return true;
  end if;

  return false;
end;
$function$;

revoke all on function public.prime_ai_access_allowed() from public, anon;
grant execute on function public.prime_ai_access_allowed() to authenticated;

-- Legacy quota callers must not become a bypass around the new access policy.
create or replace function public.ai_use_quota(p_limit integer default 40)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
begin
  if auth.uid() is null or not public.prime_ai_access_allowed() then
    return jsonb_build_object(
      'allowed', false,
      'used', 0,
      'limit', 0,
      'unlimited', false,
      'code', 'AI_ACCESS_RESTRICTED'
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'used', 0,
    'limit', null,
    'unlimited', true
  );
end;
$function$;

revoke all on function public.ai_use_quota(integer) from public, anon;
grant execute on function public.ai_use_quota(integer) to authenticated;
