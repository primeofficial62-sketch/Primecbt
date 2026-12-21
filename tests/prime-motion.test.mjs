import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

test('welcome slideshow pauses for hidden tabs, reduced motion and account-choice stage', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /prefers-reduced-motion: reduce/);
  assert.match(html, /document\.addEventListener\('visibilitychange'/);
  assert.match(html, /if\(document\.hidden\)stopSlideshow\(\)/);
  assert.match(html, /if\(slideshowPaused\)stopSlideshow\(\)/);
  assert.match(html, /function showAccountChoices\(shouldFocus\)\{\s*stopSlideshow\(\)/);
  assert.match(html, /if\(!slideshowPaused\)preloadNextImage\(active\)/);
});
const pages = [
  'about.html','account.html','achievements.html','admin/admin.html','admin/content-studio.html',
  'ai-assistant.html','ai-tutor.html','ai-learning-tools.html','answer-review.html','auth.html','cbt.html',
  'connect.html','course-topics.html','create-plan.html','discussion.html','downloads.html',
  'founder/micheal-aliu/index.html','funaab-cbt-practice.html','funaab-past-questions.html',
  'funaab-study-materials.html','home.html','index.html','leaderboard.html','legal.html',
  'lessons.html','material-details.html','materials-archive.html','materials.html',
  'materials/chm-211-part-b.html','my-courses.html','my-study-plan.html','notification.html',
  'online-exam-practice.html','pdf-reader.html','practice-history.html','practice-setup.html',
  'practice.html','profile-setup.html','profile.html','progress.html','question-map.html',
  'results.html','settings.html','staff-dashboard.html','staff-pending.html','staff-register.html',
  'unsubscribed.html'
];

test('PRIME Motion System is included across all production HTML pages', () => {
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    const depth = page.split('/').length - 1;
    const prefix = '../'.repeat(depth);
    assert.ok(/prime-motion\.css\?v=\d+/.test(html), page + ' must load motion CSS');
    assert.ok(html.includes(prefix + 'prime-motion.js') || html.includes('/prime-motion.js'), page + ' must load motion engine');
  }
});

test('motion engine never gates first paint and respects reduced motion', () => {
  const js = fs.readFileSync(path.join(root, 'prime-motion.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'prime-motion.css'), 'utf8');
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(js, /DOMContentLoaded[\s\S]{0,500}await|setTimeout\([^)]*(?:load|render|reveal)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /--pm-ease:cubic-bezier/);
});


test('shared motion stylesheet includes viewport overflow and mobile sizing guards', () => {
  const css = fs.readFileSync(path.join(root, 'prime-motion.css'), 'utf8');
  assert.match(css, /box-sizing:border-box/);
  assert.match(css, /overflow-x:clip/);
  assert.match(css, /@media\s*\(max-width:\s*767px\)/);
  assert.match(css, /max-width:100%/);
});
