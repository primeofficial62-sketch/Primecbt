// Student course catalogue is owned by D1. Academic topics and question counts
// are read from Turso using the same stable course IDs.
import { createClient } from "@libsql/client/web";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to view academic courses.");
  const url = String(env.SUPABASE_AUTH_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/, "");
  const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
function levelsForCourse(row) {
  try {
    const meta = JSON.parse(row.metadata_json || "{}");
    if (Array.isArray(meta.offering_levels)) return meta.offering_levels.map(String).filter(v => /^[1-6]00$/.test(v));
  } catch (_) {}
  const match = String(row.course_code || "").match(/([1-6])\d{2}$/);
  return match ? [String(Number(match[1]) * 100)] : [];
}
export async function handleAcademicCourses(request, env) {
  let client;
  try {
    if (request.method !== "GET") throw new HttpError(405, "Method not allowed.");
    await authenticate(request, env);
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "The application database is not configured.");
    const databaseUrl = String(env.TURSO_DATABASE_URL || "");
    const authToken = String(env.TURSO_AUTH_TOKEN || "");
    if (!databaseUrl.startsWith("libsql://") || !authToken) throw new HttpError(503, "The academic content database is not configured.");
    client = createClient({ url: databaseUrl, authToken });
    const url = new URL(request.url);
    const courseId = String(url.searchParams.get("course_id") || "").trim();

    if (courseId) {
      const courseResult = await env.DB.prepare(
        "SELECT id,course_code,title,status FROM courses WHERE id=? AND status IN ('active','inactive') LIMIT 1"
      ).bind(courseId).all();
      if (!courseResult.results?.length) throw new HttpError(404, "This course was not found in the application catalogue.");
      const topics = await client.execute({
        sql: "SELECT id,title AS topic,description,sort_order FROM course_topics WHERE course_id=? AND status='published' ORDER BY sort_order,title",
        args: [courseId]
      });
      return json({ ok: true, source: "d1+turso", course_id: courseId, topics: topics.rows.map(row => ({
        id: String(row.id), topic: String(row.topic || ""), description: String(row.description || ""),
        topic_key: String(row.id), question_count: 0, focused_count: 0, source: "turso"
      })) });
    }

    const result = await env.DB.prepare(
      "SELECT c.id,c.course_code,c.title,c.description,c.status,c.metadata_json,i.status AS institution_status " +
      "FROM courses c LEFT JOIN institutions i ON i.id=c.institution_id " +
      "WHERE c.status IN ('active','inactive') AND (c.institution_id IS NULL OR i.status='active') " +
      "ORDER BY c.course_code COLLATE NOCASE,c.title COLLATE NOCASE"
    ).all();
    const [questionCounts, topicCounts] = await Promise.all([
      client.execute("SELECT course_id,COUNT(*) AS row_count FROM questions WHERE status='published' GROUP BY course_id"),
      client.execute("SELECT course_id,COUNT(*) AS row_count FROM course_topics WHERE status='published' GROUP BY course_id")
    ]);
    const questionsByCourse = new Map(questionCounts.rows.map(row => [String(row.course_id), Number(row.row_count || 0)]));
    const topicsByCourse = new Map(topicCounts.rows.map(row => [String(row.course_id), Number(row.row_count || 0)]));
    const courses = (result.results || []).map(row => {
      const id = String(row.id);
      const questionCount = questionsByCourse.get(id) || 0;
      const topicCount = topicsByCourse.get(id) || 0;
      const active = row.status === "active";
      return {
        id, code: String(row.course_code || ""), title: String(row.title || row.course_code || "Untitled course"),
        description: String(row.description || ""), status: String(row.status || "inactive"),
        count: questionCount, topic_count: topicCount, offering_levels: levelsForCourse(row),
        // Keep the launch action closed until the D1/Turso CBT session runner is live.
        unavailable: true,
        availability_reason: !active
          ? "This course is awaiting academic review."
          : questionCount === 0
            ? "The course is listed; its verified question bank is not ready yet."
            : "Questions are available, but the D1/Turso CBT session runner is still being connected."
      };
    });
    return json({ ok: true, source: "d1+turso", count: courses.length, courses });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME academic course catalogue error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Academic courses are temporarily unavailable." }, status);
  } finally {
    if (client) { try { await client.close(); } catch (_) {} }
  }
}
