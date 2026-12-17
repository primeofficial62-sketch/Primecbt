-- Ensure future visible student profiles join the official Community group automatically.
create or replace function public.connect_auto_join_main_community()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
  v_group_id uuid;
begin
  if new.is_visible is distinct from true then
    return new;
  end if;

  if exists (
    select 1
    from public.user_primary_roles r
    where r.user_id = new.profile_id
      and coalesce(r.primary_role, 'student') <> 'student'
  ) then
    return new;
  end if;

  select g.id into v_group_id
  from public.connect_groups g
  where g.name = 'PRIME CBT Community'
    and g.is_active = true
  order by g.created_at asc
  limit 1;

  if v_group_id is not null then
    insert into public.connect_group_members (group_id, user_id, role)
    values (v_group_id, new.profile_id, 'member')
    on conflict (group_id, user_id) do nothing;
  end if;

  return new;
end;
$function$;

revoke all on function public.connect_auto_join_main_community() from public, anon, authenticated;

drop trigger if exists connect_auto_join_main_community on public.community_student_profiles;
create trigger connect_auto_join_main_community
after insert or update of is_visible on public.community_student_profiles
for each row
execute function public.connect_auto_join_main_community();
