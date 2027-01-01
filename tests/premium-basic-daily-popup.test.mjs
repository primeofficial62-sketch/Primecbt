import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ui = readFileSync(new URL('../pro-ui.js', import.meta.url), 'utf8');
const home = readFileSync(new URL('../home.html', import.meta.url), 'utf8');
const admin = readFileSync(new URL('../admin/admin.html', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261229224500_prime_basic_daily_premium_popup.sql', import.meta.url), 'utf8');

test('Basic plan welcome popups are not loaded on Home', () => {
  assert.ok(!home.includes('pro-ui.js') && !home.includes('PrimePro.init') && !home.includes('prime-pro-popup.js'));
  assert.ok(home.includes('home-plan-badge'));
});

test('Premium plan UI is confined to the dedicated Premium page', () => {
  const premium = readFileSync(new URL('../premium.html', import.meta.url), 'utf8');
  assert.ok(premium.includes('pro-ui.js'));
  assert.ok(premium.includes('PrimePro.init'));
  assert.ok(!home.includes('pro-ui.js') && !home.includes('PrimePro.init'));
  assert.match(ui, /background:#10192B!important/);
  assert.match(ui, /opacity:1!important/);
  assert.match(ui, /backdrop-filter:none!important/);
});
