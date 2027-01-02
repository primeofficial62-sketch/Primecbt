import adminD1Module from '../../api/admin-d1.js';
const adminD1 = adminD1Module.adminD1;

// Authenticated student API for official PRIME-CBT Quiz Challenges.
// All answer keys, option-order mappings and scoring remain server-side.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const nowIso = () => new Date().toISOString();
const cutoff = (seconds) => new Date(Date.now() - seconds * 1000).toISOString();

async function tursoQuestionRows(env, path) {
  const params = new URL(path, "https://turso.internal").searchParams;
  const idsRaw = params.get("id") || "";
  const idsMatch = idsRaw.match(/^in\.\((.*)\)$/);
  const ids = idsMatch ? idsMatch[1].split(",").map((value) => decodeURIComponent(value.trim())).filter(Boolean) : [];
  const courseFilter = params.get("course_id") || "";
  const difficultyFilter = params.get("difficulty") || "";
  const where = ["LOWER(COALESCE(q.status,'')) IN ('published','approved','active')"];
  const args = [];
  if (ids.length) {
    where.push("q.id IN (" + ids.map(() => "?").join(",") + ")");
    args.push(...ids);
  }
  if (courseFilter.startsWith("eq.")) { where.push("q.course_id=?"); args.push(courseFilter.slice(3)); }
  if (difficultyFilter.startsWith("eq.")) { where.push("LOWER(q.difficulty)=LOWER(?)"); args.push(difficultyFilter.slice(3)); }
  const limit = Math.max(1, Math.min(5000, Number(params.get("limit") || 5000)));
  const workerEnv = env || {};
  const url = workerEnv.TURSO_DATABASE_URL || workerEnv.TURSO_URL;
  const authToken = workerEnv.TURSO_AUTH_TOKEN;
  if (!url || !authToken) throw new HttpError(503, "Turso academic question bank is unavailable.");
  const { createClient } = await import("@libsql/client/web");
  const client = createClient({ url, authToken });
  try {
    const result = await client.execute({
      sql: "SELECT q.id,q.course_id,q.question_text,q.correct_answer,q.explanation,q.difficulty,q.status,q.metadata_json,s.source_reference,s.source_url,o.option_key,o.option_text,o.sort_order FROM questions q LEFT JOIN question_options o ON o.question_id=q.id LEFT JOIN question_sources s ON s.id=q.source_id" +
        (where.length ? " WHERE " + where.join(" AND ") : "") +
        " ORDER BY q.id,o.sort_order LIMIT ?",
      args: [...args, limit * 4]
    });
    const grouped = new Map();
    for (const row of result.rows || []) {
      const id = String(row.id);
      let item = grouped.get(id);
      if (!item) {
        let metadata = {};
        try { metadata = JSON.parse(String(row.metadata_json || "{}")); } catch (_) {}
        item = {
          id,
          course_id: row.course_id,
          correct_answer: row.correct_answer,
          question: row.question_text || "",
          options: [],
          correct_index: -1,
          explanation: row.explanation || "",
          difficulty: row.difficulty || "",
          status: row.status || "",
          image_url: metadata.image_url || metadata.image || null,
          svg: metadata.svg || null,
          source_quote: metadata.source_quote || row.source_reference || row.source_url || ""
        };
        grouped.set(id, item);
      }
      if (row.option_key != null && row.option_text != null) {
        item.options.push({ key:String(row.option_key), text:String(row.option_text), order:Number(row.sort_order || 0) });
      }
    }
    return Array.from(grouped.values()).map((item) => {
      item.options.sort((a,b) => a.order - b.order);
      const answer = item.options.findIndex((option) => option.key === String(item.correct_answer || "").trim() || option.text === String(item.correct_answer || "").trim());
      item.correct_index = answer;
      item.options = item.options.map((option) => option.text);
      return item;
    });
  } finally {
    try { await client.close(); } catch (_) {}
  }
}

async function dbRequest(env, serviceKey, path, init = {}) {
  const workerEnv = env && typeof env === "object" ? env : {};
  if (!workerEnv.DB) throw new HttpError(503, "Cloudflare D1 is unavailable.");
  const url = new URL(path, "https://d1.internal");
  const table = url.pathname.split("/").filter(Boolean).pop();
  if (table === "questions") return tursoQuestionRows(workerEnv, url.pathname + url.search);
  const result = await adminD1(url.pathname + url.search, init, workerEnv.DB);
  if (!result) throw new HttpError(503, "The requested D1 table is not configured: " + table);
  return result.data || [];
}
async function authenticate(request, url, publicKey) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Please sign in to view Quiz Challenges.");
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(10000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
function inFilter(ids) { return "(" + ids.map((id) => encodeURIComponent(id)).join(",") + ")"; }
function shuffle(values) {
  const out = values.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const j = bytes[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function challengeDeadline(challenge) {
  return Date.parse(challenge.starts_at) + Number(challenge.duration_minutes) * 60000;
}
async function challengeVisibilityAllows(url, key, user) {
  const rows = await dbRequest(url, key, "/rest/v1/admin_settings?select=key,value&key=in.(quiz_challenge_visibility_mode,premium_preview_emails)");
  const settings = Object.fromEntries((rows || []).map((row) => [row.key, row.value]));
  const mode = settings.quiz_challenge_visibility_mode === "live" ? "live" : "test";
  const testEmails = Array.isArray(settings.premium_preview_emails) ? settings.premium_preview_emails : [];
  const email = String(user?.email || "").trim().toLowerCase();
  return mode === "live" || (email && testEmails.some((allowed) => String(allowed || "").trim().toLowerCase() === email));
}
async function getChallenge(url, key, id, user) {
  if (!(await challengeVisibilityAllows(url, key, user))) throw new HttpError(404, "This challenge is not available.");

  if (!UUID_RE.test(id)) throw new HttpError(400, "Choose a valid challenge.");
  const rows = await dbRequest(url, key,
    "/rest/v1/quiz_challenges?select=id,title,course_id,question_count,duration_minutes,starts_at,status,difficulty&id=eq." +
    encodeURIComponent(id) + "&limit=1");
  const row = rows?.[0];
  if (!row || !["published", "completed"].includes(row.status)) throw new HttpError(404, "This challenge is no longer available.");
  const courses = await dbRequest(url, key,
    "/rest/v1/courses?select=id,title,code&id=eq." + encodeURIComponent(row.course_id) + "&limit=1");
  return { ...row, course: courses?.[0] || {} };
}
async function getParticipant(url, key, challengeId, userId) {
  const rows = await dbRequest(url, key,
    "/rest/v1/quiz_challenge_participants?select=id,challenge_id,user_id,status,joined_at,last_seen_at&challenge_id=eq." +
    encodeURIComponent(challengeId) + "&user_id=eq." + encodeURIComponent(userId) + "&limit=1");
  return rows?.[0] || null;
}
async function getAttempt(url, key, challengeId, userId) {
  const rows = await dbRequest(url, key,
    "/rest/v1/quiz_challenge_attempts?select=*&challenge_id=eq." + encodeURIComponent(challengeId) +
    "&user_id=eq." + encodeURIComponent(userId) + "&limit=1");
  return rows?.[0] || null;
}
async function getStudentProfiles(url, key, ids) {
  if (!ids.length) return new Map();
  const profiles = await dbRequest(url, key,
    "/rest/v1/student_profiles?select=auth_user_id,display_name,avatar_url,department_id,academic_level_id&auth_user_id=in." + inFilter(ids)) || [];
  const departmentIds = [...new Set(profiles.map((profile) => profile.department_id).filter(Boolean).map(String))];
  const levelIds = [...new Set(profiles.map((profile) => profile.academic_level_id).filter(Boolean).map(String))];
  const [departments, levels] = await Promise.all([
    departmentIds.length ? dbRequest(url, key, "/rest/v1/departments?select=id,name&id=in." + inFilter(departmentIds)) : [],
    levelIds.length ? dbRequest(url, key, "/rest/v1/academic_levels?select=id,name&id=in." + inFilter(levelIds)) : []
  ]);
  const departmentById = new Map((departments || []).map((row) => [String(row.id), row.name]));
  const levelById = new Map((levels || []).map((row) => [String(row.id), row.name]));
  return new Map(profiles.map((profile) => [String(profile.auth_user_id), {
    full_name: profile.display_name || "",
    avatar_url: profile.avatar_url || null,
    department: departmentById.get(String(profile.department_id)) || null,
    study_level: levelById.get(String(profile.academic_level_id)) || null
  }]));
}
async function getParticipants(url, key, challengeId) {
  const rows = await dbRequest(url, key,
    "/rest/v1/quiz_challenge_participants?select=user_id,joined_at,last_seen_at&status=eq.registered&challenge_id=eq." +
    encodeURIComponent(challengeId) + "&order=joined_at.asc&limit=300") || [];
  const ids = rows.map((row) => row.user_id);
  if (!ids.length) return { count: 0, active_count: 0, participants: [] };
  const byId = await getStudentProfiles(url, key, ids);
  const activeAfter = Date.now() - 75000;
  const participants = rows.map((row) => {
    const profile = byId.get(String(row.user_id)) || {};
    return {
      id: row.user_id,
      name: profile.full_name || "PRIME Student",
      avatar_url: profile.avatar_url || null,
      department: profile.department || null,
      level: profile.study_level || profile.level || null,
      online: Date.parse(row.last_seen_at || 0) >= activeAfter,
      joined_at: row.joined_at
    };
  });
  return {
    count: rows.length,
    active_count: participants.filter((person) => person.online).length,
    participants
  };
}
async function listChallenges(url, key, user) {
  if (!(await challengeVisibilityAllows(url, key, user))) return { challenges: [] };
  const userId = user.id;
  const since = new Date(Date.now() - 180 * 60 * 1000).toISOString();
  const challenges = await dbRequest(url, key,
    "/rest/v1/quiz_challenges?select=id,title,course_id,question_count,duration_minutes,starts_at,status,published_at" +
    "&status=eq.published&starts_at=gte." + encodeURIComponent(since) +
    "&order=starts_at.asc&limit=75") || [];
  const visibleChallenges = challenges.filter((row) => Date.now() < challengeDeadline(row));
  if (!visibleChallenges.length) return { challenges: [] };
  const ids = visibleChallenges.map((row) => row.id);
  const [courses, registrations] = await Promise.all([
    dbRequest(url, key, "/rest/v1/courses?select=id,title,code&id=in." + inFilter([...new Set(visibleChallenges.map((row) => row.course_id))])),
    dbRequest(url, key, "/rest/v1/quiz_challenge_participants?select=challenge_id,user_id&status=eq.registered&challenge_id=in." + inFilter(ids) + "&limit=10000")
  ]);
  const courseMap = new Map((courses || []).map((course) => [String(course.id), course]));
  const counts = new Map(), joined = new Set();
  (registrations || []).forEach((row) => {
    const id = String(row.challenge_id);
    counts.set(id, (counts.get(id) || 0) + 1);
    if (String(row.user_id) === String(userId)) joined.add(id);
  });
  return { challenges: visibleChallenges.map((row) => {
    const course = courseMap.get(String(row.course_id)) || {};
    return {
      id: row.id, title: row.title, course_title: course.title || course.code || "Course",
      course_code: course.code || "", question_count: row.question_count,
      duration_minutes: row.duration_minutes, starts_at: row.starts_at,
      participant_count: counts.get(String(row.id)) || 0,
      has_joined: joined.has(String(row.id)),
      registration_open: row.status === "published" && Date.now() < challengeDeadline(row),
      ended: row.status === "completed" || Date.now() >= challengeDeadline(row)
    };
  }) };
}
async function joinChallenge(url, key, user, challengeId) {
  const userId = user.id;
  const challenge = await getChallenge(url, key, challengeId, user);
  if (challenge.status !== "published") throw new HttpError(409, "This challenge is closed.");
  if (Date.now() >= challengeDeadline(challenge)) throw new HttpError(409, "This challenge has ended. Joining is now closed.");
  await dbRequest(url, key, "/rest/v1/quiz_challenge_participants?on_conflict=challenge_id%2Cuser_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: { challenge_id: challengeId, user_id: userId, status: "registered", updated_at: nowIso() }
  });
  return { joined: true, challenge_id: challengeId };
}
async function heartbeat(url, key, challengeId, userId) {
  const participant = await getParticipant(url, key, challengeId, userId);
  if (!participant || participant.status !== "registered") throw new HttpError(403, "Join this challenge before entering its waiting room.");
  await dbRequest(url, key,
    "/rest/v1/quiz_challenge_participants?challenge_id=eq." + encodeURIComponent(challengeId) +
    "&user_id=eq." + encodeURIComponent(userId),
    { method: "PATCH", body: { last_seen_at: nowIso(), updated_at: nowIso() } });
  return { ok: true };
}
async function createOrResumeAttempt(url, key, challenge, userId) {
  const startMs = Date.parse(challenge.starts_at);
  const deadlineMs = challengeDeadline(challenge);
  const now = Date.now();
  if (now < startMs) throw new HttpError(409, "The challenge has not started yet. Stay in the waiting room.");
  if (now >= deadlineMs) throw new HttpError(409, "The challenge time has ended. Results will be available shortly.");
  let attempt = await getAttempt(url, key, challenge.id, userId);
  if (attempt) {
    if (attempt.status !== "started") throw new HttpError(409, "Your attempt has already been submitted.");
    return attempt;
  }
  const links = await dbRequest(url, key,
    "/rest/v1/quiz_challenge_questions?select=question_id,position&challenge_id=eq." +
    encodeURIComponent(challenge.id) + "&order=position.asc&limit=101") || [];
  if (links.length !== Number(challenge.question_count)) throw new HttpError(409, "The official question set is incomplete. Please contact PRIME-CBT support.");
  const ids = links.map((link) => link.question_id);
  const questions = await dbRequest(url, key,
    "/rest/v1/questions?select=id,options&difficulty=eq.hard&id=in." + inFilter(ids)) || [];
  const byId = new Map(questions.map((question) => [String(question.id), question]));
  if (ids.some((id) => !byId.has(String(id)))) throw new HttpError(409, "Some challenge questions are unavailable. Please contact PRIME-CBT support.");
  const orderedIds = shuffle(ids);
  const optionOrders = {};
  orderedIds.forEach((id) => {
    const q = byId.get(String(id));
    if (!Array.isArray(q.options) || q.options.length !== 4) throw new HttpError(409, "A challenge question is not valid. Please contact PRIME-CBT support.");
    optionOrders[id] = shuffle([0, 1, 2, 3]);
  });
  const insert = await dbRequest(url, key,
    "/rest/v1/quiz_challenge_attempts?on_conflict=challenge_id%2Cuser_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: {
        challenge_id: challenge.id, user_id: userId, status: "started",
        started_at: nowIso(), deadline_at: new Date(deadlineMs).toISOString(),
        question_order: orderedIds, option_orders: optionOrders, answers: {},
        total_questions: Number(challenge.question_count)
      }
    });
  attempt = insert?.[0] || await getAttempt(url, key, challenge.id, userId);
  if (!attempt) throw new HttpError(500, "Your attempt could not be started. Please try again.");
  if (attempt.status !== "started") throw new HttpError(409, "Your attempt has already been submitted.");
  return attempt;
}
async function loadAttemptQuestions(url, key, attempt, includeAnswers = false) {
  const ids = Array.isArray(attempt.question_order) ? attempt.question_order : [];
  const rows = await dbRequest(url, key,
    "/rest/v1/questions?select=id,question,options,image_url,svg,correct_index,explanation&id=in." + inFilter(ids)) || [];
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  return ids.map((id) => {
    const q = byId.get(String(id));
    if (!q) return null;
    const order = attempt.option_orders?.[id] || [0, 1, 2, 3];
    const options = order.map((index) => q.options[index]);
    const originalAnswer = attempt.answers?.[id];
    const answerIndex = Number.isInteger(originalAnswer) ? order.indexOf(originalAnswer) : null;
    const item = { id: q.id, question: q.question, options, image_url: q.image_url || null, svg: q.svg || null, selected_option: answerIndex };
    if (includeAnswers) {
      item.correct_option = order.indexOf(Number(q.correct_index));
      item.explanation = q.explanation || "";
      item.is_correct = Number.isInteger(originalAnswer) && originalAnswer === Number(q.correct_index);
    }
    return item;
  }).filter(Boolean);
}
async function scoreAttempt(url, key, challenge, attempt, status = "submitted") {
  if (attempt.status !== "started") return attempt;
  const questions = await dbRequest(url, key,
    "/rest/v1/questions?select=id,correct_index&id=in." + inFilter(attempt.question_order || [])) || [];
  const correct = new Map(questions.map((q) => [String(q.id), Number(q.correct_index)]));
  let score = 0;
  Object.entries(attempt.answers || {}).forEach(([id, answer]) => {
    if (correct.get(String(id)) === Number(answer)) score++;
  });
  const submittedAt = nowIso();
  const updated = await dbRequest(url, key,
    "/rest/v1/quiz_challenge_attempts?id=eq." + encodeURIComponent(attempt.id) + "&status=eq.started", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: { status, score, submitted_at: submittedAt, updated_at: submittedAt }
    });
  return updated?.[0] || { ...attempt, status, score, submitted_at: submittedAt };
}
async function getRoom(url, key, challenge, userId) {
  const participant = await getParticipant(url, key, challenge.id, userId);
  if (!participant || participant.status !== "registered") throw new HttpError(403, "Join this challenge before entering its waiting room.");
  const [room, announcements] = await Promise.all([
    getParticipants(url, key, challenge.id),
    dbRequest(url, key, "/rest/v1/quiz_challenge_announcements?select=id,message,created_at&challenge_id=eq." +
      encodeURIComponent(challenge.id) + "&order=created_at.desc&limit=20")
  ]);
  const startMs = Date.parse(challenge.starts_at), deadlineMs = challengeDeadline(challenge);
  let state = Date.now() < startMs ? "waiting" : Date.now() < deadlineMs ? "live" : "results";
  if (state === "results") {
    const endedAt = nowIso();
    await dbRequest(url, key,
      "/rest/v1/quiz_challenge_attempts?challenge_id=eq." + encodeURIComponent(challenge.id) +
      "&status=eq.started&deadline_at=lte." + encodeURIComponent(endedAt), {
        method: "PATCH", body: { status: "expired", submitted_at: endedAt, updated_at: endedAt }
      });
  }
  const currentAttempt = await getAttempt(url, key, challenge.id, userId);
  if (state === "results" && challenge.status === "published") {
    await dbRequest(url, key, "/rest/v1/quiz_challenges?id=eq." + encodeURIComponent(challenge.id) + "&status=eq.published", {
      method: "PATCH", body: { status: "completed", updated_at: nowIso() }
    });
  }
  const result = {
    challenge: {
      id: challenge.id, title: challenge.title, course_title: challenge.course.title || challenge.course.code || "Course",
      course_code: challenge.course.code || "", question_count: challenge.question_count,
      duration_minutes: challenge.duration_minutes, starts_at: challenge.starts_at,
      deadline_at: new Date(deadlineMs).toISOString()
    },
    state, server_time: nowIso(), participant_count: room.count, active_count: room.active_count,
    participants: room.participants,
    announcements: (announcements || []).reverse(),
    attempt: currentAttempt ? {
      id: currentAttempt.id, status: currentAttempt.status,
      deadline_at: currentAttempt.deadline_at, submitted_at: currentAttempt.submitted_at
    } : null
  };
  if (state === "live" && currentAttempt?.status === "started") {
    result.questions = await loadAttemptQuestions(url, key, currentAttempt, false);
  }
  if (state === "results") {
    const attempts = await dbRequest(url, key,
      "/rest/v1/quiz_challenge_attempts?select=id,user_id,score,total_questions,submitted_at,status,started_at&challenge_id=eq." +
      encodeURIComponent(challenge.id) + "&status=in.(submitted,expired)&order=score.desc,submitted_at.asc&limit=500") || [];
    const ids = [...new Set(attempts.map((item) => item.user_id))];
    const byId = await getStudentProfiles(url, key, ids);
    // Score is primary; faster submission wins a score tie. If score and
    // completion timestamp are identical, participants share the same rank.
    const orderedAttempts = attempts.slice().sort((a, b) =>
      Number(b.score || 0) - Number(a.score || 0) ||
      Date.parse(a.submitted_at || 0) - Date.parse(b.submitted_at || 0) ||
      String(a.user_id).localeCompare(String(b.user_id))
    );
    let previousScore = null, previousSubmittedAt = null, currentRank = 0;
    result.leaderboard = orderedAttempts.map((item, index) => {
      const score = Number(item.score || 0);
      const submittedAt = Date.parse(item.submitted_at || 0);
      if (index === 0 || score !== previousScore || submittedAt !== previousSubmittedAt) currentRank = index + 1;
      previousScore = score;
      previousSubmittedAt = submittedAt;
      const profile = byId.get(String(item.user_id)) || {};
      return {
        rank: currentRank, name: profile.full_name || "PRIME Student",
        avatar_url: profile.avatar_url || null, department: profile.department || null,
        level: profile.study_level || profile.level || null,
        score, total_questions: Number(item.total_questions),
        submitted_at: item.submitted_at,
        is_me: String(item.user_id) === String(userId)
      };
    });
    if (currentAttempt) {
      result.my_result = {
        score: Number(currentAttempt.score || 0), total_questions: Number(currentAttempt.total_questions),
        status: currentAttempt.status,
        rank: result.leaderboard.find((entry) => entry.is_me)?.rank || null
      };
      result.review = await loadAttemptQuestions(url, key, currentAttempt, true);
    }
  }
  return result;
}
async function saveAnswer(url, key, challenge, userId, body) {
  const questionId = String(body.question_id || "");
  const optionIndex = Number(body.option_index);
  if (!UUID_RE.test(questionId) || !Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
    throw new HttpError(400, "Choose a valid answer.");
  }
  const attempt = await getAttempt(url, key, challenge.id, userId);
  if (!attempt || attempt.status !== "started") throw new HttpError(409, "Your attempt is not active.");
  if (Date.now() >= Date.parse(attempt.deadline_at)) throw new HttpError(409, "Time is up. Your answers are being submitted.");
  if (!attempt.question_order.includes(questionId)) throw new HttpError(400, "That question is not part of this challenge.");
  const order = attempt.option_orders?.[questionId];
  if (!Array.isArray(order) || !Number.isInteger(order[optionIndex])) throw new HttpError(400, "That answer option is not valid.");
  const answers = { ...(attempt.answers || {}), [questionId]: order[optionIndex] };
  const saved = await dbRequest(url, key,
    "/rest/v1/quiz_challenge_attempts?id=eq." + encodeURIComponent(attempt.id) +
    "&status=eq.started&deadline_at=gt." + encodeURIComponent(nowIso()), {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: { answers, updated_at: nowIso() }
    });
  if (!saved?.length) throw new HttpError(409, "Time is up. Your answers are being submitted.");
  return { saved: true, question_id: questionId, selected_option: optionIndex };
}
async function submitAttempt(url, key, challenge, userId) {
  let attempt = await getAttempt(url, key, challenge.id, userId);
  if (!attempt) throw new HttpError(409, "You have not started this challenge.");
  if (attempt.status === "started") {
    attempt = await scoreAttempt(url, key, challenge, attempt, Date.now() >= Date.parse(attempt.deadline_at) ? "expired" : "submitted");
  }
  return { submitted: true, status: attempt.status, results_unlock_at: attempt.deadline_at };
}
async function handlePost(url, key, challenge, user, body) {
  const userId = user.id;
  switch (body.action) {
    case "join": return joinChallenge(url, key, user, String(body.challenge_id || ""));
    case "heartbeat":
      if (!challenge) throw new HttpError(400, "Choose a challenge.");
      return heartbeat(url, key, challenge.id, userId);
    case "start":
      if (!challenge) throw new HttpError(400, "Choose a challenge.");
      const participant = await getParticipant(url, key, challenge.id, userId);
      if (!participant || participant.status !== "registered") throw new HttpError(403, "Join this challenge first.");
      const attempt = await createOrResumeAttempt(url, key, challenge, userId);
      return {
        started: true, deadline_at: attempt.deadline_at,
        questions: await loadAttemptQuestions(url, key, attempt, false),
        answers_saved: Object.keys(attempt.answers || {}).length
      };
    case "save":
      if (!challenge) throw new HttpError(400, "Choose a challenge.");
      return saveAnswer(url, key, challenge, userId, body);
    case "submit":
      if (!challenge) throw new HttpError(400, "Choose a challenge.");
      return submitAttempt(url, key, challenge, userId);
    default: throw new HttpError(400, "Unknown Quiz Challenge action.");
  }
}
export async function processEndedChallenges(env) {
  if (!env || !env.DB) throw new Error("Cloudflare D1 is unavailable for Quiz Challenges.");
  const now = nowIso();
  const due = await dbRequest(env, null,
    "/rest/v1/quiz_challenges?select=id,title,starts_at,duration_minutes,status&status=eq.published&limit=200") || [];
  let completed = 0, notifications = 0;
  for (const challenge of due) {
    if (Date.now() < challengeDeadline(challenge)) continue;
    await dbRequest(env, null,
      "/rest/v1/quiz_challenge_attempts?challenge_id=eq." + encodeURIComponent(challenge.id) +
      "&status=eq.started&deadline_at=lte." + encodeURIComponent(now), {
        method: "PATCH", body: { status: "expired", submitted_at: now, updated_at: now }
      });
    await dbRequest(env, null, "/rest/v1/quiz_challenges?id=eq." + encodeURIComponent(challenge.id) + "&status=eq.published", {
      method: "PATCH", body: { status: "completed", updated_at: now }
    });
    completed++;
    const participants = await dbRequest(env, null,
      "/rest/v1/quiz_challenge_participants?select=user_id&challenge_id=eq." +
      encodeURIComponent(challenge.id) + "&status=eq.registered&limit=20000") || [];
    const userIds = [...new Set(participants.map((row) => row.user_id).filter(Boolean))];
    for (let offset = 0; offset < userIds.length; offset += 500) {
      const batch = userIds.slice(offset, offset + 500);
      const claimed = await dbRequest(env, null,
        "/rest/v1/quiz_challenge_notification_deliveries?on_conflict=challenge_id%2Cuser_id%2Cevent_key", {
          method: "POST",
          headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
          body: batch.map((userId) => ({ challenge_id: challenge.id, user_id: userId, event_key: "ended" }))
        }) || [];
      if (claimed.length) {
        await dbRequest(env, null, "/rest/v1/notifications", {
          method: "POST",
          body: claimed.map((row) => ({
            user_id: row.user_id, title: "Quiz Challenge Ended",
            body: challenge.title + " has ended. Your results are now available in PRIME-CBT.",
            type: "exam", is_read: false, send_email: false, action_url: "/practice"
          }))
        });
        notifications += claimed.length;
      }
    }
  }
  return { completed, notifications };
}

export async function handleChallenges(request, env) {
  try {
    if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    const authUrl = String(env.SUPABASE_AUTH_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/, "");
    const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
    if (!authUrl || !publicKey) throw new HttpError(503, "Quiz Challenges are not configured yet.");
    const user = await authenticate(request, authUrl, publicKey);
    const db = env;
    const requestUrl = new URL(request.url);
    const challengeId = requestUrl.searchParams.get("challenge_id") || "";
    const body = request.method === "POST" ? await request.json().catch(() => ({})) : null;
    if (request.method === "POST" && body.action !== "join" && !challengeId) {
      return json(await handlePost(db, null, null, user, body));
    }
    if (!env.DB) throw new HttpError(503, "Quiz Challenges are not configured yet.");
    const challenge = challengeId ? await getChallenge(db, null, challengeId, user) : null;
    if (request.method === "GET") {
      if (challenge) return json(await getRoom(db, null, challenge, user.id));
      return json(await listChallenges(db, null, user));
    }
    if (body.action === "join") return json(await handlePost(db, null, null, user, body));
    return json(await handlePost(db, null, challenge, user, body));
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("Quiz Challenge API error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Something went wrong. Please try again." }, status);
  }
}
