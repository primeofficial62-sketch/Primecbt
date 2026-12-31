import { createClient } from "@libsql/client/web";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }
});

export async function handleTursoHealth(request, env) {
  if (request.method !== "GET") {
    return json({ error: "Method not allowed." }, 405);
  }

  // This diagnostic endpoint uses its own secret so testing never depends on,
  // exposes, or changes the production CRON_SECRET used by scheduled jobs.
  const expected = String(env.TURSO_HEALTH_SECRET || "");
  const supplied = String(request.headers.get("x-turso-health-secret") || "");
  if (!expected) {
    return json({ ok: false, code: "TURSO_HEALTH_SECRET_NOT_CONFIGURED" }, 503);
  }
  if (supplied !== expected) {
    return json({ error: "Unauthorized." }, 401);
  }

  const databaseUrl = String(env.TURSO_DATABASE_URL || "");
  const authToken = String(env.TURSO_AUTH_TOKEN || "");
  if (!databaseUrl.startsWith("libsql://") || !authToken) {
    return json({ ok: false, code: "TURSO_CONFIGURATION_MISSING" }, 503);
  }

  let client;
  try {
    client = createClient({ url: databaseUrl, authToken });
    const result = await client.execute("SELECT 1 AS connection_ok");
    const connectionOk = Number(result.rows?.[0]?.connection_ok) === 1;
    if (!connectionOk) {
      return json({ ok: false, code: "TURSO_UNEXPECTED_RESULT" }, 502);
    }
    return json({
      ok: true,
      service: "primecbt-turso",
      status: "connected",
      check: "SELECT 1",
      readOnly: true
    });
  } catch (error) {
    console.error("Turso connectivity check failed:", error?.message || String(error));
    return json({ ok: false, code: "TURSO_CONNECTION_FAILED" }, 502);
  } finally {
    if (client) {
      try { await client.close(); } catch (_) {}
    }
  }
}
