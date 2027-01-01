// PRIME CBT daily check-in API backed exclusively by Cloudflare D1.
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const POINTS_PER_DAY = 10;
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

function lagosDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return value.year + "-" + value.month + "-" + value.day;
}
function shiftDate(date, offset) {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + offset));
  return shifted.toISOString().slice(0, 10);
}
function streakFromDates(dates, today) {
  const set = new Set(dates);
  let current = set.has(today) ? today : shiftDate(today, -1);
  let streak = 0;
  while (set.has(current)) {
    streak += 1;
    current = shiftDate(current, -1);
  }
  return streak;
}
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to use Daily Check-in.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const key = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY);
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return { user, token };
}
async function summary(db, userId, today) {
  const [rows, total] = await Promise.all([
    db.prepare("SELECT checkin_date,points_awarded FROM daily_checkins WHERE auth_user_id=?1 ORDER BY checkin_date DESC LIMIT 366")
      .bind(userId).all(),
    db.prepare("SELECT COALESCE(SUM(points_awarded),0) AS total FROM daily_checkins WHERE auth_user_id=?1")
      .bind(userId).first()
  ]);
  const entries = rows.results || [];
  const dates = entries.map(row => String(row.checkin_date));
  return {
    checked_in_today: dates.includes(today),
    points_per_day: POINTS_PER_DAY,
    current_streak: streakFromDates(dates, today),
    total_points: Number(total?.total || 0),
    last_checkin_date: dates[0] || null
  };
}
export async function handleCheckins(request, env) {
  try {
    if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Daily Check-in storage is unavailable.");
    const { user } = await authenticate(request, env);
    const today = lagosDate();
    if (request.method === "GET") return json(await summary(env.DB, user.id, today));
    const body = await request.json().catch(() => ({}));
    if (body.action !== "checkin") throw new HttpError(400, "Unknown Daily Check-in action.");
    const result = await env.DB.prepare(
      "INSERT OR IGNORE INTO daily_checkins (id,auth_user_id,checkin_date,points_awarded) VALUES (?1,?2,?3,?4)"
    ).bind(crypto.randomUUID(), user.id, today, POINTS_PER_DAY).run();
    const inserted = Number(result?.meta?.changes ?? result?.changes ?? 0) > 0;
    const data = await summary(env.DB, user.id, today);
    return json({
      ...data,
      already_checked_in: !inserted,
      points_awarded: inserted ? POINTS_PER_DAY : 0
    });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME D1 check-in error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Daily Check-in is temporarily unavailable." }, status);
  }
}
