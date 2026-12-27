-- The OAuth fallback can apply a referral after the Auth user already exists.
-- If the student completed a verified paid purchase before that delayed attribution,
-- convert the referral now instead of losing the first-paid conversion event.
create or replace function public.prime_attribute_referral(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  referrer uuid;
  confirmed timestamptz;
  created timestamptz;
  inserted_id uuid;
  paid_payment_id uuid;
  cfg jsonb;
begin
  if uid is null then raise exception 'Sign in to apply a referral.' using errcode='28000'; end if;
  select created_at,email_confirmed_at into created,confirmed from auth.users where id=uid;
  if created is null or created < now() - interval '72 hours' then
    return jsonb_build_object('ok',false,'reason','attribution_window_expired');
  end if;
  select user_id into referrer from public.referral_codes where code=lower(trim(p_code));
  if referrer is null or referrer=uid then
    return jsonb_build_object('ok',false,'reason','invalid_or_self_referral');
  end if;
  insert into public.referrals(referrer_user_id,referred_user_id,referral_code,status,verified_at)
  values(referrer,uid,lower(trim(p_code)),case when confirmed is null then 'registered' else 'verified' end,
    case when confirmed is null then null else now() end)
  on conflict (referred_user_id) do nothing
  returning id into inserted_id;
  if inserted_id is null then
    return jsonb_build_object('ok',false,'reason','already_attributed');
  end if;

  if confirmed is not null then
    select p.id into paid_payment_id
    from public.pro_payments p
    where p.user_id=uid and p.status='success'
      and p.verified_at is not null and p.paid_at is not null
      and coalesce(p.reference,'') not like 'TEST-%'
      and coalesce(p.refunded_kobo,0)<p.amount_kobo
    order by p.paid_at asc,p.created_at asc
    limit 1;
    if found then
      select value into cfg from public.admin_settings where key='referral_reward_config';
      update public.referrals set status='converted',converted_at=coalesce(converted_at,now()),
        first_payment_id=paid_payment_id,
        reward_status=case when coalesce((cfg->>'enabled')::boolean,true) then 'pending' else 'not_eligible' end,
        reward_type=case when coalesce((cfg->>'enabled')::boolean,true) then coalesce(cfg->>'type','pro_days') else null end,
        reward_value=case when coalesce((cfg->>'enabled')::boolean,true) then coalesce(nullif(cfg->>'value','')::numeric,7) else null end,
        updated_at=now()
      where id=inserted_id and status='verified';
    end if;
  end if;
  return jsonb_build_object('ok',true,'status',case when confirmed is null then 'registered' else 'verified' end);
end; $$;
revoke all on function public.prime_attribute_referral(text) from public,anon,authenticated;
grant execute on function public.prime_attribute_referral(text) to authenticated;
