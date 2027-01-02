const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const allowedTypes = new Set([
  "image/jpeg", "image/png", "image/webp", "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword", "text/plain", "text/markdown", "text/csv"
]);
const safeName = (value) => String(value || "attachment").replace(/[^\\p{L}\\p{N}._ -]/gu, "_").slice(0, 120) || "attachment";
async function getUser(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
  if (!token) return { error: json({ error: "Please sign in to manage chat attachments." }, 401) };
  const url = String(env.SUPABASE_AUTH_URL || env.SUPABASE_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
  if (!key) return { error: json({ error: "Authentication service is not configured." }, 503) };
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) return { error: json({ error: "Your session has expired. Please sign in again." }, 401) };
  const user = await response.json();
  if (!user?.id) return { error: json({ error: "Your session could not be verified." }, 401) };
  return { user };
}
function attachmentRow(row) {
  return { id: row.id, file_name: row.file_name, mime_type: row.mime_type, size_bytes: row.size_bytes, storage_path: row.storage_path };
}
async function ownedRows(db, where, values) {
  const result = await db.prepare("SELECT id,file_name,mime_type,size_bytes,storage_path FROM ai_message_attachments WHERE user_id=? AND " + where)
    .bind(...values).all();
  return result.results || [];
}
export async function handleAIAttachments(request, env) {
  if (!env.PDF_BUCKET || typeof env.PDF_BUCKET.put !== "function") return json({ error: "Private attachment storage is unavailable." }, 503);
  if (!env.DB) return json({ error: "Attachment metadata storage is unavailable." }, 503);
  let auth;
  try { auth = await getUser(request, env); }
  catch (error) { console.error("AI attachment authentication:", error?.message || String(error)); return json({ error: "Could not verify your account." }, 503); }
  if (auth.error) return auth.error;
  const user = auth.user, db = env.DB;
  const pathname = new URL(request.url).pathname;
  if (request.method === "POST" && pathname === "/api/ai-attachments") {
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid attachment request." }, 400); }
    const conversationId = String(body.conversation_id || ""), messageId = String(body.message_id || "");
    const fileName = safeName(body.file_name), data = String(body.data || "");
    const match = data.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!/^[0-9a-f-]{36}$/i.test(conversationId) || !/^[0-9a-f-]{36}$/i.test(messageId) || !match) return json({ error: "Attachment details are incomplete." }, 400);
    const mime = match[1].toLowerCase();
    if (!allowedTypes.has(mime)) return json({ error: "This file type cannot be saved to chat history." }, 415);
    const bytes = Buffer.from(match[2], "base64");
    if (!bytes.length || bytes.byteLength > 12 * 1024 * 1024) return json({ error: "Chat attachments must be smaller than 12 MB." }, 413);
    const id = crypto.randomUUID();
    const storagePath = "ai-attachments/" + user.id + "/" + conversationId + "/" + id + "/" + fileName;
    try {
      await env.PDF_BUCKET.put(storagePath, bytes, {
        httpMetadata: { contentType: mime, contentDisposition: "inline" },
        customMetadata: { owner: user.id, conversationId, messageId, uploadedAt: new Date().toISOString() }
      });
      try {
        await db.prepare("INSERT INTO ai_message_attachments (id,message_id,conversation_id,user_id,file_name,mime_type,size_bytes,storage_path) VALUES (?,?,?,?,?,?,?,?)")
          .bind(id, messageId, conversationId, user.id, fileName, mime, bytes.byteLength, storagePath).run();
      } catch (error) {
        await env.PDF_BUCKET.delete(storagePath);
        console.error("AI attachment D1 metadata save failed:", error?.message || String(error));
        return json({ error: "The file could not be linked to this conversation." }, 502);
      }
      return json({ id, file_name: fileName, mime_type: mime, size_bytes: bytes.byteLength }, 201);
    } catch (error) {
      console.error("AI attachment upload failed:", error?.message || String(error));
      return json({ error: "Private file storage failed. Please try again." }, 502);
    }
  }
  if (request.method === "DELETE" && pathname === "/api/ai-attachments") {
    const url = new URL(request.url), conversationId = url.searchParams.get("conversation_id") || "", messageId = url.searchParams.get("message_id") || "";
    if ((!conversationId && !messageId) || (conversationId && !/^[0-9a-f-]{36}$/i.test(conversationId)) || (messageId && !/^[0-9a-f-]{36}$/i.test(messageId))) return json({ error: "A valid conversation or message ID is required." }, 400);
    const where = conversationId ? "conversation_id=?" : "message_id=?";
    const value = conversationId || messageId;
    const rows = await ownedRows(db, where, [user.id, value]);
    await db.prepare("DELETE FROM ai_message_attachments WHERE user_id=? AND " + where).bind(user.id, value).run();
    await Promise.all(rows.map(row => env.PDF_BUCKET.delete(row.storage_path)));
    return json({ ok: true, deleted: rows.length });
  }
  const match = pathname.match(/^\\/api\\/ai-attachments\\/([0-9a-f-]{36})$/i);
  if (!match) return json({ error: "Attachment not found." }, 404);
  const row = await db.prepare("SELECT id,file_name,mime_type,size_bytes,storage_path FROM ai_message_attachments WHERE id=? AND user_id=?")
    .bind(match[1], user.id).first();
  if (!row?.storage_path) return new Response("Not found", { status: 404 });
  if (request.method === "DELETE") {
    await db.prepare("DELETE FROM ai_message_attachments WHERE id=? AND user_id=?").bind(row.id, user.id).run();
    await env.PDF_BUCKET.delete(row.storage_path);
    return json({ ok: true });
  }
  if (!["GET", "HEAD"].includes(request.method)) return json({ error: "Method not allowed." }, 405);
  const object = await env.PDF_BUCKET.get(row.storage_path);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers({
    "content-type": row.mime_type || object.httpMetadata?.contentType || "application/octet-stream",
    "content-disposition": 'inline; filename="' + safeName(row.file_name).replace(/["\\\\]/g, "") + '"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff"
  });
  if (row.size_bytes != null) headers.set("content-length", String(row.size_bytes));
  if (request.method === "HEAD") return new Response(null, { headers });
  return new Response(object.body, { headers });
}
