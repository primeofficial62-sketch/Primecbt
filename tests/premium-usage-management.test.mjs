import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261225011000_prime_premium_usage_limits_and_activity.sql", import.meta.url), "utf8");
const sharedAiMigration = readFileSync(new URL("../supabase/migrations/20261227170000_prime_shared_ai_daily_allowance.sql", import.meta.url), "utf8");
const allowlistMigration = readFileSync(new URL("../supabase/migrations/20261225012500_prime_premium_metered_feature_allowlist.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const pdfReader = readFileSync(new URL("../pdf-reader.html", import.meta.url), "utf8");
const materialDetails = readFileSync(new URL("../material-details.html", import.meta.url), "utf8");
const gpaPlanner = readFileSync(new URL("../gpa-cgpa-planner.html", import.meta.url), "utf8");

test("Non-AI premium usage remains per user and feature with atomic quota enforcement", () => {
  assert.match(migration, /create table if not exists public\.premium_usage_events/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /count\(\*\)::integer into v_used/);
  assert.match(migration, /PREMIUM_USAGE_LIMIT_REACHED/);
  assert.match(migration, /insert into public\.premium_usage_events/);
  assert.match(migration, /grant execute on function public\.prime_consume_premium_usage\(text\) to authenticated/);
});

test("Cloudflare protects AI routes by consuming the central usage RPC", () => {
  assert.match(worker, /prime_consume_premium_usage/);
  assert.match(worker, /PREMIUM_USAGE_LIMIT_REACHED/);
  assert.match(worker, /limited \? 429 : 403/);
  assert.doesNotMatch(worker, /rpc\/prime_premium_feature_allowed/);
});

test("Admin can configure one combined daily AI allowance and separate non-AI allowances", () => {
  assert.match(api, /premium_usage_limits/);
  assert.match(api, /Usage limits must be whole numbers between 0 and 10,000/);
  assert.match(admin, /Feature usage limits/);
  assert.match(admin, /All AI tools · shared daily allowance/);
  assert.match(admin, /One combined counter for every AI feature/);
  assert.match(admin, /data-feature="ai"/);
  assert.match(api, /\["ai","offline_study_downloads","reading_progress_tracker","gpa_cgpa_planner"\]/);
  assert.match(sharedAiMigration, /v_uid::text \|\| ':ai_daily'/);
  assert.match(sharedAiMigration, /feature_key = any\(v_ai_features\)/);
  assert.match(sharedAiMigration, /public\.ai_quota_ledger/);
  assert.match(sharedAiMigration, /jsonb_build_object\('limit',3,'period','day'\)/);
  assert.match(admin, /class="premiumUsageLimit"/);
  assert.match(admin, /class="premiumUsagePeriod"/);
  assert.match(admin, /usage_limits: usageLimits/);
});

test("Premium activity is visible in admin and ordinary practice is never quota-limited", () => {
  assert.match(api, /premium_usage_events\?select=id,user_id,feature_key,plan_tier,created_at/);
  assert.match(admin, /Recent feature activity/);
  assert.match(admin, /Ordinary CBT practice and mock exams remain free and unlimited/);
  assert.match(migration, /p_feature_key in \('unlimited_practice','full_mock_exams','advanced_practice_modes'\)/);
});

test("Non-AI metered features consume usage before offline downloads, reading sync and GPA planning", () => {
  assert.match(worker, /learn_summary: "learn_ai_summaries"/);
  assert.match(worker, /learn_flashcards: "learn_ai_flashcards"/);
  assert.match(pdfReader, /consumePremiumUsage\('offline_study_downloads'\)/);
  assert.match(pdfReader, /consumePremiumUsage\('reading_progress_tracker'\)/);
  assert.match(pdfReader, /if \(!remoteProgressUsageAllowed\) return;/);
  assert.match(pdfReader, /storeReadingProgressCheckpoint\(materialId, page, checkpointAt\);[\s\S]*?if \(!remoteProgressUsageAllowed\) return;/);
  assert.match(materialDetails, /consumePremiumUsage\('offline_study_downloads'\)/);
  assert.match(gpaPlanner, /prime_consume_premium_usage/);
  assert.match(admin, /PREMIUM_METERED_FEATURES\.forEach/);
  assert.match(api, /PREMIUM_METERED_FEATURE_KEYS\.forEach/);
  assert.match(allowlistMigration, /offline_study_downloads/);
  assert.match(allowlistMigration, /reading_progress_tracker/);
  assert.match(allowlistMigration, /gpa_cgpa_planner/);
});

test("Premium activity monitor supports feature, plan, date and user filters with manual refresh", () => {
  assert.match(admin, /id="premiumActivityFeature"/);
  assert.match(admin, /id="premiumActivityPlan"/);
  assert.match(admin, /id="premiumActivityRange"/);
  assert.match(admin, /id="premiumActivitySearch"/);
  assert.match(admin, /id="premiumActivityRefresh"/);
  assert.match(admin, /function renderPremiumUsageActivity\(\)/);
  assert.match(admin, /Showing ' \+ visible\.length \+ ' of ' \+ recentUsage\.length \+ ' loaded events/);
  assert.match(admin, /var latest=await api\('premium_get'\)/);
  assert.match(admin, /does not represent every page view or unmetered feature visit/);
});

test("Usage configuration remains limited to real metered features and validates quota values", () => {
  assert.match(api, /PREMIUM_METERED_FEATURE_KEYS\.forEach/);
  assert.match(api, /Number\.isInteger\(limit\)/);
  assert.match(api, /limit < 0 \|\| limit > 10000/);
  assert.match(allowlistMigration, /if p_feature_key is null or not \(p_feature_key = any\(v_metered_features\)\)/);
  assert.match(allowlistMigration, /pg_advisory_xact_lock/);
  assert.match(sharedAiMigration, /grant execute on function public\.reserve_ai_explanation\(text\) to authenticated/);
});
