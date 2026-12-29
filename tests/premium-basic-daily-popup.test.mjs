import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ui = readFileSync(new URL('../pro-ui.js', import.meta.url), 'utf8');
const home = readFileSync(new URL('../home.html', import.meta.url), 'utf8');
const admin = readFileSync(new URL('../admin/admin.html', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261229224500_prime_basic_daily_premium_popup.sql', import.meta.url), 'utf8');

test('Basic users receive the Premium welcome popup once per Lagos calendar day', () => {
  assert.match(ui, /st\.plan !== 'basic'/);
  assert.match(ui, /st\.can_subscribe/);
  assert.match(ui, /st\.is_pro \|\| st\.is_unlimited/);
  assert.match(ui, /prime_pro_intro_seen:/);
  assert.match(ui, /timeZone: 'Africa\/Lagos'/);
  assert.match(ui, /localStorage\.getItem\(key\) === '1'/);
  assert.match(ui, /localStorage\.setItem\(key, '1'\)/);
  assert.match(ui, /access\.popup_enabled === true/);
});

test('Premium popup card is solid, branded and enabled from the Home entry point', () => {
  assert.match(ui, /background:#10192B!important/);
  assert.match(ui, /opacity:1!important/);
  assert.match(ui, /backdrop-filter:none!important/);
  assert.match(home, /pro-ui\.js\?v=20261229-basic-daily-popup-v1/);
  assert.match(home, /PrimePro\.init\(supabaseClient\)/);
  assert.match(admin, /PRIME CBT Premium welcome popup — BASIC USERS/);
  assert.match(admin, /once per Lagos calendar day/);
  assert.match(migration, /popup_enabled/);
});
