import assert from "node:assert/strict";
import test from "node:test";
import { hasPrimeProAccess, getPrimePremiumAccess } from "../src/lib/pro-access.mjs";

const user = { id: "student-1", email: "student@example.com" };
const originalFetch = globalThis.fetch;
const args = { url: "https://example.supabase.co", publicKey: "public", token: "token", user };

test("allowlisted preview account receives private preview access without a paid profile", async () => {
  globalThis.fetch = async (url) => {
    assert.match(String(url), /rpc\/premium_access_status$/);
    return new Response(JSON.stringify({
      launch_mode: "private", is_preview: true, is_paid: false,
      can_view_premium: true, has_premium_access: true,
      feature_flags: { ai_tutor: true }
    }), { status: 200 });
  };
  try {
    assert.equal(await hasPrimeProAccess(args), true);
    assert.equal(await hasPrimeProAccess({ ...args, feature: "ai_tutor" }), true);
  } finally { globalThis.fetch = originalFetch; }
});

test("ordinary student cannot see or use private preview", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    launch_mode: "private", is_preview: false, is_paid: false,
    can_view_premium: false, has_premium_access: false, feature_flags: {}
  }), { status: 200 });
  try { assert.equal(await hasPrimeProAccess(args), false); }
  finally { globalThis.fetch = originalFetch; }
});

test("verified paid subscriber outside the test allowlist is denied Premium access", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    launch_mode: "live", is_preview: false, is_paid: false,
    can_view_premium: false, has_premium_access: false,
    feature_flags: { ai_tutor: false }
  }), { status: 200 });
  try { assert.equal(await hasPrimeProAccess(args), false); }
  finally { globalThis.fetch = originalFetch; }
});

test("feature switches are enforced for premium endpoints", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    launch_mode: "private", is_preview: true, is_paid: false,
    can_view_premium: true, has_premium_access: true,
    feature_flags: { ai_tutor: true, ai_mind_maps: false }
  }), { status: 200 });
  try {
    assert.equal(await hasPrimeProAccess({ ...args, feature: "ai_tutor" }), true);
    assert.equal(await hasPrimeProAccess({ ...args, feature: "ai_mind_maps" }), false);
  } finally { globalThis.fetch = originalFetch; }
});

test("ordinary students retain only explicitly free practice features", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    launch_mode: "live", is_preview: false, is_paid: false,
    can_view_premium: false, has_premium_access: false,
    feature_flags: { learn_full_lessons: false, ai_tutor: false, unlimited_practice: true }
  }), { status: 200 });
  try {
    assert.equal(await hasPrimeProAccess({ ...args, feature: "learn_full_lessons" }), false);
    assert.equal(await hasPrimeProAccess({ ...args, feature: "unlimited_practice" }), true);
    assert.equal(await hasPrimeProAccess({ ...args, feature: "ai_tutor" }), false);
    assert.equal(await hasPrimeProAccess(args), false);
  } finally { globalThis.fetch = originalFetch; }
});

test("access lookup errors fail closed", async () => {
  globalThis.fetch = async () => new Response("denied", { status: 403 });
  try {
    await assert.rejects(() => getPrimePremiumAccess(args), /Could not verify PRIME-CBT Premium access/);
  } finally { globalThis.fetch = originalFetch; }
});
