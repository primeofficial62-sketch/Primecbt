alter table public.pro_payments
  add column if not exists charged_amount_kobo integer;

update public.pro_payments
set charged_amount_kobo = coalesce(
  nullif(raw #>> '{verify,amount}', '')::integer,
  amount_kobo
)
where charged_amount_kobo is null and status = 'success';

create or replace function public.finalize_pro_payment(
  p_reference text,
  p_amount_kobo integer,
  p_currency text,
  p_channel text,
  p_gateway_response text,
  p_raw jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  pay record;
  pk record;
  exp timestamptz;
  rno text;
  em text;
  requested_kobo integer;
  verified_ref text;
  verified_status text;
  verified_currency text;
begin
  select * into pay from pro_payments where reference = p_reference for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_reference'); end if;
  select * into pk from pro_packages where code = pay.plan_code;
  select email into em from auth.users where id = pay.user_id;

  if pay.status = 'success' or pay.status = 'refunded' then
    select plan_expires_at into exp from profiles where id = pay.user_id;
    return jsonb_build_object('ok', true, 'already', true, 'reference', pay.reference, 'receipt_no', pay.receipt_no,
      'package_name', pay.package_name, 'amount_kobo', pay.amount_kobo,
      'charged_amount_kobo', coalesce(pay.charged_amount_kobo, pay.amount_kobo),
      'paid_at', pay.paid_at, 'expires_at', exp, 'email', em);
  end if;

  requested_kobo := coalesce(
    nullif(p_raw #>> '{verify,requested_amount}', '')::integer,
    nullif(p_raw ->> 'requested_amount', '')::integer,
    p_amount_kobo
  );
  verified_ref := coalesce(p_raw #>> '{verify,reference}', p_raw ->> 'reference', p_reference);
  verified_status := coalesce(p_raw #>> '{verify,status}', p_raw ->> 'status', 'success');
  verified_currency := coalesce(p_raw #>> '{verify,currency}', p_raw ->> 'currency', p_currency);

  -- Paystack may charge the customer a gateway fee on top of the requested
  -- plan amount. Match requested_amount to our package price and record the
  -- actual amount separately; never accept a short payment.
  if verified_ref <> p_reference or verified_status <> 'success'
     or requested_kobo <> pay.amount_kobo
     or p_amount_kobo < requested_kobo
     or coalesce(verified_currency, 'NGN') <> pay.currency then
    update pro_payments set status = 'failed', gateway_response = 'amount_or_currency_mismatch',
      raw = coalesce(pay.raw, '{}'::jsonb) || coalesce(p_raw, '{}'::jsonb) ||
        jsonb_build_object('gateway_environment', coalesce(pay.raw->>'gateway_environment', p_raw->>'gateway_environment')),
      updated_at = now() where id = pay.id;
    return jsonb_build_object('ok', false, 'reason', 'amount_or_currency_mismatch');
  end if;

  rno := 'PCBT-' || to_char(now() at time zone 'Africa/Lagos', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  update pro_payments set status = 'success', paid_at = now(), verified_at = now(), channel = p_channel,
    gateway_response = p_gateway_response, charged_amount_kobo = p_amount_kobo,
    raw = coalesce(pay.raw, '{}'::jsonb) || coalesce(p_raw, '{}'::jsonb) ||
      jsonb_build_object('gateway_environment', coalesce(pay.raw->>'gateway_environment', p_raw->>'gateway_environment')),
    receipt_no = rno, updated_at = now() where id = pay.id;

  select greatest(coalesce(plan_expires_at, now()), now()) + make_interval(months => pay.months)
    into exp from profiles where id = pay.user_id;
  update profiles set plan = 'pro', plan_code = pay.plan_code, plan_expires_at = exp,
    plan_semester_id = null where id = pay.user_id;

  update pro_subscriptions set status = 'superseded', updated_at = now()
    where user_id = pay.user_id and status = 'active';
  insert into pro_subscriptions
    (user_id,payment_id,reference,plan_code,plan_name,months,amount_kobo,currency,status,starts_at,ends_at)
  values
    (pay.user_id,pay.id,pay.reference,pay.plan_code,coalesce(pk.name,pay.package_name),
     pay.months,pay.amount_kobo,pay.currency,'active',now(),exp)
  on conflict (reference) do update set
    status='active', plan_code=excluded.plan_code, plan_name=excluded.plan_name,
    months=excluded.months, amount_kobo=excluded.amount_kobo, currency=excluded.currency,
    starts_at=excluded.starts_at, ends_at=excluded.ends_at, updated_at=now();

  insert into notifications (user_id, title, body, type, send_email)
  values (pay.user_id, 'Payment confirmed! You are now on Prime ' || coalesce(pk.name, pay.package_name),
    'Your package is active for ' || pay.months || case when pay.months = 1 then ' month' else ' months' end ||
    ' from payment confirmation. Receipt: ' || rno, 'announcement', false);
  return jsonb_build_object('ok', true, 'already', false, 'reference', pay.reference, 'receipt_no', rno,
    'package_name', pay.package_name, 'amount_kobo', pay.amount_kobo, 'charged_amount_kobo', p_amount_kobo,
    'paid_at', now(), 'expires_at', exp, 'email', em);
end;
$function$;

-- The finalizer is a privileged server-side operation. Only service_role callers
-- (the verified Paystack Edge Functions) may activate a subscription.
revoke all on function public.finalize_pro_payment(text, integer, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.finalize_pro_payment(text, integer, text, text, text, jsonb)
  to service_role;
