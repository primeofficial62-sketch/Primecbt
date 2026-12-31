import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const handler = await readFile(new URL('../src/handlers/referrals.mjs', import.meta.url), 'utf8');
const migration = await readFile(new URL('../migrations/0002_referral_tracking_and_rewards.sql', import.meta.url), 'utf8');
const page = await readFile(new URL('../refer-a-friend.html', import.meta.url), 'utf8');
const attribution = await readFile(new URL('../referral-attribution.js', import.meta.url), 'utf8');

test('referral operational records use D1 and do not call legacy Supabase REST/RPC tables', () => {
  assert.match(handler, /env\.DB/);
  assert.match(handler, /db\.prepare/);
  assert.doesNotMatch(handler, /\/rest\/v1\//);
  assert.doesNotMatch(handler, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(handler, /\/auth\/v1\/user/);
});

test('D1 referral persistence supports codes, clicks, one-time attribution and rewards', () => {
  for (const table of ['referral_codes','referral_clicks','referrals','referral_rewards','student_profiles']) {
    assert.match(handler, new RegExp('FROM ' + table + '|INTO ' + table));
  }
  assert.match(migration, /UNIQUE\(referral_code_id,visitor_hash\)/);
  assert.match(migration, /referral_id TEXT NOT NULL UNIQUE REFERENCES referrals/);
  assert.match(migration, /CHECK\(reward_points>=0\)/);
  assert.match(handler, /already_attributed/);
  assert.match(handler, /invalid_or_self_referral/);
});

test('referral dashboard retains the frontend metrics and referral-list response shape', () => {
  for (const key of ['clicks','registrations','verified','conversions','pending_rewards','rewards_delivered','reward_points']) {
    assert.ok(handler.includes('AS ' + key), 'missing metric ' + key);
  }
  for (const field of ['name','status','reward_status','reward_type','reward_value']) assert.ok(handler.includes(field));
  assert.match(handler, /referral_url:/);
  assert.match(page, /data\.referral_url/);
  assert.match(page, /s\.referrals/);
});

test('browser attribution request contract remains compatible with the D1 handler', () => {
  assert.match(attribution, /action:'click'/);
  assert.match(attribution, /action:'attribute'/);
  assert.match(handler, /action === "click"/);
  assert.match(handler, /action === "attribute"/);
});
