// Authenticated, read-only academic directory backed by the existing D1 catalogue.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to load the academic directory.");
  const authUrl = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (authUrl !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY;
  const response = await fetch(authUrl + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified.");
}
export async function handleAcademicDirectory(request, env) {
  try {
    if (request.method !== "GET") throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Academic directory is unavailable.");
    await authenticate(request, env);
    const url = new URL(request.url), list = String(url.searchParams.get("list") || "institutions");
    const institutionId = String(url.searchParams.get("institution_id") || "");
    const facultyId = String(url.searchParams.get("faculty_id") || "");
    let sql, args = [];
    if (list === "institutions") sql = "SELECT id,name,0 AS sort_order FROM institutions WHERE status='active' ORDER BY name COLLATE NOCASE";
    else if (list === "faculties") { sql = "SELECT id,name,institution_id,0 AS sort_order FROM faculties WHERE institution_id=?1 ORDER BY name COLLATE NOCASE"; args = [institutionId]; }
    else if (list === "departments") { sql = "SELECT id,name,institution_id,faculty_id,0 AS sort_order FROM departments WHERE institution_id=?1 AND (?2='' OR faculty_id=?2) ORDER BY name COLLATE NOCASE"; args = [institutionId, facultyId]; }
    else if (list === "academic_levels") { sql = "SELECT id,name,sort_order,institution_id FROM academic_levels WHERE institution_id=?1 ORDER BY sort_order,name"; args = [institutionId]; }
    else if (list === "programmes") { sql = "SELECT id,name,institution_id,department_id,0 AS sort_order FROM programmes WHERE status='active' AND institution_id=?1 AND department_id=?2 ORDER BY name COLLATE NOCASE"; args = [institutionId, String(url.searchParams.get("department_id") || "")]; }
    else throw new HttpError(400, "Unknown academic directory list.");
    if (["faculties","departments","academic_levels","programmes"].includes(list) && !institutionId) return json({ source:"d1", list, count:0, items:[] });
    const result = await env.DB.prepare(sql).bind(...args).all();
    return json({ source:"d1", list, count:result.results?.length || 0, items:result.results || [] });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME academic directory error:", error?.message || String(error));
    return json({ error:error instanceof HttpError ? error.message : "Academic directory is temporarily unavailable." }, status);
  }
}
