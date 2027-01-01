// Authenticated, read-only student catalogue backed by Turso.
// Supabase is used only to verify the student's existing auth session.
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
  const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuX_LM4nAd5y";
  if (!url || !publicKey) throw new HttpError(503, "Authentication verification is temporarily unavailable.");
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
export async function handleAcademicCourses(request, env) {
  let client;
  try {
    if (request.method !== "GET") throw new HttpError(405, "Method not allowed.");
    await authenticate(request, env);
    const databaseUrl = String(env.TURSO_DATABASE_URL || "");
    const authToken = String(env.TURSO_AUTH_TOKEN || "");
    if (!databaseUrl.startsWith("libsql://") || !authToken) throw new HttpError(503, "The academic course database is not configured.");
    client = createClient({ url: databaseUrl, authToken });
    const url = new URL(request.url);
    const courseId = String(url.searchParams.get("course_id") || "").trim();
    if (courseId) {
      const course = await client.execute({
        sql: "SELECT c.id, c.course_code, c.title, c.description, c.status, (SELECT COUNT(*) FROM questions q WHERE q.course_id=c.id AND q.status='published') AS question_count FROM courses c JOIN institutions i ON i.id=c.institution_id WHERE c.id=? AND i.status='active' LIMIT 1",
        args: [courseId]
      });
      if (!course.rows.length) throw new HttpError(404, "This course was not found in the academic catalogue.");
      const topics = await client.execute({
        sql: "SELECT id, title AS topic, description, sort_order FROM course_topics WHERE course_id=? AND status='published' ORDER BY sort_order, title",
        args: [courseId]
      });
      const row = course.rows[0];
      return json({ ok: true, source: "turso", course: {
        id: String(row.id), code: String(row.course_code || ""), title: String(row.title || ""),
        description: String(row.description || ""), status: String(row.status || "inactive"),
        count: Number(row.question_count || 0)
      }, course_id: courseId, topics: topics.rows.map(topic => ({
        id: String(topic.id), topic: String(topic.topic || ""), description: String(topic.description || ""),
        topic_key: String(topic.id), question_count: 0, focused_count: 0, source: "turso"
      })) });
    }
    const result = await client.execute(
      "SELECT c.id, c.course_code, c.title, c.description, c.status, " +
      "(SELECT COUNT(*) FROM questions q WHERE q.course_id=c.id AND q.status='published') AS question_count, " +
      "(SELECT COUNT(*) FROM course_topics t WHERE t.course_id=c.id AND t.status='published') AS topic_count, " +
      "(SELECT GROUP_CONCAT(al.level_code, ',') FROM course_offerings co JOIN academic_levels al ON al.id=co.academic_level_id WHERE co.course_id=c.id) AS offering_levels " +
      "FROM courses c JOIN institutions i ON i.id=c.institution_id " +
      "WHERE i.status='active' AND c.status IN ('active','inactive') ORDER BY c.course_code COLLATE NOCASE"
    );
    const courses = result.rows.map(row => {
      const questionCount = Number(row.question_count || 0);
      return {
        id: String(row.id), code: String(row.course_code || ""), title: String(row.title || ""),
        description: String(row.description || ""), status: String(row.status || "inactive"),
        count: questionCount, topic_count: Number(row.topic_count || 0),
        offering_levels: String(row.offering_levels || "").split(",").filter(Boolean),
        // Prevent routing students to the old Supabase-backed practice runner.
        unavailable: true,
        availability_reason: questionCount > 0 && row.status === "active"
          ? "The Turso question runner is still being connected."
          : "Course content is being reviewed before practice opens."
      };
    });
    return json({ ok: true, source: "turso", count: courses.length, courses });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME academic course catalogue error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Academic courses are temporarily unavailable." }, status);
  } finally {
    if (client) { try { await client.close(); } catch (_) {} }
  }
}
