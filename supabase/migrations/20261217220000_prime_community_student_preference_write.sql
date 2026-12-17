-- Allow each signed-in student to create and update only their own opportunity preferences.
drop policy if exists community_student_profiles_owner_insert on public.community_student_profiles;
create policy community_student_profiles_owner_insert
on public.community_student_profiles
for insert to authenticated
with check (profile_id = (select auth.uid()));
