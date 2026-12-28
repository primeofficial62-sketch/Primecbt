-- Connect read receipts, group notifications, and report review permissions.
drop policy if exists connect_group_reads_read on public.connect_group_message_reads;
create policy connect_group_reads_read on public.connect_group_message_reads for select to authenticated
using(exists(select 1 from public.connect_group_messages m where m.id=message_id and public.connect_is_group_member(m.group_id)));

drop policy if exists connect_reports_admin_read on public.connect_message_reports;
create policy connect_reports_admin_read on public.connect_message_reports for select to authenticated
using(lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com');
drop policy if exists connect_reports_admin_update on public.connect_message_reports;
create policy connect_reports_admin_update on public.connect_message_reports for update to authenticated
using(lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com')
with check(lower(coalesce((select auth.jwt()->>'email'),''))='imodumicheal519@gmail.com' and status in ('open','reviewing','resolved','dismissed'));

create or replace function public.connect_notify_group_message()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_group_name text; v_author text; v_member record;
begin
 select name into v_group_name from public.connect_groups where id=new.group_id;
 select nullif(trim(full_name),'') into v_author from public.profiles where id=new.author_id;
 for v_member in select user_id from public.connect_group_members where group_id=new.group_id and user_id<>new.author_id loop
  insert into public.notifications(user_id,title,body,type,action_url,send_email)
  values(v_member.user_id,coalesce(v_group_name,'Group')||' · '||coalesce(v_author,'New message'),
    left(coalesce(new.body,'[Attachment]'),160),'connect_group','community.html?tab=connect',false);
 end loop;
 return new;
end; $$;
drop trigger if exists connect_group_message_notification on public.connect_group_messages;
create trigger connect_group_message_notification after insert on public.connect_group_messages
for each row execute function public.connect_notify_group_message();
revoke all on function public.connect_notify_group_message() from public,anon,authenticated;
