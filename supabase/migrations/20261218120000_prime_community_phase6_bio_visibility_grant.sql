-- Allow students to control whether their bio appears on their Community profile.
grant update (show_bio) on public.community_student_profiles to authenticated;
