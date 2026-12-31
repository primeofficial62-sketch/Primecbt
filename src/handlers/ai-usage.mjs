// PRIME CBT AI usage gate backed by Cloudflare D1.
// Supabase is used only to verify the bearer token through the new Auth project.
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const AI_FEATURES = [
  "ai_tutor","learn_ai_tutor","ai_summaries","learn_ai_summaries",
  "ai_flashcards","learn_ai_flashcards","ai_quiz_me","ai_mind_maps",
  "audio_explainer","ai_video_recommendations","ai_image_understanding",
  "ai_pdf_explanations","advanced_performance_insights","smart_revision_planner",
  "learn_mastery_tests","learn_exam_insights","learn_personalised_learning"
];
const BASIC_AI_FEATURES = new Set(AI_FEATURES);
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const dayKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return value.year + "-" + value.month + "-" + value.day;
};
const dayStartIso = (key) => new Date(key + "T00:00:00+01:00").toISOString();
const parseJson = (value, fallback = {}) => {
  if (value && typeof value === "object") return value;
  try { return JSON.parse(String(value || "")); } catch { return fallback; }
};
async function authenticate(request, env) {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : authHeader.trim();
  if (!token) return { error: json({ error: "Please sign in to use PRIME AI.", code: "AUTH_REQUIRED" }, 401) };
  const rawUrl = String(env.SUPABASE_AUTH_URL || AUTH_URL);
  const url = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  // Never permit the retired Supabase project or any arbitrary data endpoint here.
  if (url !== AUTH_URL) return { error: json({ error: "Authentication is not configured for the current PRIME CBT Auth project.", code: "AUTH_CONFIGURATION_INVALID" }, 503) };
  const key = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || AUTH_KEY);
  try {
    const response = await fetch(url + "/auth/v1/user", {
      headers: { apikey: key, authorization: "Bearer " + token },
      signal: AbortSignal.timeout(8000)
    });
    const user = await response.json().catch(() => null);
    if (!response.ok || !user?.id) return { error: json({ error: "Your session could not be verified. Please sign in again.", code: "AUTH_REQUIRED" }, 401) };
    return { user, token };
  } catch {
    return { error: json({ error: "Authentication is temporarily unavailable.", code: "AUTH_UNAVAILABLE" }, 503) };
  }
}
async function accessState(db, user) {
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO student_profiles (auth_user_id,display_name) VALUES (?1,?2) ON CONFLICT(auth_user_id) DO NOTHING")
    .bind(user.id, String(user.user_metadata?.full_name || user.user_metadata?.name || "").slice(0,160) || null).run();
  const profile = await db.prepare("SELECT profile_status,deleted_at FROM student_profiles WHERE auth_user_id=?1 LIMIT 1")
    .bind(user.id).first();
  if (!profile || profile.profile_status !== "active" || profile.deleted_at) {
    return { tier: "basic", enabled: false, limit: 0, unlimited: false };
  }
  const subscription = await db.prepare(
    "SELECT plan_code FROM subscriptions WHERE auth_user_id=?1 AND status='active' AND (starts_at IS NULL OR starts_at<=?2) AND (ends_at IS NULL OR ends_at>?2) ORDER BY COALESCE(ends_at,'9999-12-31T23:59:59.999Z') DESC, created_at DESC LIMIT 1"
  ).bind(user.id, now).first();
  const tier = ["basic","pro","elite"].includes(String(subscription?.plan_code || "").toLowerCase())
    ? String(subscription.plan_code).toLowerCase() : "basic";
  const [settings, unlimited] = await Promise.all([
    db.prepare("SELECT key,value FROM admin_settings WHERE key IN ('premium_plan_features','premium_feature_flags','premium_usage_limits')").all(),
    db.prepare("SELECT user_id FROM premium_unlimited_users WHERE user_id=?1 OR (?2<>'' AND lower(email)=lower(?2)) LIMIT 1")
      .bind(user.id, String(user.email || "")).first()
  ]);
  const values = Object.fromEntries((settings.results || []).map(row => [row.key, parseJson(row.value)]));
  const planFeatures = values.premium_plan_features || {};
  const globalFlags = values.premium_feature_flags || {};
  const configuredPlan = planFeatures[tier] || {};
  const requested = String(user.__requestedFeature || "");
  const enabled = Object.prototype.hasOwnProperty.call(configuredPlan, requested)
    ? configuredPlan[requested] === true
    : (Object.prototype.hasOwnProperty.call(globalFlags, requested)
      ? globalFlags[requested] !== false
      : (tier !== "basic" || BASIC_AI_FEATURES.has(requested)));
  const limitConfig = values.premium_usage_limits || {};
  const rule = limitConfig[tier]?.ai;
  const limit = Number.isInteger(rule?.limit) ? Math.max(0, Math.min(10000, rule.limit)) : (tier === "basic" ? 3 : null);
  return { tier, enabled, limit, unlimited: Boolean(unlimited) };
}
async function reserveAiUsage(request, env, featureKey, reservationId) {
  const db = env.DB;
  if (!db || typeof db.prepare !== "function") return { denied: json({ error: "AI usage service is temporarily unavailable.", code: "USAGE_DATABASE_UNAVAILABLE" }, 503) };
  if (!AI_FEATURES.includes(featureKey)) return { denied: json({ error: "This AI feature is not configured.", code: "INVALID_FEATURE" }, 403) };
  const auth = await authenticate(request, env);
  if (auth.error) return { denied: auth.error };
  try {
    const state = await accessState(db, { ...auth.user, __requestedFeature: featureKey });
    if (!state.enabled) return { denied: json({ error: "This feature is not currently available for this account.", code: "PREMIUM_FEATURE_RESTRICTED", feature: featureKey, plan_tier: state.tier }, 403) };
    if (state.unlimited || state.limit === null) return { denied: null, reservationId: null, unlimited: true, token: auth.token };
    const now = new Date();
    const nowIso = now.toISOString();
    const today = dayKey(now);
    const start = dayStartIso(today);
    await db.prepare("UPDATE ai_usage_reservations SET status='expired',settled_at=?1 WHERE auth_user_id=?2 AND status='reserved' AND expires_at IS NOT NULL AND expires_at<=?1")
      .bind(nowIso, auth.user.id).run();

    // Course Explainer reuses its own live reservation across section requests.
    const existing = await db.prepare("SELECT id,auth_user_id,feature_key,status,expires_at FROM ai_usage_reservations WHERE id=?1 LIMIT 1")
      .bind(reservationId).first();
    if (existing) {
      if (existing.auth_user_id !== auth.user.id || existing.feature_key !== featureKey) {
        return { denied: json({ error: "This AI usage reservation is invalid.", code: "INVALID_USAGE_RESERVATION" }, 400) };
      }
      if (existing.status !== "reserved") return { denied: json({ error: "This AI usage reservation has already ended.", code: "RESERVATION_ALREADY_FINISHED" }, 409) };
      const refreshed = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
      await db.prepare("UPDATE ai_usage_reservations SET expires_at=?1 WHERE id=?2 AND auth_user_id=?3 AND status='reserved'")
        .bind(refreshed, reservationId, auth.user.id).run();
      return { denied: null, reservationId, token: auth.token, resumed: true };
    }

    const countedFeatures = state.tier === "basic"
      ? AI_FEATURES
      : (featureKey === "ai_tutor" || featureKey === "learn_ai_tutor" ? ["ai_tutor", "learn_ai_tutor"] : [featureKey]);
    const featureSlots = countedFeatures.map(() => "?").join(",");
    const nowPlaceholder = countedFeatures.length + 7;
    const limitPlaceholder = countedFeatures.length + 8;
    const sql = `
      INSERT INTO ai_usage_reservations (id,auth_user_id,feature_key,status,period_key,expires_at)
      SELECT ?1,?2,?3,'reserved',?4,?5
      WHERE
        (SELECT COUNT(*) FROM ai_usage_events
          WHERE auth_user_id=?2 AND outcome='success' AND created_at>=?6
            AND feature_key IN (${featureSlots}))
        +
        (SELECT COUNT(*) FROM ai_usage_reservations
          WHERE auth_user_id=?2 AND period_key=?4 AND status='reserved' AND expires_at>?${nowPlaceholder})
        < ?${limitPlaceholder}
      ON CONFLICT(id) DO NOTHING
    `;
    const values = [reservationId, auth.user.id, featureKey, today,
      new Date(now.getTime() + 10 * 60 * 1000).toISOString(), start,
      ...countedFeatures, nowIso, state.limit];
    const inserted = await db.prepare(sql).bind(...values).run();
    if (Number(inserted.meta?.changes || 0) === 1) {
      return { denied: null, reservationId, token: auth.token };
    }
    const countRow = await db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM ai_usage_events WHERE auth_user_id=?1 AND outcome='success' AND created_at>=?2 AND feature_key IN (${featureSlots}))
        +
        (SELECT COUNT(*) FROM ai_usage_reservations WHERE auth_user_id=?1 AND period_key=?3 AND status='reserved' AND expires_at>?4) AS used
    `).bind(auth.user.id, start, today, nowIso, ...countedFeatures).first();
    const used = Number(countRow?.used || 0);
    return { denied: json({
      error: "You've used all " + state.limit + " included uses today. Your shared daily allowance resets at midnight (Lagos time).",
      code: "PREMIUM_USAGE_LIMIT_REACHED", feature: featureKey, plan_tier: state.tier,
      used, limit: state.limit, remaining: Math.max(0, state.limit - used), period: "day"
    }, 429) };
  } catch (error) {
    console.error("D1 AI usage reservation failed:", error?.message || String(error));
    return { denied: json({ error: "AI access could not be verified. Please try again shortly.", code: "PREMIUM_ACCESS_CHECK_FAILED" }, 503) };
  }
}
async function finishReservation(request, env, reservationId, success) {
  const db = env.DB;
  if (!db || typeof db.prepare !== "function") return { ok: false, status: 503, code: "USAGE_DATABASE_UNAVAILABLE" };
  const auth = await authenticate(request, env);
  if (auth.error) return { ok: false, status: auth.error.status, code: "AUTH_REQUIRED" };
  const row = await db.prepare("SELECT id,auth_user_id,feature_key,status FROM ai_usage_reservations WHERE id=?1 LIMIT 1").bind(reservationId).first();
  if (!row || row.auth_user_id !== auth.user.id) return { ok: false, status: 404, code: "RESERVATION_NOT_FOUND" };
  if (row.status !== "reserved") return { ok: true, status: 200, result: { saved: true, status: row.status, already_finished: true } };
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    await db.prepare("UPDATE ai_usage_reservations SET status='expired',settled_at=?1 WHERE id=?2 AND auth_user_id=?3 AND status='reserved'")
      .bind(new Date().toISOString(), reservationId, auth.user.id).run();
    return { ok: false, status: 409, code: "RESERVATION_EXPIRED" };
  }
  const outcome = success ? "success" : "refunded";
  try {
    const statements = [];
    if (success) statements.push(db.prepare(
      "INSERT INTO ai_usage_events (id,reservation_id,auth_user_id,feature_key,outcome,units) SELECT lower(hex(randomblob(16))),r.id,r.auth_user_id,r.feature_key,'success',1 FROM ai_usage_reservations r WHERE r.id=?1 AND r.auth_user_id=?2 AND r.status='reserved' AND NOT EXISTS (SELECT 1 FROM ai_usage_events e WHERE e.reservation_id=r.id)"
    ).bind(reservationId, auth.user.id));
    statements.push(db.prepare(
      "UPDATE ai_usage_reservations SET status=?1,settled_at=?2 WHERE id=?3 AND auth_user_id=?4 AND status='reserved'"
    ).bind(success ? "succeeded" : "refunded", new Date().toISOString(), reservationId, auth.user.id));
    await db.batch(statements);
    return { ok: true, status: 200, result: { saved: true, status: success ? "success" : "failed", refunded: !success } };
  } catch (error) {
    console.error("D1 AI usage settlement failed:", error?.message || String(error));
    return { ok: false, status: 503, code: "USAGE_SETTLEMENT_FAILED" };
  }
}
export async function finishAiUsageReservation(request, env) {
  let body = {};
  try { body = await request.clone().json(); } catch {}
  const reservationId = String(body.usage_reservation_id || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reservationId)) {
    return json({ error: "The AI usage reservation is invalid.", code: "INVALID_USAGE_RESERVATION" }, 400);
  }
  const result = await finishReservation(request, env, reservationId, body.success === true);
  if (!result.ok) return json({ error: "Could not finalise this AI usage reservation.", code: result.code }, result.status);
  return json({ ok: true, status: result.result.status || "success", refunded: result.result.refunded === true });
}
export async function settleAiUsageResponse(response, access, request, env) {
  if (!access) return response;
  if (access.deferSettlement && response.ok) {
    const headers = new Headers(response.headers);
    headers.set("X-Prime-AI-Usage-Tracked", access.reservationId ? "true" : "false");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  if (!access.reservationId) return response;
  const settled = await finishReservation(request, env, access.reservationId, response.ok);
  if (!settled.ok && response.ok) {
    return json({ error: "PRIME could not record this AI use safely. Please retry in a moment.", code: "USAGE_SETTLEMENT_FAILED" }, 503);
  }
  return response;
}
export { reserveAiUsage };
