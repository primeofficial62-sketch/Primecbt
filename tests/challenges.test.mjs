import test from "node:test";
import { readFileSync } from "node:fs";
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

test("Quiz Challenge list accepts a verified student session and returns an empty list", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "00000000-0000-4000-8000-000000000001", email: "imodumicheal519@gmail.com" }), { status: 200 });
    }
    if (url.includes("/rest/v1/admin_settings?")) return new Response(JSON.stringify([{ value: "test" }]), { status: 200 });
    if (url.includes("/rest/v1/quiz_challenges")) return new Response("[]", { status: 200 });
    throw new Error("Unexpected test request: " + url);
  };
  try {
    const response = await handleChallenges(
      new Request("https://prime-cbt.name.ng/api/challenges", {
        headers: { authorization: "Bearer valid-test-token" }
      }),
      {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "public-test-key",
        SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key"
      }
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { challenges: [] });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Quiz Challenge test mode allows emails from the admin-managed tester list", async () => {
  const originalFetch = globalThis.fetch;
  const userId = "00000000-0000-4000-8000-000000000001";
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: userId, email: "newtester@example.com" }), { status: 200 });
    }
    if (url.includes("/rest/v1/admin_settings?")) {
      return new Response(JSON.stringify([
        { key: "quiz_challenge_visibility_mode", value: "test" },
        { key: "quiz_challenge_test_emails", value: ["imodumicheal519@gmail.com", "newtester@example.com"] }
      ]), { status: 200 });
    }
    if (url.includes("/rest/v1/quiz_challenges?")) return new Response("[]", { status: 200 });
    throw new Error("Unexpected test request: " + url);
  };
  try {
    const response = await handleChallenges(
      new Request("https://prime-cbt.name.ng/api/challenges", {
        headers: { authorization: "Bearer valid-test-token" }
      }),
      {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "public-test-key",
        SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key"
      }
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { challenges: [] });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Quiz Challenge actions require a challenge id", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "00000000-0000-4000-8000-000000000001" }), { status: 200 });
    }
    throw new Error("Unexpected test request: " + String(input));
  };
  try {
    const response = await handleChallenges(
      new Request("https://prime-cbt.name.ng/api/challenges", {
        method: "POST",
        headers: { authorization: "Bearer valid-test-token", "content-type": "application/json" },
        body: JSON.stringify({ action: "heartbeat" })
      }),
      {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "public-test-key",
        SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key"
      }
    );
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "Choose a challenge." });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Live challenge delivery never sends correct answers or explanations to students", async () => {
  const originalFetch = globalThis.fetch;
  const userId = "00000000-0000-4000-8000-000000000001";
  const challengeId = "00000000-0000-4000-8000-000000000002";
  const questionId = "00000000-0000-4000-8000-000000000003";
  const startsAt = new Date(Date.now() - 60_000).toISOString();
  const deadlineAt = new Date(Date.now() + 9 * 60_000).toISOString();
  const questionReadUrls = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: userId, email: "imodumicheal519@gmail.com" }), { status: 200 });
    if (url.includes("/rest/v1/admin_settings?")) return new Response(JSON.stringify([{ value: "test" }]), { status: 200 });
    if (url.includes("/rest/v1/quiz_challenges?")) return new Response(JSON.stringify([{
      id: challengeId, title: "PHY 101 Challenge", course_id: "00000000-0000-4000-8000-000000000004",
      question_count: 1, duration_minutes: 10, starts_at: startsAt, status: "published"
    }]), { status: 200 });
    if (url.includes("/rest/v1/courses?")) return new Response(JSON.stringify([{ id: "00000000-0000-4000-8000-000000000004", title: "General Physics", code: "PHY 101" }]), { status: 200 });
    if (url.includes("/rest/v1/quiz_challenge_participants?") && url.includes("user_id=eq.")) return new Response(JSON.stringify([{
      id: "00000000-0000-4000-8000-000000000006", challenge_id: challengeId, user_id: userId,
      status: "registered", joined_at: startsAt, last_seen_at: new Date().toISOString()
    }]), { status: 200 });
    if (url.includes("/rest/v1/quiz_challenge_participants?")) return new Response(JSON.stringify([{
      user_id: userId, joined_at: startsAt, last_seen_at: new Date().toISOString()
    }]), { status: 200 });
    if (url.includes("/rest/v1/profiles?")) return new Response(JSON.stringify([{ id: userId, full_name: "Test Student", avatar_url: null }]), { status: 200 });
    if (url.includes("/rest/v1/quiz_challenge_announcements?")) return new Response(JSON.stringify([{id:"00000000-0000-4000-8000-000000000007",message:"Challenge begins in one minute.",created_at:new Date().toISOString()}]), { status: 200 });
    if (url.includes("/rest/v1/quiz_challenge_attempts?")) return new Response(JSON.stringify([{
      id: "00000000-0000-4000-8000-000000000005", challenge_id: challengeId, user_id: userId,
      status: "started", started_at: startsAt, deadline_at: deadlineAt,
      question_order: [questionId], option_orders: { [questionId]: [2,0,3,1] }, answers: {}, total_questions: 1
    }]), { status: 200 });
    if (url.includes("/rest/v1/questions?")) { questionReadUrls.push(url); return new Response(JSON.stringify([{
      id: questionId, question: "Which quantity is a vector?", options: ["Speed","Mass","Velocity","Time"],
      correct_index: 2, explanation: "Velocity has magnitude and direction.", image_url: null, svg: null
    }]), { status: 200 }); }
    throw new Error("Unexpected test request: " + url);
  };
  try {
    const response = await handleChallenges(
      new Request("https://prime-cbt.name.ng/api/challenges?challenge_id=" + challengeId, {
        headers: { authorization: "Bearer valid-test-token" }
      }),
      {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "public-test-key",
        SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key"
      }
    );
    assert.equal(response.status, 200);
    assert.equal(questionReadUrls.some((url) => url.includes("difficulty=eq.hard")), false);
    const payload = await response.json();
    assert.equal(payload.state, "live");
    assert.equal(payload.announcements.length, 1);
    assert.equal(payload.announcements[0].message, "Challenge begins in one minute.");
    assert.equal(payload.questions.length, 1);
    assert.equal(payload.questions[0].question, "Which quantity is a vector?");
    assert.equal("correct_option" in payload.questions[0], false);
    assert.equal("correct_index" in payload.questions[0], false);
    assert.equal("explanation" in payload.questions[0], false);
    assert.equal("is_correct" in payload.questions[0], false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Home challenge widget polls moderately and refreshes immediately on focus", () => {
  const widget = readFileSync(new URL("../challenges-widget.js", import.meta.url), "utf8");
  assert.match(widget, /setInterval\(refreshHomeChallenges, 30000\)/);
  assert.match(widget, /addEventListener\("focus", refreshHomeChallenges\)/);
  assert.match(widget, /addEventListener\("visibilitychange", refreshHomeChallenges\)/);
  assert.match(widget, /clearInterval\(liveRefresh\)/);
});
