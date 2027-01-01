import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Worker exposes owner-scoped weak, topic and published past-question IDs only", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  assert.match(handler, /requestedMode==="weak"/);
  assert.match(handler, /permanent_exam_attempt_answers/);
  assert.match(handler, /e\.auth_user_id=\?1 AND e\.course_id=\?2/);
  assert.match(handler, /a\.is_correct=0/);
  assert.match(handler, /requestedMode==="topic"/);
  assert.match(handler, /q\.topic_id=t\.id OR qs\.topic_id=t\.id/);
  assert.match(handler, /requestedMode==="past"/);
  assert.match(handler, /set_type='past_questions' AND status='published'/);
  assert.match(handler, /question_ids:questionIds/);
  assert.match(handler, /Weak Topics requires an active Pro or Elite plan/);
});

test("Worker enforces Basic 10-question cap for exact-ID modes and bounds paid sessions", async () => {
  const handler = await read("../src/handlers/practice-questions.mjs");
  assert.match(handler, /const sessionLimit=access\.tier==="basic"&&!access\.unlimited\?10:500/);
  assert.match(handler, /requestedIds\.length>sessionLimit/);
  assert.match(handler, /Basic sessions are limited to 10 questions/);
});

test("Practice setup uses the Worker for entitlements and all question-selection modes", async () => {
  const setup = await read("../practice-setup.html");
  assert.match(setup, /api\/practice-questions\?course_id=/);
  assert.match(setup, /loadExactModeQuestions/);
  assert.match(setup, /mode === 'topic'/);
  assert.match(setup, /mode === 'weak'/);
  assert.match(setup, /refreshPast/);
  assert.match(setup, /startPastPaper/);
  assert.doesNotMatch(setup, /db\.rpc\(/);
  assert.doesNotMatch(setup, /This practice mode is being connected/);
  assert.doesNotMatch(setup, /Weak Topics is not available/);
});
