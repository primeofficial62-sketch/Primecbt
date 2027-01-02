import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleSupportTickets } from "../src/handlers/support-tickets.mjs";

test("support intake writes authenticated owner-scoped tickets to D1", async () => {
  const handler = await readFile(new URL("../src/handlers/support-tickets.mjs", import.meta.url), "utf8");
  const settings = await readFile(new URL("../settings.html", import.meta.url), "utf8");
  const adapter = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../migrations/0035_support_ticket_owner_fields.sql", import.meta.url), "utf8");
  assert.match(handler, /SUPABASE_AUTH_URL/);
  assert.match(handler, /INSERT INTO support_tickets/);
  assert.match(handler, /user_id/);
  assert.doesNotMatch(handler, /ibuqvaqlkpcqqreybiec|SUPABASE_SERVICE_ROLE_KEY|\\/rest\\/v1\\/support_tickets/);
  assert.match(settings, /fetch\\('\\/api\\/support-tickets'/);
  assert.doesNotMatch(settings, /sb\\.from\\('support_tickets'\\)/);
  assert.match(adapter, /support_tickets: \\['id','user_id','subject','email','message','status','created_at','updated_at','resolved_at'\\]/);
  assert.match(migration, /ALTER TABLE support_tickets ADD COLUMN user_id TEXT/);
});
