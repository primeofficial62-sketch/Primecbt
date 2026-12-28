create or replace function public.prime_reverse_referral_reward(p_referral_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.referrals%rowtype; days_value integer;
begin
  select * into r from public.referrals where id=p_referral_id for update;
  if not found then raise exception 'Referral record not found.'; end if;
  if r.reward_status='reversed' then return jsonb_build_object('ok',true,'already',true); end if;
  if r.reward_status='delivered' then
    if r.reward_type='pro_days' then
      days_value:=greatest(1,least(365,floor(coalesce(r.reward_value,7))::integer));
      update public.profiles set plan_expires_at=greatest(now(),coalesce(plan_expires_at,now())-make_interval(days=>days_value)) where id=r.referrer_user_id;
    elsif r.reward_type='points' then
      update public.referral_reward_points set status='reversed',reversed_at=now() where referral_id=r.id and status='active';
    end if;
  end if;
  update public.referrals set status='reversed',reward_status='reversed',updated_at=now(),
    reward_notes=concat_ws(E'\\n',nullif(reward_notes,''),'Reward manually reversed by an administrator.') where id=r.id;
  return jsonb_build_object('ok',true,'already',false,'reward_type',r.reward_type);
end; $$;
revoke all on function public.prime_reverse_referral_reward(uuid) from public, anon, authenticated;
grant execute on function public.prime_reverse_referral_reward(uuid) to service_role;
