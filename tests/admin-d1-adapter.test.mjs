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
  for (const table of ['admin_config','admin_settings','admin_subadmins','admin_subadmin_invites','admin_subadmin_activity','app_flags','premium_unlimited_users','premium_subscription_audit','course_syllabus_topics','department_courses','learning_topics','learning_lessons','learning_question_drafts','learning_progress','learning_bookmarks']) {
    assert.ok(adapter.includes(table === 'learning_lesson_progress' ? "learning_progress: ['user_id','lesson_id']" : table));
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


test('Content Studio resources have separate D1 tables and preserve departmental-to-bank mapping', async () => {
  const migration = await readFile(new URL('../migrations/0006_content_studio_catalogue.sql', import.meta.url), 'utf8');
  const syllabusMigration = await readFile(new URL('../migrations/0007_course_syllabus_topics.sql', import.meta.url), 'utf8');
  assert.match(syllabusMigration, /CREATE TABLE IF NOT EXISTS course_syllabus_topics/);
  assert.match(syllabusMigration, /course_id TEXT NOT NULL REFERENCES courses\(id\)/);
  assert.match(syllabusMigration, /course_syllabus_topics_course_status_idx/);
  for (const table of ['department_courses','learning_topics','learning_lessons','learning_question_drafts','learning_lesson_progress','learning_bookmarks']) {
    assert.match(migration, new RegExp('CREATE TABLE IF NOT EXISTS ' + table));
    assert.ok(adapter.includes(table));
  }
  assert.match(migration, /course_id TEXT REFERENCES courses\(id\) ON DELETE SET NULL/);
  assert.match(migration, /department_course_id TEXT NOT NULL REFERENCES department_courses\(id\) ON DELETE CASCADE/);
  assert.match(migration, /topic_id TEXT NOT NULL REFERENCES learning_topics\(id\) ON DELETE CASCADE/);
  assert.match(migration, /lesson_id TEXT NOT NULL REFERENCES learning_lessons\(id\) ON DELETE CASCADE/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS learning_lesson_progress/);
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS learning_progress/);
  assert.match(adapter, /table === 'learning_progress' \? 'learning_lesson_progress'/);
  assert.match(adapter, /learning_question_drafts: \['options'\]/);
});

test('Content Studio library reads D1 departmental catalogue and canonical bank courses', () => {
  const start = api.indexOf('async lesson_library(');
  const next = api.indexOf(String.fromCharCode(10) + '  async scan_learning_topic_duplicates(', start);
  assert.notEqual(start, -1);
  const body = api.slice(start, next);
  assert.match(body, /configCtx\.getStore\(\).*DB/);
  assert.match(body, /FROM department_courses/);
  assert.match(body, /FROM courses/);
  assert.match(body, /course_code AS code/);
  assert.doesNotMatch(body, /sb\(['"]\/rest\/v1\//);
});
