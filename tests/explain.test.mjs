import test from "node:test";
import assert from "node:assert/strict";
import { handleExplain } from "../src/handlers/explain.mjs";

test("explain rejects non-POST requests", async () => {
  const response = await handleExplain(new Request("https://prime-cbt.name.ng/api/explain"), {
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_PUBLISHABLE_KEY: "publishable-key"
  });
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
});

test("explain fails closed when required Supabase keys are missing", async () => {
  const response = await handleExplain(new Request("https://prime-cbt.name.ng/api/explain", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer test-token" },
    body: JSON.stringify({})
  }), {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "PDF AI is not connected to the current Auth and D1 services.", code: "AI_CONFIGURATION_MISSING" });
});

test("explain rejects requests without a student bearer token", async () => {
  const response = await handleExplain(new Request("https://prime-cbt.name.ng/api/explain", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({})
  }), {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SUPABASE_PUBLISHABLE_KEY: "publishable-key"
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Please log in to use AI explanations." });
});
