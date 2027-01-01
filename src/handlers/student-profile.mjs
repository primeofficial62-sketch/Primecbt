// PRIME CBT student profile API backed by Cloudflare D1.
// Supabase Auth verifies identity; D1 owns the application profile.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to access your student profile.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY;
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
async function ensureProfile(db, user) {
  const metadata = user.user_metadata || {};
  const displayName = String(metadata.full_name || metadata.name || metadata.display_name || "").trim().slice(0, 160) || null;
  await db.prepare("INSERT INTO student_profiles (auth_user_id,display_name) VALUES (?1,?2) ON CONFLICT(auth_user_id) DO NOTHING")
    .bind(user.id, displayName).run();
  const profile = await db.prepare("SELECT * FROM student_profiles WHERE auth_user_id=?1 LIMIT 1").bind(user.id).first();
  if (!profile || profile.profile_status !== "active") throw new HttpError(403, "This student profile is not active.");
  return profile;
}
// Never accept verification_status or profile_status from a student-controlled request.
const PROFILE_FIELDS = new Set([
  "institution_id", "faculty_id", "department_id", "programme_id", "academic_level_id",
  "matriculation_number", "display_name", "phone_number", "semester", "avatar_url"
]);
function cleanText(value, field, max) {
  if (value === null || value === "") return null;
  if (typeof value !== "string") throw new HttpError(400, field + " must be text.");
  const clean = value.trim();
  if (clean.length > max) throw new HttpError(400, field + " is too long.");
  return clean || null;
}
async function validateAcademicLinks(db, profile) {
  const { institution_id, faculty_id, department_id, programme_id, academic_level_id } = profile;
  if (institution_id) {
    const row = await db.prepare("SELECT id FROM institutions WHERE id=?1 AND status='active'").bind(institution_id).first();
    if (!row) throw new HttpError(400, "The selected institution is unavailable.");
  }
  if ((faculty_id || department_id || programme_id || academic_level_id) && !institution_id) {
    throw new HttpError(400, "Choose an institution before selecting academic details.");
  }
  if (faculty_id) {
    const row = await db.prepare("SELECT id FROM faculties WHERE id=?1 AND institution_id=?2").bind(faculty_id, institution_id).first();
    if (!row) throw new HttpError(400, "The selected faculty does not belong to the selected institution.");
  }
  if (department_id) {
    const row = await db.prepare("SELECT id,faculty_id FROM departments WHERE id=?1 AND institution_id=?2").bind(department_id, institution_id).first();
    if (!row || (row.faculty_id && row.faculty_id !== faculty_id)) throw new HttpError(400, "The selected department does not match the selected institution and faculty.");
  }
  if (programme_id) {
    const row = await db.prepare("SELECT id FROM programmes WHERE id=?1 AND institution_id=?2 AND department_id=?3").bind(programme_id, institution_id, department_id).first();
    if (!row) throw new HttpError(400, "The selected programme does not match the selected institution and department.");
  }
  if (academic_level_id) {
    const row = await db.prepare("SELECT id FROM academic_levels WHERE id=?1 AND institution_id=?2").bind(academic_level_id, institution_id).first();
    if (!row) throw new HttpError(400, "The selected academic level does not belong to the selected institution.");
  }
}
async function updateProfile(db, user, body, current) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "A profile object is required.");
  const keys = Object.keys(body);
  if (!keys.length || keys.some((key) => !PROFILE_FIELDS.has(key))) throw new HttpError(400, "The request contains unsupported profile fields.");
  const values = { ...current };
  for (const key of keys) {
    if (["institution_id", "faculty_id", "department_id", "programme_id", "academic_level_id"].includes(key)) values[key] = cleanText(body[key], key, 128);
    else if (key === "matriculation_number") values[key] = cleanText(body[key], key, 64);
    else if (key === "display_name") values[key] = cleanText(body[key], key, 160);
    else if (key === "phone_number") values[key] = cleanText(body[key], key, 32);
    else if (key === "semester") {
      values[key] = cleanText(body[key], key, 32);
      if (values[key] && !["First Semester", "Second Semester", "Trimester 1", "Trimester 2", "Trimester 3"].includes(values[key])) {
        throw new HttpError(400, "Choose a valid semester.");
      }
    } else if (key === "avatar_url") {
      values[key] = cleanText(body[key], key, 2048);
      if (values[key] && !/^https:\/\//i.test(values[key])) throw new HttpError(400, "The profile photo URL must use HTTPS.");
    }
  }
  await validateAcademicLinks(db, values);
  const assignments = keys.map((key, index) => key + "=?"+(index + 1));
  assignments.push("updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')");
  const statement = "UPDATE student_profiles SET " + assignments.join(",") + " WHERE auth_user_id=?"+(keys.length + 1)+" AND profile_status='active'";
  const params = keys.map((key) => values[key]);
  params.push(user.id);
  try {
    await db.prepare(statement).bind(...params).run();
  } catch (error) {
    if (/UNIQUE constraint failed: student_profiles\.institution_id, student_profiles\.matriculation_number/i.test(String(error?.message || error))) {
      throw new HttpError(409, "That matriculation number is already registered for this institution.");
    }
    throw error;
  }
  return readProfile(db, user.id);
}
async function readProfile(db, userId) {
  return db.prepare(`
    SELECT sp.*,
      i.name AS institution_name,
      f.name AS faculty_name,
      d.name AS department_name,
      p.name AS programme_name,
      al.name AS academic_level_name
    FROM student_profiles sp
    LEFT JOIN institutions i ON i.id=sp.institution_id
    LEFT JOIN faculties f ON f.id=sp.faculty_id
    LEFT JOIN departments d ON d.id=sp.department_id
    LEFT JOIN programmes p ON p.id=sp.programme_id
    LEFT JOIN academic_levels al ON al.id=sp.academic_level_id
    WHERE sp.auth_user_id=?1 LIMIT 1
  `).bind(userId).first();
}
export async function handleStudentProfile(request, env) {
  try {
    if (request.method !== "GET" && request.method !== "PATCH") throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Student profile storage is temporarily unavailable.");
    const user = await authenticate(request, env);
    await ensureProfile(env.DB, user);
    const profile = await readProfile(env.DB, user.id);
    if (request.method === "GET") return json({ source: "d1", profile });
    const body = await request.json().catch(() => null);
    const updated = await updateProfile(env.DB, user, body, profile);
    return json({ profile: updated });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME student profile API error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Student profile service is temporarily unavailable." }, status);
  }
}
