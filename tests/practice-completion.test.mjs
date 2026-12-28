import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [practice, setup, exam, results] = await Promise.all([
  readFile(new URL('../practice.html', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../results.html', import.meta.url), 'utf8')
]);

test('Practice restores level-first course discovery with Materials-style level cards', () => {
  assert.match(practice, /<section id="levelPicker" aria-label="Choose academic level">/);
  assert.doesNotMatch(practice, /<section id="levelPicker"[^>]*\shidden/);
  assert.match(practice, /id="levelGrid"/);
  for (const level of [100, 200, 300, 400, 500, 600]) {
    assert.match(practice, new RegExp('data-level="' + level + '"'));
  }
  assert.match(practice, /id="courseSectionHeading" hidden/);
  assert.match(practice, /const selectedLevel = \(\) => selectedLevelView/);
  assert.match(practice, /const levels = \[100,\s*200,\s*300,\s*400,\s*500,\s*600\]/);
  assert.match(practice, /courseLevel\(c\) === selectedLevelView/);
  assert.match(practice, /learn-choice-card/);
  assert.match(practice, /learn-choice-icon/);
  assert.match(practice, /learn-choice-copy/);
  assert.match(practice, /data-level/);
  assert.match(practice, /href="#course=' \+ enc\(c\.id\)/);
});

test('setup preview distinguishes instant practice feedback from end-of-session exam review', () => {
  assert.match(setup, /\['quick', 'topic', 'weak'\]\.includes\(state\.kind\) \? 'After each answer' : 'After you submit the session'/);
});
test('CBT keeps answer correctness protected until the student selects an answer', () => {
  assert.match(exam, /className = 'opt-explanation'/);
  assert.match(exam, /Explanation not available for this question yet/);
  assert.match(exam, /Retry explanation/);
  assert.match(exam, /saved answer feedback could not be restored/);
});

test('topic, quick and weak practice use immediate feedback while timed exams and retakes remain review-only', () => {
  assert.match(exam, /const instant = !retakeId && mode === 'practice' && \['quick', 'topic', 'weak'\]\.includes\(kind\)/);
  assert.match(exam, /mode === 'timed'/);
  assert.match(exam, /!retakeId/);
});

test('results page uses the PRIME CBT palette and nests explanations inside the correct option', () => {
  assert.match(results, /--bg:#070D1C;--surface:#10192B/);
  assert.match(results, /--emerald:#31D3A2/);
  assert.match(results, /review-option-explanation/);
  assert.match(results, /Explanation not available for this question yet/);
  assert.doesNotMatch(results, /#050B1A|#0B1530|#00E5B0|rgba\(0,229,176/);
});

test('CBT examination screen has no persistent bottom navigation', () => {
  assert.match(exam, /<body class="cbt-session-page"(?: data-bottom-nav="off")?>/);
  assert.doesNotMatch(exam, /class="pn-bottom"/);
  assert.doesNotMatch(exam, /nav\\.js\\?/);
  assert.doesNotMatch(exam, /nav\\.css\\?/);
});
