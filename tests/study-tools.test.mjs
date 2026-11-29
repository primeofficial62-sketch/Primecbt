import test from "node:test";
import assert from "node:assert/strict";
import { handleStudyTools } from "../src/handlers/study-tools.mjs";

test("study tools rejects non-POST requests", async () => {
  const response = await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools"), {});
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
});

test("study tools rejects unauthenticated requests", async () => {
  const response = await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "summary", material_id: "material_1" })
  }), {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "public-key",
    GEMINI_API_KEY: "test-key"
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Please sign in to use study tools." });
});

test("study tools rejects missing runtime configuration", async () => {
  const response = await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({})
  }), {});
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "The assistant is not configured yet." });
});
