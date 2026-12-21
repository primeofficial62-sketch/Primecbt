-- Permanent, material-scoped question banks for every uploaded PDF.
-- Each source PDF owns exactly 100 validated questions; these rows never enter
-- the ordinary course question pool.
create table if not exists public.pdf_question_banks (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  source_signature text not null,
  status text not null default 'pending'
    check (status in ('pending','processing','ready','failed')),
  target_count integer not null default 100 check (target_count = 100),
  generated_count integer not null default 0 check (generated_count between 0 and 100),
  batch_number integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ready_at timestamptz,
  unique(material_id, source_signature)
);
create index if not exists pdf_question_banks_material_idx
  on public.pdf_question_banks(material_id, created_at desc);
create table if not exists public.pdf_question_bank_jobs (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null unique references public.pdf_question_banks(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending','running','done','failed')),
  attempts integer not null default 0,
  locked_until timestamptz,
  retry_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pdf_question_bank_jobs_ready_idx
  on public.pdf_question_bank_jobs(status,retry_at,created_at);
create table if not exists public.pdf_questions (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null references public.pdf_question_banks(id) on delete cascade,
  question text not null,
  options jsonb not null check (jsonb_typeof(options)='array' and jsonb_array_length(options)=4),
  answer_index smallint not null check (answer_index between 0 and 3),
  explanation text not null default '',
  batch_number integer not null,
  question_hash text not null,
  created_at timestamptz not null default now(),
  unique(bank_id,question_hash)
);
create index if not exists pdf_questions_bank_idx on public.pdf_questions(bank_id,created_at);
alter table public.pdf_question_banks enable row level security;
alter table public.pdf_question_bank_jobs enable row level security;
alter table public.pdf_questions enable row level security;
revoke all on public.pdf_question_banks,public.pdf_question_bank_jobs,public.pdf_questions from anon,authenticated;
grant select on public.pdf_question_banks,public.pdf_questions to authenticated;
grant all on public.pdf_question_banks,public.pdf_question_bank_jobs,public.pdf_questions to service_role;
drop policy if exists pdf_question_banks_student_read on public.pdf_question_banks;
create policy pdf_question_banks_student_read on public.pdf_question_banks
for select to authenticated using (
  exists(select 1 from public.materials m where m.id=material_id)
);
drop policy if exists pdf_questions_student_read on public.pdf_questions;
create policy pdf_questions_student_read on public.pdf_questions
for select to authenticated using (
  exists(select 1 from public.pdf_question_banks b join public.materials m on m.id=b.material_id where b.id=bank_id)
);

create or replace function public.enqueue_pdf_question_bank()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  v_signature text;
  v_bank_id uuid;
begin
  if coalesce(new.file_url,'') !~* '\.pdf([?#]|$)' then
    return new;
  end if;
  v_signature := coalesce(nullif(new.file_hash,''),new.file_url);
  insert into public.pdf_question_banks(material_id,source_signature,status,target_count,generated_count,batch_number,last_error,ready_at,updated_at)
  values(new.id,v_signature,'pending',100,0,0,null,null,now())
  on conflict(material_id,source_signature) do update
    set status='pending',generated_count=0,batch_number=0,last_error=null,ready_at=null,updated_at=now()
    where public.pdf_question_banks.status='failed'
  returning id into v_bank_id;
  if v_bank_id is null then
    select id into v_bank_id from public.pdf_question_banks where material_id=new.id and source_signature=v_signature;
  end if;
  insert into public.pdf_question_bank_jobs(bank_id,status,attempts,locked_until,retry_at,error,updated_at)
  values(v_bank_id,'pending',0,null,null,null,now())
  on conflict(bank_id) do update set status='pending',attempts=0,locked_until=null,retry_at=null,error=null,updated_at=now()
  where public.pdf_question_bank_jobs.status='failed';
  return new;
end $$;
drop trigger if exists materials_enqueue_pdf_question_bank on public.materials;
create trigger materials_enqueue_pdf_question_bank
after insert or update of file_url,file_hash on public.materials
for each row execute function public.enqueue_pdf_question_bank();
revoke all on function public.enqueue_pdf_question_bank() from public, anon, authenticated;

-- Backfill every PDF already present, not just future uploads.
insert into public.pdf_question_banks(material_id,source_signature,status,target_count)
select id,coalesce(nullif(file_hash,''),file_url),'pending',100
from public.materials where coalesce(file_url,'') ~* '\.pdf([?#]|$)'
on conflict(material_id,source_signature) do nothing;
insert into public.pdf_question_bank_jobs(bank_id)
select b.id from public.pdf_question_banks b
where b.status <> 'ready'
on conflict(bank_id) do nothing;
