import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");

test("subscriber directory is wired to the admin panel", () => {
  assert.match(admin, /premium_subscribers_list/);
  assert.match(admin, /Subscriber management/);
  assert.match(admin, /premiumSubscriberSearch/);
  assert.match(admin, /premiumSubscriberStatus/);
  assert.match(admin, /Recent payment history/);
  assert.match(admin, /data-subscriber-extend/);
});

test("subscriber data is sourced from profiles and read-only payment history", () => {
  assert.match(api, /async premium_subscribers_list/);
  assert.match(api, /profiles\?select=id,plan,plan_code,plan_expires_at,plan_semester_id&plan=eq\.pro/);
  assert.match(api, /pro_payments\?select=id,user_id,reference,plan_code,package_name,amount_kobo,status/);
  assert.match(api, /requireMain\(actor\)/);
  assert.match(api, /action === 'pro_payments_list' \|\| action === 'premium_subscribers_list'/);
  assert.doesNotMatch(api.slice(api.indexOf("async premium_subscribers_list"), api.indexOf("async pro_get")), /method:\s*'PATCH'|method:\s*'DELETE'/);
});
