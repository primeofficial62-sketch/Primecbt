'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const createQuestionEngineV2 = require('../api/question-engine-v2-runtime');

test('processes one 25-question PDF batch through both independent review stages', async () => {
  const savedQuestions = [];
  const savedCandidates = [];
  const savedReviews = [];
  let reviewerCalls = 0;
  let nextId = 0;

  const course = { id: 'course-1', title: 'Wildlife Ecology', code: 'WLM 301' };
  const material = { id: 'material-1', title: 'Wildlife Ecology Notes', file_url: 'https://example.test/wildlife.pdf' };
  const quote = 'The source passage supporting each carefully constructed question.';

  async function sb(path, opts = {}) {
    const method = opts.method || 'GET';
    if (path.startsWith('/rest/v1/courses?')) return { data: [course] };
    if (path.startsWith('/rest/v1/materials?')) return { data: [material] };

    if (path.startsWith('/rest/v1/questions?select=id')) {
      return { data: [], res: { headers: { get: () => '0/' + (100 + savedQuestions.length) } } };
    }
    if (path.startsWith('/rest/v1/questions?select=question')) {
      return { data: savedQuestions.map(q => ({ question: q.question })) };
    }
    if (path === '/rest/v1/questions' && method === 'POST') {
      savedQuestions.push(...opts.body);
      return { data: opts.body };
    }

    if (path.startsWith('/rest/v1/qgen_course_blueprints') && method === 'GET') return { data: [] };
    if (path.startsWith('/rest/v1/qgen_course_blueprints') && method === 'POST') {
      return { data: [{ id: 'blueprint-1', version: 1, ...opts.body }] };
    }
    if (path.startsWith('/rest/v1/qgen_batches') && method === 'GET') return { data: [] };
    if (path.startsWith('/rest/v1/qgen_batches') && method === 'POST') {
      return { data: [{ id: 'batch-1', checkpoint: {}, ...opts.body }] };
    }
    if (path.startsWith('/rest/v1/qgen_batches') && method === 'PATCH') return { data: [] };

    if (path.startsWith('/rest/v1/qgen_candidates') && method === 'GET') {
      return { data: savedCandidates };
    }
    if (path === '/rest/v1/qgen_candidates' && method === 'POST') {
      savedCandidates.push(...opts.body);
      return { data: opts.body };
    }
    if (path.startsWith('/rest/v1/qgen_candidates') && method === 'PATCH') return { data: [] };

    if (path.startsWith('/rest/v1/qgen_reviews') && method === 'GET') {
      const stage = Number((path.match(/reviewer_stage=eq\.(\d+)/) || [])[1] || 0);
      return { data: savedReviews.filter(r => !stage || r.reviewer_stage === stage) };
    }
    if (path === '/rest/v1/qgen_reviews' && method === 'POST') {
      savedReviews.push(...opts.body);
      return { data: opts.body };
    }
    if (path.startsWith('/rest/v1/question_jobs') && method === 'PATCH') return { data: [] };
    if (path === '/rest/v1/qgen_events' && method === 'POST') return { data: [] };
    throw new Error('Unexpected mock database call: ' + method + ' ' + path);
  }

  async function askGemini(_prompt, body) {
    const prompt = body.contents[0].parts[0].text;
    if (prompt.startsWith('Build a concise course assessment blueprint')) {
      return JSON.stringify([{
        topic: 'Population ecology',
        learning_outcomes: ['Interpret population growth'],
        key_concepts: ['Population density'],
        source_pages: [1]
      }]);
    }
    if (prompt.startsWith('COURSE:')) {
      return JSON.stringify(Array.from({ length: 25 }, (_, i) => ({
        topic: 'Population ecology',
        cognitive_level: 'application_problem_solving',
        difficulty: 'difficult',
        question: 'Which ecological principle best explains scenario number ' + (i + 1) + ' in this population study?',
        options: ['First plausible option ' + i, 'Second plausible option ' + i, 'Third plausible option ' + i, 'Fourth plausible option ' + i],
        correct_index: 2,
        explanation: 'The correct choice follows from applying the population ecology principle to the scenario and evaluating the evidence.',
        source_pages: [1],
        source_quote: quote
      })));
    }
    if (prompt.includes('REVIEWER 1') || prompt.includes('REVIEWER 2')) {
      reviewerCalls++;
      const marker = prompt.indexOf('CANDIDATES:\n');
      const candidates = JSON.parse(prompt.slice(marker + 'CANDIDATES:\n'.length));
      return JSON.stringify(candidates.map(c => ({
        candidate_key: c.candidate_key,
        decision: 'pass',
        score: 96,
        findings: ['Correct answer verified against the cited source.']
      })));
    }
    throw new Error('Unexpected Gemini prompt');
  }

  const engine = createQuestionEngineV2({
    sb,
    askGemini,
    parseJsonArray: JSON.parse,
    loadMaterialPages: async () => [{ page: 1, text: 'Lecture material. ' + quote + ' Additional course content for context.' }],
    shuffleOptions: options => ({ options, correct_index: 2 }),
    cleanSvg: () => null,
    modelName: () => 'gemini-test'
  });

  const result = await engine.processBatch({
    id: 'job-1',
    course_id: course.id,
    target: 25,
    total_before: 100,
    batch_no: 0,
    material_index: 0,
    material_ids: [material.id]
  });

  assert.equal(result.saved, 25);
  assert.equal(result.total, 125);
  assert.equal(result.completed, true);
  assert.equal(reviewerCalls, 2);
  assert.equal(savedReviews.length, 50);
  assert.equal(savedQuestions.length, 25);
  assert.ok(savedQuestions.every(q => q.source_type === 'PDF_GROUNDED'));
  assert.ok(savedQuestions.every(q => q.difficulty_v2 === 'difficult'));
});


test('counts existing questions toward the course total without generating extra rows', async () => {
  async function sb(path) {
    if (path.startsWith('/rest/v1/courses?')) return { data: [{ id: 'course-2', title: 'Botany', code: 'BOT 201' }] };
    if (path.startsWith('/rest/v1/questions?select=id')) {
      return { data: [], res: { headers: { get: () => '0/120' } } };
    }
    throw new Error('The completed job should not read PDFs or write rows: ' + path);
  }
  const engine = createQuestionEngineV2({
    sb,
    askGemini: async () => { throw new Error('Gemini must not be called for a completed target.'); },
    parseJsonArray: JSON.parse,
    loadMaterialPages: async () => { throw new Error('PDF extraction must not run.'); },
    shuffleOptions: options => ({ options, correct_index: 0 }),
    cleanSvg: () => null
  });
  const result = await engine.processBatch({
    id: 'job-2', course_id: 'course-2', target: 20, total_before: 100,
    batch_no: 4, material_index: 0, material_ids: ['material-2']
  });
  assert.equal(result.completed, true);
  assert.equal(result.total, 120);
  assert.equal(result.saved, 0);
});


test('runs an isolated Gemini pilot without making any database writes', async () => {
  const quote = 'The source passage supporting each carefully constructed question.';
  let reviewerCalls = 0;
  let databaseCalls = 0;
  const course = { id: 'course-dry', title: 'Wildlife Ecology', code: 'WLM 301' };
  const material = { id: 'material-dry', title: 'Wildlife Ecology PDF' };
  const pages = [{ page: 1, text: 'Lecture material. ' + quote + ' Additional course content for context.' }];
  const engine = createQuestionEngineV2({
    sb: async () => { databaseCalls++; throw new Error('Dry-run must not access the database.'); },
    askGemini: async (_prompt, body) => {
      const prompt = body.contents[0].parts[0].text;
      if (prompt.startsWith('Build a concise university course assessment blueprint')) {
        return JSON.stringify([{
          topic: 'Population ecology', learning_outcomes: ['Interpret population growth'],
          key_concepts: ['Population density'], source_pages: [1]
        }]);
      }
      if (prompt.startsWith('COURSE:')) {
        return JSON.stringify(Array.from({ length: 3 }, (_, i) => ({
          topic: 'Population ecology', cognitive_level: 'application_problem_solving',
          difficulty: 'difficult',
          question: 'Which ecological principle best explains scenario number ' + (i + 1) + ' in this population study?',
          options: ['First plausible option ' + i, 'Second plausible option ' + i, 'Third plausible option ' + i, 'Fourth plausible option ' + i],
          correct_index: 2,
          explanation: 'The correct choice follows from applying the population ecology principle to the scenario and evaluating the evidence.',
          source_pages: [1], source_quote: quote
        })));
      }
      if (prompt.includes('REVIEWER 1') || prompt.includes('REVIEWER 2')) {
        reviewerCalls++;
        const marker = prompt.indexOf('CANDIDATES:\n');
        const candidates = JSON.parse(prompt.slice(marker + 'CANDIDATES:\n'.length));
        return JSON.stringify(candidates.map(c => ({
          candidate_key: c.candidate_key, decision: 'pass', score: 96,
          findings: ['Independently verified against the cited source.']
        })));
      }
      throw new Error('Unexpected Gemini prompt');
    },
    parseJsonArray: JSON.parse,
    loadMaterialPages: async () => pages,
    shuffleOptions: options => ({ options, correct_index: 2 }),
    cleanSvg: () => null
  });
  const report = await engine.runDryRun(course, material, pages, 3);
  assert.equal(report.dry_run, true);
  assert.equal(report.persisted, false);
  assert.equal(report.saved_to_question_bank, 0);
  assert.equal(report.generated_count, 3);
  assert.equal(report.deterministic_pass_count, 3);
  assert.equal(report.reviewer_1.reviewed, 3);
  assert.equal(report.reviewer_2.reviewed, 3);
  assert.equal(report.reviewer_2.passed, 3);
  assert.equal(reviewerCalls, 2);
  assert.equal(databaseCalls, 0);
});


test('rejects a source quote when any cited page number is not present in the extracted PDF', async () => {
  const quote = 'The source passage supporting this question from the lecture material.';
  const pages = [{ page: 1, text: 'Lecture material. ' + quote + ' More supporting text.' }];
  const engine = createQuestionEngineV2({
    sb: async () => { throw new Error('Dry-run must not access the database.'); },
    askGemini: async (_prompt, body) => {
      const prompt = body.contents[0].parts[0].text;
      if (prompt.startsWith('Build a concise university course assessment blueprint')) {
        return JSON.stringify([{ topic: 'Ecology', learning_outcomes: ['Apply a concept'], key_concepts: ['Population'], source_pages: [1] }]);
      }
      if (prompt.startsWith('COURSE:')) {
        return JSON.stringify([{
          topic: 'Ecology', cognitive_level: 'application_problem_solving', difficulty: 'difficult',
          question: 'Which ecological principle best explains the population scenario described here?',
          options: ['First plausible answer', 'Second plausible answer', 'Third plausible answer', 'Fourth plausible answer'],
          correct_index: 2,
          explanation: 'The correct answer follows from applying the ecological principle to the scenario and evaluating the evidence.',
          source_pages: [1, 999], source_quote: quote
        }]);
      }
      throw new Error('A candidate with a fabricated page reference must not reach an AI reviewer.');
    },
    parseJsonArray: JSON.parse,
    loadMaterialPages: async () => pages,
    shuffleOptions: options => ({ options, correct_index: 2 }),
    cleanSvg: () => null
  });
  const report = await engine.runDryRun({ id: 'course-x', title: 'Ecology' }, { id: 'material-x', title: 'Ecology PDF' }, pages, 1);
  assert.equal(report.generated_count, 1);
  assert.equal(report.deterministic_pass_count, 0);
  assert.equal(report.reviewer_1.reviewed, 0);
  assert.ok(report.deterministic_rejections[0].errors.some(x => x.includes('source quote')));
});
