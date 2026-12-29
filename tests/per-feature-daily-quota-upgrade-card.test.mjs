import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Basic AI allowances are independent per feature and use Lagos-day boundaries", async () => {
  const sql = await read("../supabase/migrations/20261228190000_prime_per_feature_daily_ai_quotas.sql");
  assert.match(sql, /prime_ai_feature_usage_count/);
  assert.match(sql, /feature_key=pool/);
  assert.match(sql, /ai_feature:'?\|\|pool/);
  assert.match(sql, /Africa\/Lagos/);
  assert.match(sql, /ai_tutor','learn_ai_tutor/);
  assert.match(sql, /pool='ai_pdf_explanations'/);
  assert.match(sql, /status='reserved'/);
  const worker = await read("../src/index.mjs");
  assert.match(worker, /course_explainer === true\) return "learn_ai_summaries"/);
  assert.match(worker, /action === "formula_library"\) return "ai_summaries"/);
  assert.match(worker, /return "ai_summaries"/);
  assert.match(worker, /return body\.learning_mode === true \? "learn_ai_tutor" : "ai_tutor"/);
  assert.match(sql, /PREMIUM_USAGE_LIMIT_REACHED/);
});

test("AI exhaustion keeps the free reset card without exposing Premium plans before LIVE", async () => {
  const quota = await read("../quota.js");
  assert.match(quota, /primeQuotaUpgrade/);
  assert.doesNotMatch(quota, /Explore Pro & Elite|premium\.html|Upgrade to Pro or Elite/);
  assert.match(quota, /Continue with my free access/);
  assert.match(quota, /PREMIUM_USAGE_LIMIT_REACHED/);
});

test("Basic users see a premium upgrade card after completing a 10-question session", async () => {
  const results = await read("../results.html");
  assert.match(results, /practiceUpgradeCard/);
  assert.match(results, /canViewPremiumPlans && isBasicPlan && m\.total >= 10/);
  assert.match(results, /planStatus\.plan_tier === 'basic'/);
  assert.match(results, /You’ve completed your 10-question session/);
  assert.match(results, /Explore Pro & Elite plans/);
  assert.match(results, /planManagement\.premium_mode === 'live'/);
});

test("Tutor, Studio and Materials load the shared quota-card handler", async () => {
  for (const path of ["../ai-tutor.html", "../ai-learning-tools.html", "../materials.html", "../lessons.html", "../material-details.html"]) {
    const page = await read(path);
    assert.match(page, /quota\.js\?v=20261228-per-feature-upgrade-card/);
  }
});
