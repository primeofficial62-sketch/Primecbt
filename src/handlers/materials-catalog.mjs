// Student-facing catalogue for reviewed R2 PDF materials.
// Turso owns material metadata and course mapping; R2 owns the PDF bytes.
import crypto from "node:crypto";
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
  if (!token) throw new HttpError(401, "Sign in to view course materials.");
  const url = String(env.SUPABASE_AUTH_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/, "");
  const publicKey = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y");
  if (!publicKey) throw new HttpError(503, "Authentication verification is temporarily unavailable.");
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
const safeCourseMaterialKey = value => /^course-materials\/[A-Za-z0-9_-]+\.pdf$/i.test(String(value || ""));
const signRead = (secret, key) => crypto.createHmac("sha256", secret).update("read|" + key).digest("hex");

function toStudentMaterial(row, secret) {
  const key = String(row.storage_key || "");
  if (!safeCourseMaterialKey(key)) return null;
  return {
    id: String(row.id),
    title: String(row.title || "PDF learning resource").replace(/\s+/g, " ").trim().slice(0, 180),
    course: String(row.course_code || ""),
    course_id: String(row.course_id || ""),
    course_title: String(row.course_title || ""),
    file_url: "/api/material-pdf/" + encodeURIComponent(key) + "?s=" + signRead(secret, key),
    file_type: String(row.content_type || "application/pdf"),
    size_bytes: Number(row.file_size_bytes || 0),
    course_code_candidates: (() => {
      try {
        const values = JSON.parse(row.course_code_candidates_json || "[]");
        return Array.isArray(values) ? values.filter(value => typeof value === "string").slice(0, 12) : [];
      } catch (_) { return []; }
    })(),
    category: "PDF",
    created_at: row.created_at || null
  };
}

export async function handleMaterialsCatalog(request, env) {
  let client;
  try {
    if (request.method !== "GET") throw new HttpError(405, "Method not allowed.");
    await authenticate(request, env);
    const secret = String(env.ADMIN_SESSION_SECRET || "");
    const databaseUrl = String(env.TURSO_DATABASE_URL || "");
    const authToken = String(env.TURSO_AUTH_TOKEN || "");
    if (!secret) throw new HttpError(503, "PDF access is temporarily unavailable.");
    if (!databaseUrl.startsWith("libsql://") || !authToken) throw new HttpError(503, "The academic content database is not configured.");
    client = createClient({ url: databaseUrl, authToken });
    const requestedId = String(new URL(request.url).searchParams.get("id") || "").trim();
    const sql = "SELECT m.id,m.title,m.storage_key,m.content_type,m.file_size_bytes,m.course_code_candidates_json,m.created_at,c.id AS course_id,c.course_code,c.title AS course_title " +
      "FROM course_materials m LEFT JOIN courses c ON c.id=m.course_id LEFT JOIN institutions i ON i.id=c.institution_id " +
      "WHERE ((m.status='mapped' AND m.course_id IS NOT NULL AND i.status='active') OR (m.status='pending_review' AND m.course_id IS NULL)) " +
      (requestedId ? "AND m.id=? " : "") +
      "ORDER BY COALESCE(c.course_code,'') COLLATE NOCASE,m.title COLLATE NOCASE,m.id " +
      (requestedId ? "LIMIT 1" : "LIMIT 5000");
    const result = await client.execute({ sql, args: requestedId ? [requestedId] : [] });
    const materials = result.rows.map(row => toStudentMaterial(row, secret)).filter(Boolean);
    if (requestedId) {
      if (!materials.length) throw new HttpError(404, "This material is not available in the student catalogue.");
      return json({ ok: true, material: materials[0] });
    }
    return json({ ok: true, source: "turso+r2", count: materials.length, materials });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME materials catalogue error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Materials are temporarily unavailable." }, status);
  } finally {
    if (client) { try { await client.close(); } catch (_) {} }
  }
}
