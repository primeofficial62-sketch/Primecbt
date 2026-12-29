-- Approved PRIME CBT test accounts must behave as Basic users.
-- Preserve the tester allowlist for admin identification, but remove all premium,
-- Unlimited, Coming Soon, and quota-bypass privileges from those accounts.

do $migration$
declare
  v_def text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.plan_tier(uuid)'::regprocedure);
  if position('public.prime_is_test_account(uid)' in v_def) = 0 then
    v_new := replace(v_def,
      'if uid is null then return ''basic''; end if;',
      'if uid is null then return ''basic''; end if; if public.prime_is_test_account(uid) then return ''basic''; end if;');
    if v_new = v_def then raise exception 'plan_tier guard insertion did not match'; end if;
    execute v_new;
  end if;

  v_def := pg_get_functiondef('public.is_pro(uuid)'::regprocedure);
  if position('not public.prime_is_test_account(uid)' in v_def) = 0 then
    v_new := replace(v_def,
      'select uid is not null and uid=auth.uid() and (',
      'select uid is not null and uid=auth.uid() and not public.prime_is_test_account(uid) and (');
    if v_new = v_def then raise exception 'is_pro guard insertion did not match'; end if;
    execute v_new;
  end if;

  v_def := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  v_new := v_def;
  if position('has_access:=not tester and (unlimited_access or case' in v_new) = 0 then
    v_new := replace(v_new,
      'has_access:=unlimited_access or tester or case',
      'has_access:=not tester and (unlimited_access or case');
    v_new := replace(v_new,
      E'  end;\n  select g.plan_tier',
      E'  end);\n  select g.plan_tier');
    v_new := replace(v_new,
      'if (tester or launch_mode=''live'') and exists(',
      'if (not tester and launch_mode=''live'') and exists(');
    v_new := replace(v_new,
      '''is_preview'',tester,''is_test'',tester,',
      '''is_preview'',false,''is_test'',false,');
    v_new := replace(v_new,
      '''is_paid'',paid_access,''is_unlimited'',unlimited_access,',
      '''is_paid'',(not tester and paid_access),''is_unlimited'',(not tester and unlimited_access),');
    v_new := replace(v_new,
      '''can_view_premium'',(launch_mode in (''test'',''live'') or tester or unlimited_access),',
      '''can_view_premium'',(not tester and (launch_mode in (''test'',''live'') or unlimited_access)),');
    v_new := replace(v_new,
      '''has_premium_access'',(paid_access or unlimited_access or tester or launch_mode=''live''),',
      '''has_premium_access'',(not tester and (paid_access or unlimited_access or launch_mode=''live'')),');
  end if;
  if position('free_keys text[] := array[]::text[];' in v_new) = 0 then
    v_new := replace(v_new,
      'free_keys text[] := array[''unlimited_practice'',''full_mock_exams'',''advanced_practice_modes''];',
      'free_keys text[] := array[]::text[];');
  end if;
  if v_new <> v_def then execute v_new; end if;

  v_def := pg_get_functiondef('public.pro_test_purchase(text)'::regprocedure);
  if position('basic_test_account_only' in v_def) = 0 then
    v_new := replace(v_def,
      'if uid is null then return jsonb_build_object(''ok'', false, ''reason'', ''auth''); end if;',
      'if uid is null then return jsonb_build_object(''ok'', false, ''reason'', ''auth''); end if; if public.prime_is_test_account(uid) then return jsonb_build_object(''ok'', false, ''reason'', ''basic_test_account_only''); end if;');
    if v_new = v_def then raise exception 'pro_test_purchase guard insertion did not match'; end if;
    execute v_new;
  end if;
end
$migration$;

update public.profiles p
set plan='basic', plan_code=null, plan_expires_at=null
where p.id in (
  select u.id from auth.users u
  where lower(trim(u.email)) in (
    select lower(trim(e.email))
    from public.admin_settings s
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(s.value)='array' then s.value else '[]'::jsonb end
    ) e(email)
    where s.key='premium_preview_emails'
  )
);

delete from public.premium_unlimited_users u
where u.user_id in (
  select a.id from auth.users a
  where lower(trim(a.email)) in (
    select lower(trim(e.email))
    from public.admin_settings s
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(s.value)='array' then s.value else '[]'::jsonb end
    ) e(email)
    where s.key='premium_preview_emails'
  )
);
