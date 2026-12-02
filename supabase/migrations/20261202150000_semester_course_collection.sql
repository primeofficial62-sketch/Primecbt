-- Semester-aware department course collection and editable student selections.
alter table public.profiles
  add column if not exists first_semester_courses_completed_at timestamptz,
  add column if not exists second_semester_courses_completed_at timestamptz;

alter table public.department_courses
  add column if not exists semester text not null default 'First Semester'
    check (semester in ('First Semester','Second Semester'));

alter table public.department_courses
  drop constraint if exists department_courses_unique_identity;
alter table public.department_courses
  add constraint department_courses_unique_identity
  unique (institution_key, department_key, level_key, semester, course_code_key);

-- Replace the faulty level normalization in both insert policies.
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
        and lower(regexp_replace(regexp_replace(coalesce(p.level, p.study_level, ''), '[[:space:]]*level[[:space:]]*$', '', 'i'), '[^a-zA-Z0-9]', '', 'g')) = level_key
    )
  );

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
        and dc.level_key = lower(regexp_replace(regexp_replace(coalesce(p.level, p.study_level, ''), '[[:space:]]*level[[:space:]]*$', '', 'i'), '[^a-zA-Z0-9]', '', 'g'))
    )
  );

create index if not exists department_courses_semester_context_idx
  on public.department_courses (institution_key, department_key, level_key, semester);
