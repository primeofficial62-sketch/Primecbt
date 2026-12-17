-- Category labels are safe for all authenticated users to read; only active rows are offered for new publishing.
drop policy if exists "Active community categories are visible to authenticated users" on public.community_categories;
create policy "Community category labels are visible to authenticated users"
  on public.community_categories for select to authenticated
  using (true);
