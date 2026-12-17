create or replace function public.connect_group_member_profiles(p_group_id uuid)
returns table(profile_id uuid,full_name text,avatar_url text,role text,joined_at timestamptz)
language plpgsql stable security definer set search_path=public,auth,pg_temp as $$
begin
 if auth.uid() is null or not public.connect_can_access()
   or not (public.connect_is_group_member(p_group_id) or public.connect_is_group_admin(p_group_id)) then
  return;
 end if;
 return query
 select m.user_id,coalesce(nullif(trim(p.full_name),''),'PRIME CBT Student'),p.avatar_url,m.role,m.joined_at
 from public.connect_group_members m
 left join public.community_student_profiles p on p.profile_id=m.user_id
 where m.group_id=p_group_id
 order by case when m.role in ('owner','admin') then 0 else 1 end,m.joined_at asc;
end; $$;
revoke all on function public.connect_group_member_profiles(uuid) from public,anon;
grant execute on function public.connect_group_member_profiles(uuid) to authenticated;
