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
    "['materials.html', 'Learn']",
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

test('every student section and learning/review subpage loads the shared navigation', async () => {
  const pages = [
    'home.html', 'practice.html', 'practice-setup.html', 'practice-history.html',
    'answer-review.html', 'my-courses.html', 'materials.html', 'downloads.html',
    'material-details.html', 'materials-archive.html', 'lessons.html',
    'community.html', 'community-read.html', 'student-profile.html',
    'community-profile-settings.html', 'my-study-plan.html', 'profile.html',
    'ai-tutor.html', 'ai-learning-tools.html', 'progress.html', 'achievements.html',
    'study-activity.html', 'notification.html', 'leaderboard.html',
    'gpa-cgpa-planner.html', 'pdf-reader.html', 'cbt.html', 'results.html'
  ];
  for (const file of pages) {
    const page = await readFile(new URL('../' + file, import.meta.url), 'utf8');
    assert.ok(page.includes('nav.js'), file + ' must load shared navigation');
    assert.ok(page.includes('nav.css'), file + ' must load shared navigation styles');
  }
});

test('My Courses and Study Plan retain the mobile bottom navigation', async () => {
  for (const file of ['my-courses.html', 'my-study-plan.html']) {
    const page = await readFile(new URL('../' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(page.match(/<body\\b[^>]*>/i)?.[0] || '', /data-bottom-nav="off"/);
  }
});


test('the canonical desktop drawer has every destination in the approved order and calls Materials Learn', async () => {
  const shared = await readFile(new URL('../nav.js', import.meta.url), 'utf8');
  const ordered = [
    "['home.html', 'Home']",
    "['practice.html', 'Practice']",
    "['my-courses.html', 'My Courses']",
    "['materials.html', 'Learn']",
    "['community.html', 'Community']",
    "['my-study-plan.html', 'Study Plan']",
    "['profile.html', 'Profile']"
  ];
  let previous = -1;
  for (const item of ordered) {
    const next = shared.indexOf(item);
    assert.ok(next > previous, item + ' must be present in canonical order');
    previous = next;
  }
  assert.ok(shared.includes('Support &amp; Review'));
  assert.ok(shared.includes('Log out'));
  assert.ok(shared.includes("['materials.html', 'Learn', I.materials]"));
});

test('the desktop hamburger uses one fixed viewport position and never replaces page back controls', async () => {
  const shared = await readFile(new URL('../nav.js', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../nav.css', import.meta.url), 'utf8');
  assert.ok(shared.includes("burger.type = 'button'; burger.className = 'pn-burger pn-burger--float'"));
  assert.ok(shared.includes('b.appendChild(burger)'));
  assert.ok(!shared.includes('parentNode.insertBefore(burger, back)'));
  assert.ok(styles.includes('top:18px!important;left:18px!important;z-index:101!important'));
});


test('profile uses the standard desktop hamburger instead of bottom-only navigation mode', async () => {
  const profile = await readFile(new URL('../profile.html', import.meta.url), 'utf8');
  assert.doesNotMatch(profile.match(/<body\\b[^>]*>/i)?.[0] || '', /data-nav="bottom-only"/);
  assert.ok(profile.includes('nav.js?v=20261227-profile-desktop-hamburger-fix'));
  assert.ok(profile.includes('nav.css?v=20261227-profile-desktop-hamburger-fix'));
});
