import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const api = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
const adapter = await readFile(new URL('../api/admin-d1.js', import.meta.url), 'utf8');

test('Admin API dispatches typed control-plane resources to D1 before legacy data access', () => {
  assert.match(api, /require\(['"]\.\/admin-d1['"]\)/);
  assert.match(api, /adminD1\(path, opts, workerEnv\.DB\)/);
  assert.ok(api.indexOf('await adminD1(path, opts, workerEnv.DB)') < api.indexOf('fetch(supabaseUrl() + path'));
});

test('D1 adapter only exposes explicitly declared control-plane tables and columns', () => {
  for (const table of ['admin_config','admin_settings','admin_subadmins','admin_subadmin_invites','admin_subadmin_activity','app_flags','premium_unlimited_users','premium_subscription_audit']) {
    assert.ok(adapter.includes(table));
  }
  assert.match(adapter, /Unsupported D1 filter column/);
  assert.match(adapter, /Unsupported D1 write column/);
  assert.match(adapter, /D1 updates require an explicit filter/);
  assert.match(adapter, /D1 deletes require an explicit filter/);
  assert.doesNotMatch(adapter, /\$\{[^}]*\}/);
});

test('Admin notification broadcasts, history and deletion use the canonical D1 notifications table', () => {
  for (const action of ['notify','notif_history','del_notifs']) {
    const start = api.indexOf('async ' + action + '(');
    assert.notEqual(start, -1, 'missing action ' + action);
    const next = api.indexOf('\n  async ', start + 8);
    const body = api.slice(start, next < 0 ? api.length : next);
    assert.match(body, /configCtx\.getStore\(\).*DB/);
    assert.match(body, /notifications/);
    assert.doesNotMatch(body, /sb\(['"]\/rest\/v1\//);
  }
});

test('Admin syllabus topic reads and question counts use canonical D1 academic tables', () => {
  for (const action of ['bulk_topic_course_topics','question_counts','notify','notif_history','del_notifs']) {
    const start = api.indexOf('async ' + action + '(');
    assert.notEqual(start, -1, 'missing action ' + action);
    const next = api.indexOf('\n  async ', start + 8);
    const body = api.slice(start, next < 0 ? api.length : next);
    assert.match(body, /configCtx\.getStore\(\).*DB/);
    assert.doesNotMatch(body, /sb\(['"]\/rest\/v1\//);
  }
  assert.match(api, /FROM course_topics WHERE course_id = \?/);
  assert.match(api, /FROM question_bank GROUP BY course_id/);
});


test('Bulk topic preview resolves courses and duplicate topics from D1 without legacy REST reads', () => {
  const start = api.indexOf('async bulk_topic_preview(');
  const next = api.indexOf(String.fromCharCode(10) + '  async bulk_topic_import(', start);
  assert.notEqual(start, -1, 'missing bulk_topic_preview action');
  const body = api.slice(start, next < 0 ? api.length : next);
  assert.ok(body.includes('configCtx.getStore()||{}).DB'));
  assert.ok(body.includes('FROM courses'));
  assert.ok(body.includes('FROM course_topics WHERE course_id = ?'));
  assert.equal(body.includes("sb('/rest/v1/"), false);
  assert.equal(body.includes('sb("/rest/v1/'), false);
});


test('Admin question imports validate the D1 course and write canonical question_bank rows', () => {
  const start = api.indexOf('async import_questions(');
  const next = api.indexOf(String.fromCharCode(10) + '  async pc_task_history(', start);
  assert.notEqual(start, -1, 'missing import_questions action');
  const body = api.slice(start, next < 0 ? api.length : next);
  assert.ok(body.includes('configCtx.getStore() || {}).DB'));
  assert.ok(body.includes('SELECT id FROM courses WHERE id = ?'));
  assert.ok(body.includes('INSERT INTO question_bank'));
  assert.ok(body.includes('options_json'));
  assert.ok(body.includes('answer_key'));
  assert.ok(body.includes('db.batch(batch)'));
  assert.equal(body.includes("sb('/rest/v1/"), false);
  assert.equal(body.includes('sb("/rest/v1/'), false);
});
