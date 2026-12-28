// Adapter for the existing admin action system.
// It keeps the established action contracts while replacing Vercel req/res and waitUntil
// with the Cloudflare Fetch API and execution context.
import adminHandler from "../../api/admin.js";

export async function handleAdmin(request, env, executionContext) {
  const requestHeaders = {};
  for (const [name, value] of request.headers) requestHeaders[name.toLowerCase()] = value;
  let rawBody = "";
  if (request.method !== "GET" && request.method !== "HEAD") {
    rawBody = await request.text();
  }
  let body = rawBody;
  if (rawBody) {
    try { body = JSON.parse(rawBody); } catch { /* preserve raw body for existing validation */ }
  }

  const internalCron = new URL(request.url).origin === "https://internal";
  const req = {
    method: request.method,
    headers: requestHeaders,
    body,
    internalCron
  };
  let status = 200;
  let responseBody = null;
  const responseHeaders = new Headers({ "cache-control": "no-store" });
  const res = {
    setHeader(name, value) {
      if (name.toLowerCase() === "set-cookie" && Array.isArray(value)) {
        for (const cookie of value) responseHeaders.append(name, String(cookie));
      } else {
        responseHeaders.set(name, String(value));
      }
      return this;
    },
    status(code) { status = Number(code) || 500; return this; },
    json(value) { responseBody = JSON.stringify(value); return this; }
  };

  await adminHandler(req, res, executionContext, env);
  return new Response(responseBody ?? JSON.stringify({ error: "Admin API returned no response." }), {
    status,
    headers: responseHeaders
  });
}
