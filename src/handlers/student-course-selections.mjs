// D1-backed student course selections. Turso remains the source of academic offerings.
import { createClient } from "@libsql/client/web";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";

async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to manage your course selections.");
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
    throw new HttpError(403, "Complete your active academic profile before selecting courses.");
  }
  const level = await db.prepare("SELECT name,sort_order FROM academic_levels WHERE id=?1 AND institution_id=?2 LIMIT 1")
    .bind(profile.academic_level_id, profile.institution_id).first();
  const match = String(level?.name || "").match(/(100|200|300|400|500|600)/) || String(level?.sort_order || "").match(/(100|200|300|400|500|600)/);
  if (!match?.[1]) throw new HttpError(403, "Your academic level is not configured for course selection.");
  return { ...profile, level_code: match[1] };
}
async function offeringIds(client, ids, profile) {
  if (!ids.length) return new Set();
  const placeholders = ids.map(() => "?").join(",");
  const result = await client.execute({
    sql: "SELECT DISTINCT co.course_id FROM course_offerings co JOIN academic_levels al ON al.id=co.academic_level_id " +
      "WHERE co.course_id IN (" + placeholders + ") AND al.level_code=? AND (co.programme_id IS NULL OR co.programme_id=?)",
    args: [...ids, profile.level_code, String(profile.programme_id || "")]
  });
  return new Set(result.rows.map(row => String(row.course_id)));
}
async function loadCourses(db, profile) {
  const result = await db.prepare(
    "SELECT id,course_code,title,credit_units FROM courses WHERE institution_id=?1 AND department_id=?2 AND status='active' ORDER BY course_code COLLATE NOCASE"
  ).bind(profile.institution_id, profile.department_id || "").all();
  return result.results || [];
}
export async function handleStudentCourseSelections(request, env) {
  let client;
  try {
    if (!["GET", "PUT"].includes(request.method)) throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Student course storage is unavailable.");
    const user = await authenticate(request, env);
    const profile = await profileFor(env.DB, user);
    const databaseUrl = String(env.TURSO_DATABASE_URL || "");
    const authToken = String(env.TURSO_AUTH_TOKEN || "");
    if (!databaseUrl.startsWith("libsql://") || !authToken) throw new HttpError(503, "The academic offerings database is not configured.");
    client = createClient({ url: databaseUrl, authToken });

    const selectedResult = await env.DB.prepare(
      "SELECT s.course_id,c.course_code,c.title,c.credit_units FROM student_course_selections s " +
      "JOIN courses c ON c.id=s.course_id WHERE s.auth_user_id=?1 ORDER BY c.course_code COLLATE NOCASE"
    ).bind(user.id).all();
    const selected = selectedResult.results || [];

    if (request.method === "GET") {
      const courses = await loadCourses(env.DB, profile);
      const eligible = await offeringIds(client, courses.map(row => String(row.id)), profile);
      return json({
        ok: true,
        selected: selected.map(row => ({ id: String(row.course_id), code: String(row.course_code || ""), title: String(row.title || ""), credit_units: row.credit_units ?? null })),
        courses: courses.filter(row => eligible.has(String(row.id))).map(row => ({
          id: String(row.id), code: String(row.course_code || ""), title: String(row.title || ""), credit_units: row.credit_units ?? null
        }))
      });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body) || !Array.isArray(body.course_ids)) {
      throw new HttpError(400, "Send course_ids as an array.");
    }
    if (body.course_ids.length > 50) throw new HttpError(400, "You can select at most 50 courses.");
    const ids = [...new Set(body.course_ids.map(value => String(value || "").trim()).filter(Boolean))];
    if (ids.some(id => id.length > 128)) throw new HttpError(400, "One or more course IDs are invalid.");

    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      const rows = await env.DB.prepare(
        "SELECT id FROM courses WHERE id IN (" + placeholders + ") AND institution_id=? AND department_id=? AND status='active'"
      ).bind(...ids, profile.institution_id, profile.department_id || "").all();
      if ((rows.results || []).length !== ids.length) throw new HttpError(400, "One or more selected courses are not active courses in your department.");
      const eligible = await offeringIds(client, ids, profile);
      if (eligible.size !== ids.length) throw new HttpError(400, "One or more courses are not offered to your programme and academic level.");
    }

    const statements = [
      env.DB.prepare("DELETE FROM student_course_selections WHERE auth_user_id=?1").bind(user.id),
      ...ids.map(courseId => env.DB.prepare(
        "INSERT INTO student_course_selections (id,auth_user_id,course_id) VALUES (?1,?2,?3)"
      ).bind(crypto.randomUUID(), user.id, courseId))
    ];
    await env.DB.batch(statements);
    return json({ ok: true, selected_count: ids.length, course_ids: ids });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME student course selection error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Course selections could not be saved." }, status);
  } finally {
    if (client) { try { await client.close(); } catch (_) {} }
  }
}
