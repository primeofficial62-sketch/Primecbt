import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const adminApi = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
const adminPage = await readFile(new URL("../admin/admin.html", import.meta.url), "utf8");

test("announcement source health counts only titled entries with safe HTTPS article links", () => {
  assert.match(adminApi, /function countSafeFeedEntries\(xml\)/);
  assert.match(adminApi, /const title = block\.match/);
  assert.match(adminApi, /url\.protocol === 'https:'/);
  assert.match(adminApi, /count = countSafeFeedEntries\(body\)/);
  assert.match(adminApi, /count = countSafeFeedEntries\(xml\)/);
  assert.match(adminApi, /no entries with a title and a safe HTTPS article link/);
});

test("announcement source verification requires a clean successful safe-entry test", () => {
  assert.match(adminApi, /Number\(row\.last_http_status\) < 300 && Number\(row\.last_items_found\) > 0 && !row\.last_error/);
});

test("manual batch feed checks respect publisher cooldowns and report deferred sources", () => {
  assert.match(adminApi, /function communityProbeCooldown\(status, name\)/);
  assert.match(adminApi, /Number\(status\) === 429\) return 30 \* 60 \* 1000/);
  assert.match(adminApi, /Number\(status\) === 503\).*60 \* 60 \* 1000/);
  assert.match(adminApi, /const eligible = due\.slice\(0,12\)/);
  assert.match(adminApi, /const cooldownSkipped = rows\.length - due\.length/);
  assert.match(adminApi, /deferred: deferred/);
});

test("announcement moderation dashboard count matches the complete moderation queue", () => {
  assert.match(adminApi, /safeCount\('connect_campus_posts','&moderation_status=eq\.pending'\)/);
  assert.doesNotMatch(adminApi, /safeCount\('connect_campus_posts','&moderation_status=eq\.pending&source_url=not\.is\.null'\)/);
  assert.match(adminPage, /intelligence\.moderation && intelligence\.moderation\.pending_posts/);
});

test("announcement source status distinguishes usable feeds from reachable but unusable feeds", () => {
  assert.match(adminPage, /Usable · pending verification/);
  assert.match(adminPage, /Responding · no usable articles/);
});

test("admin page no longer applies the obsolete navy and mint global theme override", () => {
  assert.doesNotMatch(adminPage, /PRIME CBT admin: deep navy surfaces with soft mint-green typography/);
  assert.doesNotMatch(adminPage, /html,body \{ background:#06142E !important/);
});
