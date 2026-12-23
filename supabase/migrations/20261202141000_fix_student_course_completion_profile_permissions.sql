-- Allow authenticated students to mark only their own semester course submissions complete.
-- Column-level grants avoid opening general profile editing permissions.
grant update (first_semester_courses_completed_at, second_semester_courses_completed_at, updated_at)
  on table public.profiles to authenticated;

drop policy if exists "Students can update their own course completion status" on public.profiles;
create policy "Students can update their own course completion status"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
