import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../home.html', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../profile.html', import.meta.url), 'utf8');
const proUi = readFileSync(new URL('../pro-ui.js', import.meta.url), 'utf8');
const admin = readFileSync(new URL('../admin/admin.html', import.meta.url), 'utf8');

test('student home does not display a plan label or subscription card', () => {
  assert.doesNotMatch(home, /dropdownPlanTag|Basic plan|Premium plan|Pro plan|id="proCard"/i);
  assert.doesNotMatch(home, /PrimePro\.init|PrimePro\.mount|syncDropdownPlan/);
});

test('student profile does not display a subscription banner', () => {
  assert.doesNotMatch(profile, /id="proBanner"|PrimePro\.init|PrimePro\.mount|pro-ui\.js/);
});

test('legacy subscription UI cannot open plans, upgrade prompts, or checkout', () => {
  assert.match(proUi, /Legacy subscription UI is intentionally disabled/);
  assert.doesNotMatch(proUi, /paystack-init|Choose your plan|Subscribe with|See plans|Go Prime CBT Pro/);
});

test('admin navigation does not expose premium plan management', () => {
  assert.doesNotMatch(admin, /PRIME Premium Management|PRIME Premium & Monetization|id:\s*'pro'|\["pro_(view|manage|unlimited_grant)"/);
});
