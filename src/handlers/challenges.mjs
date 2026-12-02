// Student-facing official Quiz Challenge API.
// All reads/writes use the server-side service key after validating the student's
// Supabase access token. Challenge questions and answer keys are never returned here.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function dbRequest(url, serviceKey, path, init = {}) {
  const response = await fetch(url + path, {
    method: init.method || "GET",
    headers: {
      apikey: serviceKey,
      Authorization: "Bearer " + serviceKey,
      "Content-Type": "application/json",
      ...(init.headers || {})
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(12000)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  if (!response.ok) {
    console.error("Quiz challenge database request failed:", response.status, String(raw).slice(0, 300));
    throw new HttpError(response.status === 404 ? 404 : 502, "Quiz challenges are temporarily unavailable. Please try again.");
  }
  return data;
}

async function authenticate(request, url, publicKey) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
  if (!token) throw new HttpError(401, "Please sign in to view Quiz Challenges.");
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(10000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}

async function listChallenges(url, serviceKey, userId) {
  // The longest challenge is three hours, so keep recently started sessions visible
  // while avoiding an unbounded historical feed.
  const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  const query = "/rest/v1/quiz_challenges?select=id,title,course_id,question_count,duration_minutes,starts_at,status,published_at" +
    "&status=eq.published&starts_at=gte." + encodeURIComponent(cutoff) +
    "&order=starts_at.asc&limit=50";
  const challenges = await dbRequest(url, serviceKey, query) || [];
  if (!challenges.length) return { challenges: [] };

  const ids = challenges.map((row) => row.id);
  const inList = "(" + ids.map((id) => encodeURIComponent(id)).join(",") + ")";
  const [courses, registrations] = await Promise.all([
    dbRequest(url, serviceKey, "/rest/v1/courses?select=id,title,code&id=in." + inList),
    dbRequest(url, serviceKey, "/rest/v1/quiz_challenge_participants?select=challenge_id,user_id&status=eq.registered&challenge_id=in." + inList + "&limit=10000")
  ]);
  const courseMap = new Map((courses || []).map((course) => [String(course.id), course]));
  const counts = new Map();
  const joined = new Set();
  (registrations || []).forEach((row) => {
    const id = String(row.challenge_id);
    counts.set(id, (counts.get(id) || 0) + 1);
    if (String(row.user_id) === String(userId)) joined.add(id);
  });

  return {
    challenges: challenges.map((row) => {
      const course = courseMap.get(String(row.course_id)) || {};
      return {
        id: row.id,
        title: row.title,
        course_title: course.title || course.code || "Course",
        course_code: course.code || "",
        question_count: row.question_count,
        duration_minutes: row.duration_minutes,
        starts_at: row.starts_at,
        participant_count: counts.get(String(row.id)) || 0,
        has_joined: joined.has(String(row.id)),
        registration_open: Date.parse(row.starts_at) > Date.now()
      };
    })
  };
}

async function joinChallenge(url, serviceKey, userId, challengeId) {
  if (!UUID_RE.test(challengeId)) throw new HttpError(400, "Choose a valid challenge.");
  const rows = await dbRequest(url, serviceKey,
    "/rest/v1/quiz_challenges?select=id,status,starts_at&id=eq." + encodeURIComponent(challengeId) + "&limit=1");
  const challenge = rows?.[0];
  if (!challenge || challenge.status !== "published") throw new HttpError(404, "This challenge is no longer available.");
  if (Date.parse(challenge.starts_at) <= Date.now()) throw new HttpError(409, "Registration has closed because this challenge has started.");

  await dbRequest(url, serviceKey,
    "/rest/v1/quiz_challenge_participants?on_conflict=challenge_id%2Cuser_id",
    {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: { challenge_id: challengeId, user_id: userId, status: "registered", updated_at: new Date().toISOString() }
    }
  );
  return { joined: true, challenge_id: challengeId };
}

export async function handleChallenges(request, env) {
  try {
    if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    const url = (env.SUPABASE_URL || "https://xuofkjjhupgmrphzgyun.supabase.co").replace(/\\/$/, "");
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_GThKt7BvR1D81U939_EQkw_yCnTQ3xh";
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!url || !publicKey || !serviceKey) throw new HttpError(503, "Quiz Challenges are not configured yet.");
    const user = await authenticate(request, url, publicKey);

    if (request.method === "GET") {
      return json(await listChallenges(url, serviceKey, user.id));
    }

    const body = await request.json().catch(() => ({}));
    if (body.action !== "join") throw new HttpError(400, "Unknown Quiz Challenge action.");
    return json(await joinChallenge(url, serviceKey, user.id, String(body.challenge_id || "")));
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("Quiz Challenge API error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Something went wrong. Please try again." }, status);
  }
}
