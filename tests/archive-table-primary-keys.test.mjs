import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261223112219_add_primary_keys_to_archive_tables.sql", import.meta.url), "utf8");

test("archive tables enforce the unique source IDs already present in live data", () => {
  assert.match(migration, /questions_latex_backup_pkey PRIMARY KEY \(id\)/);
  assert.match(migration, /material_topics_orphan_archive_pkey PRIMARY KEY \(id\)/);
});
