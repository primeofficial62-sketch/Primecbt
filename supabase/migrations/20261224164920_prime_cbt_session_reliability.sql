-- PRIME CBT Phase 5: align server-side exam capacity and make submission retries idempotent.

-- The setup and CBT clients allow up to 500 questions. Preserve the existing
-- grading logic while removing the stale 200-question ceiling from both overloads.
do $migration$
declare
  v_definition text;
begin
  select pg_get_functiondef('public.submit_practice_session(uuid,text,jsonb,integer)'::regprocedure)
    into v_definition;
  if position('jsonb_array_length(p_answers) > 200' in v_definition) = 0 then
    raise exception 'Expected four-argument submit_practice_session 200-question guard was not found';
  end if;
  execute replace(v_definition, 'jsonb_array_length(p_answers) > 200', 'jsonb_array_length(p_answers) > 500');

  select pg_get_functiondef('public.submit_practice_session(uuid,text,jsonb,integer,text,text)'::regprocedure)
    into v_definition;
  if position('jsonb_array_length(p_answers) > 200' in v_definition) = 0 then
    raise exception 'Expected six-argument submit_practice_session 200-question guard was not found';
  end if;
  execute replace(v_definition, 'jsonb_array_length(p_answers) > 200', 'jsonb_array_length(p_answers) > 500');
end;
$migration$;

-- A receipt binds one client attempt UUID to one completed result. Repeated
-- requests (including a retry after a lost response) return the same result.
create table if not exists public.cbt_submission_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_id uuid not null,
  result_id uuid not null references public.cbt_sessions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, attempt_id)
);

alter table public.cbt_submission_receipts enable row level security;
revoke all on table public.cbt_submission_receipts from public, anon, authenticated;

create or replace function public.submit_practice_session_once(
  p_attempt_id uuid,
  p_course_id uuid,
  p_mode text,
  p_answers jsonb,
  p_duration_seconds integer default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_uid uuid := auth.uid();
  v_result uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;
  if p_attempt_id is null then
    raise exception 'A valid attempt id is required';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':' || p_attempt_id::text, 0)
  );

  select r.result_id
    into v_result
    from public.cbt_submission_receipts r
   where r.user_id = v_uid
     and r.attempt_id = p_attempt_id;

  if found then
    return v_result;
  end if;

  v_result := public.submit_practice_session(
    p_course_id,
    p_mode,
    p_answers,
    p_duration_seconds
  );

  insert into public.cbt_submission_receipts(user_id, attempt_id, result_id)
  values (v_uid, p_attempt_id, v_result);

  return v_result;
end;
$function$;

revoke all on function public.submit_practice_session_once(uuid, uuid, text, jsonb, integer) from public, anon;
grant execute on function public.submit_practice_session_once(uuid, uuid, text, jsonb, integer) to authenticated;
