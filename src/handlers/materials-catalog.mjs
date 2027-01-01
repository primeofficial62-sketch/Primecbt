// Student-facing read-only catalogue for R2 PDF objects.
// Metadata is read from D1; PDF bytes remain in Cloudflare R2.
import crypto from "node:crypto";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to view course materials.");
  const url = String(env.SUPABASE_AUTH_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/, "");
  if (url !== "https://ndwoatgzmrsvedvgbrpe.supabase.co") throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
  if (!url || !publicKey) throw new HttpError(503, "Authentication verification is temporarily unavailable.");
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
const safeCourseMaterialKey = value =>
  /^course-materials\/[A-Za-z0-9_-]+\.pdf$/i.test(String(value || ""));
const signRead = (secret, key) => crypto.createHmac("sha256", secret).update("read|" + key).digest("hex");

export async function handleMaterialsCatalog(request, env) {
  try {
    if (request.method !== "GET") throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Materials catalogue is temporarily unavailable.");
    const user = await authenticate(request, env);
    const secret = String(env.ADMIN_SESSION_SECRET || "");
    if (!secret) throw new HttpError(503, "PDF access is temporarily unavailable.");
    const requestedId = String(new URL(request.url).searchParams.get("id") || "").trim();
    if (requestedId && !/^r2_[a-f0-9]{32}$/i.test(requestedId)) throw new HttpError(400, "Invalid material ID.");
    const query = "SELECT m.id,m.title,m.storage_key,m.content_type,m.size_bytes,m.course_code_candidates_json,m.created_at," +
      "m.course_id,c.course_code,c.title AS course_title " +
      "FROM material_registry m LEFT JOIN courses c ON c.id=m.course_id " +
      "WHERE m.status='pending_review' " +
      (requestedId ? "AND m.id=? " : "") +
      "ORDER BY COALESCE(c.course_code,''),m.title COLLATE NOCASE,m.id " +
      (requestedId ? "LIMIT 1" : "LIMIT 250");
    const statement = env.DB.prepare(query);
    const result = await (requestedId ? statement.bind(requestedId) : statement).all();
    const isStudentMaterial = row => {
      const title = String(row.title || "");
      const titleOnlyPast = /past[\s_-]*questions?/i.test(title) && !/\b(summary|lecture notes?|study material|revision|study guide)\b/i.test(title);
      return !titleOnlyPast && safeCourseMaterialKey(row.storage_key);
    };
    const materials = (result.results || []).filter(isStudentMaterial).map(row => {
      let candidates = [];
      try {
        const parsed = JSON.parse(row.course_code_candidates_json || "[]");
        if (Array.isArray(parsed)) candidates = parsed.filter(value => typeof value === "string").slice(0, 12);
      } catch (_) {}
      const key = String(row.storage_key);
      return {
        id: String(row.id),
        title: String(row.title || "PDF learning resource").replace(/\s+/g, " ").trim().slice(0, 180),
        file_url: "/api/material-pdf/" + encodeURIComponent(key) + "?s=" + signRead(secret, key),
        file_type: String(row.content_type || "application/pdf"),
        size_bytes: Number(row.size_bytes || 0),
        course_code_candidates: candidates,
        created_at: row.created_at || null,
        course: String(row.course_code || ""),
        course_id: String(row.course_id || ""),
        course_title: String(row.course_title || "")
      };
    });
    if (requestedId) {
      if (!materials.length) throw new HttpError(404, "This material is not available in the student catalogue.");
      return json({ ok: true, material: materials[0] });
    }
    return json({ ok: true, count: materials.length, materials });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME materials catalogue error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Materials are temporarily unavailable." }, status);
  }
}
