import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const planTier = await readFile(new URL("../supabase/migrations/20261223111223_fix_legacy_plan_tier_entitlement_lookup.sql", import.meta.url), "utf8");
const duplicateIndexes = await readFile(new URL("../supabase/migrations/20261223111238_remove_duplicate_public_indexes.sql", import.meta.url), "utf8");
const foreignKeyIndexes = await readFile(new URL("../supabase/migrations/20261223111256_index_uncovered_public_foreign_keys.sql", import.meta.url), "utf8");

test("legacy plan tier resolves real Unlimited, Pro, Elite and Basic entitlements", () => {
  assert.match(planTier, /premium_unlimited_users/);
  assert.match(planTier, /public\.is_pro\(uid\)/);
  assert.match(planTier, /plan_code_value = 'premium_3m'/);
  assert.doesNotMatch(planTier, /uid is not null then 'unlimited'/i);
  assert.match(planTier, /REVOKE ALL ON FUNCTION public\.plan_tier\(uuid\) FROM PUBLIC, anon, authenticated/);
  assert.match(planTier, /GRANT EXECUTE ON FUNCTION public\.get_plan_tiers\(uuid\[\]\) TO authenticated, service_role/);
});

test("duplicate standalone indexes are removed while unique constraint indexes remain", () => {
  assert.match(duplicateIndexes, /DROP INDEX IF EXISTS public\.connect_campus_post_comment_likes_comment_user_uidx/);
  assert.match(duplicateIndexes, /DROP INDEX IF EXISTS public\.connect_campus_post_likes_post_user_uidx/);
  assert.match(duplicateIndexes, /DROP INDEX IF EXISTS public\.external_exam_updates_type_idx/);
});

test("foreign key indexes are added only when no valid leading index covers the key", () => {
  assert.match(foreignKeyIndexes, /c\.contype = 'f'/);
  assert.match(foreignKeyIndexes, /i\.indisvalid/);
  assert.match(foreignKeyIndexes, /i\.indnkeyatts >= cardinality\(c\.conkey\)/);
  assert.match(foreignKeyIndexes, /CREATE INDEX IF NOT EXISTS/);
});
