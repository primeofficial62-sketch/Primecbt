// PRIME CBT Lagos-time daily check-in API.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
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
    console.error("PRIME check-in database request failed:", response.status, String(raw).slice(0, 240));
    throw new HttpError(502, "Daily Check-in is temporarily unavailable. Please try again.");
  }
  return data;
}
async function authenticate(request, url, publicKey) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
  if (!token) throw new HttpError(401, "Sign in to use Daily Check-in.");
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
export async function handleCheckins(request, env) {
  try {
    if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    const url = String(env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\\/$/, "");
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
    // These RPCs are deliberately called with the student's JWT so auth.uid()
    // is the student. A service-role secret is neither used nor required here.
    await authenticate(request, url, publicKey);
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
    if (request.method === "GET") {
      const data = await dbRequest(url, publicKey, "/rest/v1/rpc/prime_get_checkin_dashboard", { method: "POST", body: {}, headers: { Authorization: "Bearer " + token } });
      return json(data || {});
    }
    const body = await request.json().catch(() => ({}));
    if (body.action !== "checkin") throw new HttpError(400, "Unknown Daily Check-in action.");
    const data = await dbRequest(url, publicKey, "/rest/v1/rpc/prime_daily_checkin", { method: "POST", body: {}, headers: { Authorization: "Bearer " + token } });
    return json(data || {});
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("PRIME check-in API error:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Daily Check-in is temporarily unavailable." }, status);
  }
}
