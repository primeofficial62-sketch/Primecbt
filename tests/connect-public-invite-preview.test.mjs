import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getPublicConnectInvitePreview } from "../src/handlers/connect.mjs";

test("public Connect invite preview hashes the 64-character token and reads D1", async () => {
  const token = "a".repeat(64);
  let captured = null;
  const expected = { name: "Study Group", description: "A group for students", image: "https://example.com/group.jpg" };
  const db = { prepare(sql) {
    assert.match(sql, /FROM connect_group_invites i JOIN connect_groups g/);
    assert.match(sql, /i\.revoked_at IS NULL/);
    assert.match(sql, /i\.expires_at IS NULL/);
    assert.match(sql, /i\.max_uses IS NULL/);
    return { bind(value) { captured = value; return this; }, async first() { return expected; } };
  } };
  const result = await getPublicConnectInvitePreview(db, token);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
  assert.equal(captured, hash);
  assert.deepEqual(result, expected);
});

test("public Connect invite preview rejects malformed tokens without querying D1", async () => {
  let queried = false;
  const db = { prepare() { queried = true; throw new Error("must not query"); } };
  assert.equal(await getPublicConnectInvitePreview(db, "not-a-token"), null);
  assert.equal(queried, false);
});

test("Worker public invite route accepts the actual 64-character D1 invite token and has no Supabase RPC dependency", async () => {
  const source = await readFile(new URL("../src/index.mjs", import.meta.url), "utf8");
  assert.match(source, /community-invite\\/\(\[0-9a-f\]\{64\}\)/);
  assert.match(source, /getPublicConnectInvitePreview\(env\.DB, token\)/);
  assert.doesNotMatch(source, /connect_public_invite_preview|rest\/v1\/rpc/);
});
