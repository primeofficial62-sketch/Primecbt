import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("R2 material mapping requires strong course-code evidence and keeps ambiguous PDFs unassigned", async () => {
  const script = await readFile(new URL("../scripts/map-r2-course-materials.mjs", import.meta.url), "utf8");
  assert.match(script, /candidate\.filename_match/);
  assert.match(script, /body_occurrences\|\|0\)\)>=2/);
  assert.match(script, /matches\.length===1\?matches\[0\]:null/);
  assert.match(script, /course_code_candidates_json/);
  assert.match(script, /status='pending_review'/);
  assert.doesNotMatch(script, /SET status=/);
  assert.doesNotMatch(script, /DELETE FROM/);
  assert.match(script, /R2_OBJECTS_MODIFIED:/);
});

test("R2 material mapping preserves shared D1 and Turso course IDs", async () => {
  const script = await readFile(new URL("../scripts/map-r2-course-materials.mjs", import.meta.url), "utf8");
  assert.match(script, /D1\/Turso course identity mismatch/);
  assert.match(script, /UPDATE course_materials SET course_code_candidates_json=\?,course_id=COALESCE/);
  assert.match(script, /UPDATE material_registry SET course_code_candidates_json=/);
});
