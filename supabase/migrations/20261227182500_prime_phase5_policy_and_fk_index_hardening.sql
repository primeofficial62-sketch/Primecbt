-- Phase 5: remove overlapping SELECT policy evaluation while preserving write ownership.
drop policy if exists community_story_reactions_write on public.community_story_reactions;

create policy community_story_reactions_insert
on public.community_story_reactions
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.community_stories s
    where s.id = community_story_reactions.story_id
      and (s.expires_at is null or s.expires_at > now())
      and (
        s.audience_scope = 'global'
        or s.school_id = (
          select profiles.school_id from public.profiles
          where profiles.id = (select auth.uid())
        )
      )
  )
);

create policy community_story_reactions_update
on public.community_story_reactions
for update to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.community_stories s
    where s.id = community_story_reactions.story_id
      and (s.expires_at is null or s.expires_at > now())
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.community_stories s
    where s.id = community_story_reactions.story_id
      and (s.expires_at is null or s.expires_at > now())
      and (
        s.audience_scope = 'global'
        or s.school_id = (
          select profiles.school_id from public.profiles
          where profiles.id = (select auth.uid())
        )
      )
  )
);

create policy community_story_reactions_delete
on public.community_story_reactions
for delete to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.community_stories s
    where s.id = community_story_reactions.story_id
      and (s.expires_at is null or s.expires_at > now())
  )
);

-- Add the 13 missing FK-leading indexes reported by the database linter.
create index if not exists cbt_submission_receipts_result_id_idx on public.cbt_submission_receipts (result_id);
create index if not exists community_member_post_comments_user_id_idx on public.community_member_post_comments (user_id);
create index if not exists community_member_post_likes_user_id_idx on public.community_member_post_likes (user_id);
create index if not exists community_member_post_reports_reporter_id_idx on public.community_member_post_reports (reporter_id);
create index if not exists community_member_post_saves_user_id_idx on public.community_member_post_saves (user_id);
create index if not exists community_member_posts_author_id_idx on public.community_member_posts (author_id);
create index if not exists community_story_reactions_user_id_idx on public.community_story_reactions (user_id);
create index if not exists community_story_replies_story_id_idx on public.community_story_replies (story_id);
create index if not exists community_story_replies_user_id_idx on public.community_story_replies (user_id);
create index if not exists community_story_views_user_id_idx on public.community_story_views (user_id);
create index if not exists daily_checkin_reward_awards_user_id_idx on public.daily_checkin_reward_awards (user_id);
create index if not exists prime_student_year_awards_winner_user_id_idx on public.prime_student_year_awards (winner_user_id);
create index if not exists referrals_referral_code_idx on public.referrals (referral_code);
