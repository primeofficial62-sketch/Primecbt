import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const api = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
const adapter = await readFile(new URL('../api/admin-d1.js', import.meta.url), 'utf8');
const contentStudioMigration = await readFile(new URL('../migrations/0011_content_studio_catalogue.sql', import.meta.url), 'utf8');
const syllabusMigration = await readFile(new URL('../migrations/0012_course_syllabus_topics.sql', import.meta.url), 'utf8');
const extraMigration = await readFile(new URL('../migrations/0013_student_course_and_storage_audit.sql', import.meta.url), 'utf8');

test('Admin API keeps PIN auth on its dedicated adapter and routes allowlisted resources through D1', () => {
  assert.match(api, /require\(['"]\.\/admin-pin-d1['"]\)/);
  assert.match(api, /require\(['"]\.\/admin-d1['"]\)/);
  assert.match(api, /await adminPinD1\(path, opts, workerEnv\.DB\)/);
  assert.match(api, /await adminD1\(path, opts, workerEnv\.DB\)/);
  assert.ok(api.indexOf('await adminD1(path, opts, workerEnv.DB)') < api.indexOf('fetch(supabaseUrl() + path'));
});

test('D1 adapter allowlists Content Studio, course, PDF topic and storage resources', () => {
  for (const table of ['admin_settings','admin_subadmins','admin_subadmin_invites','admin_subadmin_activity','app_flags','premium_unlimited_users','premium_subscription_audit','department_courses','learning_topics','learning_lessons','learning_question_drafts','learning_progress','learning_bookmarks','course_syllabus_topics','student_department_courses','material_topics','admin_storage_usage_history']) {
    assert.ok(adapter.includes(table), 'adapter missing '+table);
  }
  assert.match(adapter, /Unsupported D1 filter column/);
  assert.match(adapter, /Unsupported D1 write column/);
  assert.match(adapter, /D1 updates require an explicit filter/);
  assert.match(adapter, /D1 deletes require an explicit filter/);
  assert.match(adapter, /table === 'learning_progress' \? 'learning_lesson_progress'/);
});

test('Content Studio course and lesson library reads are D1-backed', () => {
  for (const action of ['lesson_library','bulk_topic_course_topics','question_counts','bulk_topic_preview','bulk_topic_import','bulk_topic_import_selected','import_questions']) {
    const start = api.indexOf('async '+action+'(');
    assert.notEqual(start,-1,'missing '+action);
    const next = api.indexOf('\n  async ',start+8);
    const body = api.slice(start,next<0?api.length:next);
    assert.match(body,/configCtx\.getStore\(\)/);
    assert.doesNotMatch(body,/sb\(['"]\/rest\/v1\//);
  }
  assert.match(api,/FROM department_courses/);
  assert.match(adapter,/learning_topics/);
  assert.match(api,/FROM course_syllabus_topics/);
  assert.match(api,/INSERT INTO course_syllabus_topics/);
  assert.match(api,/INSERT INTO learning_topics/);
  assert.match(api,/INSERT INTO question_bank/);
});

test('D1 migrations preserve separate departmental, native lesson, syllabus and PDF topic models', () => {
  for (const table of ['department_courses','learning_topics','learning_lessons','learning_question_drafts','learning_lesson_progress','learning_bookmarks']) assert.match(contentStudioMigration,new RegExp('CREATE TABLE IF NOT EXISTS '+table));
  assert.match(syllabusMigration,/CREATE TABLE IF NOT EXISTS course_syllabus_topics/);
  assert.match(extraMigration,/CREATE TABLE IF NOT EXISTS student_department_courses/);
  assert.match(extraMigration,/CREATE TABLE IF NOT EXISTS material_topics/);
  assert.match(extraMigration,/CREATE TABLE IF NOT EXISTS admin_storage_usage_history/);
});


test('admin notification fan-out writes to the canonical D1 notifications table', async () => {
  const { adminD1 } = require('../api/admin-d1.js');
  const statements = [];
  const db = {
    prepare(sql) {
      return {
        values: [],
        bind(...values) { this.values = values; return this; },
        run: async function () { statements.push({ sql, values: this.values }); return { success: true, meta: { changes: 1 } }; }
      };
    }
  };
  const result = await adminD1('/rest/v1/notifications', {
    method: 'POST',
    body: [
      { user_id: 'auth-user-1', title: 'Exam update', body: 'Your challenge is ready.', type: 'exam', action_url: '/practice', send_email: true },
      { recipient_auth_user_id: 'auth-user-2', title: 'Study reminder', message: 'Continue your revision.', notification_type: 'study', is_read: true }
    ]
  }, db);
  assert.equal(result.res.status, 201);
  assert.equal(result.data.length, 2);
  assert.equal(result.data[0].user_id, 'auth-user-1');
  assert.equal(result.data[0].send_email, false);
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /INSERT INTO notifications \(id, recipient_auth_user_id, notification_type, title, body, read_at, metadata_json\)/);
  const metadata = JSON.parse(statements[0].values[6]);
  assert.equal(metadata.action_url, '/practice');
  assert.equal(metadata.send_email, false);
  assert.equal(statements[1].values[2], 'study');
  assert.equal(statements[1].values[4], 'Continue your revision.');
  assert.ok(statements[1].values[5]);
});

test('admin notification D1 adapter supports reads and rejects unsupported methods and malformed recipients', async () => {
  const { adminD1 } = require('../api/admin-d1.js');
  const db = {
    prepare() {
      return {
        bind() { return this; },
        all: async () => ({ results: [] }),
        first: async () => ({ total: 0 }),
        run: async () => ({ success: true })
      };
    }
  };
  const read = await adminD1('/rest/v1/notifications?select=*', { method: 'GET' }, db);
  assert.equal(read.res.status, 200);
  assert.deepEqual(read.data, []);
  await assert.rejects(() => adminD1('/rest/v1/notifications', { method: 'PUT' }, db), /Unsupported D1 Admin API method/);
  await assert.rejects(() => adminD1('/rest/v1/notifications', { method: 'POST', body: [{ title: 'Missing recipient' }] }, db), /invalid/);
});
