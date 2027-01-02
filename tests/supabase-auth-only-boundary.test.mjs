import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("../supabase/migrations/20270102160000_public_table_dml_revoke.sql", import.meta.url), "utf8");

test("Supabase public application tables are read-only to authenticated clients during D1 cutover", () => {
  assert.match(sql, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER/);
  assert.match(sql, /FROM anon, authenticated/);
  assert.match(sql, /GRANT SELECT/);
  assert.match(sql, /ALTER DEFAULT PRIVILEGES IN SCHEMA public/);
  assert.doesNotMatch(sql, /DROP TABLE|DELETE FROM|TRUNCATE TABLE/i);
});
