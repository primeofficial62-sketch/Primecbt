-- Add the dedicated Tech announcement category and a bounded member-list RPC.
insert into public.community_categories (slug,name,content_type,sort_order,is_active)
values ('Tech','Tech','both',85,true)
on conflict (slug) do nothing;

create or replace function public.connect_group_member_profiles_page(
 p_group_id uuid,
 p_limit integer default 60,
 p_offset integer default 0
)
returns table(
 profile_id uuid,
 full_name text,
 avatar_url text,
 role text,
 joined_at timestamptz,
 total_count bigint
)
language plpgsql
stable
security definer
set search_path = public, auth, pg_temp
as $function$
begin
 if auth.uid() is null
   or not public.connect_can_access()
   or not (public.connect_is_group_member(p_group_id) or public.connect_is_group_admin(p_group_id)) then
  return;
 end if;

 return query
 select m.user_id,
        coalesce(nullif(trim(p.full_name),''),'PRIME CBT Student'),
        p.avatar_url,
        m.role,
        m.joined_at,
        count(*) over()
 from public.connect_group_members m
 left join public.community_student_profiles p on p.profile_id=m.user_id
 where m.group_id=p_group_id
 order by case when m.role in ('owner','admin') then 0 else 1 end,
          m.joined_at asc,
          m.user_id
 limit greatest(1,least(coalesce(p_limit,60),100))
 offset greatest(0,coalesce(p_offset,0));
end;
$function$;

revoke all on function public.connect_group_member_profiles_page(uuid,integer,integer) from public, anon, authenticated;
grant execute on function public.connect_group_member_profiles_page(uuid,integer,integer) to authenticated;
