import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { handleReferrals } from "../src/handlers/referrals.mjs";
import { handleCheckins } from "../src/handlers/check-ins.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("anonymous referral clicks are hashed and deduplicated by the database RPC", async () => {
  const original = globalThis.fetch;
  let rpcBody = null;
  try {
    globalThis.fetch = async (url, options = {}) => {
      assert.match(String(url), /\/rest\/v1\/rpc\/prime_track_referral_click$/);
      rpcBody = JSON.parse(options.body);
      return new Response(JSON.stringify({ ok: true, counted: true }), { status: 200 });
    };
    const request = new Request("https://prime-cbt.name.ng/api/referrals", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "click", code: "a".repeat(32), visitor_key: "a1b2c3d4-e5f6-a7b8-c9d0-e1f2a3b4c5d6" })
    });
    const response = await handleReferrals(request, { SUPABASE_SERVICE_ROLE_KEY: "service-role-test" });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).counted, true);
    assert.equal(rpcBody.p_code, "a".repeat(32));
    assert.match(rpcBody.p_visitor_hash, /^[a-f0-9]{64}$/);
    assert.notEqual(rpcBody.p_visitor_hash, "visitor-1234567890abcdef");
  } finally { globalThis.fetch = original; }
});

test("referral dashboard RPC keeps the authenticated student identity", async () => {
  const original = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url, options = {}) => {
      calls.push({ url: String(url), headers: options.headers || {} });
      if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "11111111-1111-4111-8111-111111111111" }), { status: 200 });
      assert.match(String(url), /prime_get_referral_dashboard$/);
      assert.equal(options.headers.Authorization, "Bearer student-session");
      assert.notEqual(options.headers.apikey, "service-role-test");
      return new Response(JSON.stringify({ code: "a".repeat(32), clicks: 2 }), { status: 200 });
    };
    const request = new Request("https://prime-cbt.name.ng/api/referrals", { headers: { authorization: "Bearer student-session" } });
    const response = await handleReferrals(request, { SUPABASE_SERVICE_ROLE_KEY: "service-role-test" });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.referral_url, "https://prime-cbt.name.ng/signup?ref=" + "a".repeat(32));
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = original; }
});

test("authenticated referral dashboard and attribution do not require service-role configuration", async () => {
  const original = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url, options = {}) => {
      calls.push(String(url));
      if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "33333333-3333-4333-8333-333333333333" }), { status: 200 });
      assert.equal(options.headers.Authorization, "Bearer student-session");
      assert.notEqual(options.headers.apikey, "service-role-test");
      return new Response(JSON.stringify(String(url).endsWith("prime_get_referral_dashboard") ? { code: "b".repeat(32) } : { ok: true, status: "verified" }), { status: 200 });
    };
    const env = {};
    const get = await handleReferrals(new Request("https://prime-cbt.name.ng/api/referrals", { headers: { authorization: "Bearer student-session" } }), env);
    assert.equal(get.status, 200);
    assert.ok((await get.json()).referral_url.includes("/signup?ref="));
    const post = await handleReferrals(new Request("https://prime-cbt.name.ng/api/referrals", {
      method: "POST", headers: { authorization: "Bearer student-session", "content-type": "application/json" },
      body: JSON.stringify({ action: "attribute", code: "b".repeat(32) })
    }), env);
    assert.equal(post.status, 200);
    assert.equal((await post.json()).status, "verified");
    assert.equal(calls.filter(url => url.endsWith("/auth/v1/user")).length, 2);
  } finally { globalThis.fetch = original; }
});

test("anonymous referral click tracking still requires the service-role secret", async () => {
  const response = await handleReferrals(new Request("https://prime-cbt.name.ng/api/referrals", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "click", code: "c".repeat(32), visitor_key: "a1b2c3d4-e5f6-a7b8-c9d0-e1f2a3b4c5d6" })
  }), {});
  assert.equal(response.status, 503);
});

test("check-in GET and POST use the signed-in user's JWT for auth.uid RPCs", async () => {
  const original = globalThis.fetch;
  const called = [];
  try {
    globalThis.fetch = async (url, options = {}) => {
      called.push(String(url));
      if (String(url).endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "22222222-2222-4222-8222-222222222222" }), { status: 200 });
      assert.equal(options.headers.Authorization, "Bearer student-session");
      assert.notEqual(options.headers.apikey, "service-role-test");
      const name = String(url).split("/").pop();
      return new Response(JSON.stringify(name === "prime_daily_checkin" ? { ok: true, points_awarded: 10 } : { checked_in_today: false, points_per_day: 10 }), { status: 200 });
    };
    const env = {}; // Check-in RPCs must work with the publishable key and student JWT only.
    const get = await handleCheckins(new Request("https://prime-cbt.name.ng/api/check-ins", { headers: { authorization: "Bearer student-session" } }), env);
    assert.equal((await get.json()).points_per_day, 10);
    const post = await handleCheckins(new Request("https://prime-cbt.name.ng/api/check-ins", {
      method: "POST", headers: { authorization: "Bearer student-session", "content-type": "application/json" },
      body: JSON.stringify({ action: "checkin" })
    }), env);
    assert.equal((await post.json()).points_awarded, 10);
    assert.ok(called.some(url => url.endsWith("/prime_get_checkin_dashboard")));
    assert.ok(called.some(url => url.endsWith("/prime_daily_checkin")));
  } finally { globalThis.fetch = original; }
});

test("Phase 3 database enforces Lagos-day uniqueness, one referral per new account and verified-payment conversions", () => {
  const migration = read("../supabase/migrations/20261227164657_prime_referrals_and_daily_checkins_phase3.sql");
  const signup = read("../supabase/migrations/20261227165245_prime_signup_referral_attribution.sql");
  const autoprovision = read("../supabase/migrations/20261227165300_prime_referral_code_autoprovision.sql");
  const fulfilment = read("../supabase/migrations/20261227165433_prime_referral_reward_fulfilment.sql");
  const accessGrants = read("../supabase/migrations/20261227170240_prime_referral_pro_access_grants.sql");
  const paymentReversal = read("../supabase/migrations/20261227170507_prime_referral_payment_reward_reversal.sql");
  const clickLockdown = read("../supabase/migrations/20261227165938_lockdown_referral_click_rpc.sql");
  const paidGuard = read("../supabase/migrations/20261227170556_prime_referral_verified_paid_conversion_guard.sql");
  const checkinAdminAggregate = read("../supabase/migrations/20261227171146_prime_checkin_admin_aggregate_dashboard.sql");
  const referralTestGuard = read("../supabase/migrations/20261227171439_prime_referral_test_and_partial_refund_guard.sql");
  const delayedAttribution = read("../supabase/migrations/20261227171358_prime_delayed_referral_attribution_conversion.sql");
  assert.match(migration, /primary key\(user_id, checkin_date\)/);
  assert.match(migration, /Africa\/Lagos/);
  assert.match(migration, /referred_user_id uuid not null unique/);
  assert.match(migration, /referrer_user_id <> referred_user_id/);
  assert.match(migration, /prime_sync_referral_payment/);
  assert.match(migration, /new.status='success'/);
  assert.match(migration, /new.status='refunded'/);
  assert.match(signup, /raw_user_meta_data->>'referral_code'/);
  assert.match(autoprovision, /insert into public.referral_codes/);
  assert.match(fulfilment, /prime_deliver_referral_reward/);
  assert.match(fulfilment, /referral_reward_points/);
  assert.match(accessGrants, /premium_access_grants/);
  assert.match(accessGrants, /grant_access:=grant_tier is not null/);
  assert.match(accessGrants, /uid=auth\.uid\(\)/);
  assert.match(accessGrants, /pp\.status='success'/);
  assert.match(accessGrants, /pp\.verified_at is not null/);
  assert.match(accessGrants, /pp\.paid_at is not null/);
  assert.match(accessGrants, /g\.revoked_at is null/);
  assert.match(paymentReversal, /source_type='referral' and source_id=r\.id/);
  assert.match(paymentReversal, /TEST-%/);
  assert.match(clickLockdown, /grant execute on function public\.prime_track_referral_click\(text,text\) to service_role/);
  assert.match(paidGuard, /new\.verified_at is null or new\.paid_at is null/);
  assert.match(checkinAdminAggregate, /prime_get_checkin_admin_dashboard/);
  assert.match(checkinAdminAggregate, /to service_role/);
  assert.match(referralTestGuard, /prime_is_test_account/);
  assert.match(referralTestGuard, /refunded_kobo/);
  assert.match(delayedAttribution, /paid_payment_id/);
});

test("Home, Profile and admin expose Phase 3 features without mixing check-in points into XP", () => {
  const home = read("../home.html");
  const profile = read("../profile.html");
  const admin = read("../admin/admin.html");
  const adminApi = read("../api/admin.js");
  const checkinApi = read("../src/handlers/check-ins.mjs");
  const dailyCheckin = read("../daily-checkin.js");
  const sharedNav = read("../nav.js");
  assert.match(home, /href="refer-a-friend\.html"/);
  assert.match(home, /daily-checkin\.js/);
  assert.match(profile, /refer-a-friend\.html/);
  assert.match(profile, /my-checkins\.html/);
  assert.match(admin, /Growth & Rewards/);
  assert.match(admin, /referral_admin_get/);
  assert.match(adminApi, /prime_deliver_referral_reward/);
  assert.match(adminApi, /prime_reverse_referral_reward/);
  assert.match(adminApi, /prime_get_checkin_admin_dashboard/);
  const adminDashboardMigration = read("../supabase/migrations/20261227171146_prime_checkin_admin_aggregate_dashboard.sql");
  assert.match(adminDashboardMigration, /longest_streak/);
  assert.match(admin, /growthLeaderboardPeriod/);
  assert.match(admin, /growthCodeSearch/);
  assert.match(admin, /growthCodeRows/);
  assert.match(adminApi, /codes:codes\.map/);
  assert.match(adminApi, /conversion_rate/);
  assert.match(admin, /Conversion rate/);
  assert.match(adminApi, /prime_get_checkin_admin_dashboard/);
  assert.match(checkinApi, /prime_daily_checkin/);
  assert.doesNotMatch(checkinApi, /profiles.*xp|xp.*profiles/);
  assert.match(sharedNav, /daily-checkin\.js/);
  assert.match(dailyCheckin, /sb-ibuqvaqlkpcqqreybiec-auth-token/);
  assert.match(dailyCheckin, /sessionStorage/);
});


test("referral conversions ignore test purchases and still accept the first real paid purchase", () => {
  const migration = read("../supabase/migrations/20261227165901_prime_referral_paid_conversion_only.sql");
  assert.match(migration, /coalesce\(new\.reference,\s*''\)\s+not like 'TEST-%'/);
  assert.match(migration, /coalesce\(p\.reference,\s*''\)\s+not like 'TEST-%'/);
  assert.match(migration, /new\.status='success'/);
  assert.match(migration, /new\.status='refunded'/);
});

test("Phase 3 browser scripts parse and keep dismissed check-in prompts quiet until the next visit", () => {
  const referralScript = read("../referral-attribution.js");
  const checkinScript = read("../daily-checkin.js");
  assert.doesNotThrow(() => new vm.Script(referralScript));
  assert.doesNotThrow(() => new vm.Script(checkinScript));
  assert.match(checkinScript, /prime_checkin_dismissed_lagos_date_v1/);
  assert.match(checkinScript, /sessionStorage\.setItem\(DISMISSED_KEY,today\)/);
});


test("anonymous referral clicks are only accepted through the Worker service role", () => {
  const migration = read("../supabase/migrations/20261227165938_lockdown_referral_click_rpc.sql");
  assert.match(migration, /revoke all on function public\.prime_track_referral_click\(text,text\) from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.prime_track_referral_click\(text,text\) to service_role/);
});


test("referral conversion trigger supports successful payment inserts and status updates", () => {
  const migration = read("../supabase/migrations/20261227170322_prime_referral_payment_insert_support.sql");
  assert.match(migration, /after insert or update of status on public\.pro_payments/i);
  assert.match(migration, /if tg_op='UPDATE' then/i);
  assert.match(migration, /coalesce\(new\.reference,''\) like 'TEST-%'/);
  assert.match(migration, /coalesce\(p\.reference,''\) not like 'TEST-%'/);
});


test("automatic payment refunds unwind stacked referral grants and exclude fully refunded payments", () => {
  const migration = read("../supabase/migrations/20261227170956_prime_referral_stacked_refund_reversal.sql");
  assert.match(migration, /select min\(created_at\) into grant_created/);
  assert.match(migration, /created_at>=grant_created/);
  assert.match(migration, /coalesce\(new\.refunded_kobo,0\)>=new\.amount_kobo/);
  assert.match(migration, /coalesce\(p\.refunded_kobo,0\)<p\.amount_kobo/);
});


test("check-in admin dashboard aggregates full history in SQL instead of truncating at 50,000 rows", () => {
  const admin = read("../api/admin.js");
  const migration = read("../supabase/migrations/20261227171146_prime_checkin_admin_aggregate_dashboard.sql");
  assert.ok(admin.includes("/rest/v1/rpc/prime_get_checkin_admin_dashboard"));
  const checkinAdmin = admin.slice(admin.indexOf('async checkin_admin_get'), admin.indexOf('async checkin_admin_config_set'));
  assert.ok(checkinAdmin.includes('/rest/v1/rpc/prime_get_checkin_admin_dashboard'));
  assert.doesNotMatch(checkinAdmin, /offset<50000/);
  assert.ok(migration.includes("count(distinct user_id)"));
  assert.ok(migration.includes("Africa/Lagos"));
  assert.ok(migration.includes("longest_streak"));
});


test("referral rewards require verified student accounts and catch a prior verified paid purchase", () => {
  const migration = read("../supabase/migrations/20261227171254_prime_verified_referral_conversion.sql");
  assert.match(migration, /where referred_user_id=new\.user_id and status='verified'/);
  assert.match(migration, /if became_verified then/);
  assert.match(migration, /p\.verified_at is not null and p\.paid_at is not null/);
  assert.match(migration, /coalesce\(p\.refunded_kobo,0\)<p\.amount_kobo/);
});


test("late OAuth referral attribution can capture an earlier verified paid purchase", () => {
  const migration = read("../supabase/migrations/20261227171358_prime_delayed_referral_attribution_conversion.sql");
  assert.match(migration, /if confirmed is not null then/);
  assert.match(migration, /p\.verified_at is not null and p\.paid_at is not null/);
  assert.match(migration, /where id=inserted_id and status='verified'/);
  assert.match(migration, /coalesce\(p\.refunded_kobo,0\)<p\.amount_kobo/);
});


test("final referral guard excludes test accounts and requires verified eligible payments", () => {
  const migration = read("../supabase/migrations/20261227171626_prime_referral_final_eligibility_guard.sql");
  assert.match(migration, /prime_is_referral_test_account/);
  assert.match(migration, /premium_preview_emails/);
  assert.match(migration, /pro_test_emails/);
  assert.match(migration, /where referred_user_id=new\.user_id and status='verified'/);
  assert.match(migration, /coalesce\(new\.refunded_kobo,0\)>=new\.amount_kobo/);
  assert.match(migration, /coalesce\(p\.refunded_kobo,0\)<p\.amount_kobo/);
  assert.match(migration, /created_at>=grant_created/);
});
