import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("../supabase/migrations/20270102160000_public_table_dml_revoke.sql", import.meta.url), "utf8");

test("Supabase public application tables are read-only to authenticated clients during D1 cutover", () => {
  assert.match(sql, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER/);
  assert.match(sql, /FROM anon, authenticated/);
  assert.match(sql, /GRANT SELECT/);
  assert.match(sql, /ALTER DEFAULT PRIVILEGES IN SCHEMA public/);
  assert.doesNotMatch(sql, /DROP TABLE|DELETE FROM|TRUNCATE TABLE/i);
});

test('application profile and course flows do not reference the retired Supabase project or public tables', async () => {
  const paths = [
    '../settings.html',
    '../college-dept.js',
    '../course-collection-prompt.js',
    '../staff-profile.js',
    '../staff-register.html',
    '../api/lesson-image.js',
    '../api/explain.js',
    '../api/study-tools.js',
    '../explain-page.ts',
    '../prime-ai-access.js',
    '../campus-community.js',
    '../premium.html',
    '../premium-launch-ui.js',
    '../lessons.html',
    '../pro.js',
    '../PUSH-SETUP.md',
    '../docs/paystack-live-runbook.md'
  ];
  for (const path of paths) {
    const content = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.doesNotMatch(content, /ibuqvaqlkpcqqreybiec|N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV/);
  }
  const settings = await readFile(new URL('../settings.html', import.meta.url), 'utf8');
  assert.match(settings, /studentProfileRequest\('PATCH'/);
  assert.doesNotMatch(settings, /sb\.from\(['"]profiles['"]\)/);
  const coursePrompt = await readFile(new URL('../course-collection-prompt.js', import.meta.url), 'utf8');
  assert.match(coursePrompt, /\/api\/student-course-selections/);
  assert.doesNotMatch(coursePrompt, /\.from\(|\.rpc\(/);
  const collegeDept = await readFile(new URL('../college-dept.js', import.meta.url), 'utf8');
  assert.match(collegeDept, /\/api\/academic-directory/);
  assert.match(collegeDept, /\/api\/student-profile/);
});
