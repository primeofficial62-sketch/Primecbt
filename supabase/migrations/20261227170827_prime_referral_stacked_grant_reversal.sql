create or replace function public.prime_reverse_referral_reward(p_referral_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.referrals%rowtype; days_value integer; grant_created timestamptz;
begin
  select * into r from public.referrals where id=p_referral_id for update;
  if not found then raise exception 'Referral record not found.'; end if;
  if r.reward_status='reversed' then return jsonb_build_object('ok',true,'already',true); end if;
  if r.reward_status='delivered' then
    if r.reward_type='pro_days' then
      days_value:=greatest(1,least(365,floor(coalesce(r.reward_value,7))::integer));
      update public.profiles set plan_expires_at=greatest(now(),coalesce(plan_expires_at,now())-make_interval(days=>days_value)) where id=r.referrer_user_id;
      select min(created_at) into grant_created from public.premium_access_grants where source_type='referral' and source_id=r.id;
      if grant_created is not null then
        update public.premium_access_grants set expires_at=greatest(now(),expires_at-make_interval(days=>days_value)),
          revoked_at=case when expires_at-make_interval(days=>days_value)<=now() then now() else revoked_at end
        where user_id=r.referrer_user_id and source_type='referral' and created_at>=grant_created and revoked_at is null;
      end if;
    elsif r.reward_type='points' then
      update public.referral_reward_points set status='reversed',reversed_at=now() where referral_id=r.id and status='active';
    end if;
  end if;
  update public.referrals set status='reversed',reward_status='reversed',updated_at=now(),
    reward_notes=concat_ws(E'\\n',nullif(reward_notes,''),'Reward manually reversed by an administrator.') where id=r.id;
  return jsonb_build_object('ok',true,'already',false,'reward_type',r.reward_type);
end; $$;
revoke all on function public.prime_reverse_referral_reward(uuid) from public,anon,authenticated;
grant execute on function public.prime_reverse_referral_reward(uuid) to service_role;

create or replace function public.prime_sync_referral_payment()
returns trigger language plpgsql security definer set search_path='' as $$
declare cfg jsonb; previous_paid_success boolean; r public.referrals%rowtype; days_value integer; grant_created timestamptz;
begin
  if tg_op='UPDATE' then
    if new.status='refunded' and old.status is distinct from 'refunded' then
      select * into r from public.referrals where first_payment_id=new.id for update;
      if found and r.reward_status='delivered' then
        if r.reward_type='pro_days' then
          days_value:=greatest(1,least(365,floor(coalesce(r.reward_value,7))::integer));
          update public.profiles set plan_expires_at=greatest(now(),coalesce(plan_expires_at,now())-make_interval(days=>days_value)) where id=r.referrer_user_id;
          select min(created_at) into grant_created from public.premium_access_grants where source_type='referral' and source_id=r.id;
          if grant_created is not null then
            update public.premium_access_grants set expires_at=greatest(now(),expires_at-make_interval(days=>days_value)),
              revoked_at=case when expires_at-make_interval(days=>days_value)<=now() then now() else revoked_at end
            where user_id=r.referrer_user_id and source_type='referral' and created_at>=grant_created and revoked_at is null;
          end if;
        elsif r.reward_type='points' then
          update public.referral_reward_points set status='reversed',reversed_at=now() where referral_id=r.id and status='active';
        end if;
      end if;
      update public.referrals set status='reversed',reward_status='reversed',updated_at=now(),
        reward_notes=concat_ws(E'\\n',nullif(reward_notes,''),'Payment refunded; referral reward reversed.') where first_payment_id=new.id;
      return new;
    end if;
    if new.status<>'success' or old.status is not distinct from 'success' then return new; end if;
  else
    if new.status<>'success' then return new; end if;
  end if;
  if coalesce(new.reference,'') like 'TEST-%' or new.verified_at is null or new.paid_at is null then return new; end if;
  select exists(select 1 from public.pro_payments p where p.user_id=new.user_id and p.status='success' and p.id<>new.id
    and coalesce(p.reference,'') not like 'TEST-%' and p.verified_at is not null and p.paid_at is not null) into previous_paid_success;
  if not previous_paid_success then
    select value into cfg from public.admin_settings where key='referral_reward_config';
    update public.referrals set status='converted',converted_at=coalesce(converted_at,now()),first_payment_id=new.id,
      reward_status=case when coalesce((cfg->>'enabled')::boolean,true) then 'pending' else 'not_eligible' end,
      reward_type=case when coalesce((cfg->>'enabled')::boolean,true) then coalesce(cfg->>'type','pro_days') else null end,
      reward_value=case when coalesce((cfg->>'enabled')::boolean,true) then coalesce(nullif(cfg->>'value','')::numeric,7) else null end,
      updated_at=now() where referred_user_id=new.user_id and status in ('registered','verified');
  end if;
  return new;
end; $$;
revoke all on function public.prime_sync_referral_payment() from public,anon,authenticated;
