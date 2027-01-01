import { createClient } from "@libsql/client/web";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to access Practice.");
  const url = String(env.SUPABASE_AUTH_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/, "");
  const key = env.SUPABASE_AUTH_PUBLISHABLE_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
  const response = await fetch(url + "/auth/v1/user", { headers: { apikey: key, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(9000) });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your sign-in session could not be verified.");
  return user;
}
export async function handlePracticeQuestions(request, env) {
  let client;
  try {
    if (request.method !== "GET") throw new HttpError(405, "Method not allowed.");
    await authenticate(request, env);
    const url = new URL(request.url);
    const courseId = String(url.searchParams.get("course_id") || "").trim();
    if (!courseId) throw new HttpError(400, "A course ID is required.");
    const databaseUrl = String(env.TURSO_DATABASE_URL || "");
    const authToken = String(env.TURSO_AUTH_TOKEN || "");
    if (!databaseUrl.startsWith("libsql://") || !authToken) throw new HttpError(503, "The academic content database is not configured.");
    client = createClient({ url: databaseUrl, authToken });
    const course = await client.execute({
      sql: "SELECT c.id,c.status FROM courses c JOIN institutions i ON i.id=c.institution_id WHERE c.id=? AND i.status='active' LIMIT 1",
      args: [courseId]
    });
    if (!course.rows.length) throw new HttpError(404, "This course is not in the academic catalogue.");
    if (String(course.rows[0].status) !== "active") return json({ ok: true, ready: false, questions: [], message: "This course is awaiting academic review." });
    const sets = await client.execute({
      sql: "SELECT qs.id,qs.title,qs.set_type FROM question_sets qs WHERE qs.course_id=? AND qs.status='published' ORDER BY qs.created_at,qs.id",
      args: [courseId]
    });
    if (!sets.rows.length) return json({ ok: true, ready: false, questions: [], message: "There are no reviewed and published question sets for this course yet." });
    // Do not release questions until D1 exam-attempt transactions are connected.
    return json({ ok: true, ready: false, questions: [], message: "The reviewed question bank is present; secure D1 exam-attempt handling is not yet enabled." });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME practice question lookup failed:", error?.message || String(error));
    return json({ ok: false, error: error instanceof HttpError ? error.message : "Practice questions are temporarily unavailable." }, status);
  } finally {
    if (client) { try { await client.close(); } catch (_) {} }
  }
}
