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
  assert.match(handler, /Learning access must not depend on optional academic-profile completion/);
  assert.doesNotMatch(handler, /Complete an active student profile before starting Practice/);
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


test("Durable Object submission lock is idempotent for one key and rejects competing keys", async () => {
  const durableObject = await read("../src/durable-objects/prime-cbt.mjs");
  const lock = durableObject.slice(durableObject.indexOf("async lockSubmission"), durableObject.indexOf("async finalise"));
  assert.match(lock, /session\.status === "submitted"/);
  assert.match(lock, /session\.status === "submitting"/);
  assert.match(lock, /session\.submission_key !== key/);
  assert.match(lock, /throw new Error\("Session is locked\."/);
  assert.match(lock, /status='submitting',submission_key=\?/);
  assert.match(lock, /WHERE attempt_id=\? AND owner_id=\? AND status='active'/);
});

test("Expired and locked sessions reject student writes but preserve final submission", async () => {
  const durableObject = await read("../src/durable-objects/prime-cbt.mjs");
  const answer = durableObject.slice(durableObject.indexOf("async answer"), durableObject.indexOf("async navigate"));
  const navigate = durableObject.slice(durableObject.indexOf("async navigate"), durableObject.indexOf("async lockSubmission"));
  assert.match(answer, /session\.status !== "active" && !finalSync/);
  assert.match(answer, /Date\.now\(\) >= Date\.parse\(session\.ends_at\)/);
  assert.match(answer, /body\.final_submission !== true/);
  assert.match(navigate, /session\.status !== "active"/);
  assert.match(navigate, /Date\.now\(\) >= Date\.parse\(session\.ends_at\)/);
});

test("Permanent D1 result and answer writes are committed as one batch before Durable Object finalisation", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  const submit = handler.slice(handler.indexOf("async function submitAttempt"), handler.indexOf("export async function handlePracticeQuestions"));
  assert.match(submit, /await db\.batch\(statements\)/);
  assert.match(submit, /SELECT result_id,status FROM practice_attempt_sessions/);
  assert.ok(submit.indexOf("await db.batch(statements)") < submit.lastIndexOf('"/session/finalise"'));
  assert.match(submit, /ON CONFLICT\(auth_user_id,submission_key\) DO NOTHING/);
});


test("New examination sessions share the exact D1 start and expiry timestamps with the Durable Object", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  const index = await read("../src/index.mjs");
  assert.match(handler, /started_at:startedAt, ends_at:expiresAt/);
  assert.match(handler, /INSERT INTO practice_attempt_sessions[\s\S]*startedAt,expiresAt/);
  assert.match(index, /incomingUrl\.pathname === "\/api\/practice-questions"\) return handlePracticeQuestions/);
  assert.match(index, /incomingUrl\.pathname === "\/api\/practice-results"\) return handlePracticeResults/);
});

test("Durable Object is exported and bound as the SQLite-backed PRIME_CBT service", async () => {
  const index = await read("../src/index.mjs");
  const config = await read("../wrangler.jsonc");
  const durableObject = await read("../src/durable-objects/prime-cbt.mjs");
  assert.match(index, /export \{ PrimeCBT \} from "\.\/durable-objects\/prime-cbt\.mjs"/);
  assert.match(config, /"name": "PRIME_CBT"[\s\S]*"class_name": "PrimeCBT"/);
  assert.match(config, /"new_sqlite_classes": \[[\s\S]*"PrimeCBT"/);
  assert.match(durableObject, /this\.ctx\.storage\.sql\.exec/);
});
