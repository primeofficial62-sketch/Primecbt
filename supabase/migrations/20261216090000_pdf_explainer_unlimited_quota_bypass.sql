-- PRIME CBT: PDF More Details must honour the same unlimited entitlement as all other AI tools.
create or replace function public.reserve_ai_explanation(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
  d date := (now() at time zone 'Africa/Lagos')::date;
  lim int; used int; uplan text;
begin
  if uid is null then
    return jsonb_build_object('ok',false,'reason','auth');
  end if;
  if public.prime_premium_unlimited_access(uid, auth.jwt() ->> 'email') then
    return jsonb_build_object('ok',true,'charged',false,'unlimited',true,'limit',null,'remaining',null);
  end if;
  perform pg_advisory_xact_lock(hashtext('aiq'||uid::text));
  select plan into uplan from profiles where id = uid;
  select daily_limit into lim from plan_limits
    where feature='ai' and plan in (coalesce(uplan,'free'),'free')
    order by (plan='free') limit 1;
  update ai_quota_ledger set status='failed'
    where user_id=uid and status='reserved' and created_at < now() - interval '2 minutes';
  select count(*) into used from ai_quota_ledger
    where user_id=uid and usage_date=d and status in ('reserved','success');
  if exists (select 1 from ai_quota_ledger where user_id=uid and usage_date=d
             and explanation_key=p_key and status in ('reserved','success')) then
    return jsonb_build_object('ok',true,'charged',false,'limit',lim,'remaining',greatest(lim-used,0));
  end if;
  if used >= coalesce(lim,0) then
    return jsonb_build_object('ok',false,'reason','limit','limit',lim,'remaining',0);
  end if;
  insert into ai_quota_ledger(user_id, usage_date, explanation_key) values (uid, d, p_key);
  return jsonb_build_object('ok',true,'charged',true,'limit',lim,'remaining',lim-used-1);
end
$function$;
revoke all on function public.reserve_ai_explanation(text) from public, anon;
grant execute on function public.reserve_ai_explanation(text) to authenticated;
