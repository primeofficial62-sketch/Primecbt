import test from "node:test";
import assert from "node:assert/strict";
import { handleChallenges } from "../src/handlers/challenges.mjs";

test("Quiz Challenges rejects unsupported methods", async () => {
  const response = await handleChallenges(
    new Request("https://prime-cbt.name.ng/api/challenges", { method: "DELETE" }),
    {}
  );
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
});

test("Quiz Challenges fails closed when the server service key is missing", async () => {
  const response = await handleChallenges(
    new Request("https://prime-cbt.name.ng/api/challenges"),
    { SUPABASE_PUBLISHABLE_KEY: "public-test-key" }
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Quiz Challenges are not configured yet." });
});

test("Quiz Challenges requires a student bearer token", async () => {
  const response = await handleChallenges(
    new Request("https://prime-cbt.name.ng/api/challenges"),
    {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "public-test-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key"
    }
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Please sign in to view Quiz Challenges." });
});

test("Quiz Challenge registration requires a student bearer token", async () => {
  const response = await handleChallenges(
    new Request("https://prime-cbt.name.ng/api/challenges", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "join", challenge_id: "00000000-0000-4000-8000-000000000001" })
    }),
    {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "public-test-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key"
    }
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Please sign in to view Quiz Challenges." });
});
