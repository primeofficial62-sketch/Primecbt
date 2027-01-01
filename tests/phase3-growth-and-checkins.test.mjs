import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { handleReferrals } from "../src/handlers/referrals.mjs";
import { handleCheckins } from "../src/handlers/check-ins.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

function makeReferralDb(options = {}) {
  const calls = [];
  const code = options.code || "a".repeat(32);
  const userId = options.userId || "11111111-1111-4111-8111-111111111111";
  const ownerId = options.ownerId || "22222222-2222-4222-8222-222222222222";
  return {
    calls,
    prepare(sql) {
      const normalized = String(sql).replace(/\s+/g, " ").trim();
      const statement = {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ method: "first", sql: normalized, values: this.values });
          if (normalized.includes("FROM referral_codes WHERE code=")) return options.codeRow === null ? null : { id: "referral-code-id", owner_auth_user_id: ownerId };
          if (normalized.includes("FROM referral_codes WHERE owner_auth_user_id=")) return { id: "referral-code-id", code };
          if (normalized.includes("AS clicks")) return { clicks: 3, registrations: 1, verified: 1, conversions: 0, pending_rewards: 0, rewards_delivered: 0, reward_points: 0 };
          if (normalized.includes("FROM referrals WHERE referred_auth_user_id=")) return options.existingReferral ? { id: "existing-referral" } : null;
          return null;
        },
        async all() { calls.push({ method: "all", sql: normalized, values: this.values }); return { results: [] }; },
        async run() { calls.push({ method: "run", sql: normalized, values: this.values }); return { success: true, meta: { changes: 1 } }; }
      };
      return statement;
    }
  };
}

test("anonymous referral clicks are SHA-256 hashed and deduplicated in D1", async () => {
  const db = makeReferralDb();
  const request = new Request("https://prime-cbt.name.ng/api/referrals", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "click", code: "a".repeat(32), visitor_key: "a1b2c3d4-e5f6-a7b8-c9d0-e1f2a3b4c5d6" })
  });
  const response = await handleReferrals(request, { DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  const insert = db.calls.find(call => call.method === "run" && call.sql.includes("INSERT INTO referral_clicks"));
  assert.ok(insert);
  assert.equal(insert.values[1], "referral-code-id");
  assert.match(insert.values[2], /^[a-f0-9]{64}$/);
  assert.notEqual(insert.values[2], "a1b2c3d4-e5f6-a7b8-c9d0-e1f2a3b4c5d6");
  assert.match(insert.sql, /ON CONFLICT\(referral_code_id,visitor_hash\)/);
});

test("referral dashboard validates Supabase Auth but reads all referral data from D1", async () => {
  const original = globalThis.fetch, db = makeReferralDb();
  const calls = [];
  try {
    globalThis.fetch = async (url, options = {}) => {
      calls.push({ url: String(url), headers: options.headers || {} });
      assert.ok(String(url).endsWith("/auth/v1/user"));
      assert.equal(options.headers.Authorization, "Bearer student-session");
      return new Response(JSON.stringify({ id: "11111111-1111-4111-8111-111111111111" }), { status: 200 });
    };
    const request = new Request("https://prime-cbt.name.ng/api/referrals", { headers: { authorization: "Bearer student-session" } });
    const response = await handleReferrals(request, {
      DB: db, SUPABASE_URL: "https://auth.example", SUPABASE_PUBLISHABLE_KEY: "public-key"
    });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.referral_url, "https://prime-cbt.name.ng/signup?ref=" + "a".repeat(32));
    assert.equal(result.stats.clicks, 3);
    assert.deepEqual(result.referrals, []);
    assert.equal(calls.length, 1);
    assert.ok(db.calls.some(call => call.sql.includes("FROM referral_clicks")));
    assert.ok(db.calls.some(call => call.sql.includes("FROM referrals")));
  } finally { globalThis.fetch = original; }
});

test("referral attribution is authenticated, one-time and persisted in D1", async () => {
  const original = globalThis.fetch, db = makeReferralDb({ ownerId: "referrer-user" });
  let authCalls = 0;
  try {
    globalThis.fetch = async (url, options = {}) => {
      authCalls++;
      assert.ok(String(url).endsWith("/auth/v1/user"));
      assert.equal(options.headers.Authorization, "Bearer student-session");
      return new Response(JSON.stringify({ id: "new-student-user" }), { status: 200 });
    };
    const request = new Request("https://prime-cbt.name.ng/api/referrals", {
      method: "POST", headers: { authorization: "Bearer student-session", "content-type": "application/json" },
      body: JSON.stringify({ action: "attribute", code: "a".repeat(32) })
    });
    const response = await handleReferrals(request, {
      DB: db, SUPABASE_URL: "https://auth.example", SUPABASE_PUBLISHABLE_KEY: "public-key"
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, attributed: true });
    assert.equal(authCalls, 1);
    const insert = db.calls.find(call => call.method === "run" && call.sql.includes("INSERT INTO referrals"));
    assert.ok(insert);
    assert.equal(insert.values[2], "referrer-user");
    assert.equal(insert.values[3], "new-student-user");
  } finally { globalThis.fetch = original; }
});

test("referral endpoints fail closed when D1 is unavailable", async () => {
  const response = await handleReferrals(new Request("https://prime-cbt.name.ng/api/referrals"), {});
  assert.equal(response.status, 503);
});
test("D1 Daily Check-in GET and POST use the signed-in user's Auth session and prevent duplicate points", async () => {
  const original = globalThis.fetch;
  const rows = [];
  const calls = [];
  const db = {
    prepare(sql) {
      calls.push(sql);
      let values = [];
      return {
        bind(...nextValues) { values = nextValues; return this; },
        all() { return { results: rows.map(row => ({ ...row })) }; },
        first() { return { total: rows.reduce((sum, row) => sum + row.points_awarded, 0) }; },
        run() {
          const [id, authUserId, checkinDate, points] = values;
          const exists = rows.some(row => row.auth_user_id === authUserId && row.checkin_date === checkinDate);
          if (!exists) rows.push({ id, auth_user_id: authUserId, checkin_date: checkinDate, points_awarded: points });
          return { meta: { changes: exists ? 0 : 1 } };
        }
      };
    }
  };
  let authCalls = 0;
  try {
    globalThis.fetch = async (url, options = {}) => {
      authCalls += 1;
      assert.ok(String(url).endsWith("/auth/v1/user"));
      assert.equal(options.headers.Authorization, "Bearer student-session");
      assert.notEqual(options.headers.apikey, "service-role-test");
      return new Response(JSON.stringify({ id: "22222222-2222-4222-8222-222222222222" }), { status: 200 });
    };
    const env = { DB: db };
    const get = await handleCheckins(new Request("https://prime-cbt.name.ng/api/check-ins", {
      headers: { authorization: "Bearer student-session" }
    }), env);
    const getData = await get.json();
    assert.equal(get.status, 200);
    assert.equal(getData.points_per_day, 10);
    assert.equal(getData.total_points, 0);
    assert.equal(getData.checked_in_today, false);

    const postRequest = () => new Request("https://prime-cbt.name.ng/api/check-ins", {
      method: "POST", headers: { authorization: "Bearer student-session", "content-type": "application/json" },
      body: JSON.stringify({ action: "checkin" })
    });
    const post = await handleCheckins(postRequest(), env);
    const postData = await post.json();
    assert.equal(post.status, 200);
    assert.equal(postData.points_awarded, 10);
    assert.equal(postData.checked_in_today, true);
    assert.equal(postData.total_points, 10);

    const duplicate = await handleCheckins(postRequest(), env);
    const duplicateData = await duplicate.json();
    assert.equal(duplicateData.already_checked_in, true);
    assert.equal(duplicateData.points_awarded, 0);
    assert.equal(duplicateData.total_points, 10);
    assert.equal(rows.length, 1);
    assert.equal(authCalls, 3);
    assert.ok(calls.every(sql => sql.includes("daily_checkins")));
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

test("Home and Profile expose the D1 Daily Check-in feature without mixing points into XP", () => {
  const home = read("../home.html");
  const profile = read("../profile.html");
  const checkinApi = read("../src/handlers/check-ins.mjs");
  const dailyCheckin = read("../daily-checkin.js");
  const sharedNav = read("../nav.js");
  assert.match(home, /href="refer-a-friend\\.html"/);
  assert.match(home, /daily-checkin\\.js/);
  assert.match(profile, /refer-a-friend\\.html/);
  assert.match(profile, /my-checkins\\.html/);
  assert.match(checkinApi, /daily_checkins/);
  assert.match(checkinApi, /POINTS_PER_DAY = 10/);
  assert.doesNotMatch(checkinApi, /profiles.*xp|xp.*profiles|prime_daily_checkin/);
  assert.match(sharedNav, /daily-checkin\\.js/);
  assert.match(dailyCheckin, /ensureSharedAuth/);
  assert.match(dailyCheckin, /waitForInitialSession/);
  assert.doesNotMatch(dailyCheckin, /sb-ibuqvaqlkpcqqreybiec-auth-token/);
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
