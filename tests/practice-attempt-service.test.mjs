import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Practice sessions use Durable Objects for live state and D1 for permanent results", async () => {
  const migration = await read("../migrations/0019_exam_attempts_and_permanent_results.sql");
  const durableObject = await read("../src/durable-objects/prime-cbt.mjs");
  const handler = await read("../src/handlers/practice-questions.mjs");
  assert.match(migration, /permanent_exam_attempts/);
  assert.match(migration, /permanent_exam_attempt_answers/);
  assert.match(migration, /UNIQUE\(auth_user_id, submission_key\)/);
  assert.match(durableObject, /CREATE TABLE IF NOT EXISTS exam_session/);
  assert.match(durableObject, /ends_at TEXT NOT NULL/);
  assert.match(durableObject, /current_position INTEGER NOT NULL/);
  assert.match(durableObject, /answers_json TEXT NOT NULL/);
  assert.match(durableObject, /status='submitting'/);
  assert.match(durableObject, /result_persisted !== true/);
  assert.match(durableObject, /session.status === "submitting"/);
  assert.match(durableObject, /status IN \('active','submitting'\)/);
  assert.match(handler, /FROM question_sets qs WHERE qs\.course_id=\? AND qs\.status='published'/);
  assert.match(handler, /sp\.programme_id,sp\.department_id,sp\.academic_level_id/);
  assert.match(handler, /co\.programme_id=\?/);
  assert.match(handler, /al\.level_code=\?/);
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
  assert.match(handler, /\/session\/lock-submission/);
  assert.match(handler, /\/session\/finalise/);
});

test("Practice never returns answer keys in the initial question payload", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  const publicBlock = handler.slice(handler.indexOf("function publicQuestion"), handler.indexOf("async function startAttempt"));
  assert.match(publicBlock, /options:q\.options\.map/);
  assert.doesNotMatch(publicBlock, /correct_index|correct_answer|explanation/);
  assert.match(handler, /return \{ok:true,correct_index:question\.correct_index/);
});

test("Practice and results routes use current Auth and D1 application records", async () => {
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


test("Submission locks the live session and reads authoritative Durable Object answers before scoring", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  const submit = handler.slice(handler.indexOf("async function submitAttempt"), handler.indexOf("export async function handlePracticeQuestions"));
  const lock = submit.indexOf('"/session/lock-submission"');
  const liveRead = submit.indexOf('"/session/get"');
  const liveMapping = submit.indexOf("answersFromLive(snapshot, live?.session?.answers");
  const permanentWrite = submit.indexOf("INSERT INTO permanent_exam_attempts");
  // The first finalise call is the idempotent retry path for a result that is already persisted.
  // Assert the finalise call in the first-time submission path, after its permanent D1 write.
  const finalise = submit.lastIndexOf('"/session/finalise"');
  assert.ok(lock >= 0 && liveRead > lock, "live session must be locked before its final snapshot is read");
  assert.ok(liveMapping > liveRead, "the final answer map must come from the locked Durable Object snapshot");
  assert.ok(permanentWrite > liveMapping, "permanent scoring must happen after live answer reconciliation");
  assert.ok(finalise > permanentWrite, "Durable Object finalisation must happen after the permanent D1 write");
  assert.match(submit, /submissionKey=id/);
  assert.match(submit, /answersFromLive\(snapshot, live\?\.session\?\.answers/);
});


test("Durable Object recovery preserves the original examination deadline", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  const durableObject = await read("../src/durable-objects/prime-cbt.mjs");
  const recovery = handler.slice(handler.indexOf("async function ensureDurableSession"), handler.indexOf("function answersFromLive"));
  assert.match(recovery, /Date\.parse\(row\.started_at\)/);
  assert.match(recovery, /Date\.parse\(row\.expires_at\)/);
  assert.match(recovery, /started_at: new Date\(startedAt\)\.toISOString\(\)/);
  assert.match(recovery, /ends_at: new Date\(endsAt\)\.toISOString\(\)/);
  assert.doesNotMatch(recovery, /Math\.max\(60/);
  assert.match(durableObject, /body\.started_at/);
  assert.match(durableObject, /body\.ends_at/);
  assert.match(durableObject, /Original examination timestamps are invalid/);
});
