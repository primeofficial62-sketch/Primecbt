import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const usageMigration = readFileSync(new URL("../supabase/migrations/20261224234401_prime_premium_activity_quotas.sql", import.meta.url), "utf8");
const explanationMigration = readFileSync(new URL("../supabase/migrations/20261224234405_prime_answer_explanation_activity_quotas.sql", import.meta.url), "utf8");
const unlimitedFixMigration = readFileSync(new URL("../supabase/migrations/20261224234428_prime_premium_activity_unlimited_grant_bypass.sql", import.meta.url), "utf8");
const explanationPromptMigration = readFileSync(new URL("../supabase/migrations/20261224234549_prime_answer_explanation_upgrade_prompt.sql", import.meta.url), "utf8");
const explanationExpiryMigration = readFileSync(new URL("../supabase/migrations/20261224235151_prime_answer_feedback_expiry_entitlement.sql", import.meta.url), "utf8");
const practiceFreeGuardMigration = readFileSync(new URL("../supabase/migrations/20261224235300_prime_premium_activity_practice_free_guard.sql", import.meta.url), "utf8");
const paidPracticeMigration = readFileSync(new URL("../supabase/migrations/20261224235844_prime_premium_activity_restore_paid_practice_entitlements.sql", import.meta.url), "utf8");
const practiceQuestionLimitMigration = readFileSync(new URL("../supabase/migrations/20261225000113_prime_practice_question_limits_from_admin.sql", import.meta.url), "utf8");
const practiceUsageLedgerMigration = readFileSync(new URL("../supabase/migrations/20261225000322_prime_practice_question_usage_ledger.sql", import.meta.url), "utf8");
const practiceCapGuardMigration = readFileSync(new URL("../supabase/migrations/20261225000802_prime_practice_question_limit_basic_cap_guard.sql", import.meta.url), "utf8");
const cbt = readFileSync(new URL("../cbt.html", import.meta.url), "utf8");
const proUi = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const availabilityGateMigration = readFileSync(new URL("../supabase/migrations/20261224234647_prime_premium_activity_availability_gate.sql", import.meta.url), "utf8");
const availabilityStatusMigration = readFileSync(new URL("../supabase/migrations/20261224234706_prime_premium_activity_availability_status.sql", import.meta.url), "utf8");
const planCatalogMigration = readFileSync(new URL("../supabase/migrations/20261224234731_prime_plan_catalog_activity_limits.sql", import.meta.url), "utf8");
const ledgerAccessMigration = readFileSync(new URL("../supabase/migrations/20261224234813_prime_premium_activity_ledger_access_and_index.sql", import.meta.url), "utf8");
const activitySummaryMigration = readFileSync(new URL("../supabase/migrations/20261224234943_prime_admin_premium_activity_summary.sql", import.meta.url), "utf8");
const reader = readFileSync(new URL("../pdf-reader.html", import.meta.url), "utf8");
const materialDetails = readFileSync(new URL("../material-details.html", import.meta.url), "utf8");
const learn = readFileSync(new URL("../learn.js", import.meta.url), "utf8");
const gpa = readFileSync(new URL("../gpa-cgpa-planner.html", import.meta.url), "utf8");

test("Premium admin exposes per-feature usage controls for Basic, Pro and Elite", () => {
  assert.match(admin, /Activity & usage management/);
  assert.match(admin, /Per-feature usage allowances/);
  assert.match(admin, /premiumActivityUnlimited/);
  assert.match(admin, /premiumActivityLimit/);
  assert.match(admin, /premiumActivityPeriod/);
  assert.match(admin, /Show upgrade prompt at limit/);
  assert.match(admin, /After subscription expiry/);
  assert.match(admin, /Allow 24-hour grace/);
  assert.match(admin, /Daily/);
  assert.match(admin, /Weekly/);
  assert.match(admin, /Monthly/);
  assert.match(admin, /premium_activity_limits_set/);
  assert.match(admin, /Usage by feature · last 30 days/);
});

test("usage settings are saved and validated server-side for every known feature and plan", () => {
  assert.match(api, /async premium_activity_limits_get\(req\)/);
  assert.match(api, /async premium_activity_limits_set\(req, res, b\)/);
  assert.match(api, /PREMIUM_FEATURE_KEYS\.forEach/);
  assert.match(api, /\['basic','pro','elite'\]\.forEach/);
  assert.match(api, /Set a valid whole-number usage limit/);
  assert.match(api, /premium_activity_limits_set:'pro_manage'/);
  assert.match(api, /key: 'premium_activity_limits'/);
  assert.match(api, /expiry_behavior: current\.expiry_behavior === 'grace_24h' \? 'grace_24h' : 'block'/);
  assert.match(api, /Choose immediate block or 24-hour grace/);
  assert.match(api, /enabled: source\.enabled === true/);
  assert.match(api, /defaultPracticeCap/);
  assert.match(api, /key === 'unlimited_practice' \? \['session'\]/);
  assert.match(api, /Basic practice must keep a per-session question cap/);
  assert.match(admin, /basicPracticeFixed/);
  assert.match(admin, /key === 'unlimited_practice'/);
  assert.match(admin, /Per session/);
  assert.match(availabilityGateMigration, /feature_config ->> 'enabled'/);
  assert.match(availabilityStatusMigration, /activity_limits -> feature_key/);
  assert.match(planCatalogMigration, /'activity_limits'/);
  assert.match(proUi, /activityLimitMatrix\[key\]\?\.enabled !== false/);
  assert.match(proUi, /quota\.limit/);
  assert.match(proUi, /Basic practice ·/);
  assert.match(proUi, /quota\.period === 'session'/);
});

test("central usage RPC records events and enforces daily, weekly and monthly plan allowances", () => {
  assert.match(usageMigration, /create table if not exists public\.premium_activity_usage/);
  assert.match(usageMigration, /create or replace function public\.prime_consume_premium_activity/);
  assert.match(usageMigration, /prime_premium_feature_allowed\(p_feature_key\)/);
  assert.match(usageMigration, /date_trunc\('day'/);
  assert.match(usageMigration, /date_trunc\('week'/);
  assert.match(usageMigration, /date_trunc\('month'/);
  assert.match(usageMigration, /PREMIUM_USAGE_LIMIT_REACHED/);
  assert.match(usageMigration, /grace_24h/);
  assert.match(usageMigration, /prime_premium_feature_allowed\(p_feature_key text\)/);
  assert.match(unlimitedFixMigration, /status ->> 'is_unlimited'/);
  assert.match(unlimitedFixMigration, /set search_path = ''/);
  assert.match(usageMigration, /interval '24 hours'/);
  assert.match(usageMigration, /Africa\/Lagos/);
  assert.match(ledgerAccessMigration, /premium_activity_usage_no_client_access/);
  assert.match(ledgerAccessMigration, /using \(false\)/);
  assert.match(ledgerAccessMigration, /premium_activity_usage_created_at_idx/);
  assert.match(activitySummaryMigration, /prime_admin_premium_activity_summary/);
  assert.match(activitySummaryMigration, /grant execute on function public\.prime_admin_premium_activity_summary\(date\) to service_role/);
  assert.match(api, /prime_admin_premium_activity_summary/);
});

test("AI-protected Worker routes consume activity before executing premium requests", () => {
  assert.match(worker, /prime_consume_premium_activity/);
  assert.match(worker, /PREMIUM_USAGE_LIMIT_REACHED/);
  assert.match(worker, /upgrade_prompt/);
  assert.match(worker, /Upgrade your plan in Profile/);
  assert.match(worker, /source: new URL\(request\.url\)\.pathname/);
  assert.match(worker, /learn_summary: "learn_ai_summaries"/);
  assert.match(worker, /learn_flashcards: "learn_ai_flashcards"/);
  assert.match(worker, /body.learning_part \? "learn_full_lessons" : "learn_ai_tutor"/);
  assert.doesNotMatch(worker, /p_metadata: \{ source: path \}/);
  assert.doesNotMatch(worker, /rest\/v1\/rpc\/prime_premium_feature_allowed/);
});

test("offline downloads, reading progress, GPA planner, Learn audio and Learn resources consume quota", () => {
  assert.match(materialDetails, /prime_consume_premium_activity/);
  assert.match(reader, /prime_consume_premium_activity/);
  assert.match(reader, /reading_progress_tracker/);
  assert.match(gpa, /prime_consume_premium_activity/);
  assert.match(learn, /prime_consume_premium_activity/);
  assert.match(learn, /learn_audio_learning/);
  assert.match(learn, /learn_full_lessons/);
  assert.match(learn, /learn_study_resources/);
});

test("detailed answer explanations are quota-metered without restricting ordinary practice", () => {
  assert.match(explanationMigration, /prime_consume_premium_activity/);
  assert.match(explanationMigration, /detailed_answer_explanations/);
  assert.match(explanationMigration, /explanation_limited/);
  assert.match(explanationPromptMigration, /upgrade_prompt/);
  assert.match(explanationExpiryMigration, /prime_premium_feature_allowed\('detailed_answer_explanations'\)/);
  assert.match(cbt, /You have reached your explanation allowance/);
  assert.match(cbt, /upgradePrompt/);
  assert.match(paidPracticeMigration, /and has_access/);
  assert.match(practiceQuestionLimitMigration, /prime_practice_question_limit/);
  assert.match(practiceQuestionLimitMigration, /Practice sessions are limited to % questions/);
  assert.match(practiceQuestionLimitMigration, /prime_premium_feature_allowed\('unlimited_practice'\)/);
  assert.match(practiceUsageLedgerMigration, /feature_key, plan_tier, usage_units, metadata/);
  assert.match(practiceUsageLedgerMigration, /'unlimited_practice'/);
  assert.match(practiceQuestionLimitMigration, /question_limit/);
  assert.match(practiceCapGuardMigration, /if tier = 'basic' then/);
  assert.match(admin, /Basic practice remains available with the question cap shown under Unlimited Practice/);
  assert.match(availabilityStatusMigration, /and has_access/);
});
