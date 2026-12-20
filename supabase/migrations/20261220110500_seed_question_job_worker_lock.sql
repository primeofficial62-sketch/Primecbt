-- Ensure the question scheduler's singleton lease row exists in every environment.
insert into public.question_job_worker_lock (id, owner_token, locked_until, updated_at)
values (1, null, null, now())
on conflict (id) do nothing;
