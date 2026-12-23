import adminHandler from "../api/admin.js";
import crypto from "node:crypto";

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

function safeEqualHex(left, right) {
  if (!/^[a-f0-9]+$/i.test(left) || !/^[a-f0-9]+$/i.test(right) || left.length !== right.length || left.length % 2) return false;
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function responseBridge() {
  let statusCode = 200;
  const headers = new Headers();
  let body = null;
  return {
    res: {
      setHeader(name, value) {
        if (Array.isArray(value)) {
          headers.delete(name);
          for (const item of value) headers.append(name, String(item));
        } else {
          headers.set(name, String(value));
        }
      },
      status(code) {
        statusCode = Number(code) || 200;
        return { json(value) { body = value; } };
      },
      json(value) { body = value; },
    },
    toResponse() {
      headers.set("Content-Type", "application/json; charset=utf-8");
      return new Response(JSON.stringify(body ?? null), { status: statusCode, headers });
    },
  };
}

async function handleAdmin(request, env, ctx, internalCron = false) {
  let body = {};
  try { body = await request.json(); } catch { return json({ error: "A valid JSON request body is required." }, 400); }
  const bridge = responseBridge();
  const req = {
    method: request.method,
    headers: Object.fromEntries(request.headers.entries()),
    body,
    internalCron,
  };
  await adminHandler(req, bridge.res, ctx, env);
  return bridge.toResponse();
}

function validObjectKey(key) {
  return /^(?:course-materials|community-media|community-documents)\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(key);
}

async function uploadToR2(request, env, url) {
  if (request.method !== "PUT" && request.method !== "POST") return json({ error: "Method not allowed." }, 405, { Allow: "PUT, POST" });
  const key = decodeURIComponent(url.pathname.slice("/api/r2-upload/".length));
  const expires = url.searchParams.get("e") || "";
  const fileHash = (url.searchParams.get("h") || "").toLowerCase();
  const signature = url.searchParams.get("s") || "";
  const secret = String(env.ADMIN_SESSION_SECRET || "");
  if (!validObjectKey(key) || !/^\d{10}$/.test(expires) || !/^[a-f0-9]{64}$/.test(fileHash) || !secret) {
    return json({ error: "Invalid or incomplete upload link." }, 400);
  }
  if (Number(expires) < Math.floor(Date.now() / 1000)) return json({ error: "This upload link has expired. Request a new one." }, 410);
  const expected = crypto.createHmac("sha256", secret).update("put|" + key + "|" + expires + "|" + fileHash).digest("hex");
  if (!safeEqualHex(signature, expected)) return json({ error: "Upload link signature is invalid." }, 403);
  const bucket = env.PDF_BUCKET;
  if (!bucket || typeof bucket.put !== "function") return json({ error: "Cloudflare R2 storage is not configured." }, 503);
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength) return json({ error: "The uploaded file is empty." }, 400);
  if (bytes.byteLength > 100 * 1024 * 1024) return json({ error: "The file exceeds the 100 MB upload limit." }, 413);
  const actualHash = crypto.createHash("sha256").update(Buffer.from(bytes)).digest("hex");
  if (!safeEqualHex(actualHash, fileHash)) return json({ error: "The uploaded file fingerprint did not match." }, 422);
  const contentType = request.headers.get("content-type") || "application/octet-stream";
  await bucket.put(key, bytes, { httpMetadata: { contentType }, customMetadata: { sha256: actualHash } });
  return json({ ok: true, key, size: bytes.byteLength, file_hash: actualHash }, 201);
}

async function readFromR2(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Method not allowed." }, 405, { Allow: "GET, HEAD" });
  const key = decodeURIComponent(url.pathname.slice("/api/material-pdf/".length));
  const signature = url.searchParams.get("s") || "";
  const secret = String(env.ADMIN_SESSION_SECRET || "");
  if (!validObjectKey(key) || !secret) return json({ error: "Invalid file link." }, 400);
  const expected = crypto.createHmac("sha256", secret).update("read|" + key).digest("hex");
  if (!safeEqualHex(signature, expected)) return json({ error: "File link signature is invalid." }, 403);
  const bucket = env.PDF_BUCKET;
  if (!bucket || typeof bucket.get !== "function") return json({ error: "Cloudflare R2 storage is not configured." }, 503);
  const object = await bucket.get(key);
  if (!object) return json({ error: "File not found in Cloudflare R2." }, 404);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "private, max-age=3600");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Disposition", "inline");
  if (request.method === "HEAD") return new Response(null, { headers });
  return new Response(object.body, { headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/admin" || url.pathname === "/api/admin/") {
        return handleAdmin(request, env, ctx, false);
      }
      if (url.pathname.startsWith("/api/r2-upload/")) return uploadToR2(request, env, url);
      if (url.pathname.startsWith("/api/material-pdf/")) return readFromR2(request, env, url);
      if (url.pathname.startsWith("/api/")) return json({ error: "API endpoint not found." }, 404);
      if (url.pathname === "/") return env.ASSETS.fetch(new Request(new URL("/home.html", request.url), request));
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error("PRIME CBT Worker request failed:", error?.stack || error);
      return json({ error: "The request could not be completed. Please try again." }, 500);
    }
  },

  async scheduled(controller, env, ctx) {
    try {
      const request = new Request("https://prime-cbt.name.ng/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_jobs" }),
      });
      const response = await handleAdmin(request, env, ctx, true);
      if (!response.ok) console.error("PRIME CBT scheduled jobs returned:", response.status, await response.text());
    } catch (error) {
      console.error("PRIME CBT scheduled jobs failed:", error?.stack || error);
    }
  },
};
