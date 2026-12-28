import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Formula Library replaces the old Quick Revision launcher with a course-based catalogue", async () => {
  const page = await read("ai-learning-tools.html");
  assert.match(page, /id="formulaLibraryPanel"/);
  assert.match(page, /id="formulaCourseGrid"/);
  assert.match(page, /data-studio-tool="formula-library"/);
  assert.doesNotMatch(page, /data-studio-tool="quick-revision"/);
  assert.match(page, /class="studio-legacy-tools" hidden/);
  assert.match(page, /index_existing_material/);
  assert.match(page, /Formula Library · /);
  assert.match(page, /Do not fabricate formulas/);
});

test("Formula Library indexes course materials and uses the existing source-grounded AI task pipeline", async () => {
  const page = await read("ai-learning-tools.html");
  const worker = await read("src/index.mjs");
  const handler = await read("src/handlers/ai-intelligence.mjs");
  assert.match(page, /action:"index_existing_material"/);
  assert.match(page, /task_type:"revision_pack"/);
  assert.match(page, /course_code:group\.course/);
  assert.match(handler, /semanticSearch\(env,url,key,token,userId,goal/);
  assert.match(handler, /course_material/);
  assert.match(worker, /smart_revision_planner/);
  assert.match(worker, /task_type === "revision_pack"/);
});

test("AI Learning Studio inline browser scripts parse", async () => {
  const page = await read("ai-learning-tools.html");
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  assert.ok(scripts.length >= 3, "Studio should include its interactive scripts");
  for (const script of scripts) assert.doesNotThrow(() => new vm.Script(script));
});
