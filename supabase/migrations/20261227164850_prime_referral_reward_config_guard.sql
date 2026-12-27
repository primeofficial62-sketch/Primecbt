create or replace function public.prime_sync_referral_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; previous_success boolean;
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
    update public.referrals set status='reversed',reward_status='reversed',updated_at=now(),
      reward_notes=concat_ws(E'\\n',nullif(reward_notes,''),'Payment refunded; referral reward reversed.') where first_payment_id=new.id;
  end if;
  return new;
end; $$;
revoke all on function public.prime_sync_referral_payment() from public, anon, authenticated;
