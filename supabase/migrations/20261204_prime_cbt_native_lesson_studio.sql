-- Native lesson studio for university PRIME-CBT. Additive only: legacy materials and question rows remain untouched.
alter table public.department_courses
  add column if not exists course_id uuid references public.courses(id) on delete set null;

-- Link only exact, unique normalized course-code matches. Ambiguous mappings remain null for admin review.
with candidates as (
  select dc.id as department_course_id, min(c.id::text)::uuid as course_id, count(*) as matches
  from public.department_courses dc
  join public.courses c
    on lower(regexp_replace(coalesce(dc.course_code, ''), '[^a-zA-Z0-9]', '', 'g'))
     = lower(regexp_replace(coalesce(c.code, ''), '[^a-zA-Z0-9]', '', 'g'))
  where nullif(regexp_replace(coalesce(dc.course_code, ''), '[^a-zA-Z0-9]', '', 'g'), '') is not null
  group by dc.id
)
update public.department_courses dc
set course_id = candidates.course_id
from candidates
where candidates.department_course_id = dc.id
  and candidates.matches = 1
  and dc.course_id is null;

create index if not exists department_courses_course_id_idx on public.department_courses(course_id);

create table if not exists public.learning_topics (
  id uuid primary key default gen_random_uuid(),
  department_course_id uuid not null references public.department_courses(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 180),
  description text not null default '',
  sort_order integer not null default 0,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists learning_topics_course_status_idx on public.learning_topics(department_course_id,status,sort_order);

create table if not exists public.learning_lessons (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.learning_topics(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 180),
  content text not null default '',
  summary text not null default '',
  estimated_minutes integer not null default 5 check (estimated_minutes between 1 and 600),
  sort_order integer not null default 0,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  version integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists learning_lessons_topic_status_idx on public.learning_lessons(topic_id,status,sort_order);

create table if not exists public.learning_question_drafts (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.learning_lessons(id) on delete cascade,
  department_course_id uuid not null references public.department_courses(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  question text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  correct_index smallint not null check (correct_index >= 0 and correct_index < jsonb_array_length(options)),
  explanation text not null default '',
  hint text not null default '',
  difficulty text not null default 'medium' check (difficulty in ('easy','medium','hard')),
  status text not null default 'draft' check (status in ('draft','approved','rejected')),
  published_question_id uuid references public.questions(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists learning_question_drafts_lesson_idx on public.learning_question_drafts(lesson_id,status);
create index if not exists learning_question_drafts_course_idx on public.learning_question_drafts(course_id,status);

alter table public.questions add column if not exists hint text;

create table if not exists public.learning_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.learning_lessons(id) on delete cascade,
  last_position numeric(8,5) not null default 0 check (last_position between 0 and 1),
  completed boolean not null default false,
  last_opened_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key(user_id,lesson_id)
);
create index if not exists learning_progress_user_updated_idx on public.learning_progress(user_id,updated_at desc);

create table if not exists public.learning_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.learning_lessons(id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now(),
  primary key(user_id,lesson_id)
);

alter table public.learning_topics enable row level security;
alter table public.learning_lessons enable row level security;
alter table public.learning_question_drafts enable row level security;
alter table public.learning_progress enable row level security;
alter table public.learning_bookmarks enable row level security;

drop policy if exists "Published learning topics are readable" on public.learning_topics;
create policy "Published learning topics are readable" on public.learning_topics
  for select to authenticated using (status = 'published');

drop policy if exists "Published learning lessons are readable" on public.learning_lessons;
create policy "Published learning lessons are readable" on public.learning_lessons
  for select to authenticated using (
    status = 'published' and exists (
      select 1 from public.learning_topics t
      where t.id = topic_id and t.status = 'published'
    )
  );

drop policy if exists "Students manage their own learning progress" on public.learning_progress;
create policy "Students manage their own learning progress" on public.learning_progress
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Students manage their own learning bookmarks" on public.learning_bookmarks;
create policy "Students manage their own learning bookmarks" on public.learning_bookmarks
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Drafts intentionally have no client policy: only the authenticated admin API's service role may access them.
