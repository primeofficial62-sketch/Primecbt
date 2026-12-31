import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const script = await readFile(new URL("../scripts/backfill-d1-directory-from-turso.mjs", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/backfill-d1-directory-from-turso.yml", import.meta.url), "utf8");

test("D1 directory backfill is additive and never updates or deletes existing rows", () => {
  assert.match(script, /INSERT OR IGNORE INTO/);
  assert.doesNotMatch(script, /\\bDELETE\\s+FROM\\b|\\bUPDATE\\s+[A-Za-z_]+\\s+SET\\b|\\bDROP\\s+TABLE\\b|\\bALTER\\s+TABLE\\b/i);
  assert.match(script, /faculties/);
  assert.match(script, /departments/);
  assert.doesNotMatch(script, /student_profiles|payment_transactions|subscriptions|premium_entitlements|exam_attempts/);
});

test("directory import refuses to write unless the complete parity preflight passes", () => {
  assert.match(script, /process\\.env\\.PRIME_CBT_D1_DIRECTORY_BACKFILL === "APPLY"/);
  assert.match(script, /mappingCoverage\\.faculty_mappings === mappingCoverage\\.faculty_rows_missing_in_d1/);
  assert.match(script, /mappingCoverage\\.department_mappings === mappingCoverage\\.department_rows_missing_in_d1/);
  assert.match(script, /DIRECTORY_BACKFILL_PREFLIGHT: PASS/);
  assert.match(script, /if \\(!apply\\)/);
});

test("workflow runs read-only on pull requests and defaults manual dispatch to dry-run", () => {
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /default: false/);
  assert.match(workflow, /github\\.event_name == 'push' && 'APPLY'/);
  assert.match(workflow, /PRIME_CBT_D1_DIRECTORY_BACKFILL:/);
});
