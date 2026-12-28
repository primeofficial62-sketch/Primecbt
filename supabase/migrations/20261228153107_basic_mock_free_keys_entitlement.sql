-- Basic Mock Exams are free, but Basic practice must remain capped at 10.
-- Unlimited Practice and Weak Topics remain Premium-only.
do $migration$
declare
  v_definition text;
  v_old text := 'free_keys text[] := array[''unlimited_practice'',''full_mock_exams'',''advanced_practice_modes''];';
  v_new text := 'free_keys text[] := array[''full_mock_exams''];';
begin
  v_definition := pg_get_functiondef('public.premium_access_status()'::regprocedure);
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not locate Basic entitlement override in premium_access_status';
  end if;
end;
$migration$;
