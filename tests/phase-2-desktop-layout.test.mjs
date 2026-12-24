import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../phase2-desktop-layout.css', import.meta.url), 'utf8');
const pages = ['home.html', 'my-courses.html', 'practice.html', 'my-study-plan.html', 'community.html', 'profile.html', 'materials.html'];

test('Phase 2 desktop stylesheet is loaded by every redesigned student section', async () => {
  for (const file of pages) {
    const page = await readFile(new URL('../' + file, import.meta.url), 'utf8');
    assert.ok(page.includes('phase2-desktop-layout.css?v=20261224-phase2-1'), file);
  }
});

test('Home dashboard cards and quick actions have explicit solid desktop frames', () => {
  assert.ok(css.includes('html body #learnCard'));
  assert.ok(css.includes('html body #examPanel'));
  assert.ok(css.includes('html body .quick-actions-panel'));
  assert.ok(css.includes('html body .quick-action'));
  assert.ok(css.includes('background:#070D1C!important'));
  assert.ok(css.includes('border:1px solid #304766!important'));
});

test('My Courses uses the PRIME CBT navy and emerald palette with responsive columns', () => {
  assert.ok(css.includes('html body[data-nav-parent="my-courses.html"]'));
  assert.ok(css.includes('grid-template-columns:repeat(3,minmax(0,1fr))!important'));
  assert.ok(css.includes('color:#31D3A2!important'));
});

test('Practice and Materials grids expand at desktop breakpoints', () => {
  assert.ok(css.includes('html body.pn-shared-nav-ready .wrap'));
  assert.ok(css.includes('#levelGrid'));
  assert.ok(css.includes('#courses.list'));
  assert.ok(css.includes(':has(#learnLevelGrid)'));
  assert.ok(css.includes('#learnCourseGrid'));
});

test('Study Plan, Community and Profile receive wide fluid desktop layouts', () => {
  assert.ok(css.includes('#appRoot .layout'));
  assert.ok(css.includes('.community-main'));
  assert.ok(css.includes('.community-feed-list'));
  assert.ok(css.includes('.profile-redesign'));
  assert.ok(css.includes('minmax(0,1fr)'));
});

test('desktop-only overrides preserve mobile defaults and reduced-motion support', () => {
  assert.ok(css.includes('@media (min-width: 1024px)'));
  assert.ok(css.includes('@media (min-width: 768px)'));
  assert.ok(css.includes('@media (min-width: 1440px)'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
});
