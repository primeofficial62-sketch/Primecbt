import crypto from "node:crypto";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const hmac = (secret, value) => crypto.createHmac("sha256", secret).update(value).digest("hex");
const safeEqual = (a, b) => {
  try {
    const x = Buffer.from(String(a || ""), "hex"), y = Buffer.from(String(b || ""), "hex");
    return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
  } catch { return false; }
};
const safeName = value => String(value || "").replace(/[^A-Za-z0-9._-]/g, "_").slice(-110) || "attachment";
const connectPath = value => {
  const path = String(value || "");
  return /^(?:group\/[0-9a-f-]{36}\/[0-9a-f-]{36}|dm\/[0-9a-f-]{36}\/[0-9a-f-]{36})\/[A-Za-z0-9._-]{1,180}$/i.test(path) ? path : "";
};
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return { error: json({ error: "Please sign in to manage files." }, 401) };
  // Use only PRIME CBT's active authentication project. Never fall back to the
  // retired project or an embedded public key when deployment configuration is absent.
  const url = String(env.SUPABASE_AUTH_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/, "");
  const key = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y");
  if (url !== "https://ndwoatgzmrsvedvgbrpe.supabase.co" || !key) {
    return { error: json({ error: "Account authentication is not configured for the active PRIME CBT project." }, 503) };
  }
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) return { error: json({ error: "Your session has expired. Please sign in again." }, 401) };
  return { user: await response.json(), token, url, key };
}
async function canAccess(auth, path) {
  const response = await fetch(auth.url + "/rest/v1/rpc/connect_can_access_attachment", {
    method: "POST",
    headers: { apikey: auth.key, Authorization: "Bearer " + auth.token, "content-type": "application/json" },
    body: JSON.stringify({ p_name: path }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) return false;
  return (await response.json().catch(() => false)) === true;
}
export async function handleR2UserFiles(request, env) {
  const url = new URL(request.url), path = url.pathname;
  const bucket = env.PDF_BUCKET;
  if (!bucket) return json({ error: "R2 storage is unavailable." }, 503);

  if (path === "/api/avatar-upload" && request.method === "POST") {
    let auth;
    try { auth = await authenticate(request, env); } catch { return json({ error: "Could not verify your account." }, 503); }
    if (auth.error) return auth.error;
    const key = String(request.headers.get("x-avatar-path") || "");
    if (!new RegExp("^avatars/" + auth.user.id + "/avatar-[0-9]{10,16}\\.(?:jpg|png|webp)$").test(key)) return json({ error: "Invalid profile photo path." }, 400);
    const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!new Set(["image/jpeg", "image/png", "image/webp"]).has(type)) return json({ error: "Choose a JPG, PNG or WebP image." }, 415);
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 2 * 1024 * 1024) return json({ error: "Image must be under 2 MB." }, 413);
    await bucket.put(key, bytes, { httpMetadata: { contentType: type, contentDisposition: "inline" }, customMetadata: { owner: auth.user.id } });
    return json({ ok: true, url: "/api/avatar/" + auth.user.id + "/" + key.split("/").pop() }, 201);
  }

  if (path.startsWith("/api/avatar/") && ["GET", "HEAD"].includes(request.method)) {
    const key = path.slice("/api/avatar/".length);
    if (!/^([0-9a-f-]{36})\/avatar-[0-9]{10,16}\.(?:jpg|png|webp)$/i.test(key)) return new Response("Not found", { status: 404 });
    const object = await bucket.get("avatars/" + key);
    if (!object) return new Response("Not found", { status: 404 });
    const headers = new Headers({
      "content-type": object.httpMetadata?.contentType || "application/octet-stream",
      "cache-control": "public, max-age=86400, immutable",
      "x-content-type-options": "nosniff"
    });
    if (object.size != null) headers.set("content-length", String(object.size));
    return request.method === "HEAD" ? new Response(null, { headers }) : new Response(object.body, { headers });
  }

  if (path !== "/api/connect-attachments") return json({ error: "Not found." }, 404);
  const secret = String(env.ADMIN_SESSION_SECRET || "");
  if (!secret) return json({ error: "Private file signing is not configured." }, 503);

  if (request.method === "GET" && url.searchParams.has("s")) {
    const key = connectPath(url.searchParams.get("path"));
    const expires = Number(url.searchParams.get("e") || 0);
    const signature = url.searchParams.get("s") || "";
    if (!key || !expires || expires < Date.now() / 1000 || expires > Date.now() / 1000 + 3700 ||
        !safeEqual(hmac(secret, "read|" + key + "|" + expires), signature)) return new Response("Not found", { status: 404 });
    const object = await bucket.get("connect-attachments/" + key);
    if (!object) return new Response("Not found", { status: 404 });
    const headers = new Headers({
      "content-type": object.httpMetadata?.contentType || "application/octet-stream",
      "content-disposition": 'inline; filename="' + safeName(key.split("/").pop()).replace(/["\\\\]/g, "") + '"',
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff"
    });
    if (object.size != null) headers.set("content-length", String(object.size));
    return new Response(object.body, { headers });
  }

  let auth;
  try { auth = await authenticate(request, env); } catch { return json({ error: "Could not verify your account." }, 503); }
  if (auth.error) return auth.error;

  if (request.method === "GET") {
    const key = connectPath(url.searchParams.get("path"));
    if (!key || !(await canAccess(auth, key))) return new Response("Not found", { status: 404 });
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const signature = hmac(secret, "read|" + key + "|" + expires);
    return json({ url: new URL("/api/connect-attachments?path=" + encodeURIComponent(key) + "&e=" + expires + "&s=" + signature, url.origin).toString() });
  }

  if (request.method === "POST") {
    const key = connectPath(request.headers.get("x-attachment-path"));
    if (!key || !(await canAccess(auth, key))) return json({ error: "You do not have access to this conversation attachment." }, 403);
    const type = (request.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase();
    const allowed = new Set(["image/jpeg","image/png","image/webp","image/gif","video/mp4","video/webm","application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-powerpoint","application/vnd.openxmlformats-officedocument.presentationml.presentation","text/plain","audio/webm","audio/ogg","audio/mpeg","audio/mp4"]);
    if (!allowed.has(type)) return json({ error: "This file type is not supported." }, 415);
    const declared = Number(request.headers.get("content-length") || 0);
    if (declared > 20 * 1024 * 1024) return json({ error: "Files must be 20 MB or smaller." }, 413);
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 20 * 1024 * 1024) return json({ error: "Files must be 20 MB or smaller." }, 413);
    await bucket.put("connect-attachments/" + key, bytes, { httpMetadata: { contentType: type, contentDisposition: "inline" }, customMetadata: { owner: auth.user.id } });
    return json({ ok: true, path: key }, 201);
  }
  return json({ error: "Method not allowed." }, 405);
}
