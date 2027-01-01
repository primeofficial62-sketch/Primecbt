import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Practice sessions are persisted in D1 with server-side snapshots and locking", async () => {
  const migration = await read("../migrations/0020_secure_practice_attempt_sessions.sql");
  const lockMigration = await read("../migrations/0021_practice_answer_lock_policy.sql");
  const navigationMigration = await read("../migrations/0022_practice_session_navigation.sql");
  const durableObject = await read("../src/durable-objects/prime-cbt.mjs");
  const handler = await read("../src/handlers/practice-questions.mjs");
  assert.match(migration, /practice_attempt_sessions/);
  assert.match(migration, /snapshot_json/);
  assert.match(migration, /answers_json/);
  assert.match(lockMigration, /lock_answers/);
  assert.match(navigationMigration, /current_position/);
  assert.match(durableObject, /final_submission !== true/);
  assert.match(durableObject, /time_expired/);
  assert.match(handler, /FROM question_sets qs WHERE qs\.course_id=\? AND qs\.status='published'/);
  assert.match(handler, /q\.status='published'/);
  assert.match(handler, /correct_index:correctIndex/);
  assert.match(handler, /UPDATE practice_attempt_sessions SET answers_json/);
  assert.match(handler, /async function saveAnswer/);
  assert.match(handler, /async function navigateAttempt/);
  assert.match(handler, /body.action==="save_answer"/);
  assert.match(handler, /SET current_position/);
  assert.match(handler, /ON CONFLICT\(auth_user_id,submission_key\) DO NOTHING/);
  assert.match(handler, /permanent_exam_attempt_answers/);
  assert.match(handler, /body\.lock_answers===true/);
  assert.match(handler, /durationSeconds/);
});

test("Practice never returns answer keys in the initial question payload", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  const publicBlock = handler.slice(handler.indexOf("function publicQuestion"), handler.indexOf("async function startAttempt"));
  assert.match(publicBlock, /options:q\.options\.map/);
  assert.doesNotMatch(publicBlock, /correct_index|correct_answer|explanation/);
  assert.match(handler, /return \{ok:true,correct_index:question\.correct_index/);
});

test("Practice and results routes use current Supabase Auth only and D1 application records", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  const results = await read("../src/handlers/practice-results.mjs");
  const worker = await read("../src/index.mjs");
  const cbt = await read("../cbt.html");
  const page = await read("../results.html");
  assert.match(handler, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  assert.match(handler, /env\.DB/);
  assert.match(results, /permanent_exam_attempts/);
  assert.match(results, /permanent_exam_attempt_answers/);
  assert.match(worker, /\/api\/practice-results/);
  assert.match(cbt, /\/api\/practice-questions/);
  assert.match(cbt, /action:'save_answer'/);
  assert.match(cbt, /action:'navigate'/);
  assert.match(page, /\/api\/practice-results/);
  assert.doesNotMatch(handler + results + cbt + page, /ibuqvaqlkpcqqreybiec/);
  assert.doesNotMatch(cbt, /db\.rpc\(/);
  assert.doesNotMatch(page, /db\.rpc\(/);
});
