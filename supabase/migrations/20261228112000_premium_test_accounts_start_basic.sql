-- Premium test accounts must start at Basic. Only verified paid plans or explicit
-- time-limited Pro/Elite grants may move a tester above Basic.
do $migration$
declare
  v_def text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  if position('else tier:=''elite''; end if;' in v_def) > 0 then
    v_new := replace(v_def, 'else tier:=''elite''; end if;', 'else tier:=''basic''; end if;');
  elsif position('else tier:=''basic''; end if;' in v_def) > 0 then
    v_new := v_def;
  else
    raise exception 'Could not safely locate the Premium test-account default tier branch.';
  end if;
  execute v_new;

  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_new := v_def;
  v_new := replace(v_new, 'pro:=is_tester;', 'pro:=coalesce(premium_status->>''plan_tier'',''basic'') in (''pro'',''elite'') or unlimited_override;');
  v_new := replace(v_new, 'when is_tester then ''pro_1m''', 'when pro then ''pro_1m''');
  v_new := replace(v_new, 'when is_tester and not paid_access then ''Premium Test Access''', 'when pro and not paid_access then ''Premium Test Access''');
  v_new := replace(v_new, 'when is_tester and not paid_access then ''Test access''', 'when pro and not paid_access then ''Test access''');
  v_new := replace(v_new, 'and not paid_access and not unlimited_override,', 'and not pro,');
  if v_new = v_def then
    if position('pro:=coalesce(premium_status' in v_def) = 0 then
      raise exception 'Could not safely update tester plan reporting.';
    end if;
  end if;
  execute v_new;
end;
$migration$;
