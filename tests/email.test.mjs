import test from "node:test";
import assert from "node:assert/strict";
import { handleEmail } from "../src/handlers/email.mjs";

const env = {
  SUPABASE_AUTH_URL: "https://auth.example.test",
  SUPABASE_AUTH_PUBLISHABLE_KEY: "test-public-key",
  CRON_SECRET: "test-cron-secret",
  DB: { prepare() { return { bind() { return this; }, async first() { return null; }, async all() { return { results: [] }; }, async run() { return { success: true }; } }; } }
};

test("email daily action rejects requests without the cron bearer secret", async () => {
  const response = await handleEmail(
    new Request("https://prime-cbt.name.ng/api/email?action=daily"),
    env
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
});

test("daily student email is disabled and redirects students to in-site tips", async () => {
  const response = await handleEmail(
    new Request("https://prime-cbt.name.ng/api/email?action=daily", {
      headers: { authorization: "Bearer test-cron-secret" }
    }),
    env
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, disabled: true, channel: "in_app" });
});

test("email ping rejects requests without a student access token", async () => {
  const response = await handleEmail(
    new Request("https://prime-cbt.name.ng/api/email?action=ping", { method: "POST" }),
    env
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
});

test("email unsubscribe rejects invalid signatures without contacting Supabase", async () => {
  const response = await handleEmail(
    new Request("https://prime-cbt.name.ng/api/email?action=unsubscribe&u=student-id&t=invalid"),
    env
  );
  assert.equal(response.status, 400);
  assert.equal(await response.text(), "Invalid link");
});

test("email handler rejects unknown actions", async () => {
  const response = await handleEmail(
    new Request("https://prime-cbt.name.ng/api/email?action=unknown"),
    env
  );
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "unknown action" });
});

test("unknown API paths return a local 404 without an upstream fallback", async () => {
  const { default: worker } = await import("../src/index.mjs");
  const response = await worker.fetch(
    new Request("https://prime-cbt.name.ng/api/not-a-real-endpoint"),
    { ASSETS: { fetch: async () => new Response("asset") } },
    {}
  );
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "API endpoint not found." });
});
