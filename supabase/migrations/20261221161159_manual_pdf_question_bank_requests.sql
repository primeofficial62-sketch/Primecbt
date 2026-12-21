-- Only explicitly requested PDF question-bank jobs are processed by the Worker.
-- Upload-created queue rows remain dormant until an administrator selects PDF Questions.
alter table public.pdf_question_bank_jobs
  add column if not exists manual_requested boolean not null default false;
create index if not exists pdf_question_bank_jobs_manual_ready_idx
  on public.pdf_question_bank_jobs(manual_requested,status,retry_at,created_at);
