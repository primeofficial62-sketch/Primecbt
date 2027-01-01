import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const profile = await readFile(new URL("../profile.html", import.meta.url), "utf8");
const styles = await readFile(new URL("../assets/phase4-profile-inline-1.css", import.meta.url), "utf8");
const homeStyles = await readFile(new URL("../assets/home-profile-plan-badge.css", import.meta.url), "utf8");

test("profile plan badge reads the D1 subscription ledger and defaults to Basic", () => {
  assert.match(profile, /\/api\/dashboard/);
  assert.match(profile, /data\.subscription && data\.subscription\.plan_code/);
  assert.match(profile, /setProfilePlanBadge\('basic'\)/);
  assert.doesNotMatch(profile, /pro_subscriptions|premium_access_status|pro_status\(/);
});

test("profile badge uses shared Auth without a retired realtime table channel", () => {
  assert.match(profile, /\/prime-auth\.js/);
  assert.match(profile, /PrimeAuth\.waitForInitialSession/);
  assert.match(profile, /data\.role && data\.role\.primary_role/);
  assert.doesNotMatch(profile, /table: 'pro_subscriptions'|role_system_access_status/);
  assert.match(styles, /\.profile-plan-badge\.is-basic/);
  assert.match(styles, /\.profile-plan-badge\.is-pro/);
  assert.match(styles, /\.profile-plan-badge\.is-elite/);
});

const home = await readFile(new URL("../home.html", import.meta.url), "utf8");

test("home profile icon reads Basic, Pro and Elite from the D1 subscription ledger", () => {
  assert.match(home, /home-profile-plan-badge\\.css\\?v=20261228-plan-badge-1/);
  assert.match(homeStyles, /\\.home-plan-badge/);
  assert.match(home, /className = 'home-plan-badge'/);
  assert.match(home, /fetch\\('\\/api\\/dashboard'/);
  assert.match(home, /payload\\.subscription && payload\\.subscription\\.plan_code/);
  assert.doesNotMatch(home, /pro_subscriptions|premium_access_status/);
  assert.match(homeStyles, /overflow:visible!important/);
});
