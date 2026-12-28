insert into public.referral_codes(user_id,code)
select u.id,lower(replace(gen_random_uuid()::text,'-',''))
from auth.users u
on conflict (user_id) do nothing;

create or replace function public.prime_mark_referral_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare referral_token text; referrer uuid;
begin
  if tg_op='INSERT' then
    insert into public.referral_codes(user_id,code)
    values(new.id,lower(replace(gen_random_uuid()::text,'-','')))
    on conflict (user_id) do nothing;
    referral_token:=lower(trim(coalesce(new.raw_user_meta_data->>'referral_code','')));
    if referral_token ~ '^[a-f0-9]{24,64}$' then
      select user_id into referrer from public.referral_codes where code=referral_token;
      if referrer is not null and referrer<>new.id then
        insert into public.referrals(referrer_user_id,referred_user_id,referral_code,status,verified_at)
        values(referrer,new.id,referral_token,case when new.email_confirmed_at is null then 'registered' else 'verified' end,
          case when new.email_confirmed_at is null then null else now() end)
        on conflict (referred_user_id) do nothing;
      end if;
    end if;
  end if;
  if new.email_confirmed_at is not null and (tg_op='INSERT' or old.email_confirmed_at is null) then
    update public.referrals set status='verified',verified_at=coalesce(verified_at,now()),updated_at=now()
    where referred_user_id=new.id and status='registered';
  end if;
  return new;
end;
$$;
revoke all on function public.prime_mark_referral_verified() from public, anon, authenticated;
