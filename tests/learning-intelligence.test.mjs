import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("PRIME adaptive learning API is routed through the Cloudflare Worker", async () => {
  const worker = await read("src/index.mjs");
  const handler = await read("src/handlers/learning-intelligence.mjs");
  assert.match(worker, /handleLearningIntelligence/);
  assert.match(worker, /\/api\/learning-intelligence/);
  assert.match(handler, /auth\/v1\/user/);
  assert.match(handler, /groqText/);
  assert.match(handler, /record_turn/);
  assert.match(handler, /record_practice/);
});

test("adaptive learning data is private and owner-scoped", async () => {
  const sql = await read("supabase/migrations/20261216110000_prime_ai_learning_intelligence.sql");
  for (const table of ["ai_learning_profiles", "ai_learning_events", "ai_revision_cards", "ai_study_plans"]) {
    assert.match(sql, new RegExp("create table if not exists public\\." + table));
    assert.match(sql, new RegExp("alter table public\\." + table + " enable row level security"));
    assert.match(sql, new RegExp("auth\\.uid\\(\\)"));
  }
});

test("AI Tutor sends explicit teaching mode and asynchronously records learning evidence", async () => {
  const chat = await read("ai-assistant-chat.js");
  const page = await read("ai-tutor.html");
  assert.match(chat, /tutor_mode:/);
  assert.match(chat, /action: 'record_turn'/);
  assert.match(chat, /learning-intelligence/);
  for (const mode of ["adaptive", "socratic", "lecturer", "examiner", "reviewer", "coach", "researcher", "debate", "programmer"]) {
    assert.match(page, new RegExp('value="' + mode + '"'));
  }
});

test("AI learning dashboard records practice and supports spaced revision and personal plans", async () => {
  const page = await read("ai-learning-tools.html");
  const handler = await read("src/handlers/learning-intelligence.mjs");
  assert.match(page, /record_practice/);
  assert.match(page, /review_card/);
  assert.match(page, /generate_plan/);
  assert.match(handler, /ease_factor/);
  assert.match(handler, /interval_days/);
  assert.match(handler, /ai_study_plans/);
});

test("independent AI agents and evidence-based readiness are implemented", async () => {
  const handler = await read("src/handlers/learning-intelligence.mjs");
  const page = await read("ai-learning-tools.html");
  assert.match(handler, /multi_agent_review/);
  assert.match(handler, /Promise\.all\(agents\.map/);
  assert.match(handler, /synthesis/);
  assert.match(handler, /lower_bound/);
  assert.match(handler, /upper_bound/);
  assert.match(handler, /reliability/);
  assert.match(handler, /record_exam_outcome/);
  assert.match(handler, /personalised_empirical/);
  const calibrationMigration = await read("supabase/migrations/20261216120000_prime_ai_exam_calibration.sql");
  assert.match(calibrationMigration, /exam_outcome/);
  assert.match(page, /Save actual exam result to improve calibration/);
  assert.match(page, /runAgents/);
  assert.match(page, /Independent AI academic panel/);
  assert.match(page, /Evidence-based exam readiness/);
});

test("cross-document comparison and full voice test are wired to real endpoints", async () => {
  const study = await read("src/handlers/study-tools.mjs");
  const page = await read("ai-learning-tools.html");
  assert.match(study, /compare_documents/);
  assert.match(study, /material_ids/);
  assert.match(study, /possible_conflicts/);
  assert.match(page, /compareDocuments/);
  assert.match(page, /Run full voice test/);
  assert.match(page, /action:"speech"/);
  assert.match(page, /SpeechRecognition/);
  const chat = await read("ai-assistant-chat.js");
  assert.match(chat, /speakBrowserVoiceFallback/);
  assert.match(chat, /speechSynthesis/);
});

test("AI Learning Tools inline browser script parses", async () => {
  const page = await read("ai-learning-tools.html");
  const match = page.match(/<\/main>\s*<script>\s*([\s\S]*?)<\/script>/);
  assert.ok(match, "AI Learning Tools inline script should exist");
  assert.doesNotThrow(() => new vm.Script(match[1]), "AI Learning Tools browser script must be valid JavaScript");
});


test("PRIME Intelligence API is protected and routed through the Worker", async () => {
  const worker = await read("src/index.mjs");
  const handler = await read("src/handlers/ai-intelligence.mjs");
  assert.ok(worker.includes("handleAIIntelligence"));
  assert.ok(worker.includes("/api/ai-intelligence"));
  assert.ok(worker.includes("primeAiAccessResponse"));
  assert.ok(handler.includes("/auth/v1/user"));
  for (const action of ["ingest_material", "index_existing_material", "search_materials", "remember", "recall", "run_task", "get_task", "calculate"]) {
    assert.ok(handler.includes(action));
  }
});

test("semantic knowledge and durable AI tasks are owner-scoped in D1", async () => {
  const migration = await read("migrations/0032_operational_cutover_tables.sql");
  const handler = await read("src/handlers/ai-intelligence.mjs");
  assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS ai_knowledge_chunks"));
  assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS ai_agent_tasks"));
  assert.ok(migration.includes("ai_knowledge_chunks_owner_source_idx"));
  assert.ok(migration.includes("ai_agent_tasks_owner_created_idx"));
  assert.ok(handler.includes("embedding_json"));
  assert.ok(handler.includes("cosineSimilarity"));
  assert.ok(handler.includes("WHERE owner_id=?"));
  assert.ok(handler.includes("updateD1Task"));
  assert.doesNotMatch(handler, /\\/rest\\/v1\\/|match_ai_knowledge_chunks|SUPABASE_SERVICE_ROLE_KEY/);
});

test("AI Intelligence workspace exposes semantic search, memory, tasks and safe maths", async () => {
  const page = await read("ai-learning-tools.html");
  const handler = await read("src/handlers/ai-intelligence.mjs");
  for (const id of ["primeIndexButton", "primeSearchButton", "primeRememberButton", "primeRecallButton", "primeRunTask", "primeCalculate", "primeStatistics"]) {
    assert.ok(page.includes(id));
  }
  assert.ok(handler.includes("gemini-embedding-001"));
  assert.ok(handler.includes("RETRIEVAL_DOCUMENT"));
  assert.ok(handler.includes("RETRIEVAL_QUERY"));
  assert.ok(handler.includes("Promise.all(agents.map"));
  assert.ok(handler.includes("calculateExpression"));
  assert.ok(handler.includes("extract_visual"));
  assert.ok(handler.includes("audio/"));
  assert.ok(handler.includes("video/"));
  assert.ok(page.includes("video/mp4"));
  assert.ok(handler.includes("browser_search"));
  assert.ok(handler.includes("groqResearchText"));
  assert.ok(handler.includes("gemini-embedding-001"));
  assert.ok(page.includes("primeIndexExistingButton"));
  assert.ok(page.includes("primeOcrFile"));
  assert.ok(page.includes("primeExtractButton"));
  const assistant = await read("api/assistant.js");
  assert.ok(assistant.includes("FROM student_profiles"));
  assert.ok(assistant.includes("FROM test_results"));
  assert.ok(assistant.includes("FROM learning_progress"));
  assert.ok(assistant.includes("FROM question_bank"));
  assert.ok(!assistant.includes("/rest/v1/"));
  assert.ok(!assistant.includes("retrieveCourseKnowledge"));
  assert.ok(assistant.includes("D1 course excerpt lookup failed"));
  assert.ok(assistant.includes("PERSISTENT LEARNING MEMORY (D1 learning-progress records)"));

  const start = page.lastIndexOf("<script>");
  const end = page.indexOf("</script>", start);
  assert.ok(start >= 0 && end > start, "new Intelligence workspace script should exist");
  assert.doesNotThrow(() => new vm.Script(page.slice(start + 8, end)), "new Intelligence workspace script must parse");
});


test("AI Tutor carries selected course identity into semantic retrieval and learning memory", async () => {
  const chat = await read("ai-assistant-chat.js");
  const tutor = await read("ai-tutor.js");
  const assistant = await read("api/assistant.js");
  const retrieval = await read("src/handlers/ai-intelligence.mjs");
  const learning = await read("src/handlers/learning-intelligence.mjs");
  assert.match(tutor, /courseId:chosenCourse\.id,courseCode:chosenCourse\.code/);
  assert.match(tutor, /materialQuery\.ilike\('course','%'\+courseKey\+'%'\)/);
  assert.match(tutor, /if\(topicResult\.error\)throw topicResult\.error/);
  assert.match(chat, /payload\.course_id = activeCourseContext\.course_id/);
  assert.match(chat, /payload\.course_code = activeCourseContext\.course_code/);
  assert.match(chat, /course_code: learnerCourseCode/);
  assert.match(retrieval, /filter_course_code: options\.course_code \|\| null/);
  assert.ok(assistant.includes('qb.course_id=?'));
  assert.ok(assistant.includes('excerpts(last.content, courseId)'));
  assert.match(assistant, /ACTIVE COURSE SCOPE/);
  assert.match(learning, /const courseCode = safeText\(body\.course_code, 80\) \|\| null/);
  assert.doesNotThrow(() => new vm.Script(chat), "AI chat browser script must parse");
  assert.doesNotThrow(() => new vm.Script(tutor), "AI Tutor course selector script must parse");
  assert.ok(chat.includes('metadata: activeCourseContext ? { course_context: activeCourseContext } : {}'));
  assert.ok(chat.includes("historyRequest('load', { id: id })"));
  const chatHistory = await read('src/handlers/ai-chat-history.mjs');
  assert.ok(chatHistory.includes('metadata_json'));
  assert.ok(chatHistory.includes('ai_conversations'));
  assert.match(chat, /learnerCourseCode/);
});


test("AI Intelligence reads mapped course material metadata from Turso and keeps binary content in R2", async () => {
  const handler = await read("src/handlers/ai-intelligence.mjs");
  const study = await read("src/handlers/study-tools.mjs");
  assert.ok(handler.includes("FROM course_materials m LEFT JOIN courses c"));
  assert.ok(handler.includes("m.status='mapped'"));
  assert.ok(handler.includes("api/material-pdf/"));
  assert.ok(handler.includes("HMAC"));
  assert.ok(study.includes("env.PDF_BUCKET.get"));
  assert.doesNotMatch(handler, /\\/rest\\/v1\\/|ibuqvaqlkpcqqreybiec/);
});