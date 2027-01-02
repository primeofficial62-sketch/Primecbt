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
  const segments=key.split("/");
  if(segments.some(part=>!part||part==="."||part===".."||!/^[A-Za-z0-9 _().+-]+$/.test(part)))return "";
  if(key.startsWith("course-materials/")&&/\.(pdf|pptx?|docx?|txt)$/i.test(key))return key;
  if(key.startsWith("community-media/")&&segments.length===2&&/\.(jpg|jpeg|png|webp|gif)$/i.test(key))return key;
  if(key.startsWith("community-documents/")&&segments.length===2&&/\.(pdf|pptx?|docx?|txt)$/i.test(key))return key;
  return "";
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
  const mimeByExt = { pdf: "application/pdf", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
  const expectedType = mimeByExt[ext];
  if (!expectedType || type.split(";")[0].trim().toLowerCase() !== expectedType) return json({ error: "The file type does not match the selected document format." }, 415);
  try {
    const isCommunityImage = key.startsWith("community-media/");
    const isCommunityDocument = key.startsWith("community-documents/");
    const maxBytes = isCommunityImage ? 12 * 1024 * 1024 : isCommunityDocument ? 25 * 1024 * 1024 : 95 * 1024 * 1024;
    const sizeError = isCommunityImage ? "Image exceeds the 12 MB upload limit." : isCommunityDocument ? "Announcement documents must be 25 MB or smaller." : "Document exceeds the 95 MB direct-upload limit. Split the file and retry.";
    // Reject oversized declared bodies before buffering them in Worker memory.
    const declaredLength = request.headers.get("content-length");
    if (declaredLength !== null) {
      const parsedLength = Number(declaredLength);
      if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) return json({ error: "Invalid upload size." }, 400);
      if (parsedLength > maxBytes) return json({ error: sizeError }, 413);
    }
    // Verify the complete upload before writing anything to R2. Buffering also avoids
    // failures caused by forwarding an unknown-length request stream into R2Bucket.put.
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > maxBytes) return json({ error: sizeError }, 413);
    const actualHash = crypto.createHash("sha256").update(Buffer.from(bytes)).digest("hex");
    if (actualHash !== expectedHash) {
      return json({ error: "The uploaded file fingerprint did not match. Nothing was saved; please retry." }, 422);
    }
    await env.PDF_BUCKET.put(key, bytes, {
      httpMetadata: { contentType: expectedType, contentDisposition: "inline" },
      customMetadata: { uploadedAt: new Date().toISOString(), sha256: actualHash }
    });
    return json({ ok: true, key, file_hash: actualHash }, 201);
  } catch (error) {
    console.error("R2 PDF upload failed:", error?.stack || error?.message || String(error));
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
  const bucket = env.PDF_BUCKET;
  if (!bucket || typeof bucket.get !== "function") return new Response("PDF storage unavailable", { status: 503 });

  const rangeHeader = request.headers.get("range") || "";
  let metadata = null;
  let object = null;
  // Use R2 head() for range and HEAD requests. PDF.js may issue many small
  // byte-range reads; fetching the full object just to learn its size on every
  // request adds avoidable R2 work and latency.
  if ((request.method === "HEAD" || rangeHeader || request.headers.has("if-none-match") || request.headers.has("if-range")) && typeof bucket.head === "function") {
    metadata = await bucket.head(key);
    if (!metadata) return new Response("PDF not found", { status: 404 });
  } else {
    object = await bucket.get(key);
    if (!object) return new Response("PDF not found", { status: 404 });
    metadata = object;
  }

  const filename = key.split("/").pop().replace(/["\\\\]/g, "");
  const headers = new Headers({
    "content-type": metadata.httpMetadata?.contentType || "application/octet-stream",
    "content-disposition": 'inline; filename="' + filename + '"',
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=300",
    "x-content-type-options": "nosniff"
  });
  if (metadata.httpEtag) headers.set("etag", metadata.httpEtag);
  if (metadata.size != null) headers.set("content-length", String(metadata.size));

  const etag = metadata.httpEtag || "";
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch && etag && ifNoneMatch.split(",").map(value => value.trim()).includes(etag)) {
    return new Response(null, { status: 304, headers });
  }

  if (request.method === "HEAD") return new Response(null, { headers });

  // If-Range mismatch means the client must receive the current full object.
  const ifRange = request.headers.get("if-range");
  const useRange = !!rangeHeader && (!ifRange || !etag || ifRange.trim() === etag);
  const rangeMatch = useRange ? rangeHeader.match(/^bytes=(\d*)-(\d*)$/i) : null;
  if (rangeMatch && metadata.size != null) {
    const size = Number(metadata.size);
    let start = rangeMatch[1] ? Number(rangeMatch[1]) : Math.max(0, size - Number(rangeMatch[2] || 0));
    let end = rangeMatch[2] && rangeMatch[1] ? Number(rangeMatch[2]) : size - 1;
    if (!rangeMatch[1] && rangeMatch[2]) end = size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) {
      headers.set("content-range", "bytes */" + size);
      headers.delete("content-length");
      return new Response(null, { status: 416, headers });
    }
    end = Math.min(end, size - 1);
    const length = end - start + 1;
    const part = await bucket.get(key, { range: { offset: start, length } });
    if (!part) return new Response("PDF not found", { status: 404 });
    headers.set("content-range", "bytes " + start + "-" + end + "/" + size);
    headers.set("content-length", String(length));
    return new Response(part.body, { status: 206, headers });
  }

  if (!object) object = await bucket.get(key);
  if (!object) return new Response("PDF not found", { status: 404 });
  if (object.size != null) headers.set("content-length", String(object.size));
  if (object.httpEtag) headers.set("etag", object.httpEtag);
  return new Response(object.body, { headers });
}

export async function handleR2Conversion(request, env) {
  const url = new URL(request.url);
  const key = safeKey(url.pathname.slice("/api/r2-conversion/".length));
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "");
  const supplied = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!key || !key.startsWith("course-materials/converted-") || !serviceKey || supplied !== serviceKey) {
    return json({ error: "Not authorised." }, 401);
  }
  const bucket = env.PDF_BUCKET;
  if (!bucket || typeof bucket.put !== "function" || typeof bucket.head !== "function") {
    return json({ error: "PDF_BUCKET R2 binding is missing." }, 503);
  }
  const secret = String(env.ADMIN_SESSION_SECRET || "");
  if (!secret) return json({ error: "Private PDF signing is not configured." }, 503);
  const pdfUrl = "https://prime-cbt.name.ng/api/material-pdf/" + encodeURIComponent(key) + "?s=" + sig(secret, "read|" + key);
  if (request.method === "GET") {
    const object = await bucket.head(key);
    if (!object) return json({ error: "PDF not found." }, 404);
    return json({ pdf_url: pdfUrl, size: object.size, cached: true });
  }
  if (request.method !== "PUT") return json({ error: "Method not allowed." }, 405);
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > 100 * 1024 * 1024) return json({ error: "Converted PDF exceeds 100 MB." }, 413);
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > 100 * 1024 * 1024) return json({ error: "Converted PDF size is invalid." }, 413);
  const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/pdf") return json({ error: "Only PDF output is accepted." }, 415);
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return json({ error: "The converted file is not a valid PDF." }, 422);
  await bucket.put(key, bytes, {
    httpMetadata: { contentType: "application/pdf", contentDisposition: "inline" },
    customMetadata: { convertedAt: new Date().toISOString() }
  });
  return json({ pdf_url: pdfUrl, size: bytes.byteLength, cached: false }, 201);
}
