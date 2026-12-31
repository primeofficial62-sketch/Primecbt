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
      return Response.json({
        ok: true,
        service: "primecbt-durable-object",
        status: "provisioned",
        integration: "not-enabled"
      }, {
        headers: { "cache-control": "no-store" }
      });
    }

    return Response.json({
      error: "This Durable Object endpoint is not enabled for application traffic yet."
    }, {
      status: 404,
      headers: { "cache-control": "no-store" }
    });
  }
}
