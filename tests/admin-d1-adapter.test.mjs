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
