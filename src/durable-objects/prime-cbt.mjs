/**
 * PRIME CBT Durable Object foundation.
 *
 * This class provisions a SQLite-backed, per-identity coordination object.
 * It deliberately does not store exam answers or results: those remain
 * durable application records and must be committed to the primary database.
 *
 * The Worker does not route student traffic here yet. Session protocols,
 * authentication checks, expiry rules and persistence contracts must be
 * implemented and tested before enabling live exam traffic.
 *
 * A plain class is supported by the Workers Durable Objects runtime and
 * keeps the Worker entry point importable by the repository's Node checks.
 */
export class PrimeCBT {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      try {
        // Read-only SQLite probe; it creates no tables and touches no application data.
        const rows = [...this.ctx.storage.sql.exec("SELECT 1 AS connection_ok")];
        if (rows[0]?.connection_ok !== 1) throw new Error("Durable Object SQLite probe returned an unexpected result.");
        return Response.json({
          ok: true,
          service: "primecbt-durable-object",
          status: "connected",
          check: "SELECT 1",
          readOnly: true,
          integration: "not-enabled"
        }, {
          headers: { "cache-control": "no-store" }
        });
      } catch (error) {
        console.error("PRIME CBT Durable Object health check failed:", error?.message || String(error));
        return Response.json({
          ok: false,
          service: "primecbt-durable-object",
          status: "unavailable"
        }, {
          status: 503,
          headers: { "cache-control": "no-store" }
        });
      }
    }

    return Response.json({
      error: "This Durable Object endpoint is not enabled for application traffic yet."
    }, {
      status: 404,
      headers: { "cache-control": "no-store" }
    });
  }
}
