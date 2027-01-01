import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [profileCss, profileHtml, courses, study, practiceCss, materialsCss, communityCss, admin, desktopCss] = await Promise.all([
  readFile(new URL('../assets/phase4-profile-inline-2.css', import.meta.url), 'utf8'),
  readFile(new URL('../profile.html', import.meta.url), 'utf8'),
  readFile(new URL('../my-courses.html', import.meta.url), 'utf8'),
  readFile(new URL('../my-study-plan.html', import.meta.url), 'utf8'),
  readFile(new URL('../assets/phase4-practice-inline-1.css', import.meta.url), 'utf8'),
  readFile(new URL('../assets/phase4-materials-inline-1.css', import.meta.url), 'utf8'),
  readFile(new URL('../community.css', import.meta.url), 'utf8'),
  readFile(new URL('../admin/admin.html', import.meta.url), 'utf8'),
  readFile(new URL('../phase2-desktop-layout.css', import.meta.url), 'utf8')
]);

test('Profile expands into a balanced two-column desktop layout while mobile remains unchanged', () => {
  assert.match(profileHtml, /phase4-profile-inline-2\.css\?v=20261224-desktop-profile-1/);
  assert.match(profileCss, /@media \(min-width:1024px\)[\s\S]*?max-width:1180px!important/);
  assert.match(profileCss, /profile-redesign > \.profile-academic[\s\S]*?grid-column:1!important/);
  assert.match(profileCss, /profile-redesign > \.profile-shortcuts[\s\S]*?grid-column:2!important/);
  assert.match(profileCss, /profile-redesign > \.profile-menu[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
});

test('My Courses loads the shared desktop layout and uses responsive two- and three-column grids', () => {
  assert.match(courses, /phase2-desktop-layout\.css\?v=20261224-phase2-1/);
  assert.match(courses, /id="courseList"/);
  assert.match(courses, /label\.className='course'/);
  assert.match(desktopCss, /@media \(min-width: 768px\)[\s\S]*?data-nav-parent="my-courses\.html"[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(desktopCss, /@media \(min-width: 1440px\)[\s\S]*?data-nav-parent="my-courses\.html"[\s\S]*?grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
});

test('Study Plan already uses a full-width desktop shell and split task layout', () => {
  assert.match(study, /@media \(min-width: 1024px\)[\s\S]*?\.layout \{ display: grid; grid-template-columns: 380px minmax\(0, 1fr\)/);
  assert.match(study, /\.app \{ max-width: none; width: 100%; \}/);
});

test('Practice, Materials and Community keep responsive multi-column desktop layouts', () => {
  assert.match(practiceCss, /@media \(min-width:1024px\)[\s\S]*?grid-template-columns:repeat\(auto-fill,minmax\(340px,1fr\)\)/);
  assert.match(materialsCss, /@media \(min-width:1000px\)[\s\S]*?grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(communityCss, /@media\(min-width:760px\)[\s\S]*?grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
});

test('Admin keeps explicit laptop and desktop responsive breakpoints', () => {
  assert.match(admin, /@media \(min-width: 1024px\)/);
  assert.match(admin, /@media \(min-width: 900px\)/);
});
