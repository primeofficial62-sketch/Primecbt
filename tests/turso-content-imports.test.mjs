import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
test("Turso content audit reflects the verified ANP 101 release and current R2 mappings", async () => {
  const script = await readFile(new URL("../scripts/verify-turso-content-imports.mjs", import.meta.url), "utf8");
  assert.match(script, /funaab_courses===35/);
  assert.match(script, /active_funaab_courses===1/);
  assert.match(script, /inactive_funaab_courses===34/);
  assert.match(script, /course_offerings===47/);
  assert.match(script, /anp101_bagric_offerings===13/);
  assert.match(script, /linked_materials===81/);
  assert.match(script, /questions===330/);
  assert.match(script, /published_questions===30/);
  assert.match(script, /published_sets===1/);
  assert.match(script, /"ANP 101":\{count:30,status:"published"\}/);
  assert.match(script, /"PRM 263":\{count:100,status:"draft"\}/);
});
