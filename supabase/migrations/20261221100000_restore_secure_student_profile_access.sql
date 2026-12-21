-- Restore the minimum authenticated access required by profile setup.
-- Row-level policies continue to restrict reads/writes to auth.uid() = profiles.id.
grant select on table public.profiles to authenticated;
grant insert (id, full_name, institution, school_id, college, department, level, semester, whatsapp, updated_at)
  on table public.profiles to authenticated;
grant update (full_name, institution, school_id, college, department, level, semester, whatsapp, updated_at,
              first_semester_courses_completed_at, second_semester_courses_completed_at)
  on table public.profiles to authenticated;
