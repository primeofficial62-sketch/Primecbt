alter table public.profiles
  add column if not exists course_submission_completed_at timestamptz;

-- Preserve academic details supplied during sign-up; fill only empty profile fields.
update public.profiles p
set
  institution = coalesce(nullif(trim(p.institution), ''), nullif(trim(u.raw_user_meta_data->>'institution'), ''), nullif(trim(u.raw_user_meta_data->>'school'), '')),
  college = coalesce(nullif(trim(p.college), ''), nullif(trim(u.raw_user_meta_data->>'college'), '')),
  department = coalesce(nullif(trim(p.department), ''), nullif(trim(u.raw_user_meta_data->>'department'), '')),
  level = coalesce(nullif(trim(p.level), ''), nullif(trim(p.study_level), ''), nullif(trim(u.raw_user_meta_data->>'level'), ''), nullif(trim(u.raw_user_meta_data->>'study_level'), ''))
from auth.users u
where u.id = p.id
  and (
    nullif(trim(p.institution), '') is null
    or nullif(trim(p.college), '') is null
    or nullif(trim(p.department), '') is null
    or nullif(trim(p.level), '') is null
  );

create table if not exists public.department_courses (
  id uuid primary key default gen_random_uuid(),
  institution text not null,
  institution_key text not null,
  department text not null,
  department_key text not null,
  level text not null,
  level_key text not null,
  course_title text not null check (char_length(trim(course_title)) between 2 and 160),
  course_code text not null check (char_length(trim(course_code)) between 2 and 40),
  course_code_key text not null check (course_code_key ~ '^[A-Z0-9]+$'),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint department_courses_unique_identity
    unique (institution_key, department_key, level_key, course_code_key)
);

create table if not exists public.student_department_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.department_courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint student_department_courses_unique_user_course unique (user_id, course_id)
);

create index if not exists department_courses_context_idx
  on public.department_courses (institution_key, department_key, level_key);
create index if not exists student_department_courses_user_idx
  on public.student_department_courses (user_id);

alter table public.department_courses enable row level security;
alter table public.student_department_courses enable row level security;
revoke all on public.department_courses from anon;
revoke all on public.student_department_courses from anon;
grant select, insert on public.department_courses to authenticated;
grant select, insert, delete on public.student_department_courses to authenticated;

drop policy if exists "Signed-in students can view departmental course catalogue" on public.department_courses;
create policy "Signed-in students can view departmental course catalogue"
  on public.department_courses for select to authenticated using (true);

drop policy if exists "Students can add courses for their own department" on public.department_courses;
create policy "Students can add courses for their own department"
  on public.department_courses for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and lower(regexp_replace(coalesce(p.institution, ''), '[^a-zA-Z0-9]', '', 'g')) = institution_key
        and lower(regexp_replace(coalesce(p.department, ''), '[^a-zA-Z0-9]', '', 'g')) = department_key
        and lower(regexp_replace(regexp_replace(coalesce(p.level, p.study_level, ''), '\s*level\s*$', '', 'i'), '[^a-zA-Z0-9]', '', 'g')) = level_key
    )
  );

drop policy if exists "Students can view their own course selections" on public.student_department_courses;
create policy "Students can view their own course selections"
  on public.student_department_courses for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Students can select courses for their own profile" on public.student_department_courses;
create policy "Students can select courses for their own profile"
  on public.student_department_courses for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.department_courses dc
      join public.profiles p on p.id = (select auth.uid())
      where dc.id = course_id
        and dc.institution_key = lower(regexp_replace(coalesce(p.institution, ''), '[^a-zA-Z0-9]', '', 'g'))
        and dc.department_key = lower(regexp_replace(coalesce(p.department, ''), '[^a-zA-Z0-9]', '', 'g'))
        and dc.level_key = lower(regexp_replace(regexp_replace(coalesce(p.level, p.study_level, ''), '\s*level\s*$', '', 'i'), '[^a-zA-Z0-9]', '', 'g'))
    )
  );

drop policy if exists "Students can remove their own course selections" on public.student_department_courses;
create policy "Students can remove their own course selections"
  on public.student_department_courses for delete to authenticated
  using (user_id = (select auth.uid()));
