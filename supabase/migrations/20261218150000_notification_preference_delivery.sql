drop function if exists public.claim_notification_emails(integer);
create function public.claim_notification_emails(p_limit integer default 100)
returns table(
  queue_id bigint, title text, body text, type text, email text, token uuid,
  full_name text, attempts integer, settings jsonb
)
language plpgsql
security definer
set search_path = public
as $function$
begin
  return query
  with picked as (
    select q.id
    from public.notification_email_queue q
    where (q.status = 'pending' or (q.status = 'processing' and q.claimed_at < now() - interval '5 minutes'))
      and q.attempts < 3
    order by q.id
    limit p_limit
    for update skip locked
  ), upd as (
    update public.notification_email_queue q
       set status = 'processing', claimed_at = now(), attempts = q.attempts + 1
      from picked where q.id = picked.id
    returning q.id, q.notification_id, q.user_id, q.attempts
  )
  select upd.id, n.title, n.body, n.type, e.email, e.token, p.full_name, upd.attempts, p.settings
  from upd
  join public.notifications n on n.id = upd.notification_id
  left join public.email_prefs e on e.user_id = upd.user_id and e.opted_in
  left join public.profiles p on p.id = upd.user_id;
end;
$function$;
revoke all on function public.claim_notification_emails(integer) from public, anon, authenticated;
grant execute on function public.claim_notification_emails(integer) to service_role;