-- Keep referral conversion tracking gateway-agnostic: support both an inserted
-- successful payment and the normal pending/initiated -> success update lifecycle.
create or replace function public.prime_sync_referral_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; previous_paid_success boolean; r public.referrals%rowtype; days_value integer;
begin
  if tg_op='UPDATE' then
    if new.status='refunded' and old.status is distinct from 'refunded' then
      select * into r from public.referrals where first_payment_id=new.id for update;
      if found and r.reward_status='delivered' then
        if r.reward_type='pro_days' then
          days_value:=greatest(1,least(365,floor(coalesce(r.reward_value,7))::integer));
          update public.profiles
          set plan_expires_at=greatest(now(),coalesce(plan_expires_at,now())-make_interval(days=>days_value))
          where id=r.referrer_user_id;
        elsif r.reward_type='points' then
          update public.referral_reward_points
          set status='reversed',reversed_at=now()
          where referral_id=r.id and status='active';
        end if;
      end if;
      update public.referrals set
        status='reversed',
        reward_status='reversed',
        updated_at=now(),
        reward_notes=concat_ws(E'\\n',nullif(reward_notes,''),'Payment refunded; referral reward reversed.')
      where first_payment_id=new.id;
      return new;
    end if;
    if new.status<>'success' or old.status is not distinct from 'success' then
      return new;
    end if;
  else
    if new.status<>'success' then return new; end if;
  end if;

  -- Test-mode purchases never qualify as a paid conversion and never consume
  -- the referred student's first genuine purchase eligibility.
  if coalesce(new.reference,'') like 'TEST-%' then return new; end if;

  select exists(
    select 1 from public.pro_payments p
    where p.user_id=new.user_id
      and p.status='success'
      and p.id<>new.id
      and coalesce(p.reference,'') not like 'TEST-%'
  ) into previous_paid_success;

  if not previous_paid_success then
    select value into cfg from public.admin_settings where key='referral_reward_config';
    update public.referrals set
      status='converted',
      converted_at=coalesce(converted_at,now()),
      first_payment_id=new.id,
      reward_status=case when coalesce((cfg->>'enabled')::boolean,true) then 'pending' else 'not_eligible' end,
      reward_type=case when coalesce((cfg->>'enabled')::boolean,true) then coalesce(cfg->>'type','pro_days') else null end,
      reward_value=case when coalesce((cfg->>'enabled')::boolean,true) then coalesce(nullif(cfg->>'value','')::numeric,7) else null end,
      updated_at=now()
    where referred_user_id=new.user_id and status in ('registered','verified');
  end if;
  return new;
end; $$;
drop trigger if exists prime_referral_payment_status on public.pro_payments;
create trigger prime_referral_payment_status
after insert or update of status on public.pro_payments
for each row execute function public.prime_sync_referral_payment();
revoke all on function public.prime_sync_referral_payment() from public, anon, authenticated;
