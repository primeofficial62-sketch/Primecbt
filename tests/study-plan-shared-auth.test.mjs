import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const page = await readFile(new URL("../my-study-plan.html", import.meta.url), "utf8");
test("My Study Plan uses shared PRIME Auth and waits for INITIAL_SESSION", () => {
  assert.match(page, /prime-auth\.js\?v=20261227-shared-auth/);
  assert.match(page, /window\.PrimeAuth\.client/);
  assert.match(page, /window\.PrimeAuth\.waitForInitialSession\(\)/);
  assert.doesNotMatch(page, /window\.supabase\.createClient/);
  assert.doesNotMatch(page, /supabaseClient\.auth\.getSession\(\)/);
});
test("My Study Plan keeps owner-scoped task access and realtime updates", () => {
  assert.match(page, /\.eq\('user_id', user\.id\)/);
  assert.match(page, /table: 'study_tasks', filter: 'user_id=eq\.'/);
  assert.match(page, /\.insert\(/);
  assert.match(page, /\.update\(/);
  assert.match(page, /\.delete\(/);
});
