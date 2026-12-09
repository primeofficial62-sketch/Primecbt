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
  return /^course-materials\/[A-Za-z0-9_-]+\.pdf$/.test(key) ? key : "";
};

export async function handleR2Upload(request, env) {
  const url = new URL(request.url);
  const key = safeKey(url.pathname.slice("/api/r2-upload/".length));
  const expires = Number(url.searchParams.get("e") || 0);
  const signature = url.searchParams.get("s") || "";
  const secret = String(env.ADMIN_SESSION_SECRET || "");
  if (!key || !secret || !expires || expires < Date.now() / 1000 ||
      !equal(sig(secret, "put|" + key + "|" + expires), signature)) return json({ error: "Upload link expired or invalid." }, 403);
  if (request.method !== "PUT") return json({ error: "Method not allowed." }, 405);
  if (!env.PDF_BUCKET || typeof env.PDF_BUCKET.put !== "function") return json({ error: "PDF_BUCKET R2 binding is missing." }, 503);
  const type = request.headers.get("content-type") || "";
  if (!/^application\/pdf(?:\s*;|$)/i.test(type)) return json({ error: "Only PDF files are accepted." }, 415);
  const size = Number(request.headers.get("content-length") || 0);
  if (size > 95 * 1024 * 1024) return json({ error: "PDF exceeds the 95 MB direct-upload limit. Split the file and retry." }, 413);
  try {
    await env.PDF_BUCKET.put(key, request.body, {
      httpMetadata: { contentType: "application/pdf", contentDisposition: "inline" },
      customMetadata: { uploadedAt: new Date().toISOString() }
    });
    return json({ ok: true, key }, 201);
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
    "content-type": "application/pdf",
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
  const rangeMatch = rangeHeader.match(/^bytes=(\\d*)-(\\d*)$/i);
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
