// PRIME CBT Home dashboard: all application data is read from Cloudflare D1.
// Supabase is used only to verify the student's Auth access token.
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to view your dashboard.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const key = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY);
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your sign-in session could not be verified.");
  return user;
}

export async function handleDashboard(request, env) {
  try {
    if (request.method !== "GET") throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "The dashboard database is unavailable.");
    const user = await authenticate(request, env);
    const db = env.DB;
    const metadata = user.user_metadata || {};
    const fallbackName = String(metadata.full_name || metadata.name || metadata.display_name || "").trim().slice(0, 160) || null;
    await db.prepare("INSERT INTO student_profiles (auth_user_id,display_name) VALUES (?1,?2) ON CONFLICT(auth_user_id) DO NOTHING")
      .bind(user.id, fallbackName).run();

    const [
      profile, courseCount, questionTotal, completedCount, latestAttempt,
      notifications, unreadCount, subscription, role, weaknesses
    ] = await Promise.all([
      db.prepare(
        "SELECT sp.auth_user_id,sp.institution_id,sp.faculty_id,sp.department_id,sp.programme_id,sp.academic_level_id," +
        "sp.matriculation_number,sp.display_name,sp.phone_number,sp.semester,sp.avatar_url,sp.verification_status,sp.profile_status,sp.updated_at," +
        "i.name AS institution_name,f.name AS faculty_name,d.name AS department_name,p.name AS programme_name,al.name AS academic_level_name " +
        "FROM student_profiles sp LEFT JOIN institutions i ON i.id=sp.institution_id " +
        "LEFT JOIN faculties f ON f.id=sp.faculty_id LEFT JOIN departments d ON d.id=sp.department_id " +
        "LEFT JOIN programmes p ON p.id=sp.programme_id LEFT JOIN academic_levels al ON al.id=sp.academic_level_id " +
        "WHERE sp.auth_user_id=?1 AND sp.profile_status='active' LIMIT 1"
      ).bind(user.id).first(),
      db.prepare("SELECT COUNT(*) AS total FROM student_course_selections WHERE auth_user_id=?1").bind(user.id).first(),
      db.prepare("SELECT COALESCE(SUM(question_count),0) AS total FROM permanent_exam_attempts WHERE auth_user_id=?1 AND status='submitted'").bind(user.id).first(),
      db.prepare("SELECT COUNT(DISTINCT course_id) AS total FROM course_registrations WHERE auth_user_id=?1 AND status='completed'").bind(user.id).first(),
      db.prepare(
        "SELECT a.id,a.course_id,a.course_code,c.title AS course_title,a.ended_at,a.question_count,a.answered_count,a.correct_count,a.score_percent,a.exam_mode " +
        "FROM permanent_exam_attempts a LEFT JOIN courses c ON c.id=a.course_id " +
        "WHERE a.auth_user_id=?1 AND a.status='submitted' ORDER BY a.ended_at DESC LIMIT 1"
      ).bind(user.id).first(),
      db.prepare(
        "SELECT id,notification_type AS type,title,body,read_at,created_at,metadata_json " +
        "FROM notifications WHERE recipient_auth_user_id=?1 ORDER BY created_at DESC LIMIT 20"
      ).bind(user.id).all(),
      db.prepare("SELECT COUNT(*) AS total FROM notifications WHERE recipient_auth_user_id=?1 AND read_at IS NULL").bind(user.id).first(),
      db.prepare(
        "SELECT plan_code,ends_at FROM subscriptions WHERE auth_user_id=?1 AND status='active' " +
        "AND (starts_at IS NULL OR starts_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now')) " +
        "AND (ends_at IS NULL OR ends_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')) ORDER BY created_at DESC LIMIT 1"
      ).bind(user.id).first(),
      db.prepare(
        "SELECT r.role_key FROM admin_accounts a JOIN admin_account_roles ar ON ar.auth_user_id=a.auth_user_id " +
        "JOIN admin_roles r ON r.id=ar.role_id WHERE a.auth_user_id=?1 AND a.status='active' ORDER BY r.role_key LIMIT 1"
      ).bind(user.id).first(),
      db.prepare(
        "SELECT a.course_id,a.course_code,c.title AS course_title,SUM(a.correct_count) AS correct," +
        "SUM(a.question_count) AS total,ROUND(100.0*SUM(a.correct_count)/NULLIF(SUM(a.question_count),0)) AS percentage " +
        "FROM permanent_exam_attempts a LEFT JOIN courses c ON c.id=a.course_id " +
        "WHERE a.auth_user_id=?1 AND a.status='submitted' AND a.ended_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 days') " +
        "GROUP BY a.course_id,a.course_code,c.title HAVING SUM(a.question_count)>=5 AND SUM(a.correct_count)*1.0/SUM(a.question_count)<0.7 " +
        "ORDER BY percentage ASC,total DESC LIMIT 3"
      ).bind(user.id).all()
    ]);

    if (!profile) throw new HttpError(403, "Complete your active student profile to open your dashboard.");
    const notificationRows = notifications.results || [];
    return json({
      ok: true,
      user: {
        id: user.id, email: String(user.email || ""),
        display_name: String(profile.display_name || fallbackName || user.email || "Student"),
        avatar_url: String(profile.avatar_url || metadata.avatar_url || metadata.picture || "")
      },
      profile: {
        ...profile,
        institution: profile.institution_name || "",
        faculty: profile.faculty_name || "",
        college: profile.faculty_name || "",
        college_name: profile.faculty_name || "",
        department: profile.department_name || "",
        department_name: profile.department_name || "",
        programme: profile.programme_name || "",
        level: profile.academic_level_name || "",
        academic_level: profile.academic_level_name || "",
        study_level: profile.academic_level_name || ""
      },
      academic: {
        courses: Number(courseCount?.total || 0),
        questions: Number(questionTotal?.total || 0),
        completed: Number(completedCount?.total || 0)
      },
      latest_attempt: latestAttempt ? {
        id: String(latestAttempt.id), course_id: String(latestAttempt.course_id),
        course_code: String(latestAttempt.course_code || ""), course_title: String(latestAttempt.course_title || latestAttempt.course_code || "Practice"),
        created_at: String(latestAttempt.ended_at), total_questions: Number(latestAttempt.question_count || 0),
        correct_count: Number(latestAttempt.correct_count || 0), score_percent: Number(latestAttempt.score_percent || 0),
        mode: String(latestAttempt.exam_mode || "practice")
      } : null,
      notifications: notificationRows.map(row => ({
        id: String(row.id), type: String(row.type || "general"), title: String(row.title || ""),
        body: String(row.body || ""), is_read: row.read_at !== null,
        created_at: String(row.created_at || ""), metadata: (() => { try { return JSON.parse(row.metadata_json || "{}"); } catch { return {}; } })()
      })),
      unread_count: Number(unreadCount?.total || 0),
      subscription: {
        plan_code: String(subscription?.plan_code || "basic"),
        ends_at: subscription?.ends_at || null
      },
      role: (() => { const primaryRole = String(role?.role_key || "student"); return { primary_role: primaryRole, can_access: primaryRole !== "student", application_status: null }; })(),
      weaknesses: (weaknesses.results || []).map(row => ({
        course_id: String(row.course_id), courseCode: String(row.course_code || ""),
        course_title: String(row.course_title || row.course_code || "Course"),
        correct: Number(row.correct || 0), total: Number(row.total || 0), pct: Number(row.percentage || 0)
      }))
    });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME D1 dashboard lookup failed:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Your dashboard could not be loaded." }, status);
  }
}
