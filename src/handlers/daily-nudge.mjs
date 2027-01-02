// Cloudflare Worker handler for /api/daily-nudge.
// D1 owns student profiles and notifications; no Supabase database access is used.
const TITLE = "Study tip of the day";
const TIPS = [
  "Test yourself before you re-read. Ten minutes of recall beats an hour of re-reading.",
  "Study in 25-minute blocks with a 5-minute break. Your focus lasts longer.",
  "Do past questions today. They show you how lecturers actually ask.",
  "Explain one topic out loud as if teaching a friend. Gaps show up fast.",
  "Start with your weakest course while your mind is fresh.",
  "Sleep is part of revision. Memory is stored while you rest, so protect tonight.",
  "Make five flashcards from today's lecture. Ask the AI Study Assistant to help.",
  "Review yesterday's notes for 10 minutes before starting something new.",
  "Take a practice test under timed conditions. CBT speed is a skill too.",
  "Write down three things you will finish today, then do the hardest first."
];
function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function lagosDayWindow(now) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const year = Number(values.year), month = Number(values.month), day = Number(values.day);
  const localDate = values.year + "-" + values.month + "-" + values.day;
  const startMs = Date.UTC(year, month - 1, day) - 60 * 60 * 1000;
  return { localDate, start: new Date(startMs).toISOString(), end: new Date(startMs + 86400000).toISOString(), dayNumber: Math.floor(Date.UTC(year, month - 1, day) / 86400000) };
}
export async function handleDailyNudge(request, env) {
  const secret = env.CRON_SECRET || "";
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) return json({ error: "Not allowed." }, 401);
  if (!env.DB || typeof env.DB.prepare !== "function" || typeof env.DB.batch !== "function") return json({ error: "D1 notification storage is not configured." }, 503);
  try {
    const window = lagosDayWindow(new Date());
    const existing = await env.DB.prepare("SELECT id FROM notifications WHERE notification_type=?1 AND title=?2 AND created_at>=?3 AND created_at<?4 AND json_extract(metadata_json,'$.source')='daily_nudge' LIMIT 1")
      .bind("study", TITLE, window.start, window.end).first();
    if (existing) return json({ skipped: true, local_date: window.localDate });
    const profiles = await env.DB.prepare("SELECT auth_user_id FROM student_profiles WHERE profile_status='active' AND deleted_at IS NULL ORDER BY auth_user_id LIMIT 20000").all();
    const recipients = profiles?.results || [];
    if (!recipients.length) return json({ sent: 0, local_date: window.localDate });
    const tip = TIPS[window.dayNumber % TIPS.length];
    const metadata = JSON.stringify({ source: "daily_nudge", local_date: window.localDate });
    const statements = recipients.map(profile => env.DB.prepare("INSERT INTO notifications (id,recipient_auth_user_id,notification_type,title,body,metadata_json) VALUES (?1,?2,'study',?3,?4,?5)")
      .bind(crypto.randomUUID(), profile.auth_user_id, TITLE, tip, metadata));
    for (let offset = 0; offset < statements.length; offset += 100) await env.DB.batch(statements.slice(offset, offset + 100));
    return json({ sent: recipients.length, local_date: window.localDate });
  } catch (error) {
    console.error("daily nudge failed:", error?.message || String(error));
    return json({ error: "Could not send nudges." }, 500);
  }
}
