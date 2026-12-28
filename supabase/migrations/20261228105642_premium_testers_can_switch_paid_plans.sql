-- Approved test accounts may change between paid tiers while the payment
-- environment remains TEST. The current plan remains protected by the
-- paystack-init allowlist; Unlimited overrides remain non-purchasable.
do $migration$
declare
  v_def text;
  v_new text;
  v_old text := '''can_subscribe'',is_tester and m=''test'' and premium_mode=''test'' and not pro,';
  v_replacement text := '''can_subscribe'',is_tester and m=''test'' and premium_mode=''test'' and not unlimited_override,';
begin
  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  if position(v_old in v_def) = 0 then
    if position(v_replacement in v_def) > 0 then
      return;
    end if;
    raise exception 'Could not safely locate the Premium tester checkout eligibility expression.';
  end if;
  v_new := replace(v_def, v_old, v_replacement);
  execute v_new;
end;
$migration$;
