-- Keep the pending staff queue fast for the admin dashboard and role-filtered review.
create index if not exists idx_staff_role_applications_pending_role_created_at
  on public.staff_role_applications (requested_role, created_at desc)
  where status = 'pending';
