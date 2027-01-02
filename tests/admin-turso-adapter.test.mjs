import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('admin academic REST resources route to server-side Turso before D1 fallback', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adapter = await readFile(new URL('../api/admin-turso.mjs', import.meta.url), 'utf8');
  const tursoRoute = admin.indexOf('handleAdminTurso(path, opts, workerEnv)');
  const d1Route = admin.indexOf('const d1Result = await adminD1(path, opts, workerEnv.DB)');
  assert.ok(tursoRoute >= 0 && d1Route > tursoRoute, 'Turso must be checked before the D1 admin adapter');
  assert.ok(adapter.includes("const { createClient } = await import('@libsql/client/web')"));
  assert.match(adapter, /TURSO_DATABASE_URL/);
  assert.match(adapter, /TURSO_AUTH_TOKEN/);
  assert.ok(adapter.includes('FROM questions'));
  assert.match(adapter, /course_offerings/);
});

test('Turso question admin adapter stores options separately and keeps answers keyed', async () => {
  const adapter = await readFile(new URL('../api/admin-turso.mjs', import.meta.url), 'utf8');
  assert.match(adapter, /question_options/);
  assert.match(adapter, /optionKey\(correctIndex\)/);
  assert.match(adapter, /correct_index/);
  assert.match(adapter, /metadata_json/);
  assert.match(adapter, /db\.batch\(statements,'write'\)/);
});

test('Turso admin course creation requires institution scope and prevents deleting referenced courses', async () => {
  const adapter = await readFile(new URL('../api/admin-turso.mjs', import.meta.url), 'utf8');
  assert.match(adapter, /Courses are institution-scoped in Turso/);
  assert.match(adapter, /course_offerings/);
  assert.match(adapter, /Archive it instead of deleting it/);
});
