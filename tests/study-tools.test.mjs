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

test("AI study tools do not perform a Premium entitlement lookup", async () => {
  const originalFetch = globalThis.fetch;
  let premiumLookupCalled = false;
  try {
    globalThis.fetch = async (url) => {
      if (String(url).endsWith("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "student-basic" }), { status: 200 });
      }
      if (String(url).endsWith("/rest/v1/rpc/premium_access_status")) {
        premiumLookupCalled = true;
        throw new Error("Premium lookup must not be required for AI study tools");
      }
      if (String(url).includes("/rest/v1/materials?")) {
        return new Response("[]", { status: 200 });
      }
      throw new Error("Unexpected request: " + url);
    };
    for (const action of ["summary", "flashcards", "quiz", "mind_map", "mastery_test", "exam_insights", "audio_explainer", "video_recommendations", "personalised_plan"]) {
      const response = await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer test-token" },
        body: JSON.stringify({ action, material_id: "material_1" })
      }), {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "public-key"
      });
      assert.equal(response.status, 404);
    }
    assert.equal(premiumLookupCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
