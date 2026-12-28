// PRIME CBT referral attribution and student dashboard API.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const BASE_URL = "https://prime-cbt.name.ng";
async function dbRequest(url, key, path, init = {}) {
  const response = await fetch(url + path, {
    method: init.method || "GET",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", ...(init.headers || {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(10000)
  });
  const raw = await response.text();
  let data = null; try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (!response.ok) {
    console.error("PRIME referral database request failed:", response.status, String(raw).slice(0, 240));
    throw new HttpError(502, "Referral services are temporarily unavailable. Please try again.");
  }
  return data;
}
async function authenticate(request, url, publicKey) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Sign in to access your referral dashboard.");
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export async function handleReferrals(request, env) {
  try {
    if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    const url = String(env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/, "");
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (request.method === "GET") {
      await authenticate(request, url, publicKey);
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const data = await dbRequest(url, publicKey, "/rest/v1/rpc/prime_get_referral_dashboard", { method: "POST", body: {}, headers: { Authorization: "Bearer " + token } });
      const code = String(data?.code || "");
      return json({ ...data, referral_url: code ? BASE_URL + "/signup?ref=" + encodeURIComponent(code) : "" });
    }
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");
    if (action === "click") {
      if (!serviceKey) throw new HttpError(503, "Referral click tracking is not configured yet.");
      const code = String(body.code || "").trim().toLowerCase();
      const visitorKey = String(body.visitor_key || "");
      if (!/^[a-f0-9]{24,64}$/.test(code) || !/^[a-f0-9-]{16,80}$/i.test(visitorKey)) return json({ ok: false }, 400);
      const visitorHash = await sha256(visitorKey);
      const result = await dbRequest(url, serviceKey, "/rest/v1/rpc/prime_track_referral_click", {
        method: "POST", body: { p_code: code, p_visitor_hash: visitorHash }
      });
      return json(result || { ok: false });
    }
    if (action === "attribute") {
      await authenticate(request, url, publicKey);
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const code = String(body.code || "").trim().toLowerCase();
      if (!/^[a-f0-9]{24,64}$/.test(code)) throw new HttpError(400, "This referral link is invalid.");
      const result = await dbRequest(url, publicKey, "/rest/v1/rpc/prime_attribute_referral", {
        method: "POST", body: { p_code: code }, headers: { Authorization: "Bearer " + token }
      });
      return json(result || { ok: false });
    }
    throw new HttpError(400, "Unknown referral action.");
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME referral API error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Referral services are temporarily unavailable." }, status);
  }
}
