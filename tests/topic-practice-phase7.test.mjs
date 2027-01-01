import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [setup, exam, handler, academic] = await Promise.all([
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/academic-courses.mjs', import.meta.url), 'utf8')
]);

test('Topic Practice loads exact published question IDs for the selected course and topic', () => {
  assert.match(setup, /loadExactModeQuestions\(state\.kind\)/);
  assert.match(setup, /query\.set\('topic_id', topicKeyParam\)/);
  assert.match(setup, /state\.topicRows = ids\.map/);
  assert.match(handler, /requestedMode==="topic"/);
  assert.match(handler, /EXISTS \(SELECT 1 FROM course_topics t WHERE t\.id=\? AND t\.course_id=q\.course_id AND t\.status='published'\)/);
  assert.match(handler, /const topicFilter=topic\?/);
  assert.match(handler, /q\.topic_id=\? OR qs\.topic_id=\?/);
  assert.match(academic, /COUNT\(DISTINCT CASE WHEN eq\.topic_id=t\.id OR eq\.set_topic_id=t\.id THEN eq\.id END\) AS question_count/);
  assert.match(academic, /COUNT\(DISTINCT CASE WHEN eq\.topic_id=t\.id THEN eq\.id END\) AS focused_count/);
  assert.match(academic, /question_count: Number\(topic\.question_count \|\| 0\), focused_count: Number\(topic\.focused_count \|\| 0\)/);
  assert.doesNotMatch(setup, /db\.rpc\(|sb\.rpc\(/);
});

test('All active untimed Practice modes lock answers and timed/mock modes review after submission', () => {
  assert.match(exam, /const instant = !retakeId && mode === 'practice' && kind !== 'mock'/);
  assert.match(exam, /body\.action = 'answer'/);
  assert.match(exam, /body\.action = 'submit'/);
});

test('Topic question IDs are accepted only when every ID belongs to the selected course and a published set', () => {
  assert.match(handler, /loadPublishedQuestions\(client,courseId,mode,requested,body\.question_ids,body\.topic_id,body\.subtopic_id\)/);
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
test('Published subtopics are returned with course topics and counted only from published question sets', async () => {
  const academic = await readFile(new URL('../src/handlers/academic-courses.mjs', import.meta.url), 'utf8');
  assert.match(academic, /FROM topic_subtopics s JOIN course_topics t/);
  assert.match(academic, /q\.subtopic_id=s\.id AND q\.course_id=\?/);
  assert.match(academic, /subtopics: subtopics\.rows\.filter/);
});

test('Subtopic Practice is constrained to the published parent topic, course and exact subtopic IDs', () => {
  assert.match(handler, /const subtopicId=String\(url\.searchParams\.get\("subtopic_id"\)/);
  assert.match(handler, /s\.id=\? AND s\.topic_id=\? AND s\.status='published'/);
  assert.match(handler, /q\.subtopic_id=\?/);
  assert.match(handler, /body\.subtopic_id/);
  assert.match(setup, /subtopicKeyParam/);
  assert.match(exam, /body\.subtopic_id = subtopicKey/);
});

test('Topic Practice exposes published subtopics with available questions and refreshes the scoped pool',()=>{
  assert.match(setup,/id="subtopicSection"/);
  assert.match(setup,/id="subtopicSelect"/);
  assert.match(setup,/topic\.subtopics\.filter\(item => Number\(item\.question_count \|\| 0\) > 0\)/);
  assert.match(setup,/activeSubtopicKey = el\.subtopicSelect\.value/);
  assert.match(setup,/if \(activeSubtopicKey\) query\.set\('subtopic_id', activeSubtopicKey\)/);
});
