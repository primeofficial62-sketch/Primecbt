-- Harden Phase 6 profile privacy: only owners can read the projection table directly.
drop policy if exists community_student_profiles_visible_read on public.community_student_profiles;
drop policy if exists community_student_profiles_owner_read on public.community_student_profiles;
create policy community_student_profiles_owner_read on public.community_student_profiles for select to authenticated using (profile_id=(select auth.uid()));
create or replace function public.prime_community_student_directory(p_query text default null,p_institution text default null,p_department text default null,p_level text default null,p_limit integer default 24,p_offset integer default 0)
returns table(profile_id uuid,full_name text,avatar_url text,bio text,institution text,college text,department text,study_level text,level text,show_academic_details boolean,show_activity boolean,total_count bigint)
language sql stable security definer set search_path=public,pg_temp as $$
 with matched as (select s.* from public.community_student_profiles s where auth.uid() is not null and (s.is_visible or s.profile_id=(select auth.uid())) and s.profile_id<>(select auth.uid())
 and (nullif(trim(p_query),'') is null or s.full_name ilike '%'||trim(p_query)||'%' or coalesce(s.institution,'') ilike '%'||trim(p_query)||'%' or coalesce(s.college,'') ilike '%'||trim(p_query)||'%' or coalesce(s.department,'') ilike '%'||trim(p_query)||'%' or coalesce(s.bio,'') ilike '%'||trim(p_query)||'%')
 and (nullif(trim(p_institution),'') is null or coalesce(s.institution,'') ilike '%'||trim(p_institution)||'%')
 and (nullif(trim(p_department),'') is null or coalesce(s.department,'') ilike '%'||trim(p_department)||'%')
 and (nullif(trim(p_level),'') is null or coalesce(s.study_level,s.level,'') ilike '%'||trim(p_level)||'%'))
 select m.profile_id,m.full_name,m.avatar_url,case when m.show_bio then m.bio else null end,case when m.show_academic_details then m.institution else null end,case when m.show_academic_details then m.college else null end,case when m.show_academic_details then m.department else null end,case when m.show_academic_details then m.study_level else null end,case when m.show_academic_details then m.level else null end,m.show_academic_details,m.show_activity,count(*) over() from matched m order by lower(m.full_name),m.profile_id limit greatest(1,least(coalesce(p_limit,24),40)) offset greatest(0,coalesce(p_offset,0));
$$;
revoke all on function public.prime_community_student_directory(text,text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.prime_community_student_directory(text,text,text,text,integer,integer) to authenticated;
create or replace function public.prime_community_public_profiles(p_profile_ids uuid[])
returns table(profile_id uuid,full_name text,avatar_url text,bio text,institution text,college text,department text,study_level text,level text,show_academic_details boolean,show_activity boolean)
language sql stable security definer set search_path=public,pg_temp as $$
 select s.profile_id,s.full_name,s.avatar_url,case when s.show_bio then s.bio else null end,case when s.show_academic_details then s.institution else null end,case when s.show_academic_details then s.college else null end,case when s.show_academic_details then s.department else null end,case when s.show_academic_details then s.study_level else null end,case when s.show_academic_details then s.level else null end,s.show_academic_details,s.show_activity from public.community_student_profiles s where auth.uid() is not null and s.profile_id=any(coalesce(p_profile_ids,'{}'::uuid[])) and (s.is_visible or s.profile_id=(select auth.uid()));
$$;
revoke all on function public.prime_community_public_profiles(uuid[]) from public,anon,authenticated;
grant execute on function public.prime_community_public_profiles(uuid[]) to authenticated;
