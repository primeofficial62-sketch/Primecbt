import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { handleChallenges } from "../src/handlers/challenges.mjs";

const AUTH_ENV = {
  SUPABASE_AUTH_URL: "https://ndwoatgzmrsvedvgbrpe.supabase.co",
  SUPABASE_AUTH_PUBLISHABLE_KEY: "public-test-key"
};
const USER = { id: "00000000-0000-4000-8000-000000000001", email: "student@example.com" };

async function withAuthFetch(callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify(USER), { status: 200 });
    }
    throw new Error("Unexpected test request: " + String(input));
  };
  try { return await callback(); }
  finally { globalThis.fetch = originalFetch; }
}

test("Quiz Challenges rejects unsupported methods", async () => {
  const response = await handleChallenges(
    new Request("https://prime-cbt.name.ng/api/challenges", { method: "DELETE" }),
    {}
  );
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
});

test("Quiz Challenges requires a student bearer token before checking D1", async () => {
  const response = await handleChallenges(
    new Request("https://prime-cbt.name.ng/api/challenges"),
    AUTH_ENV
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Please sign in to view Quiz Challenges." });
});

test("Quiz Challenge registration requires a student bearer token", async () => {
  const response = await handleChallenges(
    new Request("https://prime-cbt.name.ng/api/challenges", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "join", challenge_id: "00000000-0000-4000-8000-000000000002" })
    }),
    AUTH_ENV
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Please sign in to view Quiz Challenges." });
});

test("Quiz Challenges fail closed when the D1 binding is missing", async () => {
  await withAuthFetch(async () => {
    const response = await handleChallenges(
      new Request("https://prime-cbt.name.ng/api/challenges", {
        headers: { authorization: "Bearer valid-test-token" }
      }),
      AUTH_ENV
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Quiz Challenges are not configured yet." });
  });
});

test("Quiz Challenge actions validate a missing challenge id before touching D1", async () => {
  await withAuthFetch(async () => {
    const response = await handleChallenges(
      new Request("https://prime-cbt.name.ng/api/challenges", {
        method: "POST",
        headers: { authorization: "Bearer valid-test-token", "content-type": "application/json" },
        body: JSON.stringify({ action: "heartbeat" })
      }),
      AUTH_ENV
    );
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "Choose a challenge." });
  });
});

test("Quiz Challenge runtime uses D1 operations and Turso questions without a Supabase database key", async () => {
  const source = await readFile(new URL("../src/handlers/challenges.mjs", import.meta.url), "utf8");
  assert.match(source, /adminD1Module\.adminD1/);
  assert.match(source, /adminD1\(url\.pathname \+ url\.search, init, workerEnv\.DB\)/);
  assert.match(source, /@libsql\/client\/web/);
  assert.match(source, /FROM questions q/);
  assert.match(source, /student_profiles/);
  assert.match(source, /SUPABASE_AUTH_URL \|\| "https:\/\/ndwoatgzmrsvedvgbrpe\.supabase\.co"/);
  assert.doesNotMatch(source, /ibuqvaqlkpcqqreybiec|SUPABASE_SERVICE_ROLE_KEY|\/rest\/v1\/profiles|\/rest\/v1\/rpc\/finalize_quiz_challenge_attempts/);
  assert.doesNotMatch(source, /imodumicheal519@gmail\.com/);
});

test("Live Quiz Challenge response keeps answer keys and explanations server-side", async () => {
  const source = await readFile(new URL("../src/handlers/challenges.mjs", import.meta.url), "utf8");
  const start = source.indexOf("async function loadAttemptQuestions");
  const end = source.indexOf("async function scoreAttempt", start);
  const delivery = source.slice(start, end);
  assert.match(delivery, /const item = \{ id: q\.id, question: q\.question, options,/);
  const itemStart = delivery.indexOf("const item = {");
  const itemEnd = delivery.indexOf("};", itemStart) + 2;
  const baseItem = delivery.slice(itemStart, itemEnd);
  assert.doesNotMatch(baseItem, /correct_option|correct_index|correct_answer|explanation|is_correct/);
  assert.match(delivery, /if \(includeAnswers\)/);
});

test("Quiz Challenges browser widget reuses the shared active Supabase Auth client", async () => {
  const widget = await readFile(new URL("../challenges-widget.js", import.meta.url), "utf8");
  assert.match(widget, /window\.PrimeAuth\?\.client/);
  assert.doesNotMatch(widget, /ibuqvaqlkpcqqreybiec|sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV|createClient\(SUPABASE_URL/);
});
