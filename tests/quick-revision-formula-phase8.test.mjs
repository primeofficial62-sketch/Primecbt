import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Phase 8 adds a dedicated quick revision queue backed by spaced-repetition cards", async () => {
  const page = await read("ai-learning-tools.html");
  const handler = await read("src/handlers/learning-intelligence.mjs");
  assert.match(page, /quickRevisionFormulaPanel/);
  assert.match(page, /quickRevisionQueue/);
  assert.match(page, /quickRevisionRefresh/);
  assert.match(page, /refreshQuickRevision/);
  assert.match(page, /Again.*1/);
  assert.match(page, /Good.*4/);
  assert.match(handler, /action === "review_card"/);
  assert.match(handler, /ease_factor/);
  assert.match(handler, /interval_days/);
});

test("Phase 8 formula sheets use indexed course sources and preserve the Premium gate", async () => {
  const page = await read("ai-learning-tools.html");
  const worker = await read("src/index.mjs");
  const handler = await read("src/handlers/ai-intelligence.mjs");
  assert.match(page, /generateFormulaSheet/);
  assert.match(page, /task_type:"revision_pack"/);
  assert.match(page, /Extract ONLY equations and formulas explicitly supported/);
  assert.match(page, /do not use outside knowledge or fabricate equations/);
  assert.match(handler, /semanticSearch\(env,url,key,token,userId,goal/);
  assert.match(handler, /course_material/);
  assert.match(worker, /smart_revision_planner/);
  assert.match(worker, /task_type === "revision_pack"/);
});

test("Phase 8 AI Learning Tools inline browser script parses", async () => {
  const page = await read("ai-learning-tools.html");
  const match = page.match(/<\/main>\s*<script>\s*([\s\S]*?)<\/script>/);
  assert.ok(match, "AI Learning Tools inline script should exist");
  assert.doesNotThrow(() => new vm.Script(match[1]));
});
