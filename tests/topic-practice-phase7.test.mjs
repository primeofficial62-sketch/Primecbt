import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [setup, exam, handler] = await Promise.all([
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8')
]);

test('Topic Practice loads exact published question IDs for the selected course and topic', () => {
  assert.match(setup, /loadExactModeQuestions\(state\.kind\)/);
  assert.match(setup, /query\.set\('topic_id', topicKeyParam\)/);
  assert.match(setup, /state\.topicRows = ids\.map/);
  assert.match(handler, /requestedMode==="topic"/);
  assert.match(handler, /q\.course_id=\? AND q\.topic_id=\?/);
  assert.doesNotMatch(setup, /db\.rpc\(|sb\.rpc\(/);
});

test('All active untimed Practice modes lock answers and timed/mock modes review after submission', () => {
  assert.match(exam, /const instant = !retakeId && mode === 'practice' && kind !== 'mock'/);
  assert.match(exam, /body\.action = 'answer'/);
  assert.match(exam, /body\.action = 'submit'/);
});

test('Topic question IDs are accepted only when every ID belongs to the selected course and a published set', () => {
  assert.match(handler, /loadPublishedQuestions\(client,courseId,mode,requested,body\.question_ids\)/);
  assert.match(handler, /q\.course_id=\?/);
  assert.match(handler, /requested\.some\(id => !eligibleById\.has\(id\)\)/);
  assert.match(handler, /if \(requested\.length && questions\.length !== requested\.length\) return \[\]/);
});

test('Automatic feedback has a loading state and retry path after a transient failure', () => {
  assert.match(exam, /Checking your answer and preparing feedback/);
  assert.match(exam, /Your answer is saved\. We could not load the explanation yet\./);
  assert.match(exam, /q\.feedbackError = true;[\s\S]*?render\(false\)/);
  assert.match(exam, /Retry explanation/);
});

test('Practice setup and CBT inline scripts remain syntactically valid', () => {
  for (const [name, html] of [['cbt', exam], ['practice-setup', setup]]) {
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (let i = 0; i < scripts.length; i++) {
      if (/\bsrc\s*=/.test(scripts[i][1])) continue;
      new vm.Script(scripts[i][2], { filename: 'phase7-' + name + '-inline-' + i + '.js' });
    }
  }
});