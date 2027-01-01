import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [setup, exam, handler] = await Promise.all([
  read('../practice-setup.html'), read('../cbt.html'), read('../src/handlers/practice-questions.mjs')
]);

test('Weak Topics reads incorrect answers from the signed-in student permanent D1 result history', () => {
  assert.match(handler, /permanent_exam_attempt_answers a JOIN permanent_exam_attempts e/);
  assert.match(handler, /e\.auth_user_id=\?1 AND e\.course_id=\?2/);
  assert.match(handler, /e\.status='submitted' AND a\.is_correct=0/);
  assert.match(handler, /q\.status='published' AND qs\.status='published'/);
  assert.match(setup, /loadExactModeQuestions\(state\.kind\)/);
  assert.match(setup, /state\.weakIds = ids/);
  assert.doesNotMatch(setup, /db\.rpc\(/);
});

test('Weak Topics is server-gated for Basic while Pro and Elite can load missed question IDs', () => {
  assert.match(handler, /access\.tier==="basic"&&!access\.unlimited/);
  assert.match(handler, /Weak Topics requires an active Pro or Elite plan/);
  assert.match(handler, /question_ids:questionIds/);
});

test('Practice and Timed modes remain selectable and default to untimed Practice', () => {
  assert.match(setup, /mode: 'practice'/);
  assert.match(setup, /PREF_KEY = 'primecbt:practice-setup-v2'/);
  assert.match(setup, /hasCurrentPrefs && \['practice', 'timed'\]\.includes\(saved\.mode\)/);
  assert.match(setup, /data-value="practice"/);
  assert.match(setup, /data-value="timed"/);
  assert.match(setup, /state\.mode = card\.dataset\.value === 'timed' \? 'timed' : 'practice'/);
});

test('Timed Practice passes its selected time limit and auto-submits at the deadline', () => {
  assert.match(setup, /mode: timed \? 'timed' : 'practice'/);
  assert.match(exam, /const totalSecs = \(\) => minutesParam \? minutesParam \* 60/);
  assert.match(exam, /S\.endAt = Date\.now\(\) \+ totalSecs\(\) \* 1000/);
  assert.match(exam, /if \(left <= 0 && !S\.submitting && !S\.done\)[\s\S]*?submit\(true\)/);
});

test('Past Questions lists only reviewed published papers and starts with exact paper question IDs', () => {
  assert.match(handler, /set_type='past_questions' AND status='published'/);
  assert.match(handler, /question_ids:questionIds/);
  assert.match(setup, /refreshPast/);
  assert.match(setup, /startPastPaper/);
  assert.match(setup, /ids: ids\.join\(','\)/);
  assert.match(exam, /if \(idsParam\.length\) body\.question_ids = idsParam/);
  assert.doesNotMatch(setup, /get_past_question_papers|db\.rpc\(/);
});

test('Topic Practice stays scoped to the selected course and published topic questions', () => {
  assert.match(handler, /EXISTS \(SELECT 1 FROM course_topics t WHERE t\.id=\? AND t\.course_id=q\.course_id AND t\.status='published'\)/);
  assert.match(handler, /q\.status='published' AND qs\.status='published'/);
  assert.match(setup, /query\.set\('topic_id', topicKeyParam\)/);
  assert.match(setup, /state\.topicRows = ids\.map/);
  assert.match(exam, /if \(idsParam\.length\) body\.question_ids = idsParam/);
});
