import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const theme = await readFile(new URL('../prime-unified-theme.css', import.meta.url), 'utf8');
const nav = await readFile(new URL('../nav.css', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');

test('desktop hides the shared bottom navigation even on legacy bottom-only pages', () => {
  assert.ok(theme.includes('html body nav.pn-bottom'));
  assert.ok(nav.includes('html body[data-nav="bottom-only"].pn-has-bottom nav.pn-bottom'));
  assert.ok(nav.lastIndexOf('display:none!important') > nav.lastIndexOf('display:grid!important'));
  assert.ok(home.includes('data-nav="bottom-only"'));
});

test('desktop retains the hamburger navigation triggers', () => {
  assert.ok(theme.includes('html body .pn-burger,\n  html body .desktop-menu-toggle'));
  assert.ok(theme.includes('display:flex!important'));
  assert.ok(nav.includes('.pn-drawer.is-open'));
});

test('desktop removes mobile-only bottom padding reserved for the fixed nav', () => {
  assert.ok(nav.includes('html body.pn-has-bottom main,\n  html body.pn-has-bottom .content'));
  assert.ok(nav.includes('padding-bottom:clamp(24px,3vw,48px)!important'));
});


test('the shared desktop drawer exposes the same core student destinations everywhere', async () => {
  const shared = await readFile(new URL('../nav.js', import.meta.url), 'utf8');
  for (const destination of [
    "['home.html', 'Home']",
    "['practice.html', 'Practice']",
    "['my-courses.html', 'My Courses']",
    "['materials.html', 'Materials']",
    "['community.html', 'Community']",
    "['my-study-plan.html', 'Study Plan']",
    "['profile.html', 'Profile']"
  ]) assert.ok(shared.includes(destination), destination);
  assert.ok(shared.includes("const drawer = `"));
  assert.ok(shared.includes("class=\"pn-utility\""));
  assert.ok(shared.includes("id=\"pnSupportBtn\""));
  assert.ok(shared.includes("id=\"pnLogoutBtn\""));
  assert.ok(shared.includes("legacyToggle.hidden = true"));
  assert.ok(!shared.includes("if (b.dataset.nav === 'bottom-only' && hasLegacyDesktopMenu) return"));
});

test('all requested student sections load the shared navigation controller', async () => {
  for (const file of ['profile.html', 'community.html', 'my-study-plan.html', 'my-courses.html', 'materials.html', 'practice.html']) {
    const page = await readFile(new URL('../' + file, import.meta.url), 'utf8');
    assert.ok(page.includes('nav.js'), file);
  }
});

test('legacy fixed sidebar cannot create a second desktop navigation beside the shared drawer', async () => {
  const sidebar = await readFile(new URL('../sidebar.js', import.meta.url), 'utf8');
  assert.ok(sidebar.includes("document.querySelector('script[src*=\"nav.js\"]')"));
  assert.ok(sidebar.includes("document.body.dataset.nav === 'bottom-only'"));
  assert.ok(sidebar.includes('return;'));
});
