import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../migrations/0018_r2_material_registry.sql", import.meta.url), "utf8");
const script = await readFile(new URL("../scripts/import-r2-material-registry-to-d1.mjs", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/import-r2-material-registry.yml", import.meta.url), "utf8");

test("D1 has a separate R2 metadata registry without storing PDF binaries", () => {
  assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS material_registry"));
  assert.ok(migration.includes("storage_key TEXT NOT NULL UNIQUE"));
  assert.ok(migration.includes("course_code_candidates_json"));
  assert.ok(migration.includes("duplicate_of_id"));
  assert.ok(migration.includes("source_etag"));
  assert.ok(migration.includes("material_registry_status_updated_idx"));
  assert.ok(!migration.includes("BLOB"));
});

test("R2 registry import is additive and validates the source objects first", () => {
  assert.ok(script.includes("INSERT OR IGNORE INTO material_registry"));
  assert.ok(!script.includes("DELETE FROM"));
  assert.ok(!script.includes("UPDATE material_registry"));
  assert.ok(!script.includes("DROP TABLE"));
  assert.ok(script.includes("R2/Turso registry count mismatch"));
  assert.ok(script.includes("file_size_bytes"));
  assert.ok(script.includes("size_bytes: Number(row.file_size_bytes || 0)"));
  assert.ok(script.includes("R2 size mismatch"));
  assert.ok(script.includes("R2 ETag mismatch"));
  assert.ok(script.includes("Duplicate link"));
  assert.ok(script.includes("MATERIAL_REGISTRY_PREFLIGHT: PASS"));
  assert.ok(script.includes("updated_at is generated independently by D1 and Turso"));
  const comparedFields = script.match(/const fields = \[([^\]]+)\]/)?.[1] || "";
  assert.ok(comparedFields.includes('"created_at"'));
  assert.equal(comparedFields.includes('"updated_at"'), false);
});

test("material registry import runs only after a successful deploy or explicit manual apply", () => {
  assert.ok(workflow.includes("workflow_run:"));
  assert.ok(workflow.includes("Deploy PRIME CBT Worker"));
  assert.ok(workflow.includes("github.event.workflow_run.conclusion == 'success'"));
  assert.ok(workflow.includes("default: false"));
  assert.ok(workflow.includes("PRIME_CBT_D1_MATERIAL_REGISTRY_IMPORT:"));
});
