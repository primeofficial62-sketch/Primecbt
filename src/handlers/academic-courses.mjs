// Student course identity is owned by D1. Academic topics and question counts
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
  if (url !== "https://ndwoatgzmrsvedvgbrpe.supabase.co") throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
async function loadStudentProfile(db, user) {
  const profile = await db.prepare(
    "SELECT sp.institution_id,sp.programme_id,sp.academic_level_id,sp.profile_status,sp.deleted_at,al.name AS academic_level_name,al.sort_order AS academic_level_sort_order " +
    "FROM student_profiles sp LEFT JOIN academic_levels al ON al.id=sp.academic_level_id WHERE sp.auth_user_id=?1 LIMIT 1"
  ).bind(user.id).first();
  if (!profile || profile.profile_status !== "active" || profile.deleted_at || !profile.institution_id) {
    throw new HttpError(403, "Complete an active student profile before viewing course offerings.");
  }
  const match = String(profile.academic_level_name || "").match(/(100|200|300|400|500|600)/) ||
    String(profile.academic_level_sort_order || "").match(/(100|200|300|400|500|600)/);
  profile.level_code = match?.[1] || null;
  if (!profile.level_code) throw new HttpError(403, "Complete your academic level before viewing course offerings.");
  return profile;
}
async function eligibleCourseIds(client, courseIds, profile, allLevels = false) {
  if (!courseIds.length) return new Set();
  const placeholders = courseIds.map(() => "?").join(",");
  const levelClause = allLevels ? "" : " AND al.level_code=?";
  const args = [...courseIds];
  if (!allLevels) args.push(String(profile.level_code));
  args.push(String(profile.programme_id || ""));
  const result = await client.execute({
    sql: "SELECT DISTINCT co.course_id FROM course_offerings co JOIN academic_levels al ON al.id=co.academic_level_id " +
      "WHERE co.course_id IN (" + placeholders + ")" + levelClause +
      " AND (co.programme_id IS NULL OR co.programme_id=?)",
    args
  });
  return new Set(result.rows.map(row => String(row.course_id)));
}
async function offeringLevelsByCourse(client, courseIds, profile) {
  if (!courseIds.length) return new Map();
  const placeholders = courseIds.map(() => "?").join(",");
  const result = await client.execute({
    sql: "SELECT DISTINCT co.course_id,al.level_code FROM course_offerings co " +
      "JOIN academic_levels al ON al.id=co.academic_level_id " +
      "WHERE co.course_id IN (" + placeholders + ") AND (co.programme_id IS NULL OR co.programme_id=?) " +
      "ORDER BY al.sort_order",
    args: [...courseIds, String(profile.programme_id || "")]
  });
  const levels = new Map();
  for (const row of result.rows) {
    const id = String(row.course_id);
    if (!levels.has(id)) levels.set(id, []);
    const level = String(row.level_code || "");
    if (/^[1-6]00$/.test(level) && !levels.get(id).includes(level)) levels.get(id).push(level);
  }
  return levels;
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
    const user = await authenticate(request, env);
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "The application database is not configured.");
    const profile = await loadStudentProfile(env.DB, user);
    const databaseUrl = String(env.TURSO_DATABASE_URL || "");
    const authToken = String(env.TURSO_AUTH_TOKEN || "");
    if (!databaseUrl.startsWith("libsql://") || !authToken) throw new HttpError(503, "The academic content database is not configured.");
    client = createClient({ url: databaseUrl, authToken });
    const url = new URL(request.url);
    const courseId = String(url.searchParams.get("course_id") || "").trim();
    const materialsScope = url.searchParams.get("scope") === "materials";

    if (courseId) {
      const courseResult = await client.execute({
        sql: "SELECT c.id,c.institution_id,c.course_code,c.title,c.description,c.status,c.metadata_json,i.status AS institution_status FROM courses c LEFT JOIN institutions i ON i.id=c.institution_id WHERE c.id=? AND c.institution_id=? AND c.status IN ('active','inactive') AND i.status='active' LIMIT 1",
        args: [courseId, profile.institution_id]
      });
      if (!courseResult.rows?.length) throw new HttpError(404, "This course was not found in your institution's academic catalogue.");
      const row = courseResult.rows[0];
      const eligible = await eligibleCourseIds(client, [courseId], profile, materialsScope);
      if (!eligible.has(courseId)) throw new HttpError(403, "This course is not offered to your registered programme and academic level.");
      const [questionCount, topics, subtopics] = await Promise.all([
        client.execute({
          sql: "SELECT COUNT(DISTINCT q.id) AS question_count FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.course_id=? AND q.status='published' AND qs.status='published'",
          args: [courseId]
        }),
        client.execute({
          sql: "WITH eligible_questions AS (SELECT DISTINCT q.id,q.course_id,q.topic_id,qs.topic_id AS set_topic_id FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.course_id=? AND q.status='published' AND qs.status='published') SELECT t.id,t.title AS topic,t.description,t.sort_order,COUNT(DISTINCT CASE WHEN eq.topic_id=t.id OR eq.set_topic_id=t.id THEN eq.id END) AS question_count,COUNT(DISTINCT CASE WHEN eq.topic_id=t.id THEN eq.id END) AS focused_count FROM course_topics t LEFT JOIN eligible_questions eq ON eq.course_id=t.course_id AND (eq.topic_id=t.id OR eq.set_topic_id=t.id) WHERE t.course_id=? AND t.status='published' GROUP BY t.id,t.title,t.description,t.sort_order ORDER BY t.sort_order,t.title",
          args: [courseId, courseId]
        }),
        client.execute({
          sql: "SELECT s.id,s.topic_id,s.title,s.description,s.sort_order,(SELECT COUNT(DISTINCT q.id) FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.subtopic_id=s.id AND q.course_id=? AND q.status='published' AND qs.status='published') AS question_count FROM topic_subtopics s JOIN course_topics t ON t.id=s.topic_id AND t.course_id=? AND t.status='published' WHERE s.status='published' ORDER BY s.sort_order,s.title",
          args: [courseId, courseId]
        })
      ]);
      return json({ ok: true, source: "d1+turso", course: {
        id: String(row.id), code: String(row.course_code || ""), title: String(row.title || ""),
        description: String(row.description || ""), status: String(row.status || "inactive"),
        count: Number(questionCount.rows[0]?.question_count || 0),
        availability_reason: row.status !== "active" ? "This course is awaiting academic review." :
          Number(questionCount.rows[0]?.question_count || 0) === 0 ? "The course is listed; its reviewed question bank is not ready yet." :
          "The reviewed question bank is available for Practice and Mock Exams."
      }, course_id: String(row.id), topics: topics.rows.map(topic => ({
        id: String(topic.id), topic: String(topic.topic || ""), description: String(topic.description || ""),
        topic_key: String(topic.id), question_count: Number(topic.question_count || 0), focused_count: Number(topic.focused_count || 0), source: "turso",
        subtopics: subtopics.rows.filter(sub => String(sub.topic_id)===String(topic.id)).map(sub => ({
          id:String(sub.id),topic_id:String(sub.topic_id),title:String(sub.title||""),description:String(sub.description||""),
          sort_order:Number(sub.sort_order||0),question_count:Number(sub.question_count||0)
        }))
      })) });
    }

    const result = await client.execute({
      sql: "SELECT c.id,c.institution_id,c.course_code,c.title,c.description,c.status,c.metadata_json,i.status AS institution_status FROM courses c JOIN institutions i ON i.id=c.institution_id WHERE c.institution_id=? AND c.status IN ('active','inactive') AND i.status='active' ORDER BY c.course_code COLLATE NOCASE,c.title COLLATE NOCASE",
      args: [profile.institution_id]
    });
    const allRows = result.rows.map(row => Object.fromEntries(Object.entries(row)));
    const courseIds = allRows.map(row => String(row.id));
    const eligible = await eligibleCourseIds(client, courseIds, profile, materialsScope);
    const offeringLevels = materialsScope ? await offeringLevelsByCourse(client, courseIds, profile) : new Map();
    const [questionCounts, topicCounts] = await Promise.all([
      client.execute("SELECT q.course_id,COUNT(DISTINCT q.id) AS row_count FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.status='published' AND qs.status='published' GROUP BY q.course_id"),
      client.execute("SELECT course_id,COUNT(*) AS row_count FROM course_topics WHERE status='published' GROUP BY course_id")
    ]);
    const questionsByCourse = new Map(questionCounts.rows.map(row => [String(row.course_id), Number(row.row_count || 0)]));
    const topicsByCourse = new Map(topicCounts.rows.map(row => [String(row.course_id), Number(row.row_count || 0)]));
    const courses = allRows.filter(row => eligible.has(String(row.id))).map(row => {
      const id = String(row.id);
      const questionCount = questionsByCourse.get(id) || 0;
      const topicCount = topicsByCourse.get(id) || 0;
      return {
        id, code: String(row.course_code || ""),
        title: String(row.title || row.course_code || "Untitled course"),
        description: String(row.description || ""), status: String(row.status || "inactive"),
        count: questionCount, topic_count: topicCount,
        offering_levels: materialsScope ? (offeringLevels.get(id) || levelsForCourse(row)) : levelsForCourse(row),
        // Course cards remain navigable; the course detail view shows readiness.
        // The CBT runner itself remains gated until the D1/Turso session flow is live.
        unavailable: false, practice_ready: row.status === "active" && questionCount > 0,
        availability_reason: row.status !== "active" ? "This course is awaiting academic review." :
          questionCount === 0 ? "The course is listed; its reviewed question bank is not ready yet." :
          "The reviewed question bank is available for Practice and Mock Exams."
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
