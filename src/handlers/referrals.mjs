// PRIME CBT referral attribution and dashboard API backed by Cloudflare D1.
// Supabase is used only to validate the bearer session; referral records live in D1.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const BASE_URL = "https://prime-cbt.name.ng";
const randomHex = (length = 16) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
};
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Sign in to access your referral dashboard.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY;
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
async function ensureProfile(db, user) {
  const metadata = user.user_metadata || {};
  const displayName = String(metadata.full_name || metadata.name || metadata.display_name || "").trim().slice(0, 160) || null;
  await db.prepare("INSERT INTO student_profiles (auth_user_id,display_name) VALUES (?1,?2) ON CONFLICT(auth_user_id) DO NOTHING")
    .bind(user.id, displayName).run();
}
async function getOrCreateCode(db, userId) {
  let row = await db.prepare("SELECT id,code FROM referral_codes WHERE owner_auth_user_id=?1 AND status='active' ORDER BY created_at LIMIT 1").bind(userId).first();
  if (row) return row;
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = crypto.randomUUID(), code = randomHex(16);
    try {
      await db.prepare("INSERT INTO referral_codes (id,owner_auth_user_id,code,status) VALUES (?1,?2,?3,'active')").bind(id,userId,code).run();
      return { id, code };
    } catch (error) {
      row = await db.prepare("SELECT id,code FROM referral_codes WHERE owner_auth_user_id=?1 AND status='active' ORDER BY created_at LIMIT 1").bind(userId).first();
      if (row) return row;
      if (attempt === 2) throw error;
    }
  }
  throw new HttpError(503, "Could not create your referral link. Please try again.");
}
async function dashboard(db, userId, code) {
  const stats = await db.prepare(
    "SELECT " +
    "(SELECT COALESCE(SUM(c.click_count),0) FROM referral_clicks c JOIN referral_codes rc ON rc.id=c.referral_code_id WHERE rc.owner_auth_user_id=?1) AS clicks," +
    "(SELECT COUNT(*) FROM referrals r WHERE r.referrer_auth_user_id=?1 AND r.status IN ('registered','converted')) AS registrations," +
    "(SELECT COUNT(*) FROM referrals r JOIN student_profiles sp ON sp.auth_user_id=r.referred_auth_user_id WHERE r.referrer_auth_user_id=?1 AND sp.verification_status='verified') AS verified," +
    "(SELECT COUNT(*) FROM referrals r WHERE r.referrer_auth_user_id=?1 AND r.status='converted') AS conversions," +
    "(SELECT COUNT(*) FROM referral_rewards rw JOIN referrals r ON r.id=rw.referral_id WHERE r.referrer_auth_user_id=?1 AND rw.status IN ('pending','approved')) AS pending_rewards," +
    "(SELECT COUNT(*) FROM referral_rewards rw JOIN referrals r ON r.id=rw.referral_id WHERE r.referrer_auth_user_id=?1 AND rw.status='delivered') AS rewards_delivered," +
    "(SELECT COALESCE(SUM(rw.reward_points),0) FROM referral_rewards rw JOIN referrals r ON r.id=rw.referral_id WHERE r.referrer_auth_user_id=?1 AND rw.status IN ('approved','delivered')) AS reward_points"
  ).bind(userId).first();
  const result = await db.prepare(
    "SELECT COALESCE(sp.display_name,'PRIME CBT student') AS name,r.status,COALESCE(rw.status,'not eligible') AS reward_status,rw.reward_type,rw.reward_value " +
    "FROM referrals r LEFT JOIN student_profiles sp ON sp.auth_user_id=r.referred_auth_user_id " +
    "LEFT JOIN referral_rewards rw ON rw.referral_id=r.id WHERE r.referrer_auth_user_id=?1 ORDER BY r.created_at DESC LIMIT 100"
  ).bind(userId).all();
  return { code: code.code, referral_url: BASE_URL + "/signup?ref=" + encodeURIComponent(code.code), stats: stats || {}, referrals: result?.results || [] };
}
async function attributeReferral(db, userId, code) {
  const referralCode = await db.prepare("SELECT id,owner_auth_user_id FROM referral_codes WHERE code=?1 AND status='active' LIMIT 1").bind(code).first();
  if (!referralCode || referralCode.owner_auth_user_id === userId) return { ok: false, attributed: false, reason: "invalid_or_self_referral" };
  const existing = await db.prepare("SELECT id FROM referrals WHERE referred_auth_user_id=?1 LIMIT 1").bind(userId).first();
  if (existing) return { ok: true, attributed: false, reason: "already_attributed" };
  try {
    await db.prepare("INSERT INTO referrals (id,referral_code_id,referrer_auth_user_id,referred_auth_user_id,status,registered_at) VALUES (?1,?2,?3,?4,'registered',strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
      .bind(crypto.randomUUID(),referralCode.id,referralCode.owner_auth_user_id,userId).run();
    return { ok: true, attributed: true };
  } catch (error) {
    const duplicate = await db.prepare("SELECT id FROM referrals WHERE referred_auth_user_id=?1 LIMIT 1").bind(userId).first();
    if (duplicate) return { ok: true, attributed: false, reason: "already_attributed" };
    throw error;
  }
}
export async function handleReferrals(request, env) {
  try {
    if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Referral database is temporarily unavailable.");
    const db = env.DB;
    if (request.method === "GET") {
      const user = await authenticate(request, env);
      await ensureProfile(db, user);
      const code = await getOrCreateCode(db, user.id);
      return json(await dashboard(db, user.id, code));
    }
    const body = await request.json().catch(() => ({})), action = String(body.action || "");
    if (action === "click") {
      const code = String(body.code || "").trim().toLowerCase(), visitorKey = String(body.visitor_key || "");
      if (!/^[a-f0-9]{24,64}$/.test(code) || !/^[a-f0-9-]{16,80}$/i.test(visitorKey)) return json({ ok: false }, 400);
      const referralCode = await db.prepare("SELECT id FROM referral_codes WHERE code=?1 AND status='active' LIMIT 1").bind(code).first();
      if (!referralCode) return json({ ok: false });
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(visitorKey));
      const visitorHash = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
      await db.prepare(
        "INSERT INTO referral_clicks (id,referral_code_id,visitor_hash) VALUES (?1,?2,?3) " +
        "ON CONFLICT(referral_code_id,visitor_hash) DO UPDATE SET last_clicked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),click_count=click_count+1"
      ).bind(crypto.randomUUID(),referralCode.id,visitorHash).run();
      return json({ ok: true });
    }
    if (action === "attribute") {
      const user = await authenticate(request, env), code = String(body.code || "").trim().toLowerCase();
      if (!/^[a-f0-9]{24,64}$/.test(code)) throw new HttpError(400, "This referral link is invalid.");
      await ensureProfile(db, user);
      return json(await attributeReferral(db,user.id,code));
    }
    throw new HttpError(400, "Unknown referral action.");
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME referral API error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Referral services are temporarily unavailable." }, status);
  }
}
