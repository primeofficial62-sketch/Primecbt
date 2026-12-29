-- Approved testers can see and use the Basic/Pro/Elite plan surfaces in TEST mode.
-- Ordinary users remain locked; Unlimited users retain their explicit override.
do $migration$
declare
  v_def text;
  v_start integer;
  v_suffix text;
  v_old text := 'premium_mode=''live''';
  v_new text := '(premium_mode=''live'' or (premium_mode=''test'' and (is_tester or unlimited_override)))';
begin
  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_start := position('  return jsonb_build_object(' in v_def);
  if v_start=0 then raise exception 'Could not locate Premium plan status response'; end if;
  v_suffix := substring(v_def from v_start);
  if position(v_new in v_suffix)=0 then
    if position(v_old in v_suffix)=0 then raise exception 'Could not locate plan visibility gates'; end if;
    v_suffix := replace(v_suffix,v_old,v_new);
    v_def := substring(v_def from 1 for v_start - 1) || v_suffix;
    execute v_def;
  end if;
end;
$migration$;
