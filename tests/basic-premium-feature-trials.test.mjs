import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const sharedMigration = readFileSync(new URL("../supabase/migrations/20261228210000_restore_basic_ai_tutor_and_feature_quotas.sql", import.meta.url), "utf8");
const perFeatureMigration = readFileSync(new URL("../supabase/migrations/20261228190000_prime_per_feature_daily_ai_quotas.sql", import.meta.url), "utf8");
const reservationMigration = readFileSync(new URL("../supabase/migrations/20261227155031_gpa_cgpa_cloud_sync_and_ai_usage_reservations.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const pdf = readFileSync(new URL("../src/handlers/explain.mjs", import.meta.url), "utf8");

test("Basic plan enables metered trial features without overriding admin-disabled global switches", () => {
  assert.match(sharedMigration, /basic_metered_keys text\[\]/);
  assert.match(sharedMigration, /tier=''basic'' and feature_key=any\(basic_metered_keys\)/);
  assert.match(sharedMigration, /if not \(v_global \? v_feature\) then/);
  assert.match(sharedMigration, /v_basic:=jsonb_set\(v_basic,array\[v_feature\],'true'::jsonb,true\)/);
});

test("All Basic premium features draw from one three-use Lagos-day counter", () => {
  assert.match(sharedMigration, /prime_basic_daily_usage_count\(p_uid uuid\)/);
  assert.match(sharedMigration, /feature_key=any\(v_metered\) and created_at>=v_day_start/);
  assert.match(sharedMigration, /ai_tool_usage_reservations[\s\S]*status='reserved'/);
  assert.match(sharedMigration, /ai_quota_ledger[\s\S]*status in\('reserved','success'\)/);
  assert.match(sharedMigration, /:premium:basic:daily/);
  assert.match(sharedMigration, /lim:=3; period:=''day''; used:=public\.prime_basic_daily_usage_count\(uid\)/);
  assert.match(sharedMigration, /used:=case when tier=''basic'' then public\.prime_basic_daily_usage_count\(uid\)/);
  assert.match(sharedMigration, /used:=public\.prime_basic_daily_usage_count\(uid\)/);
  assert.ok(sharedMigration.includes("tier<>''basic'' and public.prime_premium_unlimited_access"));
  assert.ok(sharedMigration.includes("coalesce(st->>''plan_tier'',''basic'')<>''basic'' and public.prime_premium_unlimited_access"));
  assert.match(sharedMigration, /'limit',3,'period','day'/);
  assert.doesNotMatch(sharedMigration, /v_basic_limits:=jsonb_set\(v_basic_limits,array\[v_feature\]/);
});

test("AI Tutor and other metered AI paths reserve quota server-side", () => {
  assert.match(worker, /return body\.learning_mode === true \? "learn_ai_tutor" : "ai_tutor"/);
  assert.match(worker, /prime_reserve_ai_usage/);
  assert.match(sharedMigration, /prime_reserve_ai_usage\(text,uuid\)/);
  assert.match(sharedMigration, /reserve_ai_explanation\(text\)/);
  assert.match(pdf, /reserve_ai_explanation/);
  assert.match(sharedMigration, /feature_flags''->>''ai_pdf_explanations/);
});

test("The shared Basic counter resets at Lagos midnight and leaves paid-plan quota behaviour intact", () => {
  assert.match(sharedMigration, /date_trunc\('day',now\(\) at time zone 'Africa\/Lagos'\)/);
  assert.match(sharedMigration, /if tier=''basic'' then/);
  assert.match(sharedMigration, /else public\.prime_ai_feature_usage_count\(uid,pool\) end/);
  assert.match(perFeatureMigration, /prime_ai_feature_usage_count/);
});

test("AI reservations count exactly once after completion", () => {
  assert.match(sharedMigration, /A successful AI reservation[\s\S]*not by its reservation row/);
  assert.match(sharedMigration, /status='reserved'/);
  assert.match(reservationMigration, /prime_finish_ai_usage/);
  assert.ok(reservationMigration.includes("insert into public.premium_usage_events"));
});

test("PDF explanation idempotency remains intact while sharing the Basic daily allowance", () => {
  assert.match(perFeatureMigration, /explanation_key=p_key and status in\('reserved','success'\)/);
  assert.match(sharedMigration, /Could not patch PDF shared quota count/);
  assert.match(pdf, /reserve_ai_explanation/);
});
