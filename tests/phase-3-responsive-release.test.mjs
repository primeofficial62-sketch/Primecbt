import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const responsivePages = [
  'home.html',
  'my-courses.html',
  'practice.html',
  'my-study-plan.html',
  'community.html',
  'profile.html',
  'materials.html'
];
const navPages = [
  ...responsivePages,
  'pdf-reader.html',
  'results.html',
  'premium.html'
];

test('Phase 1 shared navigation stylesheet remains present across primary student routes', async () => {
  for (const pageName of navPages) {
    const page = await read(pageName);
    assert.match(page, /nav\.css(?:\?[^"' ]*)?["']/i, pageName + ' must load shared navigation styles');
  }
});

test('Phase 2 responsive stylesheet remains present on every redesigned page', async () => {
  for (const pageName of responsivePages) {
    const page = await read(pageName);
    assert.ok(page.includes('phase2-desktop-layout.css?v=20261224-phase2-1'), pageName);
  }
});

test('Home desktop grid targets real dashboard components and framed quick actions', async () => {
  const home = await read('home.html');
  const css = await read('phase2-desktop-layout.css');
  for (const selector of ['id="studentHero"', 'id="examPanel"', 'id="learnCard"', 'id="weakCard"', 'class="quick-actions-section card quick-actions-panel"', 'id="updatesSection"']) {
    assert.ok(home.includes(selector), 'home markup missing ' + selector);
  }
  for (const selector of ['#studentHero', '#examPanel', '#learnCard', '#weakCard', '.quick-actions-panel', '.quick-actions', '.quick-action', '#updatesSection']) {
    assert.ok(css.includes(selector), 'desktop layout missing ' + selector);
  }
  assert.ok(css.includes('background:#070D1C!important'));
  assert.ok(css.includes('border:1px solid #304766!important'));
});

test('My Courses, Practice and Materials desktop grids target actual rendered containers', async () => {
  const [courses, practice, materials, css] = await Promise.all([
    read('my-courses.html'), read('practice.html'), read('materials.html'), read('phase2-desktop-layout.css')
  ]);
  assert.ok(courses.includes('id="courseList"') && courses.includes("label.className='course'"));
  assert.ok(practice.includes('id="levelGrid"') && practice.includes('id="courses"') && practice.includes('id="topics"'));
  assert.ok(materials.includes('id="learnLevelGrid"') && materials.includes('id="learnCourseGrid"') && materials.includes('id="learnTopicGrid"'));
  for (const selector of ['[data-nav-parent="my-courses.html"] .list', '#levelGrid', '#courses.list', '#topics.list', '#learnLevelGrid', '#learnCourseGrid', '#learnTopicGrid']) {
    assert.ok(css.includes(selector), 'desktop grid missing ' + selector);
  }
});

test('Study Plan, Community and Profile desktop layouts target actual page structure', async () => {
  const [plan, community, profile, css] = await Promise.all([
    read('my-study-plan.html'), read('community.html'), read('profile.html'), read('phase2-desktop-layout.css')
  ]);
  assert.ok(plan.includes('id="appRoot"') && plan.includes('class="layout"') && plan.includes('class="col col-left"'));
  assert.ok(community.includes('class="community-main"') && community.includes('class="community-feed-list"'));
  assert.ok(profile.includes('class="app"') && profile.includes('class="profile-brandbar"') && profile.includes('class="content profile-redesign"'));
  for (const selector of ['#appRoot .layout', '.community-main', '.community-feed-list', '.profile-redesign']) {
    assert.ok(css.includes(selector), 'desktop layout missing ' + selector);
  }
});

test('Responsive stylesheet keeps explicit tablet, desktop and large desktop breakpoints', async () => {
  const css = await read('phase2-desktop-layout.css');
  for (const breakpoint of ['@media (min-width: 768px)', '@media (min-width: 1024px)', '@media (min-width: 1440px)']) {
    assert.ok(css.includes(breakpoint), 'missing ' + breakpoint);
  }
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(!css.includes('nav.pn-bottom') && !css.includes('.bottom-nav'), 'Phase 2 layout must not alter mobile/desktop nav visibility');
});

test('Phase 2 stylesheet has balanced CSS blocks and no unclosed comments', async () => {
  const css = await read('phase2-desktop-layout.css');
  assert.equal((css.match(/\/\*/g) || []).length, (css.match(/\*\//g) || []).length, 'CSS comments must be closed');
  let depth = 0, quote = null, escaped = false, comment = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i], next = css[i + 1];
    if (comment) { if (ch === '*' && next === '/') { comment = false; i++; } continue; }
    if (quote) { if (escaped) escaped = false; else if (ch === '\\\\') escaped = true; else if (ch === quote) quote = null; continue; }
    if (ch === '/' && next === '*') { comment = true; i++; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    assert.ok(depth >= 0, 'unexpected closing brace at CSS offset ' + i);
  }
  assert.equal(depth, 0, 'CSS blocks must balance');
  assert.equal(comment, false, 'CSS comments must close');
  assert.equal(quote, null, 'CSS strings must close');
});
