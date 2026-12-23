import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261223112411_restrict_difficulty_practice_rpc_to_signed_in_users.sql", import.meta.url), "utf8");

test("difficulty-filtered practice wrappers require an authenticated user", () => {
  for (const signature of [
    "public.get_fast_practice_questions(uuid[], text, integer)",
    "public.get_practice_questions(uuid[], uuid[], text, integer)"
  ]) {
    assert.ok(migration.includes("REVOKE ALL ON FUNCTION " + signature + " FROM PUBLIC, anon"));
    assert.ok(migration.includes("GRANT EXECUTE ON FUNCTION " + signature + " TO authenticated, service_role"));
  }
});
