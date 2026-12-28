create table if not exists public.referral_reward_points (
 id uuid primary key default gen_random_uuid(),
 referral_id uuid not null unique references public.referrals(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 points integer not null check (points between 1 and 10000),
 status text not null default 'active' check (status in ('active','reversed')),
 created_at timestamptz not null default now(),
 reversed_at timestamptz
);
alter table public.referral_reward_points enable row level security;
revoke all on public.referral_reward_points from anon, authenticated;
grant all on public.referral_reward_points to service_role;
create index if not exists referral_reward_points_user_idx on public.referral_reward_points(user_id,status,created_at desc);

create or replace function public.prime_deliver_referral_reward(p_referral_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.referrals%rowtype; p record; days_value integer; points_value integer; expiry timestamptz;
begin
  select * into r from public.referrals where id=p_referral_id for update;
  if not found then raise exception 'Referral record not found.'; end if;
  if r.reward_status='delivered' then return jsonb_build_object('ok',true,'already',true,'reward_type',r.reward_type); end if;
  if r.reward_status<>'approved' then raise exception 'Only approved referral rewards can be delivered.'; end if;
  if r.reward_type='pro_days' then
    days_value:=greatest(1,least(365,floor(coalesce(r.reward_value,7))::integer));
    select plan,plan_code,plan_expires_at into p from public.profiles where id=r.referrer_user_id for update;
    if not found then raise exception 'Referrer profile not found.'; end if;
    expiry:=greatest(coalesce(p.plan_expires_at,now()),now())+make_interval(days=>days_value);
    update public.profiles set plan=case when p.plan_expires_at>now() and p.plan in ('pro','elite') then p.plan else 'pro' end,
      plan_code=case when p.plan_expires_at>now() and p.plan in ('pro','elite') then p.plan_code else 'pro_1m' end,
      plan_expires_at=expiry where id=r.referrer_user_id;
  elsif r.reward_type='points' then
    points_value:=greatest(1,least(10000,floor(coalesce(r.reward_value,1))::integer));
    insert into public.referral_reward_points(referral_id,user_id,points) values(r.id,r.referrer_user_id,points_value)
    on conflict (referral_id) do nothing;
  elsif r.reward_type<>'benefit' then raise exception 'Unsupported referral reward type.';
  end if;
  update public.referrals set reward_status='delivered',status='rewarded',reward_delivered_at=now(),updated_at=now() where id=r.id;
  return jsonb_build_object('ok',true,'already',false,'reward_type',r.reward_type,'reward_value',r.reward_value);
end; $$;
revoke all on function public.prime_deliver_referral_reward(uuid) from public, anon, authenticated;
grant execute on function public.prime_deliver_referral_reward(uuid) to service_role;

create or replace function public.prime_get_referral_dashboard()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); code_value text; result jsonb;
begin
  if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
  insert into public.referral_codes(user_id,code) values(uid,lower(replace(gen_random_uuid()::text,'-',''))) on conflict (user_id) do nothing;
  select code into code_value from public.referral_codes where user_id=uid;
  select jsonb_build_object('code',code_value,'clicks',(select count(*) from public.referral_clicks where code=code_value),
    'registrations',(select count(*) from public.referrals where referrer_user_id=uid),
    'verified',(select count(*) from public.referrals where referrer_user_id=uid and status in ('verified','converted','rewarded')),
    'conversions',(select count(*) from public.referrals where referrer_user_id=uid and status in ('converted','rewarded')),
    'pending_rewards',(select count(*) from public.referrals where referrer_user_id=uid and reward_status='pending'),
    'rewards_delivered',(select count(*) from public.referrals where referrer_user_id=uid and reward_status='delivered'),
    'reward_points',(select coalesce(sum(points),0) from public.referral_reward_points where user_id=uid and status='active'),
    'referrals',coalesce((select jsonb_agg(jsonb_build_object('name',coalesce(p.full_name,'PRIME CBT student'),'status',r.status,'reward_status',r.reward_status,'reward_type',r.reward_type,'reward_value',r.reward_value,'registered_at',r.registered_at,'converted_at',r.converted_at) order by r.created_at desc) from public.referrals r left join public.profiles p on p.id=r.referred_user_id where r.referrer_user_id=uid),'[]'::jsonb)
  ) into result;
  return result;
end; $$;
revoke all on function public.prime_get_referral_dashboard() from public, anon, authenticated;
grant execute on function public.prime_get_referral_dashboard() to authenticated;

create or replace function public.prime_sync_referral_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; previous_success boolean; r public.referrals%rowtype; days_value integer;
begin
  if new.status='success' and old.status is distinct from 'success' then
    select exists(select 1 from public.pro_payments p where p.user_id=new.user_id and p.status='success' and p.id<>new.id) into previous_success;
    if not previous_success then
      select value into cfg from public.admin_settings where key='referral_reward_config';
      update public.referrals set status='converted',converted_at=coalesce(converted_at,now()),first_payment_id=new.id,
        reward_status=case when coalesce((cfg->>'enabled')::boolean,true) then 'pending' else 'not_eligible' end,
        reward_type=case when coalesce((cfg->>'enabled')::boolean,true) then coalesce(cfg->>'type','pro_days') else null end,
        reward_value=case when coalesce((cfg->>'enabled')::boolean,true) then coalesce(nullif(cfg->>'value','')::numeric,7) else null end,
        updated_at=now() where referred_user_id=new.user_id and status in ('registered','verified');
    end if;
  elsif new.status='refunded' and old.status is distinct from 'refunded' then
    select * into r from public.referrals where first_payment_id=new.id for update;
    if found and r.reward_status='delivered' then
      if r.reward_type='pro_days' then
        days_value:=greatest(1,least(365,floor(coalesce(r.reward_value,7))::integer));
        update public.profiles set plan_expires_at=greatest(now(),coalesce(plan_expires_at,now())-make_interval(days=>days_value)) where id=r.referrer_user_id;
      elsif r.reward_type='points' then
        update public.referral_reward_points set status='reversed',reversed_at=now() where referral_id=r.id and status='active';
      end if;
    end if;
    update public.referrals set status='reversed',reward_status='reversed',updated_at=now(),
      reward_notes=concat_ws(E'\\n',nullif(reward_notes,''),'Payment refunded; referral reward reversed.') where first_payment_id=new.id;
  end if;
  return new;
end; $$;
revoke all on function public.prime_sync_referral_payment() from public, anon, authenticated;
