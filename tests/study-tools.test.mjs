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

test("AI Quiz Me and Mind Maps reject accounts outside the private preview allowlist", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      if (String(url).endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "student-not-preview" }), { status: 200 });
      }
      if (String(url).endsWith("/rest/v1/rpc/premium_access_status")) {
        return new Response(JSON.stringify({
          launch_mode: "private",
          can_view_premium: false,
          has_premium_access: false,
          feature_flags: { ai_quiz_me: true, ai_mind_maps: true }
        }), { status: 200 });
      }
      throw new Error("Unexpected request: " + url);
    };
    for (const action of ["quiz", "mind_map"]) {
      const response = await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({ action, material_id: "material_1" })
      }), {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "public-key",
        GEMINI_API_KEY: "test-key"
      });
      assert.equal(response.status, 403);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
