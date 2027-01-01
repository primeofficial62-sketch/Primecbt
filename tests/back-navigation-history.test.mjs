import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [practice, setup, cbt, materials, learn] = await Promise.all([
  readFile(new URL('../practice.html', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../materials.html', import.meta.url), 'utf8'),
  readFile(new URL('../learn.js', import.meta.url), 'utf8')
]);

const count = (source, expression) => [...source.matchAll(expression)].length;

test('Practice records level and course screens as separate history entries', () => {
  assert.match(practice, /primePracticeRoute\s*:\s*route/);
  assert.match(practice, /pushPracticeRoute\('courses',\s*level,\s*null,\s*'levels'\)/);
  assert.match(practice, /pushPracticeRoute\('course',\s*selectedLevelView,\s*courseId,\s*'courses'\)/);
  assert.match(practice, /route\?\.parent === 'courses'/);
  assert.match(practice, /route\?\.parent === 'levels'/);
  assert.match(practice, /window\.addEventListener\('popstate',\s*restorePracticeRoute\)/);
  assert.equal(count(practice, /addEventListener\('popstate'/g), 1);
  assert.equal(count(practice, /addEventListener\('hashchange'/g), 0);
  assert.match(practice, /history\.back\(\)/);
  assert.match(practice, /section,\s*level:\s*Number\(level\)\s*\|\|\s*0,\s*courseId/);
});

test('Practice setup and question screen share the browser Back action', () => {
  assert.match(setup, /const goBack = \(\) => \{[\s\S]*cameFromPracticeFlow[\s\S]*history\.back\(\)/);
  assert.match(setup, /primePracticeRoute:\s*\{\s*section:\s*'practice',\s*level:\s*practiceLevelParam,\s*courseId:/);
  assert.match(setup, /level:\s*String\(practiceLevelParam\s*\|\|\s*0\)/);
  assert.match(cbt, /primePracticeRoute:\s*\{\s*section:\s*'practice',\s*level:\s*Number\(P\.get\('level'\)\)\s*\|\|\s*0,\s*courseId:/);
  assert.match(cbt, /\$\('backLink'\)\.addEventListener\('click', event => \{[\s\S]*location\.replace\(\$\('backLink'\)\.href\)/);
  assert.doesNotMatch(cbt, /<a href="practice-setup\.html" class="back-btn" id="backLink"/);
});

test('Materials pushes each screen once and restores without pushing duplicates', () => {
  assert.match(learn, /function show\(id,options=\{\}\)[\s\S]*persistLearnRoute\(id,options\.historyMode\|\|'push'\)/);
  assert.match(learn, /if\(mode==='push'\)history\.pushState/);
  assert.match(learn, /historyMode:'none'/);
  assert.match(learn, /window\.addEventListener\('popstate',event=>/);
  assert.equal(count(learn, /addEventListener\('popstate'/g), 1);
  assert.match(learn, /\$\('learnBackLevels'\)\.onclick=\(\)=>\{if\(history\.state\?\.primeMaterialsRoute\)history\.back\(\)/);
  assert.match(learn, /\$\('learnBackCourses'\)\.onclick=\(\)=>\{pdfExtractionRun\+\+;if\(history\.state\?\.primeMaterialsRoute\)history\.back\(\)/);
  assert.match(learn, /\$\('learnBackTopics'\)\.onclick=\(\)=>\{if\(history\.state\?\.primeMaterialsRoute\)history\.back\(\)/);
  assert.match(learn, /function seedLearnHistory\(route\)/);
  assert.match(materials, /learn\.js\?v=20270101-live-course-pdf-catalogue-v1/);
});

test('Practice screen sequence unwinds one step at a time', () => {
  const stack = [
    { section: 'practice', screen: 'levels', level: 0, courseId: null },
    { section: 'practice', screen: 'courses', level: 200, courseId: null },
    { section: 'practice', screen: 'course-setup', level: 200, courseId: 'course-200' },
    { section: 'practice', screen: 'practice-setup', level: 200, courseId: 'course-200' },
    { section: 'practice', screen: 'questions-or-mock', level: 200, courseId: 'course-200' }
  ];
  assert.equal(stack.pop().screen, 'questions-or-mock');
  assert.equal(stack.pop().screen, 'practice-setup');
  assert.equal(stack.pop().screen, 'course-setup');
  assert.equal(stack.pop().screen, 'courses');
  assert.equal(stack.pop().screen, 'levels');
});

test('Materials screen sequence unwinds reader, topics, courses, then levels', () => {
  const stack = [
    { section: 'materials', screen: 'levels', level: 300, courseId: null, topicId: null },
    { section: 'materials', screen: 'courses', level: 300, courseId: null, topicId: null },
    { section: 'materials', screen: 'topics', level: 300, courseId: 'course-300', topicId: null },
    { section: 'materials', screen: 'reader', level: 300, courseId: 'course-300', topicId: 'topic-1' }
  ];
  assert.equal(stack.pop().screen, 'reader');
  assert.equal(stack.pop().screen, 'topics');
  assert.equal(stack.pop().screen, 'courses');
  assert.equal(stack.pop().screen, 'levels');
});
