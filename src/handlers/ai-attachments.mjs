const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const allowedTypes = new Set([
  "image/jpeg", "image/png", "image/webp", "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword", "text/plain", "text/markdown", "text/csv"
]);
const safeName = (value) => String(value || "attachment").replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 120) || "attachment";
async function getUser(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return { error: json({ error: "Please sign in to manage chat attachments." }, 401) };
  const url = env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co";
  const key = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) return { error: json({ error: "Your session has expired. Please sign in again." }, 401) };
  return { user: await response.json(), token, url, key };
}
async function rest(envUser, path, options = {}) {
  return fetch(envUser.url + "/rest/v1/" + path, {
    ...options,
    headers: {
      apikey: envUser.key,
      Authorization: "Bearer " + envUser.token,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
}
export async function handleAIAttachments(request, env) {
  if (!env.PDF_BUCKET || typeof env.PDF_BUCKET.put !== "function") return json({ error: "Private attachment storage is unavailable." }, 503);
  let auth;
  try { auth = await getUser(request, env); }
  catch (error) { console.error("AI attachment authentication:", error?.message || String(error)); return json({ error: "Could not verify your account." }, 503); }
  if (auth.error) return auth.error;
  const { user, token, url, key } = auth;
  const ctx = { user, token, url, key };
  const pathname = new URL(request.url).pathname;
  if (request.method === "POST" && pathname === "/api/ai-attachments") {
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid attachment request." }, 400); }
    const conversationId = String(body.conversation_id || "");
    const messageId = String(body.message_id || "");
    const fileName = safeName(body.file_name);
    const data = String(body.data || "");
    const match = data.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!/^[0-9a-f-]{36}$/i.test(conversationId) || !/^[0-9a-f-]{36}$/i.test(messageId) || !match) return json({ error: "Attachment details are incomplete." }, 400);
    const mime = match[1].toLowerCase();
    if (!allowedTypes.has(mime)) return json({ error: "This file type cannot be saved to chat history." }, 415);
    const bytes = Buffer.from(match[2], "base64");
    if (!bytes.length || bytes.byteLength > 12 * 1024 * 1024) return json({ error: "Chat attachments must be smaller than 12 MB." }, 413);
    const storagePath = "ai-attachments/" + user.id + "/" + conversationId + "/" + crypto.randomUUID() + "/" + fileName;
    try {
      await env.PDF_BUCKET.put(storagePath, bytes, {
        httpMetadata: { contentType: mime, contentDisposition: "inline" },
        customMetadata: { owner: user.id, conversationId, messageId, uploadedAt: new Date().toISOString() }
      });
      const saved = await rest(ctx, "ai_message_attachments", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          message_id: messageId, conversation_id: conversationId, user_id: user.id,
          file_name: fileName, mime_type: mime, size_bytes: bytes.byteLength, storage_path: storagePath
        })
      });
      const savedData = await saved.json().catch(() => []);
      if (!saved.ok || !savedData[0]) {
        await env.PDF_BUCKET.delete(storagePath);
        console.error("AI attachment metadata save failed:", saved.status);
        return json({ error: "The file could not be linked to this conversation." }, 502);
      }
      return json({ id: savedData[0].id, file_name: fileName, mime_type: mime, size_bytes: bytes.byteLength }, 201);
    } catch (error) {
      console.error("AI attachment upload failed:", error?.message || String(error));
      return json({ error: "Private file storage failed. Please try again." }, 502);
    }
  }
  if (request.method === "DELETE" && pathname === "/api/ai-attachments") {
    const url = new URL(request.url);
    const conversationId = url.searchParams.get("conversation_id") || "";
    const messageId = url.searchParams.get("message_id") || "";
    if ((!conversationId && !messageId) || (conversationId && !/^[0-9a-f-]{36}$/i.test(conversationId)) ||
        (messageId && !/^[0-9a-f-]{36}$/i.test(messageId))) return json({ error: "A valid conversation or message ID is required." }, 400);
    const filter = conversationId ? "conversation_id=eq." + encodeURIComponent(conversationId) : "message_id=eq." + encodeURIComponent(messageId);
    const found = await rest(ctx, "ai_message_attachments?" + filter + "&user_id=eq." + encodeURIComponent(user.id) + "&select=id,storage_path");
    const rows = await found.json().catch(() => []);
    if (!found.ok) return json({ error: "Could not list saved attachments for cleanup." }, 502);
    const removed = await rest(ctx, "ai_message_attachments?" + filter + "&user_id=eq." + encodeURIComponent(user.id), { method: "DELETE" });
    if (!removed.ok) return json({ error: "Could not remove saved attachment records." }, 502);
    await Promise.all((Array.isArray(rows) ? rows : []).map((row) => row.storage_path ? env.PDF_BUCKET.delete(row.storage_path) : Promise.resolve()));
    return json({ ok: true, deleted: Array.isArray(rows) ? rows.length : 0 });
  }
  const match = pathname.match(/^\/api\/ai-attachments\/([0-9a-f-]{36})$/i);
  if (!match) return json({ error: "Attachment not found." }, 404);
  const attachmentId = match[1];
  const lookup = await rest(ctx, "ai_message_attachments?id=eq." + encodeURIComponent(attachmentId) + "&user_id=eq." + encodeURIComponent(user.id) + "&select=id,file_name,mime_type,size_bytes,storage_path");
  const rows = await lookup.json().catch(() => []);
  const record = Array.isArray(rows) ? rows[0] : null;
  if (!lookup.ok || !record?.storage_path) return new Response("Not found", { status: 404 });
  if (request.method === "DELETE") {
    const removed = await rest(ctx, "ai_message_attachments?id=eq." + encodeURIComponent(attachmentId) + "&user_id=eq." + encodeURIComponent(user.id), { method: "DELETE" });
    if (!removed.ok) return json({ error: "Could not remove this attachment." }, 502);
    await env.PDF_BUCKET.delete(record.storage_path);
    return json({ ok: true });
  }
  if (!["GET", "HEAD"].includes(request.method)) return json({ error: "Method not allowed." }, 405);
  const object = await env.PDF_BUCKET.get(record.storage_path);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers({
    "content-type": record.mime_type || object.httpMetadata?.contentType || "application/octet-stream",
    "content-disposition": 'inline; filename="' + safeName(record.file_name).replace(/["\\]/g, "") + '"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff"
  });
  if (record.size_bytes != null) headers.set("content-length", String(record.size_bytes));
  if (request.method === "HEAD") return new Response(null, { headers });
  return new Response(object.body, { headers });
}
