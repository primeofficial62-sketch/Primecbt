import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Year in Review loads the Supabase SDK before the shared PrimeAuth bootstrap', () => {
  const html = read('year-in-review.html');
  const sdk = html.indexOf('supabase-js@2');
  const auth = html.indexOf('/prime-auth.js');
  assert.ok(sdk >= 0 && auth > sdk, 'Supabase SDK must be available before PrimeAuth initializes');
});

test('CBT loads the quota helper before it calculates the session quota mode', () => {
  const html = read('cbt.html');
  const quota = html.indexOf('/quota.js');
  const qMode = html.indexOf('const qMode =');
  assert.ok(quota >= 0 && qMode > quota, 'quota.js must load before qMode is computed');
});

test('CBT submission catches network errors and keeps a retry path with answers intact', () => {
  const html = read('cbt.html');
  assert.match(html, /try\s*\{\s*const result = await rpcWithRetry\('submit_practice_session_once'/);
  assert.match(html, /catch \(requestError\)/);
  assert.match(html, /S\.retry = \{ auto:!!auto \}/);
  assert.match(html, /Your answers are still here/);
});

test('Sound engine is globally loaded and obeys the saved sound preference', () => {
  const nav = read('nav.js');
  const sound = read('prime-sound.js');
  const settings = read('settings.html');
  assert.match(nav, /prime-sound\.js/);
  assert.match(sound, /prime_sound_effects_v1/);
  assert.match(sound, /window\.PrimeSound/);
  assert.match(settings, /PrimeSound\.setEnabled/);
});

test('Daily goal reminders are opt-out, due-task based, Lagos-time scheduled and idempotent', () => {
  const sql = read('supabase/migrations/20261228130000_prime_daily_goal_reminders.sql');
  assert.match(sql, /daily_goal_reminder/);
  assert.match(sql, /due_date = today_lagos/);
  assert.match(sql, /is_done = false/);
  assert.match(sql, /Africa\/Lagos/);
  assert.match(sql, /on conflict \(user_id, reminder_date\) do nothing/);
  assert.match(sql, /cron\.schedule/);
  assert.match(sql, /19:00/);
});
