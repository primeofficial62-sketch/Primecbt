-- Keep admin activity scans efficient while denying all direct client access.
create index if not exists premium_activity_usage_created_at_idx
  on public.premium_activity_usage(created_at desc);

drop policy if exists premium_activity_usage_no_client_access on public.premium_activity_usage;
create policy premium_activity_usage_no_client_access
  on public.premium_activity_usage
  for all
  to anon, authenticated
  using (false)
  with check (false);

comment on table public.premium_activity_usage is
  'Private audit ledger for premium feature usage. Client access is denied; writes occur through security-definer usage RPCs and admin service-role reads.';
