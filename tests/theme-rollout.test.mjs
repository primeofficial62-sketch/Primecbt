import test from "node:test";
import assert from "node:assert/strict";
import { handleThemeRollout } from "../src/handlers/theme-rollout.mjs";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-test-key"
};

function mockSupabase(email, mode) {
  return async (url) => {
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "user-1", email }), { status: 200 });
    }
    if (url.includes("/rest/v1/admin_settings")) {
      const rows = mode === null ? [] : [{ value: mode }];
      return new Response(JSON.stringify(rows), { status: 200 });
    }
    throw new Error("Unexpected request: " + url);
  };
}

test("theme rollout is disabled when there is no authenticated session", async () => {
  const response = await handleThemeRollout(new Request("https://prime-cbt.name.ng/api/theme-rollout"), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enabled: false, mode: "test" });
});

test("theme rollout rejects non-GET methods", async () => {
  const response = await handleThemeRollout(new Request("https://prime-cbt.name.ng/api/theme-rollout", { method: "POST" }), env);
  assert.equal(response.status, 405);
});

test("test mode enables the designated preview account only", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockSupabase("imodumicheal519@gmail.com", "test");
  try {
    const response = await handleThemeRollout(new Request("https://prime-cbt.name.ng/api/theme-rollout", {
      headers: { authorization: "Bearer valid-user-token" }
    }), env);
    assert.deepEqual(await response.json(), { enabled: true, mode: "test" });
  } finally { globalThis.fetch = originalFetch; }
});

test("primeofficial62@gmail.com is explicitly denied preview access", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockSupabase("primeofficial62@gmail.com", "test");
  try {
    const response = await handleThemeRollout(new Request("https://prime-cbt.name.ng/api/theme-rollout", {
      headers: { authorization: "Bearer valid-user-token" }
    }), env);
    assert.deepEqual(await response.json(), { enabled: false, mode: "test" });
  } finally { globalThis.fetch = originalFetch; }
});

test("test mode keeps other users on the existing palette", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockSupabase("student@example.com", "test");
  try {
    const response = await handleThemeRollout(new Request("https://prime-cbt.name.ng/api/theme-rollout", {
      headers: { authorization: "Bearer valid-user-token" }
    }), env);
    assert.deepEqual(await response.json(), { enabled: false, mode: "test" });
  } finally { globalThis.fetch = originalFetch; }
});

test("off mode disables the theme for every authenticated user", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockSupabase("imodumicheal519@gmail.com", "off");
  try {
    const response = await handleThemeRollout(new Request("https://prime-cbt.name.ng/api/theme-rollout", {
      headers: { authorization: "Bearer valid-user-token" }
    }), env);
    assert.deepEqual(await response.json(), { enabled: false, mode: "off" });
  } finally { globalThis.fetch = originalFetch; }
});

test("live mode still rejects every account except the designated preview account", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockSupabase("student@example.com", "live");
  try {
    const response = await handleThemeRollout(new Request("https://prime-cbt.name.ng/api/theme-rollout", {
      headers: { authorization: "Bearer valid-user-token" }
    }), env);
    assert.deepEqual(await response.json(), { enabled: false, mode: "live" });
  } finally { globalThis.fetch = originalFetch; }
});

test("a missing rollout setting safely defaults to test-only mode", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockSupabase("student@example.com", null);
  try {
    const response = await handleThemeRollout(new Request("https://prime-cbt.name.ng/api/theme-rollout", {
      headers: { authorization: "Bearer valid-user-token" }
    }), env);
    assert.deepEqual(await response.json(), { enabled: false, mode: "test" });
  } finally { globalThis.fetch = originalFetch; }
});
