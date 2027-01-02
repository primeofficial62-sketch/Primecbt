-- Paystack-only persistence for the NEW Supabase project.
-- Auth remains the identity source; non-payment application data stays in D1/Turso/R2.
create table if not exists public.admin_settings(key text primary key,value jsonb not null default '{}'::jsonb,updated_at timestamptz not null default now());
insert into public.admin_settings(key,value) values ('pro_mode','"live"'::jsonb),('paystack_live_emails','[]'::jsonb) on conflict(key) do nothing;
create table if not exists public.pro_packages(code text primary key,name text not null,price_kobo integer not null check(price_kobo>0),months integer not null check(months>0),active boolean not null default true,sort_order integer not null default 0,benefits jsonb not null default '[]'::jsonb,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
insert into public.pro_packages(code,name,price_kobo,months,sort_order,benefits) values ('pro_1m','Pro',150000,1,1,'["Full Pro access","One month of PRIME CBT Pro"]'::jsonb),('premium_3m','Elite',350000,3,2,'["Everything in Pro","Three months of PRIME CBT Pro"]'::jsonb) on conflict(code) do nothing;
create table if not exists public.pro_payments(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete restrict,reference text not null unique,plan_code text not null references public.pro_packages(code),months integer not null check(months>0),semester_id text,amount_kobo integer not null check(amount_kobo>0),charged_amount_kobo integer,package_name text not null,status text not null default 'initiated' check(status in ('initiated','pending','success','failed','abandoned','expired','refunded')),currency text not null default 'NGN',channel text,gateway_response text,raw jsonb not null default '{}'::jsonb,receipt_no text unique,paid_at timestamptz,verified_at timestamptz,expires_at timestamptz,receipt_email_status text not null default 'pending',receipt_email_sent_at timestamptz,receipt_email_claimed_at timestamptz,receipt_email_error text,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index if not exists pro_payments_user_created_idx on public.pro_payments(user_id,created_at desc);
create index if not exists pro_payments_status_created_idx on public.pro_payments(status,created_at);
create table if not exists public.pro_subscriptions(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,payment_id uuid not null references public.pro_payments(id) on delete restrict,reference text not null unique references public.pro_payments(reference),plan_code text not null references public.pro_packages(code),plan_name text not null,months integer not null check(months>0),amount_kobo bigint not null check(amount_kobo>=0),currency text not null default 'NGN',status text not null default 'active' check(status in ('active','superseded','expired','refunded')),starts_at timestamptz not null default now(),ends_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index if not exists pro_subscriptions_user_status_idx on public.pro_subscriptions(user_id,status,ends_at desc);
create table if not exists public.payment_webhook_events(id text primary key,event text not null,reference text,payload jsonb not null,processed_at timestamptz,error text,created_at timestamptz not null default now());
alter table public.pro_payments enable row level security;
alter table public.pro_subscriptions enable row level security;
alter table public.pro_packages enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.admin_settings enable row level security;
drop policy if exists "Users read own payments" on public.pro_payments;
drop policy if exists "Users can read own Paystack payments" on public.pro_payments;
create policy "Users read own Paystack payments" on public.pro_payments for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Users read own subscriptions" on public.pro_subscriptions;
drop policy if exists "Users can read own premium subscriptions" on public.pro_subscriptions;
create policy "Users read own Paystack subscriptions" on public.pro_subscriptions for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Authenticated users read active packages" on public.pro_packages;
drop policy if exists "Authenticated users can read active Pro packages" on public.pro_packages;
create policy "Authenticated users read active Paystack packages" on public.pro_packages for select to authenticated using (active);
drop policy if exists "Authenticated users read Paystack mode" on public.admin_settings;
create policy "Authenticated users read Paystack mode" on public.admin_settings for select to authenticated using (key='pro_mode');
revoke all on public.pro_payments,public.pro_subscriptions,public.payment_webhook_events,public.pro_packages,public.admin_settings from anon;
grant select on public.pro_payments,public.pro_subscriptions to authenticated;
grant select on public.pro_packages,public.admin_settings to authenticated;
grant all on public.pro_payments,public.pro_subscriptions,public.payment_webhook_events,public.pro_packages,public.admin_settings to service_role;
create or replace function public.pro_status() returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare uid uuid:=auth.uid(); mode text; sub record;
begin
 select coalesce(value #>> '{}','live') into mode from admin_settings where key='pro_mode'; mode:=coalesce(mode,'live');
 if uid is null then return jsonb_build_object('mode',mode,'plan','basic','plan_code',null,'is_pro',false,'is_unlimited',false,'can_subscribe',false,'can_manage',false,'plans','[]'::jsonb); end if;
 select * into sub from pro_subscriptions where user_id=uid and status='active' and (ends_at is null or ends_at>now()) order by ends_at desc nulls last limit 1;
 return jsonb_build_object('mode',mode,'premium_mode',mode,'plan',case when sub.id is null then 'basic' else 'pro' end,'plan_code',sub.plan_code,'plan_name',sub.plan_name,'plan_duration',case when sub.months=3 then '3 months' when sub.months=1 then 'monthly' else null end,'is_pro',sub.id is not null,'is_unlimited',false,'is_preview',false,'is_tester',false,'expires_at',sub.ends_at,'can_subscribe',sub.id is null and mode='live','can_manage',mode='live','show_coming_soon',false,'on_waitlist',false,'plans',coalesce((select jsonb_agg(jsonb_build_object('code',code,'name',name,'price',price_kobo/100,'price_kobo',price_kobo,'months',months,'duration',months||case when months=1 then ' month' else ' months' end,'benefits',benefits) order by sort_order) from pro_packages where active),'[]'::jsonb));
end $$;
revoke all on function public.pro_status() from public,anon;
grant execute on function public.pro_status() to authenticated;
create or replace function public.pro_mode() returns text language sql stable security invoker set search_path=public as $$ select coalesce((select value #>> '{}' from public.admin_settings where key='pro_mode'),'live'); $$;
revoke all on function public.pro_mode() from public,anon;
grant execute on function public.pro_mode() to authenticated,service_role;
revoke all on function public.handle_new_payment_profile() from public,anon,authenticated;

create or replace function public.expire_stale_pro_payments() returns integer language plpgsql security definer set search_path=public as $$ declare n integer; begin update pro_payments set status='expired',updated_at=now() where status in ('initiated','pending') and expires_at is not null and expires_at<now(); get diagnostics n=row_count; return n; end $$;
create or replace function public.mark_pro_payment(p_reference text,p_status text,p_gateway_response text default null) returns jsonb language plpgsql security definer set search_path=public as $$ declare p pro_payments; begin if p_status not in ('failed','abandoned','expired','refunded') then raise exception 'invalid payment status'; end if; update pro_payments set status=p_status,gateway_response=coalesce(p_gateway_response,gateway_response),updated_at=now() where reference=p_reference and status not in ('success','refunded') returning * into p; return jsonb_build_object('ok',p.id is not null,'status',p.status); end $$;
create or replace function public.finalize_pro_payment(p_reference text,p_amount_kobo integer,p_currency text,p_channel text,p_gateway_response text,p_raw jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare pay pro_payments; pk pro_packages; exp timestamptz; rno text; requested integer; verified_ref text; verified_status text; verified_currency text;
begin
 select * into pay from pro_payments where reference=p_reference for update;
 if not found then return jsonb_build_object('ok',false,'reason','unknown_reference'); end if;
 if pay.status='success' or pay.status='refunded' then select ends_at into exp from pro_subscriptions where reference=p_reference; return jsonb_build_object('ok',true,'already',true,'reference',pay.reference,'receipt_no',pay.receipt_no,'package_name',pay.package_name,'amount_kobo',pay.amount_kobo,'paid_at',pay.paid_at,'expires_at',exp); end if;
 select * into pk from pro_packages where code=pay.plan_code;
 requested:=coalesce(nullif(p_raw #>> '{verify,requested_amount}','')::integer,nullif(p_raw->>'requested_amount','')::integer,p_amount_kobo);
 verified_ref:=coalesce(p_raw #>> '{verify,reference}',p_raw->>'reference',p_reference);
 verified_status:=coalesce(p_raw #>> '{verify,status}',p_raw->>'status','success');
 verified_currency:=coalesce(p_raw #>> '{verify,currency}',p_raw->>'currency',p_currency);
 if verified_ref<>p_reference or verified_status<>'success' or requested<>pay.amount_kobo or p_amount_kobo<requested or coalesce(verified_currency,'NGN')<>pay.currency then update pro_payments set status='failed',gateway_response='amount_or_currency_mismatch',raw=coalesce(raw,'{}'::jsonb)||coalesce(p_raw,'{}'::jsonb),updated_at=now() where id=pay.id; return jsonb_build_object('ok',false,'reason','amount_or_currency_mismatch'); end if;
 rno:='PCBT-'||to_char(now() at time zone 'Africa/Lagos','YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 exp:=greatest(coalesce((select max(ends_at) from pro_subscriptions where user_id=pay.user_id and status='active'),now()),now())+make_interval(months=>pay.months);
 update pro_payments set status='success',paid_at=now(),verified_at=now(),channel=p_channel,gateway_response=p_gateway_response,charged_amount_kobo=p_amount_kobo,raw=coalesce(raw,'{}'::jsonb)||coalesce(p_raw,'{}'::jsonb),receipt_no=rno,updated_at=now() where id=pay.id;
 update pro_subscriptions set status='superseded',updated_at=now() where user_id=pay.user_id and status='active';
 insert into pro_subscriptions(user_id,payment_id,reference,plan_code,plan_name,months,amount_kobo,currency,status,starts_at,ends_at) values(pay.user_id,pay.id,pay.reference,pay.plan_code,coalesce(pk.name,pay.package_name),pay.months,pay.amount_kobo,pay.currency,'active',now(),exp) on conflict(reference) do update set status='active',ends_at=excluded.ends_at,updated_at=now();
 return jsonb_build_object('ok',true,'already',false,'reference',pay.reference,'receipt_no',rno,'package_name',pay.package_name,'amount_kobo',pay.amount_kobo,'charged_amount_kobo',p_amount_kobo,'paid_at',now(),'expires_at',exp);
end $$;
create or replace function public.record_pro_refund(p_reference text,p_refund_id text,p_amount_kobo integer,p_raw jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public as $$ declare p pro_payments; begin update pro_payments set status='refunded',raw=coalesce(raw,'{}'::jsonb)||jsonb_build_object('refund',p_raw,'refund_id',p_refund_id,'refund_amount_kobo',p_amount_kobo),updated_at=now() where reference=p_reference returning * into p; update pro_subscriptions set status='refunded',updated_at=now() where reference=p_reference; return jsonb_build_object('ok',p.id is not null); end $$;
revoke all on function public.expire_stale_pro_payments() from public,anon,authenticated;
revoke all on function public.mark_pro_payment(text,text,text) from public,anon,authenticated;
revoke all on function public.finalize_pro_payment(text,integer,text,text,text,jsonb) from public,anon,authenticated;
revoke all on function public.record_pro_refund(text,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.expire_stale_pro_payments() to service_role;
grant execute on function public.mark_pro_payment(text,text,text) to service_role;
grant execute on function public.finalize_pro_payment(text,integer,text,text,text,jsonb) to service_role;
grant execute on function public.record_pro_refund(text,text,integer,jsonb) to service_role;
