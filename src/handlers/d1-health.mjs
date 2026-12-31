const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }
});

export async function handleD1Health(request, env) {
  if (request.method !== "GET") {
    return json({ error: "Method not allowed." }, 405);
  }

  // Dedicated diagnostic secret; never reuse or modify CRON_SECRET.
  const expected = String(env.D1_HEALTH_SECRET || "");
  const supplied = String(request.headers.get("x-d1-health-secret") || "");
  if (!expected) {
    return json({ ok: false, code: "D1_HEALTH_SECRET_NOT_CONFIGURED" }, 503);
  }
  if (supplied !== expected) {
    return json({ error: "Unauthorized." }, 401);
  }

  if (!env.DB || typeof env.DB.prepare !== "function") {
    return json({ ok: false, code: "D1_BINDING_NOT_CONFIGURED" }, 503);
  }

  try {
    const result = await env.DB.prepare("SELECT 1 AS connection_ok").first();
    if (Number(result?.connection_ok) !== 1) {
      return json({ ok: false, code: "D1_UNEXPECTED_RESULT" }, 502);
    }
    return json({
      ok: true,
      service: "primecbt-d1",
      status: "connected",
      check: "SELECT 1",
      readOnly: true
    });
  } catch (error) {
    console.error("D1 connectivity check failed:", error?.message || String(error));
    return json({ ok: false, code: "D1_CONNECTION_FAILED" }, 502);
  }
}
