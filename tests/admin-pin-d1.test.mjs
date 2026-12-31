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
  assert.match(api, /const d1PinActions = \['status','setup','login','logout'\]/);
  assert.match(api, /Cloudflare D1 binding missing/);
  assert.match(api, /Admin session signing is not configured/);
  assert.match(api, /else if \(!supabaseUrl\(\) \|\| !serviceKey\(\)/);
});

test('D1 PIN adapter only permits the admin_config singleton and safe fields', async () => {
  assert.match(helper, /url\.pathname !== '\/rest\/v1\/admin_config'/);
  assert.match(helper, /id !== 'eq\.1'/);
  assert.match(helper, /Unsupported admin PIN update field/);
  assert.doesNotMatch(helper, /\$\{[^}]*\}/);
  const statements = [];
  const db = {
    prepare(sql) {
      const statement = { sql, values: [] };
      statements.push(statement);
      return {
        bind(...values) {
          statement.values = values;
          return {
            all: async () => ({ results: [{ id: 1, pin_length: 4, pin_version: 1 }] }),
            run: async () => ({ success: true })
          };
        }
      };
    }
  };
  const get = await adminPinD1('/rest/v1/admin_config?id=eq.1&select=id,pin_length', {}, db);
  assert.equal(get.data[0].pin_length, 4);
  assert.match(statements[0].sql, /^SELECT id,pin_length FROM admin_config WHERE id = 1/);
  await adminPinD1('/rest/v1/admin_config?id=eq.1', { method: 'PATCH', body: { failed_attempts: 0, locked_until: null } }, db);
  assert.match(lastSql, /^SELECT \* FROM admin_config WHERE id = 1/);
  assert.deepEqual(lastValues, []);
});

test('D1 migration provisions only a salted hash and never overwrites an existing PIN', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS admin_config/);
  assert.match(migration, /INSERT OR IGNORE INTO admin_config/);
  assert.match(migration, /pin_hash TEXT/);
  assert.match(migration, /[a-f0-9]{32}:[a-f0-9]{64}/);
  assert.doesNotMatch(migration, /0110/);
});
