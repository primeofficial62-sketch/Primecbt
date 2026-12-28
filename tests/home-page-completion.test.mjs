import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../home.html', import.meta.url), 'utf8');

test('Home contains the essential dashboard sections and navigation destinations', () => {
  for (const id of ['appRoot', 'studentHero', 'examPanel', 'snapshotCourses', 'snapshotQuestions', 'snapshotCompleted', 'learnCard', 'weakCard', 'quickActionsTitle', 'homeChallenges', 'updatesSection', 'primeAiFab']) {
    assert.match(home, new RegExp('id="' + id + '"'));
  }
  for (const href of ['my-courses.html', 'my-study-plan.html', 'materials.html', 'notification.html']) {
    assert.ok(home.includes('href="' + href + '"'), 'missing Home destination: ' + href);
  }
});

test('Home keeps AI Tutor as a floating launcher and retains shared bottom navigation', () => {
  assert.match(home, /id="primeAiFab"[^>]+href="\/ai-tutor\.html"/);
  assert.match(home, /data-nav="bottom-only"/);
  assert.match(home, /nav\.js\?v=/);
});

test('Home does not display an unfinished Campus Noticeboard placeholder', () => {
  assert.doesNotMatch(home, /Campus Noticeboard|Campus noticeboard is being prepared|campus-noticeboard/);
});

test('Home has no announcement card but retains the real notification feed and latest updates', () => {
  assert.doesNotMatch(home, /annBanner|annTitle|annText|renderAnnouncement|notification_dismissals/);
  assert.match(home, /id="updatesSection"/);
  assert.match(home, /function renderUpdates\(\)/);
  assert.match(home, /notification\.html/);
});


test('Home does not duplicate the floating AI assistant in Quick Actions', () => {
  const quickActions = home.match(/<section class="quick-actions-section[\s\S]*?<\/section>/)?.[0] || '';
  assert.doesNotMatch(quickActions, /href="ai-assistant\.html"|Ask AI Assistant/);
  assert.match(home, /id="primeAiFab"[^>]+href="\/ai-tutor\.html"/);
});
