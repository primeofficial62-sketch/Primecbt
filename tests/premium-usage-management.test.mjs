import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261225011000_prime_premium_usage_limits_and_activity.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");

test("Premium usage is counted per user and feature with atomic quota enforcement", () => {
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

test("Admin can configure daily and monthly per-plan allowances", () => {
  assert.match(api, /premium_usage_limits/);
  assert.match(api, /Usage limits must be whole numbers between 0 and 10,000/);
  assert.match(admin, /Feature usage limits/);
  assert.match(admin, /class="premiumUsageLimit"/);
  assert.match(admin, /class="premiumUsagePeriod"/);
  assert.match(admin, /usage_limits: usageLimits/);
});

test("Premium activity is visible in admin and ordinary practice is never quota-limited", () => {
  assert.match(api, /premium_usage_events\?select=id,user_id,feature_key,plan_tier,created_at/);
  assert.match(admin, /Recent feature activity/);
  assert.match(admin, /Ordinary CBT practice, full mock exams and advanced practice modes are excluded and remain free and unlimited/);
  assert.match(migration, /p_feature_key in \('unlimited_practice','full_mock_exams','advanced_practice_modes'\)/);
});
