import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("PRIME adaptive learning API is routed through the Cloudflare Worker", async () => {
  const worker = await read("src/index.mjs");
  const handler = await read("src/handlers/learning-intelligence.mjs");
  assert.match(worker, /handleLearningIntelligence/);
  assert.match(worker, /\/api\/learning-intelligence/);
  assert.match(handler, /auth\/v1\/user/);
  assert.match(handler, /groqText/);
  assert.match(handler, /record_turn/);
  assert.match(handler, /record_practice/);
});

test("adaptive learning data is private and owner-scoped", async () => {
  const sql = await read("supabase/migrations/20261216110000_prime_ai_learning_intelligence.sql");
  for (const table of ["ai_learning_profiles", "ai_learning_events", "ai_revision_cards", "ai_study_plans"]) {
    assert.match(sql, new RegExp("create table if not exists public\\." + table));
    assert.match(sql, new RegExp("alter table public\\." + table + " enable row level security"));
    assert.match(sql, new RegExp("auth\\.uid\\(\\)"));
  }
});

test("AI Tutor sends explicit teaching mode and asynchronously records learning evidence", async () => {
  const chat = await read("ai-assistant-chat.js");
  const page = await read("ai-tutor.html");
  assert.match(chat, /tutor_mode:/);
  assert.match(chat, /action: 'record_turn'/);
  assert.match(chat, /learning-intelligence/);
  for (const mode of ["adaptive", "socratic", "lecturer", "examiner", "reviewer", "coach", "researcher", "debate", "programmer"]) {
    assert.match(page, new RegExp('value="' + mode + '"'));
  }
});

test("AI learning dashboard records practice and supports spaced revision and personal plans", async () => {
  const page = await read("ai-learning-tools.html");
  const handler = await read("src/handlers/learning-intelligence.mjs");
  assert.match(page, /record_practice/);
  assert.match(page, /review_card/);
  assert.match(page, /generate_plan/);
  assert.match(handler, /ease_factor/);
  assert.match(handler, /interval_days/);
  assert.match(handler, /ai_study_plans/);
});
