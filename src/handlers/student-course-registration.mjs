// Register a student's saved course selections into D1 using Turso's official offering period.
// D1 owns student registrations and enrolments; Turso remains the source of course offerings.
import { createClient } from "@libsql/client/web";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";

async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to manage course registration.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const key = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || AUTH_KEY);
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
async function profileFor(db, user) {
  const profile = await db.prepare(
    "SELECT institution_id,department_id,programme_id,academic_level_id,profile_status,deleted_at FROM student_profiles WHERE auth_user_id=?1 LIMIT 1"
  ).bind(user.id).first();
  if (!profile || profile.profile_status !== "active" || profile.deleted_at || !profile.institution_id || !profile.department_id || !profile.academic_level_id) {
    throw new HttpError(403, "Complete your active academic profile before registering courses.");
  }
  const level = await db.prepare("SELECT name,sort_order FROM academic_levels WHERE id=?1 AND institution_id=?2 LIMIT 1")
    .bind(profile.academic_level_id, profile.institution_id).first();
  const match = String(level?.name || "").match(/(100|200|300|400|500|600)/) || String(level?.sort_order || "").match(/(100|200|300|400|500|600)/);
  if (!match?.[1]) throw new HttpError(403, "Your academic level is not configured for course registration.");
  return { ...profile, level_code: match[1] };
}
async function selectedCourses(db, userId) {
  const result = await db.prepare(
    "SELECT s.course_id,c.course_code,c.title,c.credit_units,c.status,c.institution_id,c.department_id " +
    "FROM student_course_selections s JOIN courses c ON c.id=s.course_id WHERE s.auth_user_id=?1 ORDER BY c.course_code COLLATE NOCASE"
  ).bind(userId).all();
  return result.results || [];
}
async function officialOfferings(client, courses, profile) {
  if (!courses.length) return [];
  const ids = courses.map(row => String(row.course_id));
  const placeholders = ids.map(() => "?").join(",");
  const result = await client.execute({
    sql: "SELECT co.course_id,co.academic_session,co.semester FROM course_offerings co " +
      "JOIN academic_levels al ON al.id=co.academic_level_id " +
      "WHERE co.course_id IN (" + placeholders + ") AND al.level_code=? " +
      "AND (co.programme_id IS NULL OR co.programme_id=?)",
    args: [...ids, profile.level_code, String(profile.programme_id || "")]
  });
  const byCourse = new Map();
  for (const row of result.rows) {
    const id = String(row.course_id);
    const session = String(row.academic_session || "").trim();
    const semester = String(row.semester || "").trim();
    if (!session) continue;
    const values = byCourse.get(id) || new Map();
    values.set(session + "\u0000" + semester, { course_id: id, academic_session: session, semester });
    byCourse.set(id, values);
  }
  return ids.map(id => {
    const choices = [...(byCourse.get(id)?.values() || [])];
    if (choices.length !== 1) return null;
    return choices[0];
  });
}
async function readRegistrationState(db, userId) {
  const [registrations, enrollments] = await Promise.all([
    db.prepare(
      "SELECT r.id,r.course_id,c.course_code,c.title,r.academic_session,r.semester,r.status,r.registered_at " +
      "FROM course_registrations r JOIN courses c ON c.id=r.course_id WHERE r.auth_user_id=?1 " +
      "ORDER BY r.academic_session DESC,r.semester,c.course_code"
    ).bind(userId).all(),
    db.prepare(
      "SELECT id,institution_id,programme_id,academic_level_id,academic_session,status,enrolled_at,ended_at " +
      "FROM student_enrollments WHERE auth_user_id=?1 ORDER BY enrolled_at DESC"
    ).bind(userId).all()
  ]);
  return { registrations: registrations.results || [], enrollments: enrollments.results || [] };
}
export async function handleStudentCourseRegistration(request, env) {
  let client;
  try {
    if (!["GET", "POST"].includes(request.method)) throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function" || typeof env.DB.batch !== "function") {
      throw new HttpError(503, "Student registration storage is unavailable.");
    }
    const user = await authenticate(request, env);
    const profile = await profileFor(env.DB, user);
    const databaseUrl = String(env.TURSO_DATABASE_URL || "");
    const authToken = String(env.TURSO_AUTH_TOKEN || "");
    if (!databaseUrl.startsWith("libsql://") || !authToken) throw new HttpError(503, "The academic offerings database is not configured.");
    client = createClient({ url: databaseUrl, authToken });

    if (request.method === "GET") {
      const selected = await selectedCourses(env.DB, user.id);
      const state = await readRegistrationState(env.DB, user.id);
      let canRegister = false;
      let reason = "Select and save courses before registering.";
      if (selected.length) {
        if (selected.some(row => row.status !== "active" || row.institution_id !== profile.institution_id || row.department_id !== profile.department_id)) {
          reason = "One or more saved selections are no longer active in your department. Update your selections first.";
        } else {
          const offerings = await officialOfferings(client, selected, profile);
          if (offerings.every(Boolean)) {
            const sessions = new Set(offerings.map(row => row.academic_session));
            canRegister = sessions.size === 1;
            reason = canRegister ? "Your saved courses are eligible for registration." :
              "Your selected courses belong to different academic sessions. Ask your academic administrator to reconcile the offerings.";
          } else {
            reason = "Registration opens when every selected course has an approved academic session and semester in the official course offerings.";
          }
        }
      }
      return json({ ok: true, selected_count: selected.length, can_register: canRegister, registration_message: reason, ...state });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body) || body.action !== "register_selected") {
      throw new HttpError(400, "Use action register_selected to register your saved courses.");
    }
    const selected = await selectedCourses(env.DB, user.id);
    if (!selected.length) throw new HttpError(409, "Save at least one course before registering.");
    if (selected.some(row => row.status !== "active" || row.institution_id !== profile.institution_id || row.department_id !== profile.department_id)) {
      throw new HttpError(409, "One or more saved courses are no longer active in your department. Update your selections first.");
    }
    const offerings = await officialOfferings(client, selected, profile);
    if (offerings.some(value => !value)) {
      throw new HttpError(409, "Course registration is not open for every selected course. Each course needs an approved academic session and semester.");
    }
    const sessions = [...new Set(offerings.map(row => row.academic_session))];
    if (sessions.length !== 1) throw new HttpError(409, "Your selected courses span different academic sessions. Ask your academic administrator to reconcile the offerings.");
    const statements = [];
    for (const offering of offerings) {
      statements.push(env.DB.prepare(
        "INSERT INTO course_registrations (id,auth_user_id,course_id,academic_session,semester,status) " +
        "VALUES (?1,?2,?3,?4,?5,'registered') " +
        "ON CONFLICT(auth_user_id,course_id,academic_session,semester) DO UPDATE SET " +
        "status=CASE WHEN course_registrations.status='dropped' THEN 'registered' ELSE course_registrations.status END"
      ).bind(crypto.randomUUID(), user.id, offering.course_id, offering.academic_session, offering.semester));
    }
    const session = sessions[0];
    statements.push(env.DB.prepare(
      "INSERT INTO student_enrollments (id,auth_user_id,institution_id,programme_id,academic_level_id,academic_session,status,metadata_json) " +
      "SELECT ?1,?2,?3,?4,?5,?6,'active',?7 WHERE NOT EXISTS (" +
      "SELECT 1 FROM student_enrollments WHERE auth_user_id=?2 AND academic_session=?6 AND status='active')"
    ).bind(crypto.randomUUID(), user.id, profile.institution_id, profile.programme_id || null, profile.academic_level_id, session,
      JSON.stringify({ source: "course_registration", registered_course_count: offerings.length })));
    statements.push(env.DB.prepare(
      "INSERT INTO audit_logs (id,actor_auth_user_id,action,resource_type,resource_id,outcome,details_json) " +
      "VALUES (?1,?2,'student.course_registration.submit','course_registration',?3,'success',?4)"
    ).bind(crypto.randomUUID(), user.id, session, JSON.stringify({ course_count: offerings.length, semester_values: [...new Set(offerings.map(row => row.semester))] })));
    await env.DB.batch(statements);
    const state = await readRegistrationState(env.DB, user.id);
    return json({ ok: true, registered_count: offerings.length, academic_session: session, ...state });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME student course registration error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Course registration could not be completed." }, status);
  } finally {
    if (client) { try { await client.close(); } catch (_) {} }
  }
}
