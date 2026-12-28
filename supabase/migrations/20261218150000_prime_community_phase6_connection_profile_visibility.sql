
create or replace function public.prime_community_public_profiles(p_profile_ids uuid[])
returns table(profile_id uuid,full_name text,avatar_url text,bio text,institution text,college text,department text,study_level text,level text,show_academic_details boolean,show_activity boolean)
language sql stable security definer set search_path=public,pg_temp
as $$
 select s.profile_id,s.full_name,s.avatar_url,case when s.show_bio then s.bio else null end,
  case when s.show_academic_details then s.institution else null end,
  case when s.show_academic_details then s.college else null end,
  case when s.show_academic_details then s.department else null end,
  case when s.show_academic_details then s.study_level else null end,
  case when s.show_academic_details then s.level else null end,s.show_academic_details,s.show_activity
 from public.community_student_profiles s
 where auth.uid() is not null and s.profile_id=any(coalesce(p_profile_ids,'{}'::uuid[]))
  and (s.is_visible or s.profile_id=(select auth.uid()) or exists(
   select 1 from public.community_connections c
   where c.status in ('pending','accepted')
    and ((c.requester_id=(select auth.uid()) and c.recipient_id=s.profile_id)
      or (c.recipient_id=(select auth.uid()) and c.requester_id=s.profile_id))
  ));
$$;
revoke all on function public.prime_community_public_profiles(uuid[]) from public,anon,authenticated;
grant execute on function public.prime_community_public_profiles(uuid[]) to authenticated;
