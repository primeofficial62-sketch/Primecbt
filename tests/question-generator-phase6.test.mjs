import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
const adminApi = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');

test('Phase 6 question generator presents a guided workflow without replacing generation modes', () => {
  assert.match(adminHtml, /Question Generator/);
  assert.match(adminHtml, /Build a reliable question bank/);
  assert.match(adminHtml, /gqModeChoice/);
  assert.match(adminHtml, /Course question bank/);
  assert.match(adminHtml, /PDF question banks/);
  assert.match(adminHtml, /id="gqMode"/);
  assert.match(adminHtml, /id="gqCourse"/);
  assert.match(adminHtml, /id="gqQuantity"/);
  assert.match(adminHtml, /id="gqStart"/);
});

test('Phase 6 topic selector supports search, select-all and an accurate selected-topic count', () => {
  assert.match(adminHtml, /id="gqTopicSearch"/);
  assert.match(adminHtml, /id="gqTopicCount"/);
  assert.match(adminHtml, /function syncTopicSelection\(\)/);
  assert.match(adminHtml, /card\.getAttribute\('data-topic-search'\)/);
  assert.match(adminHtml, /selected \+ ' of ' \+ boxes\.length \+ ' topics selected'/);
});

test('Phase 6 preserves bounded generation, source selection, duplicate checks and PDF queueing', () => {
  assert.match(adminHtml, /var GQ_BATCH = 50/);
  assert.match(adminHtml, /api\('generation_sources'/);
  assert.match(adminHtml, /runGenerateQuestions\(course, quantity, chosen/);
  assert.match(adminHtml, /pdf_question_bank_start_course/);
  assert.match(adminHtml, /runGenerateAllCourses\(list, quantity/);
  assert.match(adminApi, /async generate_course_questions\(req, res, b\)/);
  assert.match(adminApi, /async generation_sources\(req, res, b\)/);
  assert.match(adminApi, /duplicate/i);
  assert.match(adminApi, /totalTarget/);
});

test('Phase 6 inline admin scripts remain syntactically valid', () => {
  const scripts = [...adminHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (let i = 0; i < scripts.length; i++) {
    if (/\bsrc\s*=/.test(scripts[i][1])) continue;
    new vm.Script(scripts[i][2], { filename: 'phase6-admin-inline-' + i + '.js' });
  }
});


test('fast PDF question generation uses bounded completions and cheap provider failover first', () => {
  const fastStart = adminApi.indexOf('const fastBody = customBody || {');
  const fastEnd = adminApi.indexOf('for (const entry of primaryProviders)', fastStart);
  assert.ok(fastStart >= 0 && fastEnd > fastStart, 'fast provider configuration should exist');
  const fastBlock = adminApi.slice(fastStart, fastEnd);
  assert.match(fastBlock, /maxOutputTokens: Math\.min\(4200/);
  assert.ok(fastBlock.indexOf("['groq'") < fastBlock.indexOf("['openai'"), 'Groq clean-key pool should be tried before OpenAI with no credits');
  assert.ok(fastBlock.indexOf("['groq'") < fastBlock.indexOf("['openrouter'"), 'OpenRouter timeout fallback should follow Groq');
  const groqStart = adminApi.indexOf('async function askGroqUnqueued');
  const groqEnd = adminApi.indexOf('async function askQuestionBankWriter', groqStart);
  const groqWriter = adminApi.slice(groqStart, groqEnd);
  assert.match(groqWriter, /const cleanGroqCandidates = groqCandidates\.filter/);
  assert.match(groqWriter, /const groqPool = cleanGroqCandidates\.length \? cleanGroqCandidates : groqCandidates/);
  assert.match(adminApi, /candidates\.slice\(0, requestOptions && requestOptions\.fastQuestionBatch \? 2 : 3\)/);
});

test('PDF bank extraction has a longer bounded window and title-only past-question PDFs are excluded', () => {
  assert.match(adminApi, /loadMaterialText\(material\),120000,'PDF question-bank source extraction'/);
  assert.match(adminApi, /titleOnlyPastQuestions = isPastQuestionCategory\(material\.title\)/);
});

test('PDF source extraction failures stop after two attempts instead of exhausting the full retry budget', () => {
  assert.match(adminApi, /const extractionFailure = \/source extraction\|R2 file download\|material file download\|PDF\\\/text extraction\|material file request\/i/);
  assert.match(adminApi, /attempts >= \(extractionFailure \? Math\.min\(2, PDF_BANK_MAX_FAILURES\) : PDF_BANK_MAX_FAILURES\)/);
});


test('near-complete PDF banks request only the missing questions with a proportional token budget', () => {
  assert.match(adminApi, /const askFor = remaining <= 4 \? requested : Math\.min\(25,requested\+5\)/);
  assert.match(adminApi, /maxOutputTokens: Math\.min\(4200, Math\.max\(700, Math\.max\(1, Number\(options && options\.requested\) \|\| 18\) \* 700\)\)/);
  assert.match(adminApi, /const minimumCount = requestedCount \? Math\.max\(1, Math\.ceil\(requestedCount \* 0\.25\)\) : 1/);
});

test('scanned PDF OCR continues after empty Gemini candidates and splits failed multi-page groups', () => {
  const askGeminiStart = adminApi.indexOf('async function askGemini');
  const askGeminiEnd = adminApi.indexOf('// Gemini is the primary question writer', askGeminiStart);
  const askGeminiBlock = adminApi.slice(askGeminiStart, askGeminiEnd);
  assert.match(askGeminiBlock, /if \(!answerText\)[\s\S]*?trying the next vision model[\s\S]*?continue;/);
  const ocrStart = adminApi.indexOf('async function ocrPdfWithGemini');
  const ocrEnd = adminApi.indexOf('// Downloads the file', ocrStart);
  const ocrBlock = adminApi.slice(ocrStart, ocrEnd);
  assert.match(ocrBlock, /if \(to - from > 1 && timeLeft\(\) > 90000\)/);
  assert.ok(ocrBlock.includes("return (await piece(from, mid)) + '\\n' + (await piece(mid, to))"));
});

test('PDF OCR rotates a bounded key pool without changing other vision routes', () => {
  assert.match(adminApi, /askGemini\('', body, \{ pdfOcr: true \}\)/);
  assert.match(adminApi, /options && options\.pdfOcr \? Math\.min\(usable\.length, 4\)/);
  assert.match(adminApi, /pdfOcr: !!\(options && options\.pdfOcr\)/);
});

test('PDF question-bank job lease covers the bounded extraction and generation window', () => {
  assert.match(adminApi, /locked_until:new Date\(Date\.now\(\)\+210000\)\.toISOString\(\)/);
});


test('PDF topic extraction uses the bounded provider chain and source-heading fallback', () => {
  const start = adminApi.indexOf('async function extractMaterialTopicCandidates');
  const end = adminApi.indexOf('async function extractAndSaveMaterialTopics', start);
  assert.ok(start >= 0 && end > start);
  const topicExtractor = adminApi.slice(start, end);
  assert.match(topicExtractor, /askQuestionBankWriter\(prompt, topicBody, \{ fastQuestionBatch: true, requested: 10 \}\)/);
  assert.doesNotMatch(topicExtractor, /askGemini\(/);
  const providerStart = adminApi.indexOf('const primaryProviders = [');
  const providerEnd = adminApi.indexOf('for (const entry of primaryProviders', providerStart);
  const providerOrder = adminApi.slice(providerStart, providerEnd);
  assert.ok(providerOrder.indexOf("['gemini'") < providerOrder.indexOf("['groq'") && providerOrder.indexOf("['groq'") < providerOrder.indexOf("['openrouter'"));
});


test('AI provider response-body reads are time-bounded so PDF workers can fall through', () => {
  const start = adminApi.indexOf('async function askAdditionalProvider');
  const end = adminApi.indexOf('// Gemini is the primary question writer', start);
  assert.ok(start >= 0 && end > start);
  const provider = adminApi.slice(start, end);
  assert.match(provider, /withStageTimeout\(response\.json\(\)\.catch\(function \(\) \{ return \{\}; \}\), 7000, provider \+ ' response body'\)/);
});


test('question scheduler global lease outlives every individual job lease', () => {
  assert.match(adminApi, /const WORKER_LOCK_MS = RUN_BUDGET_MS \+ 20000;/);
  assert.match(adminApi, /const JOB_LOCK_MS = RUN_BUDGET_MS \+ 10000;/);
  assert.match(adminApi, /const COURSE_JOB_LOCK_MS = RUN_BUDGET_MS \+ 30000;/);
});


test('AI-generated PDF question saves cannot drop source evidence or AI-origin metadata', () => {
  const start = adminApi.indexOf('async function insertQuestions');
  const end = adminApi.indexOf('const providerTraceStates', start);
  assert.ok(start >= 0 && end > start);
  const insert = adminApi.slice(start, end);
  assert.match(insert, /r\.ai_generated === true && r\.source_material_id != null/);
  assert.match(insert, /normText\(r\.source_quote\)\.length < 15/);
  assert.doesNotMatch(insert, /delete c\.source_quote/);
  assert.doesNotMatch(insert, /delete c\.ai_generated/);
});


test('PDF inserts omit the removed difficulty column before database writes', () => {
  const start = adminApi.indexOf('async function insertQuestions');
  const end = adminApi.indexOf('const providerTraceStates', start);
  const insert = adminApi.slice(start, end);
  assert.match(insert, /delete clean\.difficulty/);
  assert.match(insert, /delete c\.svg; delete c\.image_url; delete c\.difficulty/);
  assert.doesNotMatch(insert, /delete c\.source_quote/);
  assert.doesNotMatch(insert, /delete c\.ai_generated/);
});


test('Gemini daily quota cooldown applies across fallback models', () => {
  const start = adminApi.indexOf('async function geminiCall');
  const end = adminApi.indexOf('// Gemini Flash-Lite is primary', start);
  assert.ok(start >= 0 && end > start);
  const gemini = adminApi.slice(start, end);
  assert.match(gemini, /const dailyQuota = isDailyQuota\(k\.last_error\)/);
  assert.match(gemini, /const appliesToModel = dailyQuota \|\| !tagged \|\| tagged\[1\] === model/);
  assert.match(gemini, /return isDailyQuota\(k\.last_error\) && k\.exhausted_until/);
});
