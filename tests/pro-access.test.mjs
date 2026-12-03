import assert from "node:assert/strict";
import test from "node:test";
import { hasPrimeProAccess } from "../src/lib/pro-access.mjs";

const user = { id: "student-1", email: "student@example.com" };
const originalFetch = globalThis.fetch;

test("test-account email does not bypass a free profile", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify([
    { plan: "free", plan_code: null, plan_expires_at: null }
  ]), { status: 200 });
  try {
    assert.equal(await hasPrimeProAccess({
      url: "https://example.supabase.co", publicKey: "public", token: "token",
      user: { id: "owner", email: "imodumicheal519@gmail.com" }
    }), false);
  } finally { globalThis.fetch = originalFetch; }
});

test("active Pro profile receives access", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify([
    { plan: "pro", plan_expires_at: new Date(Date.now() + 86400000).toISOString() }
  ]), { status: 200 });
  try {
    assert.equal(await hasPrimeProAccess({
      url: "https://example.supabase.co", publicKey: "public", token: "token", user
    }), true);
  } finally { globalThis.fetch = originalFetch; }
});

test("free and expired accounts are denied", async () => {
  for (const profile of [
    { plan: null, plan_expires_at: null },
    { plan: "pro", plan_expires_at: new Date(Date.now() - 86400000).toISOString() }
  ]) {
    globalThis.fetch = async () => new Response(JSON.stringify([profile]), { status: 200 });
    try {
      assert.equal(await hasPrimeProAccess({
        url: "https://example.supabase.co", publicKey: "public", token: "token", user
      }), false);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test("a Pro profile with no expiry is treated as an admin-granted lifetime plan", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify([
    { plan: "pro", plan_expires_at: null }
  ]), { status: 200 });
  try {
    assert.equal(await hasPrimeProAccess({
      url: "https://example.supabase.co", publicKey: "public", token: "token", user
    }), true);
  } finally { globalThis.fetch = originalFetch; }
});

test("profile lookup errors fail closed", async () => {
  globalThis.fetch = async () => new Response("denied", { status: 403 });
  try {
    await assert.rejects(() => hasPrimeProAccess({
      url: "https://example.supabase.co", publicKey: "public", token: "token", user
    }), /Could not verify PRIME-CBT Pro access/);
  } finally { globalThis.fetch = originalFetch; }
});
