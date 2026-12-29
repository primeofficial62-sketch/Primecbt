import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const profile = await readFile(new URL("../profile.html", import.meta.url), "utf8");
const styles = await readFile(new URL("../assets/phase4-profile-inline-1.css", import.meta.url), "utf8");
const homeStyles = await readFile(new URL("../assets/home-profile-plan-badge.css", import.meta.url), "utf8");

test("profile plan badge stays hidden before LIVE and resolves paid tier only after launch", () => {
  assert.match(profile, /id="profilePlanBadge" data-plan="basic"[^>]*hidden>Basic/);
  assert.match(profile, /launchAccess\.launch_mode !== 'live'/);
  assert.match(profile, /badge\.hidden = true/);
  assert.match(profile, /from\('pro_subscriptions'\)/);
  assert.match(profile, /\.eq\('status', 'active'\)/);
  assert.match(profile, /subscription\.plan_code === 'premium_3m' \? 'elite' : 'pro'/);
  assert.match(profile, /Date\.parse\(subscription\.ends_at\) > Date\.now\(\)/);
});

test("profile plan badge does not mistake test preview access for a paid Pro plan", () => {
  assert.match(profile, /Do not use pro_status\(\) or plan_tier\(\) here/);
  assert.match(profile, /launchAccess\.is_unlimited === true/);
  assert.match(profile, /table: 'pro_subscriptions'/);
});

test("profile badge updates when a subscription record changes and has distinct Basic, Pro and Elite styles", () => {
  assert.match(profile, /table: 'pro_subscriptions', filter: `user_id=eq\.\$\{uid\}`/);
  assert.match(styles, /\.profile-plan-badge\.is-basic/);
  assert.match(styles, /\.profile-plan-badge\.is-pro/);
  assert.match(styles, /\.profile-plan-badge\.is-elite/);
});

const home = await readFile(new URL("../home.html", import.meta.url), "utf8");

test("home profile icon hides all plan badges until Premium is LIVE", () => {
  assert.match(home, /home-profile-plan-badge\.css\?v=20261228-plan-badge-1/);
  assert.match(homeStyles, /\.home-plan-badge/);
  assert.match(home, /className = 'home-plan-badge'/);
  assert.match(home, /function clear\(\)/);
  assert.match(home, /access\.launch_mode !== 'live'/);
  assert.match(home, /clear\(\);/);
  assert.match(home, /table:'pro_subscriptions'/);
  assert.match(home, /sub\.plan_code === 'premium_3m' \? 'elite' : 'pro'/);
  assert.match(home, /table:'pro_subscriptions',filter:'user_id=eq\.' \+ currentUid/);
  assert.match(homeStyles, /overflow:visible!important/);
});
