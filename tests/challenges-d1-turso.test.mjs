import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Quiz Challenge student API uses D1 for operations and Turso for question content", async () => {
  const source = await readFile(new URL("../src/handlers/challenges.mjs", import.meta.url), "utf8");
  assert.match(source, /adminD1Module\.adminD1/);
  assert.match(source, /adminD1\(url\.pathname \+ url\.search, init, workerEnv\.DB\)/);
  assert.match(source, /@libsql\/client\/web/);
  assert.match(source, /FROM questions q/);
  assert.match(source, /student_profiles/);
  assert.match(source, /SUPABASE_AUTH_URL \|\| "https:\/\/ndwoatgzmrsvedvgbrpe\.supabase\.co"/);
  assert.doesNotMatch(source, /ibuqvaqlkpcqqreybiec|SUPABASE_SERVICE_ROLE_KEY|\/rest\/v1\/profiles|\/rest\/v1\/rpc\/finalize_quiz_challenge_attempts/);
  assert.doesNotMatch(source, /imodumicheal519@gmail\.com/);
});
