// PRIME CBT Premium catalogue and current entitlement state (Cloudflare D1).
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const DEFAULT_CATALOG = {
  currency: "NGN",
  plans: [
    { code: "basic", name: "Basic", amount_minor: 0, duration_months: 0 },
    { code: "pro", name: "Pro", amount_minor: 150000, duration_months: 1 },
    { code: "elite", name: "Elite", amount_minor: 300000, duration_months: 3 }
  ]
};
const BENEFITS = {
  basic: ["10 questions per practice or mock session", "Standard learning materials", "Progress tracking"],
  pro: ["Unlimited practice and mock exams", "AI Tutor and PDF practice", "Detailed learning progress"],
  elite: ["Unlimited practice and mock exams", "AI Tutor and PDF practice", "Extended premium access for 3 months"]
};
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to view your Premium plan.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const key = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY);
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
async function setting(db, key, fallback) {
  const row = await db.prepare("SELECT setting_value_json FROM app_settings WHERE setting_key=?1").bind(key).first();
  if (!row?.setting_value_json) return fallback;
  try { return JSON.parse(row.setting_value_json); } catch { return fallback; }
}
function priceLabel(amountMinor, currency = "NGN") {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0 })
    .format(Number(amountMinor || 0) / 100);
}
export async function handlePremium(request, env) {
  try {
    if (request.method !== "GET") throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Premium data is unavailable.");
    const user = await authenticate(request, env);
    const [catalogValue, modeValue, testEmails] = await Promise.all([
      setting(env.DB, "premium_plan_catalog", DEFAULT_CATALOG),
      setting(env.DB, "premium_payment_mode", "live"),
      setting(env.DB, "premium_test_emails", [])
    ]);
    const catalog = catalogValue && Array.isArray(catalogValue.plans) ? catalogValue : DEFAULT_CATALOG;
    const currency = String(catalog.currency || "NGN").toUpperCase();
    const now = new Date().toISOString();
    const [subscription, upcomingSubscription] = await Promise.all([
      env.DB.prepare(
        "SELECT id,plan_code,status,starts_at,ends_at,created_at FROM subscriptions " +
        "WHERE auth_user_id=?1 AND status='active' AND (starts_at IS NULL OR starts_at<=?2) " +
        "AND (ends_at IS NULL OR ends_at>?2) ORDER BY created_at DESC LIMIT 1"
      ).bind(user.id, now).first(),
      env.DB.prepare(
        "SELECT id,plan_code,status,starts_at,ends_at,created_at FROM subscriptions " +
        "WHERE auth_user_id=?1 AND status='active' AND starts_at>?2 ORDER BY starts_at ASC LIMIT 1"
      ).bind(user.id, now).first()
    ]);
    const entitlements = await env.DB.prepare(
      "SELECT entitlement_key,ends_at FROM premium_entitlements WHERE auth_user_id=?1 AND status='active' " +
      "AND (starts_at IS NULL OR starts_at<=?2) AND (ends_at IS NULL OR ends_at>?2) ORDER BY entitlement_key"
    ).bind(user.id, now).all();
    const paymentMode = String(modeValue || "live").toLowerCase() === "test" ? "test" : "live";
    const email = String(user.email || "").trim().toLowerCase();
    const isTestEmail = Array.isArray(testEmails) && testEmails.map(x => String(x).toLowerCase()).includes(email);
    const mode = isTestEmail ? "test" : paymentMode;
    const paymentAvailable = mode === "test"
      ? Boolean(env.PAYSTACK_TEST_SECRET_KEY)
      : Boolean(env.PAYSTACK_SECRET_KEY);
    const plans = catalog.plans.map(plan => ({
      ...plan,
      currency,
      price_label: Number(plan.amount_minor || 0) === 0 ? "Free" : priceLabel(plan.amount_minor, currency),
      duration_label: Number(plan.duration_months || 0) === 1 ? "per month" :
        Number(plan.duration_months || 0) === 3 ? "for 3 months" : "Free",
      benefits: BENEFITS[String(plan.code)] || []
    }));
    return json({
      plans,
      current_plan: subscription?.plan_code || "basic",
      subscription: subscription || null,
      upcoming_subscription: upcomingSubscription || null,
      entitlements: (entitlements.results || []).map(row => row.entitlement_key),
      payment_available: paymentAvailable,
      payment_mode: mode
    });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME Premium catalogue error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Premium plans are temporarily unavailable." }, status);
  }
}
