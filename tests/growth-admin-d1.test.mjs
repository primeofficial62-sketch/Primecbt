import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Growth referral admin reads canonical D1 referral, code, click, reward and profile tables', async () => {
  const source = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = source.indexOf('async referral_admin_get');
  const end = source.indexOf('async referral_admin_config_set', start);
  const block = source.slice(start, end);
  for (const table of ['referrals','referral_codes','referral_clicks','referral_rewards','student_profiles','admin_settings']) {
    assert.ok(block.includes('/rest/v1/' + table), 'missing D1 referral source ' + table);
  }
  assert.doesNotMatch(block, /\/rest\/v1\/profiles|\/rest\/v1\/referral_clicks\?select=\*.*user_id/);
});

test('Growth check-in admin dashboard reads D1 check-ins and awards without Supabase RPCs', async () => {
  const source = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = source.indexOf('async checkin_admin_get');
  const end = source.indexOf('async checkin_admin_config_set', start);
  const block = source.slice(start, end);
  assert.ok(block.includes('FROM daily_checkins'), 'missing direct D1 check-in aggregate');
  for (const table of ['daily_checkin_reward_awards','admin_settings','student_profiles']) {
    assert.ok(block.includes('/rest/v1/' + table), 'missing D1 check-in source ' + table);
  }
  assert.doesNotMatch(block, /rpc\/prime_get_checkin_admin_dashboard|\/rest\/v1\/profiles/);
});

test('Growth admin config, reward and audit writes use D1-backed tables', async () => {
  const source = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(source, /referral_admin_config_set[\s\S]*?\/rest\/v1\/growth_admin_audit/);
  assert.match(source, /referral_admin_reward_update[\s\S]*?\/rest\/v1\/referral_rewards/);
  assert.match(source, /checkin_admin_award[\s\S]*?\/rest\/v1\/daily_checkin_reward_awards/);
  assert.match(source, /checkin_admin_award_delivered[\s\S]*?\/rest\/v1\/growth_admin_audit/);
});
