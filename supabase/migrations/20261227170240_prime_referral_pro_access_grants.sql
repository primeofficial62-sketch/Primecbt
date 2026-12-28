create table if not exists public.premium_access_grants (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 plan_tier text not null check (plan_tier in ('pro','elite')),
 expires_at timestamptz not null,
 reason text not null default '',
 source_type text not null default 'admin',
 source_id uuid,
 created_at timestamptz not null default now(),
 revoked_at timestamptz,
 unique(source_type,source_id)
);
alter table public.premium_access_grants enable row level security;
revoke all on public.premium_access_grants from anon, authenticated;
grant all on public.premium_access_grants to service_role;
create index if not exists premium_access_grants_user_expiry_idx on public.premium_access_grants(user_id,expires_at desc) where revoked_at is null;

create or replace function public.is_pro(uid uuid)
returns boolean language sql stable security definer set search_path='public' as $$
  select uid is not null and uid=auth.uid() and (
    exists (select 1 from public.profiles p join public.pro_payments pp on pp.user_id=p.id and pp.plan_code=p.plan_code
      where p.id=uid and p.plan='pro' and (p.plan_expires_at is null or p.plan_expires_at>now())
      and pp.status='success' and pp.verified_at is not null and pp.paid_at is not null
      and pp.reference not like 'TEST-%' and coalesce(pp.refunded_kobo,0)<pp.amount_kobo)
    or exists (select 1 from public.premium_access_grants g where g.user_id=uid and g.plan_tier in ('pro','elite') and g.expires_at>now() and g.revoked_at is null)
  );
$$;

-- premium_access_status preserves the paid-payment check while recognizing temporary grants as a separate access source.
-- The full function body is maintained here for deterministic database replay.
create or replace function public.premium_access_status()
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare
  uid uuid := auth.uid(); em text := lower(coalesce(auth.jwt()->>'email',''));
  launch_mode text := 'off'; global_flags jsonb := '{}'::jsonb; plan_features jsonb := '{}'::jsonb;
  activity_limits jsonb := '{}'::jsonb; effective_flags jsonb := '{}'::jsonb; feature_key text;
  tier text := 'basic'; preview_allowed boolean := false; paid_access boolean := false;
  grant_access boolean := false; grant_tier text; unlimited_access boolean := false;
  has_access boolean := false; feature_enabled boolean := false; plan_code_value text;
  premium_keys text[] := array['unlimited_practice','full_mock_exams','advanced_practice_modes','detailed_answer_explanations','advanced_performance_insights','ai_tutor','ai_summaries','ai_flashcards','ai_quiz_me','ai_mind_maps','audio_explainer','ai_video_recommendations','ai_image_understanding','ai_pdf_explanations','offline_study_downloads','reading_progress_tracker','gpa_cgpa_planner','smart_revision_planner','learn_full_lessons','learn_study_resources','learn_ai_tutor','learn_ai_summaries','learn_mastery_tests','learn_ai_flashcards','learn_audio_learning','learn_exam_insights','learn_personalised_learning'];
begin
  if uid is null then return jsonb_build_object('launch_mode','off','is_preview',false,'is_test',false,'is_paid',false,'is_unlimited',false,'can_view_premium',false,'has_premium_access',false,'free_access',false,'practice_free_access',false,'plan_tier','basic','feature_flags','{}'::jsonb); end if;
  select coalesce(value #>> '{}','off') into launch_mode from public.admin_settings where key='premium_launch_mode';
  if launch_mode not in ('off','test','private','live') then launch_mode:='off'; end if;
  if launch_mode='private' then launch_mode:='test'; end if;
  select coalesce(value,'{}'::jsonb) into global_flags from public.admin_settings where key='premium_feature_flags'; global_flags:=coalesce(global_flags,'{}'::jsonb);
  select coalesce(value,'{}'::jsonb) into plan_features from public.admin_settings where key='premium_plan_features'; plan_features:=coalesce(plan_features,'{}'::jsonb);
  select coalesce(value,'{}'::jsonb) into activity_limits from public.admin_settings where key='premium_activity_limits'; activity_limits:=coalesce(activity_limits,'{}'::jsonb);
  if launch_mode='test' then
    preview_allowed:=exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof((select value from public.admin_settings where key='premium_preview_emails'))='array' then (select value from public.admin_settings where key='premium_preview_emails') else '[]'::jsonb end) e(email) where lower(e.email)=em)
      or exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof((select value from public.admin_settings where key='pro_test_emails'))='array' then (select value from public.admin_settings where key='pro_test_emails') else '[]'::jsonb end) e(email) where lower(e.email)=em);
  end if;
  unlimited_access:=exists(select 1 from public.premium_unlimited_users u where u.user_id=uid);
  paid_access:=exists(select 1 from public.profiles p join public.pro_payments pp on pp.user_id=p.id and pp.plan_code=p.plan_code
    where p.id=uid and p.plan='pro' and (p.plan_expires_at is null or p.plan_expires_at>now())
    and pp.status='success' and pp.verified_at is not null and pp.paid_at is not null
    and pp.reference not like 'TEST-%' and coalesce(pp.refunded_kobo,0)<pp.amount_kobo);
  select g.plan_tier into grant_tier from public.premium_access_grants g where g.user_id=uid and g.expires_at>now() and g.revoked_at is null
    order by case when g.plan_tier='elite' then 1 else 0 end desc,g.expires_at desc limit 1;
  grant_access:=grant_tier is not null;
  has_access:=launch_mode in ('test','live') and (preview_allowed or unlimited_access or paid_access or grant_access);
  if has_access then
    if unlimited_access or preview_allowed then tier:='elite';
    elsif paid_access then select p.plan_code into plan_code_value from public.profiles p where p.id=uid; tier:=case when plan_code_value='premium_3m' then 'elite' else 'pro' end;
    else tier:=coalesce(grant_tier,'pro'); end if;
  else tier:='basic'; end if;
  foreach feature_key in array premium_keys loop
    feature_enabled:=coalesce((global_flags->>feature_key)::boolean,false)
      and coalesce((plan_features->tier->>feature_key)::boolean,false)
      and coalesce(((activity_limits->feature_key)->>'enabled')::boolean,true)
      and (tier='basic' or has_access);
    effective_flags:=effective_flags||jsonb_build_object(feature_key,feature_enabled);
  end loop;
  return jsonb_build_object('launch_mode',launch_mode,'is_preview',preview_allowed,'is_test',preview_allowed,'is_paid',paid_access,'is_unlimited',unlimited_access,
    'can_view_premium',launch_mode in ('test','live'),'has_premium_access',has_access,'free_access',false,'practice_free_access',true,'plan_tier',tier,'feature_flags',effective_flags);
end;
$function$;

-- A referral Pro-days reward extends a paid subscription when one is active; otherwise it creates a time-limited grant.
create or replace function public.prime_deliver_referral_reward(p_referral_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.referrals%rowtype; p record; days_value integer; points_value integer; expiry timestamptz; paid_plan_active boolean;
begin
  select * into r from public.referrals where id=p_referral_id for update;
  if not found then raise exception 'Referral record not found.'; end if;
  if r.reward_status='delivered' then return jsonb_build_object('ok',true,'already',true,'reward_type',r.reward_type); end if;
  if r.reward_status<>'approved' then raise exception 'Only approved referral rewards can be delivered.'; end if;
  if r.reward_type='pro_days' then
    days_value:=greatest(1,least(365,floor(coalesce(r.reward_value,7))::integer));
    select plan,plan_code,plan_expires_at into p from public.profiles where id=r.referrer_user_id for update;
    if not found then raise exception 'Referrer profile not found.'; end if;
    paid_plan_active:=exists(select 1 from public.pro_payments pp where pp.user_id=r.referrer_user_id and pp.plan_code=p.plan_code
      and pp.status='success' and pp.verified_at is not null and pp.paid_at is not null and pp.reference not like 'TEST-%'
      and coalesce(pp.refunded_kobo,0)<pp.amount_kobo and (p.plan_expires_at is null or p.plan_expires_at>now()));
    expiry:=greatest(coalesce(p.plan_expires_at,now()),now())+make_interval(days=>days_value);
    update public.profiles set plan=case when paid_plan_active and p.plan in ('pro','elite') then p.plan else 'pro' end,
      plan_code=case when paid_plan_active and p.plan in ('pro','elite') then p.plan_code else 'pro_1m' end,plan_expires_at=expiry
    where id=r.referrer_user_id;
    if not paid_plan_active then
      insert into public.premium_access_grants(user_id,plan_tier,expires_at,reason,source_type,source_id)
      values(r.referrer_user_id,'pro',expiry,'PRIME CBT referral reward','referral',r.id)
      on conflict (source_type,source_id) do nothing;
    end if;
  elsif r.reward_type='points' then
    points_value:=greatest(1,least(10000,floor(coalesce(r.reward_value,1))::integer));
    insert into public.referral_reward_points(referral_id,user_id,points) values(r.id,r.referrer_user_id,points_value) on conflict (referral_id) do nothing;
  elsif r.reward_type<>'benefit' then raise exception 'Unsupported referral reward type.'; end if;
  update public.referrals set reward_status='delivered',status='rewarded',reward_delivered_at=now(),updated_at=now() where id=r.id;
  return jsonb_build_object('ok',true,'already',false,'reward_type',r.reward_type,'reward_value',r.reward_value);
end; $$;
revoke all on function public.prime_deliver_referral_reward(uuid) from public,anon,authenticated;
grant execute on function public.prime_deliver_referral_reward(uuid) to service_role;

create or replace function public.prime_reverse_referral_reward(p_referral_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.referrals%rowtype; days_value integer;
begin
  select * into r from public.referrals where id=p_referral_id for update;
  if not found then raise exception 'Referral record not found.'; end if;
  if r.reward_status='reversed' then return jsonb_build_object('ok',true,'already',true); end if;
  if r.reward_status='delivered' then
    if r.reward_type='pro_days' then
      days_value:=greatest(1,least(365,floor(coalesce(r.reward_value,7))::integer));
      update public.profiles set plan_expires_at=greatest(now(),coalesce(plan_expires_at,now())-make_interval(days=>days_value)) where id=r.referrer_user_id;
      update public.premium_access_grants set expires_at=greatest(now(),expires_at-make_interval(days=>days_value)),
        revoked_at=case when expires_at-make_interval(days=>days_value)<=now() then now() else revoked_at end
      where source_type='referral' and source_id=r.id and revoked_at is null;
    elsif r.reward_type='points' then update public.referral_reward_points set status='reversed',reversed_at=now() where referral_id=r.id and status='active'; end if;
  end if;
  update public.referrals set status='reversed',reward_status='reversed',updated_at=now(),
    reward_notes=concat_ws(E'\\n',nullif(reward_notes,''),'Reward manually reversed by an administrator.') where id=r.id;
  return jsonb_build_object('ok',true,'already',false,'reward_type',r.reward_type);
end; $$;
revoke all on function public.prime_reverse_referral_reward(uuid) from public,anon,authenticated;
grant execute on function public.prime_reverse_referral_reward(uuid) to service_role;

create or replace function public.prime_sync_referral_payment()
returns trigger language plpgsql security definer set search_path='' as $$
declare cfg jsonb; previous_paid_success boolean; r public.referrals%rowtype; days_value integer;
begin
  if new.status='success' and old.status is distinct from 'success' and coalesce(new.reference,'') not like 'TEST-%' then
    select exists(select 1 from public.pro_payments p where p.user_id=new.user_id and p.status='success' and p.id<>new.id and coalesce(p.reference,'') not like 'TEST-%') into previous_paid_success;
    if not previous_paid_success then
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
        update public.premium_access_grants set expires_at=greatest(now(),expires_at-make_interval(days=>days_value)),
          revoked_at=case when expires_at-make_interval(days=>days_value)<=now() then now() else revoked_at end
        where source_type='referral' and source_id=r.id and revoked_at is null;
      elsif r.reward_type='points' then update public.referral_reward_points set status='reversed',reversed_at=now() where referral_id=r.id and status='active'; end if;
    end if;
    update public.referrals set status='reversed',reward_status='reversed',updated_at=now(),
      reward_notes=concat_ws(E'\\n',nullif(reward_notes,''),'Payment refunded; referral reward reversed.') where first_payment_id=new.id;
  end if;
  return new;
end; $$;
revoke all on function public.prime_sync_referral_payment() from public,anon,authenticated;
