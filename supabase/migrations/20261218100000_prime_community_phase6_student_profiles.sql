-- PRIME CBT Community Phase 6: public student profiles, privacy and server-side directory search.
create table if not exists public.community_student_profiles (
  profile_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'PRIME CBT Student',
  avatar_url text,
  bio text,
  institution text,
  college text,
  department text,
  study_level text,
  level text,
  is_visible boolean not null default true,
  show_academic_details boolean not null default true,
  show_activity boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists community_student_profiles_name_idx on public.community_student_profiles (lower(full_name));
create index if not exists community_student_profiles_institution_idx on public.community_student_profiles (lower(institution));
create index if not exists community_student_profiles_department_idx on public.community_student_profiles (lower(department));
alter table public.community_student_profiles enable row level security;
revoke all on public.community_student_profiles from anon;
grant select on public.community_student_profiles to authenticated;
grant update (full_name,avatar_url,bio,institution,college,department,study_level,level,is_visible,show_academic_details,show_activity) on public.community_student_profiles to authenticated;
drop policy if exists community_student_profiles_visible_read on public.community_student_profiles;
create policy community_student_profiles_visible_read on public.community_student_profiles for select to authenticated using (is_visible = true or profile_id = (select auth.uid()));
drop policy if exists community_student_profiles_owner_update on public.community_student_profiles;
create policy community_student_profiles_owner_update on public.community_student_profiles for update to authenticated using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
create or replace function public.prime_community_sync_student_profile()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into public.community_student_profiles (profile_id,full_name,avatar_url,bio,institution,college,department,study_level,level,updated_at)
 values (new.id,coalesce(nullif(new.full_name,''),'PRIME CBT Student'),new.avatar_url,new.bio,new.institution,new.college,new.department,coalesce(new.study_level,new.level),new.level,now())
 on conflict (profile_id) do update set full_name=coalesce(nullif(excluded.full_name,''),community_student_profiles.full_name),avatar_url=excluded.avatar_url,bio=excluded.bio,institution=excluded.institution,college=excluded.college,department=excluded.department,study_level=excluded.study_level,level=excluded.level,updated_at=now();
 return new;
end $$;
revoke all on function public.prime_community_sync_student_profile() from public,anon,authenticated;
drop trigger if exists prime_community_sync_student_profile on public.profiles;
create trigger prime_community_sync_student_profile after insert or update of full_name,avatar_url,bio,institution,college,department,study_level,level on public.profiles for each row execute function public.prime_community_sync_student_profile();
insert into public.community_student_profiles (profile_id,full_name,avatar_url,bio,institution,college,department,study_level,level)
select id,coalesce(nullif(full_name,''),'PRIME CBT Student'),avatar_url,bio,institution,college,department,coalesce(study_level,level),level from public.profiles
on conflict (profile_id) do update set full_name=excluded.full_name,avatar_url=excluded.avatar_url,bio=excluded.bio,institution=excluded.institution,college=excluded.college,department=excluded.department,study_level=excluded.study_level,level=excluded.level,updated_at=now();
create or replace function public.prime_community_student_directory(p_query text default null,p_institution text default null,p_department text default null,p_level text default null,p_limit integer default 24,p_offset integer default 0)
returns table(profile_id uuid,full_name text,avatar_url text,bio text,institution text,college text,department text,study_level text,level text,show_academic_details boolean,show_activity boolean,total_count bigint)
language sql stable security invoker set search_path=public,pg_temp as $$
 with matched as (select s.* from public.community_student_profiles s where auth.uid() is not null and (s.is_visible or s.profile_id=(select auth.uid())) and s.profile_id<>(select auth.uid())
 and (nullif(trim(p_query),'') is null or s.full_name ilike '%'||trim(p_query)||'%' or coalesce(s.institution,'') ilike '%'||trim(p_query)||'%' or coalesce(s.college,'') ilike '%'||trim(p_query)||'%' or coalesce(s.department,'') ilike '%'||trim(p_query)||'%' or coalesce(s.bio,'') ilike '%'||trim(p_query)||'%')
 and (nullif(trim(p_institution),'') is null or coalesce(s.institution,'') ilike '%'||trim(p_institution)||'%')
 and (nullif(trim(p_department),'') is null or coalesce(s.department,'') ilike '%'||trim(p_department)||'%')
 and (nullif(trim(p_level),'') is null or coalesce(s.study_level,s.level,'') ilike '%'||trim(p_level)||'%'))
 select m.profile_id,m.full_name,m.avatar_url,m.bio,m.institution,m.college,m.department,m.study_level,m.level,m.show_academic_details,m.show_activity,count(*) over() from matched m order by lower(m.full_name),m.profile_id limit greatest(1,least(coalesce(p_limit,24),40)) offset greatest(0,coalesce(p_offset,0));
$$;
revoke all on function public.prime_community_student_directory(text,text,text,text,integer,integer) from public,anon;
grant execute on function public.prime_community_student_directory(text,text,text,text,integer,integer) to authenticated;
create index if not exists connect_campus_posts_author_published_idx on public.connect_campus_posts (created_by,created_at desc) where is_published=true;
create index if not exists community_connections_status_updated_idx on public.community_connections(status,updated_at desc);
