-- Atomically expire opportunities/offers and notify students who saved them.
create or replace function public.prime_community_opportunity_lifecycle()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_expired_jobs integer:=0;
 v_expired_offers integer:=0;
 v_reminders_sent integer:=0;
 v_rows integer:=0;
 v_days integer;
begin
 update public.connect_campus_posts
 set opportunity_status='expired'
 where is_published=true
   and application_deadline is not null
   and application_deadline < current_date
   and (opportunity_status is null or opportunity_status <> 'expired');
 get diagnostics v_expired_jobs=row_count;

 update public.connect_campus_posts
 set offer_status='expired'
 where is_published=true
   and offer_valid_until is not null
   and offer_valid_until < current_date
   and (offer_status is null or offer_status <> 'expired');
 get diagnostics v_expired_offers=row_count;

 foreach v_days in array array[3,1] loop
  with due_posts as (
    select id,title,application_deadline
    from public.connect_campus_posts
    where is_published=true
      and moderation_status='approved'
      and application_deadline=current_date+v_days
      and (opportunity_status is null or opportunity_status <> 'expired')
  ),
  candidates as (
    select distinct s.user_id,s.item_id as post_id,v_days as days_before
    from public.community_saved_items s
    join due_posts p on p.id=s.item_id
    join public.community_student_profiles cp on cp.profile_id=s.user_id and cp.deadline_reminders=true
    where s.item_type='post'
  ),
  inserted as (
    insert into public.community_deadline_reminders(user_id,post_id,days_before)
    select user_id,post_id,days_before from candidates
    on conflict(user_id,post_id,days_before) do nothing
    returning user_id,post_id,days_before
  ),
  notified as (
    insert into public.notifications(user_id,title,body,type,action_url,send_email)
    select i.user_id,
      'Application deadline in '||i.days_before||case when i.days_before=1 then ' day' else ' days' end,
      coalesce(p.title,'A saved opportunity')||' closes on '||p.application_deadline||'.',
      'community_deadline',
      '/community-read.html?type=post&id='||i.post_id,
      false
    from inserted i join public.connect_campus_posts p on p.id=i.post_id
    returning id
  )
  select count(*) into v_rows from notified;
  v_reminders_sent:=v_reminders_sent+coalesce(v_rows,0);
 end loop;
 return jsonb_build_object('expiredJobs',v_expired_jobs,'expiredOffers',v_expired_offers,'remindersSent',v_reminders_sent);
end; $$;
revoke all on function public.prime_community_opportunity_lifecycle() from public,anon,authenticated;
grant execute on function public.prime_community_opportunity_lifecycle() to service_role;
