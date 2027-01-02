import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleSupportTickets } from "../src/handlers/support-tickets.mjs";

const USER = "11111111-1111-4111-8111-111111111111";
test("support intake writes authenticated owner-scoped tickets to D1", async () => {
  const source = await readFile(new URL("../src/handlers/support-tickets.mjs", import.meta.url), "utf8");
  const settings = await readFile(new URL("../settings.html", import.meta.url), "utf8");
  const adapter = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../migrations/0035_support_ticket_owner_fields.sql", import.meta.url), "utf8");
  assert.ok(source.includes("SUPABASE_AUTH_URL"));
  assert.ok(source.includes("INSERT INTO support_tickets"));
  assert.ok(!source.includes("ibuqvaqlkpcqqreybiec"));
  assert.ok(!source.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(settings.includes("fetch('/api/support-tickets'"));
  assert.ok(!settings.includes("sb.from('support_tickets')"));
  assert.ok(adapter.includes("support_tickets: ['id','user_id','subject','email','message','status','created_at','updated_at','resolved_at']"));
  assert.ok(migration.includes("ALTER TABLE support_tickets ADD COLUMN user_id TEXT"));
});

test("support ticket endpoint rejects unauthenticated requests without writing D1", async () => {
  let writes = 0;
  const DB = { prepare() { return { bind() { return this; }, async run() { writes++; } }; } };
  const response = await handleSupportTickets(new Request("https://prime-cbt.name.ng/api/support-tickets", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ subject: "Help", message: "Please help with my account." })
  }), { DB });
  assert.equal(response.status, 401);
  assert.equal(writes, 0);
});

test("support ticket endpoint verifies current Auth identity and inserts the ticket into D1", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    assert.equal(String(url), "https://ndwoatgzmrsvedvgbrpe.supabase.co/auth/v1/user");
    return new Response(JSON.stringify({ id: USER, email: "student@example.com" }), { status: 200 });
  };
  const DB = { prepare(sql) {
    return { sql, values: [], bind(...values) { this.values = values; return this; },
      async run() { calls.push({ sql: this.sql, values: this.values }); return { success: true }; } };
  } };
  try {
    const response = await handleSupportTickets(new Request("https://prime-cbt.name.ng/api/support-tickets", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer student-token" },
      body: JSON.stringify({ subject: "Account access", message: "I cannot access my account." })
    }), { DB, SUPABASE_AUTH_URL: "https://ndwoatgzmrsvedvgbrpe.supabase.co", SUPABASE_AUTH_PUBLISHABLE_KEY: "test-public-key" });
    const body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.ok, true);
    assert.equal(calls.length, 1);
    assert.match(calls[0].sql, /INSERT INTO support_tickets/);
    assert.equal(calls[0].values[1], USER);
    assert.equal(calls[0].values[2], "student@example.com");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
