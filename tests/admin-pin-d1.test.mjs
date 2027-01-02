import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { adminPinD1 } = require('../api/admin-pin-d1.js');
const api = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
const helper = await readFile(new URL('../api/admin-pin-d1.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../migrations/0008_admin_pin_auth.sql', import.meta.url), 'utf8');

test('main admin PIN config is routed to D1 before any Supabase fetch', () => {
  assert.match(api, /require\(['"]\.\/admin-pin-d1['"]\)/);
  assert.match(api, /const pinD1Result = await adminPinD1\(path, opts, workerEnv\.DB\)/);
  assert.ok(api.indexOf('await adminPinD1(path, opts, workerEnv.DB)') < api.indexOf('fetch(supabaseUrl() + path'));
});

test('PIN status/login/logout bypass the retired Supabase API-key precondition', () => {
  assert.match(api, /const d1PinActions = \['status','setup','login','logout','turso_topic_mapping_catalog','turso_topic_mapping_assign','turso_academic_records','turso_academic_save','turso_academic_publish_set','turso_academic_r2_inventory','turso_academic_extract_draft_topics'\]/);
  assert.match(api, /Cloudflare D1 binding missing/);
  assert.match(api, /Admin session signing is not configured/);
  assert.match(api, /else if \(!adminSecret\(\) \|\| adminSecret\(\)\.length < 20\)/);
  assert.match(api, /D1 owns operational admin data/);
  assert.match(api, /Supabase access is restricted to Auth and Paystack payment records/);
  assert.ok(!api.includes('else if (!supabaseUrl() || !serviceKey())'));
});

test('D1 PIN adapter only permits the admin_config singleton and safe fields', async () => {
  assert.match(helper, /url\.pathname !== '\/rest\/v1\/admin_config'/);
  assert.match(helper, /id !== 'eq\.1'/);
  assert.match(helper, /Unsupported admin PIN update field/);
  assert.doesNotMatch(helper, /\$\{[^}]*\}/);
  const statements = [];
  const db = {
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        all: async () => ({ results: [{ id: 1, pin_length: 4, pin_version: 1 }] }),
        run: async () => ({ success: true })
      };
      statements.push(statement);
      return statement;
    }
  };
  const get = await adminPinD1('/rest/v1/admin_config?id=eq.1&select=id,pin_length', {}, db);
  assert.equal(get.data[0].pin_length, 4);
  assert.match(statements[0].sql, /^SELECT id,pin_length FROM admin_config WHERE id = 1/);
  await adminPinD1('/rest/v1/admin_config?id=eq.1', { method: 'PATCH', body: { failed_attempts: 0, locked_until: null } }, db);
  assert.equal(statements[1].sql, 'UPDATE admin_config SET failed_attempts = ?, locked_until = ? WHERE id = 1');
  assert.deepEqual(statements[1].values, [0, null]);
  assert.equal(statements[2].sql, 'SELECT * FROM admin_config WHERE id = 1 LIMIT 1');
});

test('D1 migration provisions only a salted hash and never overwrites an existing PIN', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS admin_config/);
  assert.match(migration, /INSERT OR IGNORE INTO admin_config/);
  assert.match(migration, /pin_hash TEXT/);
  assert.match(migration, /[a-f0-9]{32}:[a-f0-9]{64}/);
  assert.doesNotMatch(migration, /0110/);
});

test('challenge notifications use deterministic IDs in the existing D1 notifications table', () => {
  const source = require('fs').readFileSync(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adapter = require('fs').readFileSync(new URL('../api/admin-d1.js', import.meta.url), 'utf8');
  assert.match(source, /crypto\.createHash\('sha256'\)/);
  assert.match(source, /sb\('\/rest\/v1\/notifications'/);
  assert.doesNotMatch(source, /quiz_challenge_notification_deliveries/);
  assert.match(adapter, /ON CONFLICT\(id\) DO NOTHING/);
  assert.match(adapter, /inserted\.meta\.changes/);
});

test('D1 notification retries are idempotent and report only newly inserted rows', async () => {
  const { adminD1 } = require('../api/admin-d1.js');
  const writes = [];
  let nextChanges = 1;
  const db = {
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        run: async function () {
          writes.push({ sql: this.sql, values: this.values });
          const changes = nextChanges;
          nextChanges = 0;
          return { meta: { changes } };
        }
      };
    }
  };
  const body = [{ id: 'challenge-test-123', user_id: 'student-1', title: 'Challenge', body: 'Started', type: 'exam', action_url: '/practice' }];
  const first = await adminD1('/rest/v1/notifications', { method: 'POST', body }, db);
  const retry = await adminD1('/rest/v1/notifications', { method: 'POST', body }, db);
  assert.equal(first.data.length, 1);
  assert.equal(retry.data.length, 0);
  assert.equal(writes.length, 2);
  assert.match(writes[0].sql, /ON CONFLICT\(id\) DO NOTHING/);
});

test('legacy Admin app_settings requests map to canonical D1 setting_key and JSON value columns', async () => {
  const { adminD1 } = require('../api/admin-d1.js');
  const statements = [];
  const db = {
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        all: async () => ({ results: [{ setting_key: 'theme', setting_value_json: '"dark"' }] }),
        first: async () => ({ total: 1 }),
        run: async function () { statements.push({ sql: this.sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
      statements.push(statement);
      return statement;
    }
  };
  const read = await adminD1('/rest/v1/app_settings?id=eq.theme&select=id,value&order=id.asc', { method: 'GET' }, db);
  assert.equal(read.data[0].id, 'theme');
  assert.equal(read.data[0].value, 'dark');
  assert.match(statements[0].sql, /^SELECT setting_key,setting_value_json FROM app_settings WHERE setting_key = \?/);
  const saved = await adminD1('/rest/v1/app_settings?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: { id: 'theme', value: 'light' }
  }, db);
  assert.equal(saved.data[0].id, 'theme');
  assert.deepEqual(statements.find(x => x.sql.startsWith('INSERT INTO app_settings')).values, ['theme', '"light"']);
});

test('D1 adapter parses PostgREST OR, ilike wildcards and order clauses correctly', async () => {
  const { adminD1 } = require('../api/admin-d1.js');
  const statements = [];
  const db = {
    prepare(sql) {
      const item = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        all: async () => ({ results: [] }),
        first: async () => ({ total: 0 })
      };
      statements.push(item);
      return item;
    }
  };
  await adminD1('/rest/v1/notifications?or=(title.ilike.*exam*,body.eq.ready)&order=created_at.desc&limit=20', { method: 'GET' }, db);
  assert.match(statements[0].sql, /title LIKE \? OR body = \?/);
  assert.match(statements[0].sql, /ORDER BY created_at DESC/);
  assert.deepEqual(statements[0].values, ['%exam%', 'ready']);
});
