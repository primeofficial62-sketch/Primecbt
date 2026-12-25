-- PRIME CBT: Basic students receive three Topic Practice attempts and three PDF AI attempts per Lagos day.
-- Pro, Elite, approved preview and Unlimited accounts retain Premium access without this Basic allowance cap.

do $migration$
declare
  v_rows integer;
begin
  update public.plan_limits
  set daily_limit = 3, max_questions = 10
  where plan = 'free' and feature = 'topic';
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Missing Basic Topic Practice plan_limits row';
  end if;

  update public.plan_limits
  set daily_limit = 3
  where plan = 'free' and feature = 'ai';
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Missing Basic AI plan_limits row';
  end if;
end;
$migration$;

-- Basic users may open the PDF AI assistant, with the server-enforced three-attempt
-- allowance above. The shared Premium feature switch can still disable this feature.
update public.admin_settings
set value = jsonb_set(
  coalesce(value, '{}'::jsonb),
  '{basic,ai_pdf_explanations}',
  'true'::jsonb,
  true
),
updated_at = now()
where key = 'premium_plan_features';

do $migration$
begin
  if not found then
    raise exception 'Missing premium_plan_features admin setting';
  end if;
end;
$migration$;
