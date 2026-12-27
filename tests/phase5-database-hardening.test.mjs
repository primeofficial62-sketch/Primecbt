import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Phase 5 database hardening splits story reaction read/write policies and indexes missing foreign keys', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261227182500_prime_phase5_policy_and_fk_index_hardening.sql', import.meta.url), 'utf8');
  assert.match(migration, /drop policy if exists community_story_reactions_write/i);
  assert.match(migration, /create policy community_story_reactions_insert[\s\S]*?for insert to authenticated/i);
  assert.match(migration, /create policy community_story_reactions_update[\s\S]*?for update to authenticated/i);
  assert.match(migration, /create policy community_story_reactions_delete[\s\S]*?for delete to authenticated/i);
  assert.match(migration, /audience_scope = 'global'/i);
  assert.match(migration, /user_id = \(select auth\.uid\(\)\)/i);
  for (const index of [
    'cbt_submission_receipts_result_id_idx',
    'community_member_post_comments_user_id_idx',
    'community_member_post_likes_user_id_idx',
    'community_member_post_reports_reporter_id_idx',
    'community_member_post_saves_user_id_idx',
    'community_member_posts_author_id_idx',
    'community_story_reactions_user_id_idx',
    'community_story_replies_story_id_idx',
    'community_story_replies_user_id_idx',
    'community_story_views_user_id_idx',
    'daily_checkin_reward_awards_user_id_idx',
    'prime_student_year_awards_winner_user_id_idx',
    'referrals_referral_code_idx'
  ]) assert.match(migration, new RegExp('create index if not exists ' + index, 'i'));
});
