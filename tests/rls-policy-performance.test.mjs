import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const initplans = await readFile(new URL("../supabase/migrations/20261223111412_optimize_public_rls_auth_initplans.sql", import.meta.url), "utf8");
const reportPolicies = await readFile(new URL("../supabase/migrations/20261223111426_optimize_connect_report_auth_policies.sql", import.meta.url), "utf8");
const consolidated = await readFile(new URL("../supabase/migrations/20261223111455_consolidate_duplicate_permissive_policies.sql", import.meta.url), "utf8");

test("RLS auth calls are wrapped for statement-level evaluation", () => {
  assert.match(initplans, /pg_temp\._prime_wrap_auth_calls/);
  assert.match(initplans, /ALTER POLICY/);
  assert.match(initplans, /auth\.uid\(\)/);
  assert.match(initplans, /auth\.jwt\(\)/);
});

test("remaining report policies use statement-level JWT and user identity", () => {
  assert.match(reportPolicies, /select auth\.jwt\(\)/);
  assert.match(reportPolicies, /select auth\.uid\(\)/);
});

test("duplicate policies are removed and group admin capabilities are combined", () => {
  assert.match(consolidated, /DROP POLICY IF EXISTS "prime_community_comment_likes_insert"/);
  assert.match(consolidated, /DROP POLICY IF EXISTS "Students can like accessible published posts"/);
  assert.match(consolidated, /connect_is_super_admin\(\) OR connect_is_group_admin\(id\)/);
  assert.match(consolidated, /DROP POLICY IF EXISTS "Students can update their own course completion status"/);
});
