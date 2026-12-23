-- Enforce the Premium Management switch for cross-device reading progress.
-- Local reader checkpoints remain on-device and are not affected by these policies.
drop policy if exists "Students can read own material progress" on public.material_reading_progress;
drop policy if exists "Students can insert own material progress" on public.material_reading_progress;
drop policy if exists "Students can update own material progress" on public.material_reading_progress;

create policy "Students can read own premium material progress"
on public.material_reading_progress
for select to authenticated
using (auth.uid() = user_id and public.prime_premium_feature_allowed('reading_progress_tracker'));

create policy "Students can insert own premium material progress"
on public.material_reading_progress
for insert to authenticated
with check (auth.uid() = user_id and public.prime_premium_feature_allowed('reading_progress_tracker'));

create policy "Students can update own premium material progress"
on public.material_reading_progress
for update to authenticated
using (auth.uid() = user_id and public.prime_premium_feature_allowed('reading_progress_tracker'))
with check (auth.uid() = user_id and public.prime_premium_feature_allowed('reading_progress_tracker'));
