import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261223111626_create_material_reader_tools_sync.sql", import.meta.url), "utf8");

test("reader tools are stored per user and material with row-level ownership", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.material_reader_tools/);
  assert.match(migration, /user_id uuid NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
  assert.match(migration, /PRIMARY KEY \(user_id, material_id\)/);
  assert.match(migration, /ALTER TABLE public\.material_reader_tools ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /REVOKE ALL ON TABLE public\.material_reader_tools FROM PUBLIC, anon/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.material_reader_tools TO authenticated/);
  for (const action of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
    assert.match(migration, new RegExp("FOR " + action + " TO authenticated"));
  }
  assert.equal((migration.match(/SELECT auth\.uid\(\)/g) || []).length, 4);
});

test("reader study tools are not gated by Premium entitlement checks", () => {
  assert.doesNotMatch(migration, /prime_premium_feature_allowed|premium_access_status/);
});
