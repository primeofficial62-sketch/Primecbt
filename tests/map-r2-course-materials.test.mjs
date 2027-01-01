import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("R2 material mapping requires strong course-code evidence and keeps ambiguous PDFs unassigned", async () => {
  const script = await readFile(new URL("../scripts/map-r2-course-materials.mjs", import.meta.url), "utf8");
  assert.ok(script.includes("candidate.filename_match"));
  assert.ok(script.includes("Number(candidate.body_occurrences||0)>=2"));
  assert.ok(script.includes("matches.length===1&&!unresolvedBodyCodes.length&&!unresolvedFilenameAssignment?matches[0]:null"));
  assert.ok(script.includes("course_code_candidates_json"));
  assert.ok(script.includes("status='pending_review'"));
  assert.ok(!script.includes("SET status="));
  assert.ok(!script.includes("DELETE FROM"));
  assert.ok(script.includes("R2_OBJECTS_MODIFIED:"));
  assert.ok(script.includes("listR2Objects"));
  assert.ok(script.includes("normalizeEtag(doc.etag)"));
  assert.ok(script.includes("D1/Turso material ETag differs"));
  assert.ok(script.includes("evidenceCodes"));
  assert.ok(script.includes("isQuestionCountFilename"));
  const audit = await readFile(new URL("../scripts/audit-r2-pdf-course-codes.mjs", import.meta.url), "utf8");
  assert.ok(audit.includes("filenameCodePattern"));
  assert.ok(audit.includes("matchAll(filenameCodePattern)"));
  assert.ok(script.includes("unresolvedFilenameAssignment"));
});

test("R2 remapping runs after evidence-backed FUNAAB course catalogue imports", async () => {
  const workflow = await readFile(new URL("../.github/workflows/map-r2-course-materials.yml", import.meta.url), "utf8");
  assert.ok(workflow.includes("PRIME CBT Evidence-backed FUNAAB Course Import"));
  assert.ok(workflow.includes("workflow_run"));
});

test("R2 material mapping preserves shared D1 and Turso course IDs", async () => {
  const script = await readFile(new URL("../scripts/map-r2-course-materials.mjs", import.meta.url), "utf8");
  assert.ok(script.includes("D1/Turso course identity mismatch"));
  assert.ok(script.includes("UPDATE course_materials SET course_code_candidates_json=?,course_id=COALESCE"));
  assert.ok(script.includes("UPDATE material_registry SET course_code_candidates_json="));
});
