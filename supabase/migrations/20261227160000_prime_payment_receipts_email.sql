-- PRIME CBT payment receipt delivery state.
alter table public.pro_payments
  add column if not exists receipt_email_status text not null default 'pending',
  add column if not exists receipt_email_sent_at timestamptz,
  add column if not exists receipt_email_attempts integer not null default 0,
  add column if not exists receipt_email_error text,
  add column if not exists receipt_email_claimed_at timestamptz;

alter table public.pro_payments
  drop constraint if exists pro_payments_receipt_email_status_check;
alter table public.pro_payments
  add constraint pro_payments_receipt_email_status_check
  check (receipt_email_status in ('pending','sending','sent','failed'));

create or replace function public.claim_pro_payment_receipt_email(p_reference text)
returns setof public.pro_payments
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  return query
  update public.pro_payments
  set receipt_email_status = 'sending',
      receipt_email_claimed_at = now(),
      receipt_email_attempts = receipt_email_attempts + 1,
      receipt_email_error = null,
      updated_at = now()
  where reference = p_reference
    and status = 'success'
    and receipt_email_sent_at is null
    and (
      receipt_email_status in ('pending','failed')
      or (receipt_email_status = 'sending' and receipt_email_claimed_at < now() - interval '5 minutes')
    )
  returning *;
end;
$function$;

revoke all on function public.claim_pro_payment_receipt_email(text) from public, anon, authenticated;
grant execute on function public.claim_pro_payment_receipt_email(text) to service_role;
