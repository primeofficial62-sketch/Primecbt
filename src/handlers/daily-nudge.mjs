// Cloudflare Worker handler for /api/daily-nudge.
// Runtime configuration is supplied through Worker bindings, never process.env.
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
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

async function supabaseRequest(baseUrl, serviceKey, path, init = {}) {
  const response = await fetch(baseUrl + path, {
    method: init.method || "GET",
    headers: {
      apikey: serviceKey,
      Authorization: "Bearer " + serviceKey,
      "Content-Type": "application/json",
      ...(init.headers || {})
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    throw new Error((data && data.message) || ("Supabase request failed (" + response.status + ")"));
  }
  return data;
}

export async function handleDailyNudge(request, env) {
  const secret = env.CRON_SECRET || "";
  const url = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) {
    return json({ error: "Not allowed." }, 401);
  }
  if (!url || !key) {
    return json({ error: "Supabase is not set up on the server." }, 500);
  }

  try {
    const now = new Date();
    const startOfDay = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()
    )).toISOString();

    // Idempotency guard: a repeat invocation on the same UTC day does not resend.
    const sent = await supabaseRequest(
      url, key,
      "/rest/v1/notifications?select=id&title=eq." + encodeURIComponent(TITLE) +
      "&created_at=gte." + encodeURIComponent(startOfDay) + "&limit=1"
    );
    if (sent && sent.length) return json({ skipped: true });

    const dayNumber = Math.floor(now.getTime() / 86400000);
    const tip = TIPS[dayNumber % TIPS.length];
    const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

    const profiles = await supabaseRequest(
      url, key, "/rest/v1/profiles?select=id,exam_date&limit=20000"
    ) || [];

    const rows = profiles.map((profile) => {
      let body = tip;
      const examDate = profile.exam_date
        ? Date.parse(String(profile.exam_date).slice(0, 10) + "T00:00:00Z")
        : NaN;
      if (!Number.isNaN(examDate)) {
        const daysLeft = Math.round((examDate - todayMs) / 86400000);
        if (daysLeft === 0) {
          body = "Your exam is today. Stay calm, read each question twice, and trust your preparation.";
        } else if (daysLeft > 0 && daysLeft <= 60) {
          body = daysLeft + (daysLeft === 1 ? " day" : " days") + " to your exam. " + tip;
        }
      }
      return { user_id: profile.id, title: TITLE, body, type: "study" };
    });

    for (let offset = 0; offset < rows.length; offset += 500) {
      await supabaseRequest(url, key, "/rest/v1/notifications", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: rows.slice(offset, offset + 500)
      });
    }

    return json({ sent: rows.length });
  } catch (error) {
    console.error("daily nudge failed:", error?.message || String(error));
    return json({ error: "Could not send nudges." }, 500);
  }
}
