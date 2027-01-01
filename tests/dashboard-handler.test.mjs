import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [dashboard, worker, home] = await Promise.all([
  readFile(new URL('../src/handlers/dashboard.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../home.html', import.meta.url), 'utf8')
]);

test('Home dashboard data is owned by D1 and verified through the current Supabase Auth project', () => {
  assert.match(dashboard, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  assert.doesNotMatch(dashboard, /ibuqvaqlkpcqqreybiec/);
  for (const table of ['student_profiles','student_course_selections','permanent_exam_attempts','notifications','subscriptions']) {
    assert.ok(dashboard.includes(table), 'dashboard must read ' + table + ' from D1');
  }
  assert.match(dashboard, /Authorization: "Bearer " \+ token/);
});

test('Worker exposes the authenticated D1 dashboard endpoint', () => {
  assert.match(worker, /import \{ handleDashboard \} from "\.\/handlers\/dashboard\.mjs"/);
  assert.match(worker, /incomingUrl\.pathname === "\/api\/dashboard"/);
});

test('Home uses shared Auth and Worker APIs instead of retired direct PostgREST tables', () => {
  assert.match(home, /\/prime-auth\.js/);
  assert.match(home, /\/api\/dashboard/);
  assert.match(home, /\/api\/student-profile/);
  assert.doesNotMatch(home, /ibuqvaqlkpcqqreybiec/);
  assert.doesNotMatch(home, /(?:supabaseClient|client)\.from\(/);
  assert.doesNotMatch(home, /(?:supabaseClient|client)\.rpc\(/);
});
