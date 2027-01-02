-- Challenge Rematch: each completed challenge can have one active rematch session.
create table if not exists public.quiz_challenge_rematches (
  id uuid primary key default gen_random_uuid(),
  source_challenge_id uuid not null references public.quiz_challenges(id) on delete cascade,
  rematch_challenge_id uuid not null unique references public.quiz_challenges(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','started','cancelled','expired')),
  expires_at timestamptz not null default (now() + interval '60 seconds'),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  unique (source_challenge_id, id)
);
create unique index if not exists quiz_challenge_one_pending_rematch_idx
  on public.quiz_challenge_rematches(source_challenge_id)
  where status = 'pending';

create table if not exists public.quiz_challenge_rematch_responses (
  id uuid primary key default gen_random_uuid(),
  rematch_id uuid not null references public.quiz_challenge_rematches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  response text not null default 'pending' check (response in ('pending','accepted','declined')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (rematch_id,user_id)
);
create index if not exists quiz_challenge_rematch_responses_user_idx
  on public.quiz_challenge_rematch_responses(user_id,rematch_id);

alter table public.quiz_challenge_rematches enable row level security;
alter table public.quiz_challenge_rematch_responses enable row level security;
revoke all on public.quiz_challenge_rematches from anon,authenticated;
revoke all on public.quiz_challenge_rematch_responses from anon,authenticated;

create or replace function public.request_quiz_challenge_rematch(p_source_challenge_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare
  source public.quiz_challenges%rowtype;
  rematch public.quiz_challenges%rowtype;
  session_row public.quiz_challenge_rematches%rowtype;
  participant_count integer;
  invitee uuid;
begin
  select * into source from public.quiz_challenges where id=p_source_challenge_id for update;
  if not found or source.status <> 'completed' then raise exception 'This challenge has not ended.'; end if;
  if not exists (select 1 from public.quiz_challenge_participants where challenge_id=source.id and user_id=p_user_id and status='registered') then
    raise exception 'Only previous participants can request a rematch.';
  end if;
  if not exists (select 1 from public.quiz_challenge_attempts where challenge_id=source.id and user_id=p_user_id and status in ('submitted','expired')) then
    raise exception 'Complete the previous challenge before requesting a rematch.';
  end if;
  update public.quiz_challenge_rematches set status='expired' where source_challenge_id=source.id and status='pending' and expires_at<=now();
  select * into session_row from public.quiz_challenge_rematches
   where source_challenge_id=source.id and status='pending' and expires_at>now() limit 1;
  if found then raise exception 'A rematch invitation is already active for this challenge.'; end if;
  insert into public.quiz_challenges(title,course_id,question_count,duration_minutes,starts_at,difficulty,status,created_by,published_at)
  values ('Rematch: '||source.title,source.course_id,source.question_count,source.duration_minutes,now()+interval '60 seconds','hard','draft','rematch:'||p_user_id::text,now())
  returning * into rematch;
  insert into public.quiz_challenge_questions(challenge_id,question_id,position)
    select rematch.id,question_id,position from public.quiz_challenge_questions where challenge_id=source.id;
  insert into public.quiz_challenge_rematches(source_challenge_id,rematch_challenge_id,requested_by,expires_at)
    values(source.id,rematch.id,p_user_id,now()+interval '60 seconds') returning * into session_row;
  for invitee in select participant.user_id from public.quiz_challenge_participants participant
    join public.quiz_challenge_attempts attempt on attempt.challenge_id=participant.challenge_id and attempt.user_id=participant.user_id
    where participant.challenge_id=source.id and participant.status='registered' and attempt.status in ('submitted','expired') loop
    insert into public.quiz_challenge_rematch_responses(rematch_id,user_id,response)
    values(session_row.id,invitee,case when invitee=p_user_id then 'accepted' else 'pending' end)
    on conflict(rematch_id,user_id) do nothing;
    if invitee<>p_user_id then
      insert into public.notifications(user_id,title,body,type,is_read,send_email,action_url)
      values(invitee,'Challenge Rematch Invitation',source.title||' has a rematch invitation. Accept or decline in PRIME CBT.', 'exam',false,false,'/practice');
    end if;
  end loop;
  return jsonb_build_object('rematch_id',session_row.id,'rematch_challenge_id',rematch.id,'expires_at',session_row.expires_at);
end $$;

create or replace function public.respond_quiz_challenge_rematch(p_rematch_id uuid,p_user_id uuid,p_response text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare
  session_row public.quiz_challenge_rematches%rowtype;
begin
  if p_response not in ('accepted','declined') then raise exception 'Choose accept or decline.'; end if;
  select * into session_row from public.quiz_challenge_rematches where id=p_rematch_id for update;
  if not found or session_row.status<>'pending' or session_row.expires_at<=now() then raise exception 'This invitation has expired.'; end if;
  update public.quiz_challenge_rematch_responses set response=p_response,responded_at=now()
   where rematch_id=p_rematch_id and user_id=p_user_id and response='pending';
  if not found then raise exception 'You have already responded or are not invited.'; end if;
  insert into public.notifications(user_id,title,body,type,is_read,send_email,action_url)
  values(session_row.requested_by,'Rematch response received',case when p_response='accepted' then 'A participant accepted your challenge rematch.' else 'A participant declined your challenge rematch.' end,'exam',false,false,'/practice');
  return jsonb_build_object('response',p_response);
end $$;

create or replace function public.start_quiz_challenge_rematch(p_rematch_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare
  session_row public.quiz_challenge_rematches%rowtype;
  accepted_count integer;
begin
  select * into session_row from public.quiz_challenge_rematches where id=p_rematch_id for update;
  if not found or session_row.status<>'pending' then raise exception 'This rematch is no longer available.'; end if;
  if session_row.requested_by<>p_user_id then raise exception 'Only the rematch host can start this round.'; end if;
  if session_row.expires_at<=now() then update public.quiz_challenge_rematches set status='expired' where id=p_rematch_id; raise exception 'This rematch invitation has expired.'; end if;
  select count(*) into accepted_count from public.quiz_challenge_rematch_responses where rematch_id=p_rematch_id and response='accepted';
  if accepted_count<2 then raise exception 'At least two participants must accept before starting.'; end if;
  update public.quiz_challenge_rematches set status='started',started_at=now() where id=p_rematch_id;
  update public.quiz_challenges set status='published',starts_at=now()+interval '5 seconds',published_at=now(),updated_at=now()
   where id=session_row.rematch_challenge_id;
  insert into public.quiz_challenge_participants(challenge_id,user_id,status)
    select session_row.rematch_challenge_id,user_id,'registered'
    from public.quiz_challenge_rematch_responses where rematch_id=p_rematch_id and response='accepted'
    on conflict(challenge_id,user_id) do nothing;
  return jsonb_build_object('challenge_id',session_row.rematch_challenge_id,'accepted_count',accepted_count);
end $$;

revoke all on function public.request_quiz_challenge_rematch(uuid,uuid) from public,anon,authenticated;
revoke all on function public.respond_quiz_challenge_rematch(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.start_quiz_challenge_rematch(uuid,uuid) from public,anon,authenticated;
grant execute on function public.request_quiz_challenge_rematch(uuid,uuid) to service_role;
grant execute on function public.respond_quiz_challenge_rematch(uuid,uuid,text) to service_role;
grant execute on function public.start_quiz_challenge_rematch(uuid,uuid) to service_role;
