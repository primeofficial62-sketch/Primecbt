import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [setup, exam] = await Promise.all([
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8')
]);

test('Topic Practice keeps its material-matched question IDs and exact course scope', () => {
  assert.match(setup, /get_topic_questions', \{ p_code: courseCodeOf\(state\.course\) \|\| '', p_topic_key: topicKeyParam \}/);
  assert.match(setup, /const hit = state\.topicRows\.filter\(\(r\) => r\.matched\)/);
  assert.match(setup, /const rest = state\.topicRows\.filter\(\(r\) => !r\.matched\)/);
  assert.match(setup, /out\.set\('topicKey', topicKeyParam\)/);
  assert.match(setup, /out\.set\('topicName', topicNameParam\)/);
  assert.match(exam, /p_ids: ids\.slice\(i, i \+ 100\), p_course_ids: \[S\.course\.id\]/);
});

test('All untimed Practice modes lock answers; Mock Exams, timed exams and retakes do not', () => {
  assert.match(exam, /const instant = !retakeId && mode === 'practice' && kind !== 'mock'/);
  assert.match(exam, /rpcWithRetry\('check_practice_answer_feedback'/);
  assert.match(exam, /rpcWithRetry\('start_practice_session'/);
  assert.match(exam, /rpcWithRetry\('submit_practice_session_once'/);
});

test('Topic mode never substitutes unrelated course-bank questions when its mapped IDs are unavailable', () => {
  assert.match(exam, /if \(kind === 'topic'\) \{[\s\S]*?refusing to mix in unrelated course questions[\s\S]*?return \[\];/);
});

test('Automatic feedback shows a loading state and a retry path after a transient failure', () => {
  assert.match(exam, /Checking your answer and preparing feedback/);
  assert.match(exam, /Your answer is saved\. We could not load the explanation yet\./);
  assert.match(exam, /q\.feedbackError = true;[\s\S]*?render\(false\)/);
  assert.match(exam, /Retry explanation/);
  assert.match(exam, /q\.explanation = data\.explanation \|\| ''/);
});

test('Practice setup preview accurately distinguishes instant feedback from end-of-session review', () => {
  assert.match(setup, /\['quick', 'topic', 'weak'\]\.includes\(state\.kind\) \? 'After each answer' : 'After you submit the session'/);
});

test('Phase 7 inline CBT and setup scripts remain syntactically valid', () => {
  for (const [name, html] of [['cbt', exam], ['practice-setup', setup]]) {
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (let i = 0; i < scripts.length; i++) {
      if (/\bsrc\s*=/.test(scripts[i][1])) continue;
      new vm.Script(scripts[i][2], { filename: 'phase7-' + name + '-inline-' + i + '.js' });
    }
  }
});

test('Worker CBT session creation accepts exact mapped question IDs and fails closed on missing or out-of-course IDs', async () => {
  const handler = await readFile(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8');
  const exam = await readFile(new URL('../cbt.html', import.meta.url), 'utf8');
  assert.match(handler, /loadPublishedQuestions\(client, courseId, mode, requestedLimit, requestedQuestionIds = \[\]\)/);
  assert.match(handler, /q\.id IN \(/);
  assert.match(handler, /requested\.some\(id => !eligibleById\.has\(id\)\)/);
  assert.match(handler, /requested\.map\(id => eligibleById\.get\(id\)\)/);
  assert.match(handler, /loadPublishedQuestions\(client,courseId,mode,requested,body\.question_ids\)/);
  assert.match(exam, /if \(idsParam\.length\) body\.question_ids = idsParam/);
});
