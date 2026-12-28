-- Persist one subscription history row for every successfully verified PRIME CBT Premium payment.
-- Payment verification and entitlement activation remain server-side and idempotent.

create table if not exists public.pro_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  payment_id uuid not null references public.pro_payments(id) on delete restrict,
  reference text not null unique,
  plan_code text not null,
  plan_name text not null,
  months integer not null check (months > 0),
  amount_kobo bigint not null check (amount_kobo >= 0),
  currency text not null default 'NGN',
  status text not null default 'active' check (status in ('active','superseded','expired','refunded')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pro_subscriptions_user_created_idx
  on public.pro_subscriptions(user_id, created_at desc);
create index if not exists pro_subscriptions_user_status_idx
  on public.pro_subscriptions(user_id, status, ends_at desc);

alter table public.pro_subscriptions enable row level security;
drop policy if exists "Users can read own premium subscriptions" on public.pro_subscriptions;
create policy "Users can read own premium subscriptions"
  on public.pro_subscriptions for select to authenticated
  using (auth.uid() = user_id);
revoke all on public.pro_subscriptions from anon;
grant select on public.pro_subscriptions to authenticated;
grant all on public.pro_subscriptions to service_role;

-- Backfill a durable history for payments already marked successful.
with ranked as (
  select p.*,
    row_number() over (partition by p.user_id order by p.paid_at desc nulls last, p.created_at desc) as rn,
    pr.plan_code as current_plan_code,
    pr.plan_expires_at
  from public.pro_payments p
  left join public.profiles pr on pr.id = p.user_id
  where p.status = 'success'
)
insert into public.pro_subscriptions
  (user_id,payment_id,reference,plan_code,plan_name,months,amount_kobo,currency,status,starts_at,ends_at)
select user_id,id,reference,plan_code,coalesce(package_name,plan_code),months,amount_kobo,
  coalesce(currency,'NGN'),
  case when rn=1 and plan_code=current_plan_code and plan_expires_at > now()
    then 'active' else 'superseded' end,
  coalesce(paid_at,created_at),
  case when rn=1 and plan_code=current_plan_code then plan_expires_at else null end
from ranked
on conflict (reference) do nothing;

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
begin
  select * into pay from pro_payments where reference = p_reference for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_reference'); end if;
  select * into pk from pro_packages where code = pay.plan_code;
  select email into em from auth.users where id = pay.user_id;
  if pay.status = 'success' or pay.status = 'refunded' then
    select plan_expires_at into exp from profiles where id = pay.user_id;
    return jsonb_build_object('ok', true, 'already', true, 'reference', pay.reference, 'receipt_no', pay.receipt_no,
      'package_name', pay.package_name, 'amount_kobo', pay.amount_kobo, 'paid_at', pay.paid_at, 'expires_at', exp, 'email', em);
  end if;
  if p_amount_kobo <> pay.amount_kobo or coalesce(p_currency, 'NGN') <> pay.currency then
    update pro_payments set status = 'failed', gateway_response = 'amount_or_currency_mismatch', raw = p_raw, updated_at = now() where id = pay.id;
    return jsonb_build_object('ok', false, 'reason', 'amount_mismatch');
  end if;
  rno := 'PCBT-' || to_char(now() at time zone 'Africa/Lagos', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  update pro_payments set status = 'success', paid_at = now(), verified_at = now(), channel = p_channel,
    gateway_response = p_gateway_response, raw = p_raw, receipt_no = rno, updated_at = now() where id = pay.id;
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
     pay.months,pay.amount_kobo,coalesce(pay.currency,'NGN'),'active',now(),exp)
  on conflict (reference) do update set
    status='active', plan_code=excluded.plan_code, plan_name=excluded.plan_name,
    months=excluded.months, amount_kobo=excluded.amount_kobo, currency=excluded.currency,
    starts_at=excluded.starts_at, ends_at=excluded.ends_at, updated_at=now();

  insert into notifications (user_id, title, body, type, send_email)
  values (pay.user_id, 'Payment confirmed! You are now on Prime ' || coalesce(pk.name, pay.package_name),
    'Your package is active for ' || pay.months || case when pay.months = 1 then ' month' else ' months' end ||
    ' from payment confirmation. Receipt: ' || rno, 'announcement', false);
  return jsonb_build_object('ok', true, 'already', false, 'reference', pay.reference, 'receipt_no', rno,
    'package_name', pay.package_name, 'amount_kobo', pay.amount_kobo, 'paid_at', now(), 'expires_at', exp, 'email', em);
end;
$function$;

create or replace function public.mark_pro_subscription_refunded()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status = 'refunded' and old.status is distinct from new.status then
    update public.pro_subscriptions set status='refunded', updated_at=now()
    where reference=new.reference;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_mark_pro_subscription_refunded on public.pro_payments;
create trigger trg_mark_pro_subscription_refunded
  after update of status on public.pro_payments
  for each row execute function public.mark_pro_subscription_refunded();
