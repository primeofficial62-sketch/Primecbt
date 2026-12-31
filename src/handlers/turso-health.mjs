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

  const expected = String(env.CRON_SECRET || "");
  const supplied = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
  if (!expected || supplied !== expected) {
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
