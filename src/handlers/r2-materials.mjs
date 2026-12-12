import crypto from "node:crypto";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const sig = (secret, value) => crypto.createHmac("sha256", secret).update(value).digest("hex");
const equal = (a, b) => {
  try {
    const x = Buffer.from(String(a || ""), "hex"), y = Buffer.from(String(b || ""), "hex");
    return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
  } catch { return false; }
};
const safeKey = (raw) => {
  let key = "";
  try { key = decodeURIComponent(raw || ""); } catch { return ""; }
  return /^course-materials\/[A-Za-z0-9_-]+\.(pdf|pptx?|docx?|txt)$/.test(key) ? key : "";
};

export async function handleR2Upload(request, env) {
  const url = new URL(request.url);
  const key = safeKey(url.pathname.slice("/api/r2-upload/".length));
  const expires = Number(url.searchParams.get("e") || 0);
  const expectedHash = String(url.searchParams.get("h") || "").toLowerCase();
  const signature = url.searchParams.get("s") || "";
  const secret = String(env.ADMIN_SESSION_SECRET || "");
  if (!key || !secret || !/^[a-f0-9]{64}$/.test(expectedHash) || !expires || expires < Date.now() / 1000 ||
      !equal(sig(secret, "put|" + key + "|" + expires + "|" + expectedHash), signature)) return json({ error: "Upload link expired or invalid." }, 403);
  if (request.method !== "PUT") return json({ error: "Method not allowed." }, 405);
  if (!env.PDF_BUCKET || typeof env.PDF_BUCKET.put !== "function") return json({ error: "PDF_BUCKET R2 binding is missing." }, 503);
  const type = request.headers.get("content-type") || "";
  const ext = key.split(".").pop().toLowerCase();
  const mimeByExt = { pdf: "application/pdf", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain" };
  const expectedType = mimeByExt[ext];
  if (!expectedType || type.split(";")[0].trim().toLowerCase() !== expectedType) return json({ error: "The file type does not match the selected document format." }, 415);
  const size = Number(request.headers.get("content-length") || 0);
  if (size > 95 * 1024 * 1024) return json({ error: "Document exceeds the 95 MB direct-upload limit. Split the file and retry." }, 413);
  try {
    // Hash the actual byte stream as R2 consumes it. The browser fingerprint is only a
    // preflight hint; it is never trusted as proof of the uploaded content.
    const hash = crypto.createHash("sha256");
    const reader = request.body.getReader();
    const verifiedStream = new ReadableStream({
      async pull(controller) {
        try {
          const part = await reader.read();
          if (part.done) { controller.close(); return; }
          hash.update(Buffer.from(part.value));
          controller.enqueue(part.value);
        } catch (error) { controller.error(error); }
      },
      cancel(reason) { return reader.cancel(reason); }
    });
    await env.PDF_BUCKET.put(key, verifiedStream, {
      httpMetadata: { contentType: expectedType, contentDisposition: "inline" },
      customMetadata: { uploadedAt: new Date().toISOString(), sha256: expectedHash }
    });
    const actualHash = hash.digest("hex");
    if (actualHash !== expectedHash) {
      await env.PDF_BUCKET.delete(key);
      return json({ error: "The uploaded file fingerprint did not match. Nothing was saved; please retry." }, 422);
    }
    return json({ ok: true, key, file_hash: actualHash }, 201);
  } catch (error) {
    console.error("R2 PDF upload failed:", error?.message || String(error));
    return json({ error: "Cloudflare R2 could not save this PDF. Please retry." }, 502);
  }
}

export async function handleR2Pdf(request, env) {
  const url = new URL(request.url);
  const key = safeKey(url.pathname.slice("/api/material-pdf/".length));
  const signature = url.searchParams.get("s") || "";
  const secret = String(env.ADMIN_SESSION_SECRET || "");
  if (!key || !secret || !equal(sig(secret, "read|" + key), signature)) return new Response("Not found", { status: 404 });
  if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405 });
  if (!env.PDF_BUCKET || typeof env.PDF_BUCKET.get !== "function") return new Response("PDF storage unavailable", { status: 503 });
  const object = await env.PDF_BUCKET.get(key);
  if (!object) return new Response("PDF not found", { status: 404 });
  const headers = new Headers({
    "content-type": object.httpMetadata?.contentType || "application/octet-stream",
    "content-disposition": 'inline; filename="' + key.split("/").pop().replace(/["\\\\]/g, "") + '"',
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=300",
    "x-content-type-options": "nosniff"
  });
  if (object.httpEtag) headers.set("etag", object.httpEtag);
  if (request.method === "HEAD") {
    if (object.size != null) headers.set("content-length", String(object.size));
    return new Response(null, { headers });
  }
  const rangeHeader = request.headers.get("range") || "";
  const rangeMatch = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
  if (rangeMatch && object.size != null) {
    let start = rangeMatch[1] ? Number(rangeMatch[1]) : Math.max(0, object.size - Number(rangeMatch[2] || 0));
    let end = rangeMatch[2] && rangeMatch[1] ? Number(rangeMatch[2]) : object.size - 1;
    if (!rangeMatch[1] && rangeMatch[2]) end = object.size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= object.size) {
      headers.set("content-range", "bytes */" + object.size);
      return new Response(null, { status: 416, headers });
    }
    end = Math.min(end, object.size - 1);
    const length = end - start + 1;
    const part = await env.PDF_BUCKET.get(key, { range: { offset: start, length } });
    if (!part) return new Response("PDF not found", { status: 404 });
    headers.set("content-range", "bytes " + start + "-" + end + "/" + object.size);
    headers.set("content-length", String(length));
    return new Response(part.body, { status: 206, headers });
  }
  if (object.size != null) headers.set("content-length", String(object.size));
  return new Response(object.body, { headers });
}
