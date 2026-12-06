import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../home.html', import.meta.url), 'utf8');

test('home profile dropdown keeps the plan label on its own visible compact row', () => {
  assert.match(home, /id="dropdownPlanTag">Basic plan<\/span>/);
  assert.match(home, /\.profile-dropdown-plan-row\{display:flex;flex-direction:column/);
  assert.match(home, /min-width:max-content;max-width:none/);
  assert.match(home, /badge\.hidden = false/);
});

test('home plan badge paints Basic immediately and upgrades only from PrimePro status', () => {
  assert.match(home, /syncDropdownPlan\(null\);/);
  assert.match(home, /PrimePro\.init\(supabaseClient, \{ intro: false \}\)/);
  assert.match(home, /syncDropdownPlan\(event && event\.detail\)/);
  assert.match(home, /Current plan: /);
});
