import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const script = await readFile(new URL("../scripts/backfill-d1-directory-from-turso.mjs", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/backfill-d1-directory-from-turso.yml", import.meta.url), "utf8");

test("D1 directory backfill is additive and never updates or deletes existing rows", () => {
  assert.ok(script.includes("INSERT OR IGNORE INTO"));
  assert.ok(!script.includes("DELETE FROM"));
  assert.ok(!script.includes("UPDATE "));
  assert.ok(!script.includes("DROP TABLE"));
  assert.ok(!script.includes("ALTER TABLE"));
  assert.ok(script.includes("faculties"));
  assert.ok(script.includes("departments"));
  assert.ok(!/student_profiles|payment_transactions|subscriptions|premium_entitlements|exam_attempts/.test(script));
});

test("directory import refuses to write unless the complete parity preflight passes", () => {
  assert.ok(script.includes('process.env.PRIME_CBT_D1_DIRECTORY_BACKFILL === "APPLY"'));
  assert.ok(script.includes("mappingCoverage.faculty_mappings === mappingCoverage.faculty_rows_missing_in_d1"));
  assert.ok(script.includes("mappingCoverage.department_mappings === mappingCoverage.department_rows_missing_in_d1"));
  assert.ok(script.includes("DIRECTORY_BACKFILL_PREFLIGHT: PASS"));
  assert.ok(script.includes("if (!apply)"));
});

test("workflow runs read-only on pull requests and defaults manual dispatch to dry-run", () => {
  assert.ok(workflow.includes("pull_request:"));
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("default: false"));
  assert.ok(workflow.includes("github.event_name == 'push' && 'APPLY'"));
  assert.ok(workflow.includes("PRIME_CBT_D1_DIRECTORY_BACKFILL:"));
});
