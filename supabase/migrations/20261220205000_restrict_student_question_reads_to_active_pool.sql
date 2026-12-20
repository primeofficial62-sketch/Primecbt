drop policy if exists "Public can read practice questions" on public.questions;
create policy "Public can read active practice questions"
on public.questions for select to anon,authenticated
using (is_active=true);
