// Paystack checkout and verification backed by Cloudflare D1.
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const SITE_URL = "https://prime-cbt.name.ng";
const FEATURE_KEYS = ["practice_unlimited", "mock_unlimited", "ai_tutor_access", "pdf_practice"];
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in before starting payment.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const key = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY);
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id || !user?.email) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
async function setting(db, key, fallback) {
  const row = await db.prepare("SELECT setting_value_json FROM app_settings WHERE setting_key=?1").bind(key).first();
  if (!row?.setting_value_json) return fallback;
  try { return JSON.parse(row.setting_value_json); } catch { return fallback; }
}
async function planFor(db, code) {
  const catalog = await setting(db, "premium_plan_catalog", {
    currency: "NGN",
    plans: [
      { code: "basic", amount_minor: 0, duration_months: 0 },
      { code: "pro", amount_minor: 150000, duration_months: 1 },
      { code: "elite", amount_minor: 300000, duration_months: 3 }
    ]
  });
  return (catalog.plans || []).find(plan => plan.code === code) || null;
}
async function paymentSecret(env, db, email) {
  const modeValue = await setting(db, "premium_payment_mode", "live");
  const testEmails = await setting(db, "premium_test_emails", []);
  const isTest = String(modeValue).toLowerCase() === "test" ||
    (Array.isArray(testEmails) && testEmails.map(x => String(x).toLowerCase()).includes(String(email).toLowerCase()));
  const secret = isTest ? env.PAYSTACK_TEST_SECRET_KEY : env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new HttpError(503, isTest
    ? "Paystack test checkout is not configured in Cloudflare."
    : "Paystack live checkout is not configured in Cloudflare.");
  return { secret, mode: isTest ? "test" : "live" };
}
function addMonths(date, months) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}
async function paystackVerify(secret, reference) {
  const response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), {
    headers: { Authorization: "Bearer " + secret },
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.status !== true || !payload?.data) throw new HttpError(502, "Paystack could not verify this transaction yet.");
  return payload.data;
}
async function verifyAndApply(env, reference, source, forcedSecret = "") {
  const db = env.DB;
  const transaction = await db.prepare(
    "SELECT id,auth_user_id,subscription_id,amount_minor,currency,status,metadata_json " +
    "FROM payment_transactions WHERE provider='paystack' AND provider_reference=?1 LIMIT 1"
  ).bind(reference).first();
  if (!transaction) throw new HttpError(404, "Payment reference was not found.");
  if (transaction.status === "successful" && transaction.subscription_id) {
    return { success: true, already_processed: true, subscription_id: transaction.subscription_id };
  }
  let metadata = {};
  try { metadata = JSON.parse(transaction.metadata_json || "{}"); } catch {}
  const secret = forcedSecret || (metadata.payment_mode === "test" ? env.PAYSTACK_TEST_SECRET_KEY : env.PAYSTACK_SECRET_KEY);
  if (!secret) throw new HttpError(503, "The Paystack verification key is not configured in Cloudflare.");
  const payment = await paystackVerify(secret, reference);
  const valid = payment.status === "success" &&
    payment.reference === reference &&
    Number(payment.amount) === Number(transaction.amount_minor) &&
    String(payment.currency || "").toUpperCase() === String(transaction.currency || "NGN").toUpperCase();
  const verifiedAt = new Date().toISOString();
  const verificationId = crypto.randomUUID();
  if (!valid) {
    const status = payment.status === "success" ? "disputed" : "failed";
    await db.batch([
      db.prepare("UPDATE payment_transactions SET status=?1,updated_at=?2 WHERE id=?3 AND status<>'successful'")
        .bind(status, verifiedAt, transaction.id),
      db.prepare("INSERT INTO payment_verifications (id,transaction_id,verification_source,verification_status,verified_amount_minor,verified_currency,provider_payload_json,verified_at) VALUES (?1,?2,?3,'rejected',?4,?5,?6,?7)")
        .bind(verificationId, transaction.id, source, Number(payment.amount || 0), String(payment.currency || ""), JSON.stringify(payment), verifiedAt)
    ]);
    throw new HttpError(402, "The payment could not be verified against the expected amount and currency.");
  }
  const planCode = String(metadata.plan_code || "");
  const plan = await planFor(db, planCode);
  if (!plan || !["pro", "elite"].includes(planCode) || Number(plan.amount_minor) !== Number(transaction.amount_minor)) {
    await db.prepare("UPDATE payment_transactions SET status='disputed',updated_at=?1 WHERE id=?2")
      .bind(verifiedAt, transaction.id).run();
    throw new HttpError(409, "The purchased plan no longer matches the payment record. Contact support.");
  }
  const existing = await db.prepare(
    "SELECT id FROM subscriptions WHERE external_reference=?1 LIMIT 1"
  ).bind(reference).first();
  if (existing?.id) {
    await db.prepare("UPDATE payment_transactions SET status='successful',subscription_id=?1,updated_at=?2 WHERE id=?3")
      .bind(existing.id, verifiedAt, transaction.id).run();
    return { success: true, already_processed: true, subscription_id: existing.id };
  }
  const active = await db.prepare(
    "SELECT id,ends_at FROM subscriptions WHERE auth_user_id=?1 AND status='active' " +
    "AND (starts_at IS NULL OR starts_at<=?2) AND (ends_at IS NULL OR ends_at>?2) ORDER BY created_at DESC LIMIT 1"
  ).bind(transaction.auth_user_id, verifiedAt).first();
  const subscriptionId = crypto.randomUUID();
  // A plan purchased while another is active starts immediately after the current term.
  const activeEnd = active?.ends_at && Date.parse(active.ends_at) > Date.parse(verifiedAt) ? active.ends_at : verifiedAt;
  const startsAt = activeEnd;
  const endsAt = addMonths(new Date(startsAt), Number(plan.duration_months)).toISOString();
  const entitlementIds = FEATURE_KEYS.map(() => crypto.randomUUID());
  const statements = [
    db.prepare("INSERT INTO subscriptions (id,auth_user_id,plan_code,status,starts_at,ends_at,source,external_reference,metadata_json) VALUES (?1,?2,?3,'active',?4,?5,'paystack',?6,?7)")
      .bind(subscriptionId, transaction.auth_user_id, planCode, startsAt, endsAt, reference, JSON.stringify({ provider: "paystack", payment_mode: metadata.payment_mode || "live" })),
    db.prepare("UPDATE payment_transactions SET status='successful',subscription_id=?1,updated_at=?2 WHERE id=?3 AND status IN ('initiated','pending','failed')")
      .bind(subscriptionId, verifiedAt, transaction.id),
    db.prepare("INSERT INTO payment_verifications (id,transaction_id,verification_source,verification_status,verified_amount_minor,verified_currency,provider_payload_json,verified_at) VALUES (?1,?2,?3,'verified',?4,?5,?6,?7)")
      .bind(verificationId, transaction.id, source, Number(payment.amount), String(payment.currency), JSON.stringify(payment), verifiedAt)
  ];
  for (let i = 0; i < FEATURE_KEYS.length; i++) {
    statements.push(
      db.prepare("INSERT OR IGNORE INTO premium_entitlements (id,auth_user_id,entitlement_key,source_type,source_id,status,starts_at,ends_at,metadata_json) VALUES (?1,?2,?3,'subscription',?4,'active',?5,?6,?7)")
        .bind(entitlementIds[i], transaction.auth_user_id, FEATURE_KEYS[i], subscriptionId, startsAt, endsAt, JSON.stringify({ plan_code: planCode }))
    );
  }
  await db.batch(statements);
  return { success: true, already_processed: false, subscription_id: subscriptionId, plan_code: planCode, ends_at: endsAt };
}
async function initializePayment(request, env) {
  const user = await authenticate(request, env);
  const body = await request.json().catch(() => ({}));
  const planCode = String(body.plan_code || "").toLowerCase();
  if (!["pro", "elite"].includes(planCode)) throw new HttpError(400, "Choose a valid paid plan.");
  const plan = await planFor(env.DB, planCode);
  if (!plan || Number(plan.amount_minor) <= 0 || !Number(plan.duration_months)) throw new HttpError(400, "This plan is not available for checkout.");
  const { secret, mode } = await paymentSecret(env, env.DB, user.email);
  const now = new Date();
  const pending = await env.DB.prepare(
    "SELECT id,provider_reference,created_at,metadata_json FROM payment_transactions " +
    "WHERE auth_user_id=?1 AND provider='paystack' AND purpose='premium_subscription' " +
    "AND status IN ('initiated','pending') ORDER BY created_at DESC LIMIT 1"
  ).bind(user.id).first();
  if (pending?.id) {
    const age = now.getTime() - Date.parse(pending.created_at || 0);
    if (Number.isFinite(age) && age > 30 * 60 * 1000) {
      await env.DB.prepare("UPDATE payment_transactions SET status='failed',updated_at=?1 WHERE id=?2 AND status IN ('initiated','pending')")
        .bind(now.toISOString(), pending.id).run();
    } else {
      let pendingMeta = {};
      try { pendingMeta = JSON.parse(pending.metadata_json || "{}"); } catch {}
      if (pendingMeta.plan_code === planCode && pendingMeta.authorization_url) {
        return { authorization_url: pendingMeta.authorization_url, reference: pending.provider_reference, plan_code: planCode, resumed: true };
      }
      throw new HttpError(409, "You already have a checkout in progress. Complete it or wait 30 minutes before starting another.");
    }
  }
  const reference = "PRIME_" + Date.now() + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const transactionId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const metadata = { plan_code: planCode, duration_months: Number(plan.duration_months), payment_mode: mode };
  try {
    await env.DB.prepare(
      "INSERT INTO payment_transactions (id,auth_user_id,provider,provider_reference,amount_minor,currency,status,purpose,metadata_json) " +
      "VALUES (?1,?2,'paystack',?3,?4,'NGN','initiated','premium_subscription',?5)"
    ).bind(transactionId, user.id, reference, Number(plan.amount_minor), JSON.stringify(metadata)).run();
  } catch (error) {
    const open = await env.DB.prepare(
      "SELECT provider_reference,metadata_json FROM payment_transactions WHERE auth_user_id=?1 AND provider='paystack' " +
      "AND purpose='premium_subscription' AND status IN ('initiated','pending') ORDER BY created_at DESC LIMIT 1"
    ).bind(user.id).first();
    let openMeta = {};
    try { openMeta = JSON.parse(open?.metadata_json || "{}"); } catch {}
    if (openMeta.plan_code === planCode && openMeta.authorization_url) {
      return { authorization_url: openMeta.authorization_url, reference: open.provider_reference, plan_code: planCode, resumed: true };
    }
    throw new HttpError(409, "A Premium checkout is already being created. Please retry in a moment.");
  }
  const callbackUrl = SITE_URL + "/premium.html?payment_ref=" + encodeURIComponent(reference);
  const response = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: "Bearer " + secret, "content-type": "application/json" },
    body: JSON.stringify({
      email: user.email,
      amount: Number(plan.amount_minor),
      currency: "NGN",
      reference,
      callback_url: callbackUrl,
      metadata: { auth_user_id: user.id, transaction_id: transactionId, plan_code: planCode }
    }),
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.status !== true || !payload?.data?.authorization_url) {
    await env.DB.prepare("UPDATE payment_transactions SET status='failed',updated_at=?1 WHERE id=?2")
      .bind(new Date().toISOString(), transactionId).run();
    throw new HttpError(502, "Paystack could not start checkout. Please try again.");
  }
  metadata.authorization_url = payload.data.authorization_url;
  metadata.access_code = payload.data.access_code || null;
  await env.DB.prepare("UPDATE payment_transactions SET status='pending',updated_at=?1,metadata_json=?2 WHERE id=?3")
    .bind(new Date().toISOString(), JSON.stringify(metadata), transactionId).run();
  return { authorization_url: payload.data.authorization_url, reference, plan_code: planCode };
}
async function verifySignature(secret, rawBody, signature) {
  if (!secret || !signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const expected = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
async function handleWebhook(request, env) {
  const rawBody = await request.text();
  let event;
  try { event = JSON.parse(rawBody); } catch { throw new HttpError(400, "Invalid webhook payload."); }
  const reference = String(event?.data?.reference || "");
  if (!reference) return json({ received: true, ignored: true });
  const transaction = await env.DB.prepare(
    "SELECT metadata_json FROM payment_transactions WHERE provider='paystack' AND provider_reference=?1 LIMIT 1"
  ).bind(reference).first();
  if (!transaction) return json({ received: true, ignored: true });
  let metadata = {};
  try { metadata = JSON.parse(transaction.metadata_json || "{}"); } catch {}
  const secret = metadata.payment_mode === "test" ? env.PAYSTACK_TEST_SECRET_KEY : env.PAYSTACK_SECRET_KEY;
  const signature = request.headers.get("x-paystack-signature") || "";
  if (!await verifySignature(secret, rawBody, signature)) throw new HttpError(401, "Invalid Paystack signature.");
  if (event.event !== "charge.success") return json({ received: true, ignored: true });
  const result = await verifyAndApply(env, reference, "paystack_webhook", secret);
  return json({ received: true, processed: true, result });
}
export async function handlePayments(request, env) {
  try {
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Payment storage is unavailable.");
    const path = new URL(request.url).pathname.replace(/\/$/, "");
    if (path === "/api/payments/webhook") {
      if (request.method !== "POST") throw new HttpError(405, "Method not allowed.");
      return await handleWebhook(request, env);
    }
    if (request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    if (path === "/api/payments/init") return json(await initializePayment(request, env));
    if (path === "/api/payments/verify") {
      const user = await authenticate(request, env);
      const body = await request.json().catch(() => ({}));
      const reference = String(body.reference || "").trim();
      if (!reference || reference.length > 120) throw new HttpError(400, "A valid payment reference is required.");
      const owned = await env.DB.prepare(
        "SELECT auth_user_id FROM payment_transactions WHERE provider='paystack' AND provider_reference=?1 LIMIT 1"
      ).bind(reference).first();
      if (!owned || owned.auth_user_id !== user.id) throw new HttpError(404, "Payment reference was not found.");
      return json(await verifyAndApply(env, reference, "student"));
    }
    throw new HttpError(404, "Payment route not found.");
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME Paystack error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Payment service is temporarily unavailable." }, status);
  }
}
