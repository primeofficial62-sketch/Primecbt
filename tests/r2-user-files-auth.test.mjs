import test from "node:test";
import assert from "node:assert/strict";
import { handleR2UserFiles } from "../src/handlers/r2-user-files.mjs";

const userId = "123e4567-e89b-12d3-a456-426614174000";
const activeUrl = "https://ndwoatgzmrsvedvgbrpe.supabase.co";

test("R2 user files never fall back to the retired auth project", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = async url => { requestedUrl = String(url); return new Response(JSON.stringify({ message: "invalid token" }), { status: 401 }); };
  try {
    const response = await handleR2UserFiles(new Request("https://prime-cbt.name.ng/api/avatar-upload", {
      method: "POST",
      headers: { authorization: "Bearer test-token", "x-avatar-path": "avatars/" + userId + "/avatar-1735689600000.png", "content-type": "image/png" },
      body: Buffer.from("image")
    }), { PDF_BUCKET: { async put() { throw new Error("must not write"); } } });
    assert.equal(response.status, 401);
    assert.equal(requestedUrl, activeUrl + "/auth/v1/user");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("R2 avatar upload authenticates against the active PRIME CBT project", async () => {
  const originalFetch = globalThis.fetch;
  let authUrl = "", authHeaders = null, stored = null;
  globalThis.fetch = async (url, options) => {
    authUrl = String(url);
    authHeaders = options.headers;
    return new Response(JSON.stringify({ id: userId }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const key = "avatars/" + userId + "/avatar-1735689600000.png";
    const bytes = Buffer.from("image");
    const response = await handleR2UserFiles(new Request("https://prime-cbt.name.ng/api/avatar-upload", {
      method: "POST",
      headers: { authorization: "Bearer active-user-token", "x-avatar-path": key, "content-type": "image/png" },
      body: bytes
    }), {
      SUPABASE_AUTH_URL: activeUrl,
      SUPABASE_AUTH_PUBLISHABLE_KEY: "active-publishable-key",
      PDF_BUCKET: { async put(path, body, options) { stored = { path, body: Buffer.from(body), options }; } }
    });
    assert.equal(response.status, 201);
    assert.equal(authUrl, activeUrl + "/auth/v1/user");
    assert.equal(authHeaders.apikey, "active-publishable-key");
    assert.equal(authHeaders.Authorization, "Bearer active-user-token");
    assert.equal(stored.path, key);
    assert.equal(stored.options.customMetadata.owner, userId);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
