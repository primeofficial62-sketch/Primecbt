create or replace function public.connect_notify_direct_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sender_name text;
begin
  if auth.uid() is not null and auth.uid() is distinct from new.sender_id then
    return new;
  end if;
  select nullif(trim(full_name),'') into v_sender_name
  from public.profiles where id = new.sender_id;
  insert into public.notifications(user_id,title,body,type,action_url,send_email)
  values(new.receiver_id,'New message from ' || coalesce(v_sender_name,'a PRIME CBT student'),
    left(new.content,160),'connect_dm','community.html?tab=connect',false);
  return new;
end;
$$;
drop trigger if exists connect_direct_message_notification on public.messages;
create trigger connect_direct_message_notification
after insert on public.messages
for each row execute function public.connect_notify_direct_message();
revoke all on function public.connect_notify_direct_message() from public, anon, authenticated;
