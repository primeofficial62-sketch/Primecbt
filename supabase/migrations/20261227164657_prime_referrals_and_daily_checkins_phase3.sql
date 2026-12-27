create table if not exists public.referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists public.referral_clicks (
  id uuid primary key default gen_random_uuid(),
  code text not null references public.referral_codes(code) on delete cascade,
  visitor_hash text not null,
  click_date date not null default ((now() at time zone 'Africa/Lagos')::date),
  created_at timestamptz not null default now(),
  unique(code, visitor_hash, click_date),
  check (visitor_hash ~ '^[a-f0-9]{64}$')
);
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid not null unique references auth.users(id) on delete cascade,
  referral_code text not null references public.referral_codes(code),
  status text not null default 'registered' check (status in ('registered','verified','converted','rewarded','rejected','reversed')),
  registered_at timestamptz not null default now(),
  verified_at timestamptz,
  converted_at timestamptz,
  first_payment_id uuid references public.pro_payments(id) on delete set null,
  reward_status text not null default 'not_eligible' check (reward_status in ('not_eligible','pending','approved','rejected','delivered','reversed')),
  reward_type text,
  reward_value numeric(12,2),
  reward_notes text,
  reward_approved_at timestamptz,
  reward_delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (referrer_user_id <> referred_user_id)
);
create index if not exists referrals_referrer_created_idx on public.referrals(referrer_user_id, created_at desc);
create index if not exists referrals_status_created_idx on public.referrals(status, created_at desc);
create unique index if not exists referrals_first_payment_unique_idx on public.referrals(first_payment_id) where first_payment_id is not null;
create table if not exists public.daily_checkins (
  user_id uuid not null references auth.users(id) on delete cascade,
  checkin_date date not null,
  points integer not null check (points >= 0 and points <= 10000),
  created_at timestamptz not null default now(),
  primary key(user_id, checkin_date)
);
create index if not exists daily_checkins_date_points_idx on public.daily_checkins(checkin_date desc, points desc);
create table if not exists public.daily_checkin_reward_awards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_period date not null,
  reward_title text not null,
  status text not null default 'approved' check (status in ('approved','delivered','cancelled')),
  notes text,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index if not exists daily_checkin_awards_period_idx on public.daily_checkin_reward_awards(reward_period desc, created_at desc);
alter table public.referral_codes enable row level security;
alter table public.referral_clicks enable row level security;
alter table public.referrals enable row level security;
alter table public.daily_checkins enable row level security;
alter table public.daily_checkin_reward_awards enable row level security;
revoke all on public.referral_codes, public.referral_clicks, public.referrals, public.daily_checkins, public.daily_checkin_reward_awards from anon, authenticated;
grant all on public.referral_codes, public.referral_clicks, public.referrals, public.daily_checkins, public.daily_checkin_reward_awards to service_role;
insert into public.admin_settings(key,value)
values
 ('referral_reward_config', '{"enabled":true,"type":"pro_days","value":7,"description":"7 days of PRIME CBT Pro"}'::jsonb),
 ('daily_checkin_config', '{"points_per_day":10,"monthly_rewards_enabled":true,"monthly_reward_description":"Monthly PRIME CBT Check-in Champion rewards"}'::jsonb)
on conflict (key) do nothing;
create or replace function public.prime_track_referral_click(p_code text, p_visitor_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare inserted_count integer := 0;
begin
  if coalesce(length(p_code),0) < 12 or coalesce(length(p_code),0) > 64
     or coalesce(p_visitor_hash,'') !~ '^[a-f0-9]{64}$' then return jsonb_build_object('ok',false); end if;
  insert into public.referral_clicks(code,visitor_hash,click_date)
  select rc.code,p_visitor_hash,(now() at time zone 'Africa/Lagos')::date
  from public.referral_codes rc where rc.code = p_code
  on conflict (code,visitor_hash,click_date) do nothing;
  get diagnostics inserted_count = row_count;
  return jsonb_build_object('ok',true,'counted',inserted_count=1);
end; $$;
create or replace function public.prime_attribute_referral(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); referrer uuid; confirmed timestamptz; created timestamptz; inserted_id uuid;
begin
  if uid is null then raise exception 'Sign in to apply a referral.' using errcode='28000'; end if;
  select created_at,email_confirmed_at into created,confirmed from auth.users where id=uid;
  if created is null or created < now() - interval '72 hours' then return jsonb_build_object('ok',false,'reason','attribution_window_expired'); end if;
  select user_id into referrer from public.referral_codes where code=lower(trim(p_code));
  if referrer is null or referrer=uid then return jsonb_build_object('ok',false,'reason','invalid_or_self_referral'); end if;
  insert into public.referrals(referrer_user_id,referred_user_id,referral_code,status,verified_at)
  values(referrer,uid,lower(trim(p_code)),case when confirmed is null then 'registered' else 'verified' end,case when confirmed is null then null else now() end)
  on conflict (referred_user_id) do nothing returning id into inserted_id;
  if inserted_id is null then return jsonb_build_object('ok',false,'reason','already_attributed'); end if;
  return jsonb_build_object('ok',true,'status',case when confirmed is null then 'registered' else 'verified' end);
end; $$;
create or replace function public.prime_get_referral_dashboard()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); code_value text; result jsonb;
begin
  if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
  insert into public.referral_codes(user_id,code) values(uid,lower(replace(gen_random_uuid()::text,'-',''))) on conflict (user_id) do nothing;
  select code into code_value from public.referral_codes where user_id=uid;
  select jsonb_build_object(
    'code',code_value,
    'clicks',(select count(*) from public.referral_clicks where code=code_value),
    'registrations',(select count(*) from public.referrals where referrer_user_id=uid),
    'verified',(select count(*) from public.referrals where referrer_user_id=uid and status in ('verified','converted','rewarded')),
    'conversions',(select count(*) from public.referrals where referrer_user_id=uid and status in ('converted','rewarded')),
    'pending_rewards',(select count(*) from public.referrals where referrer_user_id=uid and reward_status='pending'),
    'rewards_delivered',(select count(*) from public.referrals where referrer_user_id=uid and reward_status='delivered'),
    'referrals',coalesce((select jsonb_agg(jsonb_build_object('name',coalesce(p.full_name,'PRIME CBT student'),'status',r.status,'reward_status',r.reward_status,'registered_at',r.registered_at,'converted_at',r.converted_at) order by r.created_at desc) from public.referrals r left join public.profiles p on p.id=r.referred_user_id where r.referrer_user_id=uid),'[]'::jsonb)
  ) into result;
  return result;
end; $$;
create or replace function public.prime_daily_checkin()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := (now() at time zone 'Africa/Lagos')::date;
  points_value integer := 10; inserted_count integer := 0; total_points bigint := 0; total_days bigint := 0; current_streak bigint := 0; longest_streak bigint := 0;
begin
  if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
  select greatest(0,least(10000,coalesce((value->>'points_per_day')::integer,10))) into points_value from public.admin_settings where key='daily_checkin_config';
  points_value := coalesce(points_value,10);
  insert into public.daily_checkins(user_id,checkin_date,points) values(uid,today,points_value) on conflict (user_id,checkin_date) do nothing;
  get diagnostics inserted_count = row_count;
  select coalesce(sum(points),0),count(*) into total_points,total_days from public.daily_checkins where user_id=uid;
  with ordered as (select checkin_date,row_number() over(order by checkin_date desc)-1 as n from public.daily_checkins where user_id=uid and checkin_date<=today)
  select count(*) into current_streak from ordered where checkin_date=(case when exists(select 1 from public.daily_checkins where user_id=uid and checkin_date=today) then today else today-1 end)-n::integer;
  with islands as (select checkin_date-row_number() over(order by checkin_date)::integer as grp from public.daily_checkins where user_id=uid)
  select coalesce(max(n),0) into longest_streak from (select count(*) n from islands group by grp) s;
  return jsonb_build_object('ok',true,'checked_in_today',true,'already_checked_in',inserted_count=0,'points_awarded',case when inserted_count=1 then points_value else 0 end,'points_per_day',points_value,'checkin_date',today,'total_points',total_points,'total_days',total_days,'current_streak',current_streak,'longest_streak',longest_streak);
end; $$;
create or replace function public.prime_get_checkin_dashboard()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := (now() at time zone 'Africa/Lagos')::date;
  total_points bigint := 0; total_days bigint := 0; current_streak bigint := 0; longest_streak bigint := 0; result jsonb; points_value integer := 10;
begin
  if uid is null then raise exception 'Sign in required.' using errcode='28000'; end if;
  select coalesce(sum(points),0),count(*) into total_points,total_days from public.daily_checkins where user_id=uid;
  select greatest(0,least(10000,coalesce((value->>'points_per_day')::integer,10))) into points_value from public.admin_settings where key='daily_checkin_config';
  points_value:=coalesce(points_value,10);
  with ordered as (select checkin_date,row_number() over(order by checkin_date desc)-1 as n from public.daily_checkins where user_id=uid and checkin_date<=today)
  select count(*) into current_streak from ordered where checkin_date=(case when exists(select 1 from public.daily_checkins where user_id=uid and checkin_date=today) then today else today-1 end)-n::integer;
  with islands as (select checkin_date-row_number() over(order by checkin_date)::integer as grp from public.daily_checkins where user_id=uid)
  select coalesce(max(n),0) into longest_streak from (select count(*) n from islands group by grp) s;
  select jsonb_build_object(
    'checked_in_today',exists(select 1 from public.daily_checkins where user_id=uid and checkin_date=today),'points_per_day',points_value,
    'total_points',total_points,'total_days',total_days,'current_streak',current_streak,'longest_streak',longest_streak,
    'history',coalesce((select jsonb_agg(jsonb_build_object('date',checkin_date,'points',points) order by checkin_date desc) from (select checkin_date,points from public.daily_checkins where user_id=uid order by checkin_date desc limit 120) h),'[]'::jsonb),
    'leaderboard',coalesce((select jsonb_agg(jsonb_build_object('name',name,'points',points,'days',days,'rank',rank) order by rank) from (
      select coalesce(p.full_name,'PRIME CBT student') name,sum(d.points)::bigint points,count(*)::bigint days,
      row_number() over(order by sum(d.points) desc,count(*) desc,min(d.checkin_date) asc) rank
      from public.daily_checkins d left join public.profiles p on p.id=d.user_id group by d.user_id,p.full_name order by sum(d.points) desc,count(*) desc limit 20
    ) ranked),'[]'::jsonb)
  ) into result;
  return result;
end; $$;
create or replace function public.prime_mark_referral_verified()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and (tg_op='INSERT' or old.email_confirmed_at is null) then
    update public.referrals set status='verified',verified_at=coalesce(verified_at,now()),updated_at=now()
    where referred_user_id=new.id and status='registered';
  end if;
  return new;
end; $$;
drop trigger if exists prime_referral_user_verified_insert on auth.users;
create trigger prime_referral_user_verified_insert after insert on auth.users for each row execute function public.prime_mark_referral_verified();
drop trigger if exists prime_referral_user_verified_update on auth.users;
create trigger prime_referral_user_verified_update after update of email_confirmed_at on auth.users for each row execute function public.prime_mark_referral_verified();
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
drop trigger if exists prime_referral_payment_status on public.pro_payments;
create trigger prime_referral_payment_status after update of status on public.pro_payments for each row execute function public.prime_sync_referral_payment();
revoke all on function public.prime_track_referral_click(text,text) from public, anon, authenticated;
grant execute on function public.prime_track_referral_click(text,text) to anon, authenticated;
revoke all on function public.prime_attribute_referral(text) from public, anon, authenticated;
grant execute on function public.prime_attribute_referral(text) to authenticated;
revoke all on function public.prime_get_referral_dashboard() from public, anon, authenticated;
grant execute on function public.prime_get_referral_dashboard() to authenticated;
revoke all on function public.prime_daily_checkin() from public, anon, authenticated;
grant execute on function public.prime_daily_checkin() to authenticated;
revoke all on function public.prime_get_checkin_dashboard() from public, anon, authenticated;
grant execute on function public.prime_get_checkin_dashboard() to authenticated;
revoke all on function public.prime_mark_referral_verified() from public, anon, authenticated;
revoke all on function public.prime_sync_referral_payment() from public, anon, authenticated;
