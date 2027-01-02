// Authenticated student support intake backed by Cloudflare D1.
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in before submitting a support ticket.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const key = env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY;
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(9000)
  });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your session could not be verified. Please sign in again.");
  return user;
}
export async function handleSupportTickets(request, env) {
  try {
    if (request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    if (!env.DB || typeof env.DB.prepare !== "function") throw new HttpError(503, "Support is temporarily unavailable.");
    const user = await authenticate(request, env);
    const body = await request.json().catch(() => null);
    const subject = String(body?.subject || "").trim();
    const message = String(body?.message || "").trim();
    if (subject.length < 3 || subject.length > 160) throw new HttpError(400, "Subject must be between 3 and 160 characters.");
    if (message.length < 10 || message.length > 4000) throw new HttpError(400, "Message must be between 10 and 4,000 characters.");
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO support_tickets (id,user_id,email,subject,message,status,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,'open',?6,?6)")
      .bind(id, user.id, String(user.email || "").slice(0,254), subject, message, now).run();
    return json({ ok: true, ticket: { id, status: "open", created_at: now } }, 201);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("Support ticket submission failed:", error?.message || String(error));
    return json({ error: error instanceof HttpError ? error.message : "Could not submit your support ticket. Please try again." }, status);
  }
}
