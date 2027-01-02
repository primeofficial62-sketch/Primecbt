import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const assistant = await readFile(new URL('../api/assistant.js', import.meta.url), 'utf8');
const studyTools = await readFile(new URL('../src/handlers/study-tools.mjs', import.meta.url), 'utf8');
const explainHandler = await readFile(new URL('../src/handlers/explain.mjs', import.meta.url), 'utf8');
const explainDetails = await readFile(new URL('../index.ts', import.meta.url), 'utf8');
const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
const adminD1 = await readFile(new URL('../api/admin-d1.js', import.meta.url), 'utf8');
const coreMigration = await readFile(new URL('../migrations/0001_prime_cbt_application_core.sql', import.meta.url), 'utf8');
const adminExamResultsMigration = await readFile(new URL('../migrations/0015_admin_exam_results_view.sql', import.meta.url), 'utf8');
const adminAiKeysMigration = await readFile(new URL('../migrations/0014_admin_ai_provider_keys.sql', import.meta.url), 'utf8');
const auth = await readFile(new URL('../auth.html', import.meta.url), 'utf8');
const academics = await readFile(new URL('../academics.js', import.meta.url), 'utf8');
const login = await readFile(new URL('../login.html', import.meta.url), 'utf8');
const signup = await readFile(new URL('../signup.html', import.meta.url), 'utf8');
const authStyles = await readFile(new URL('../assets/phase4-auth-inline-1.css', import.meta.url), 'utf8');
const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
const practiceHtml = await readFile(new URL('../practice.html', import.meta.url), 'utf8');
const academicCoursesHandler = await readFile(new URL('../src/handlers/academic-courses.mjs', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');
const myCourses = await readFile(new URL('../my-courses.html', import.meta.url), 'utf8');
const staffRegisterSource = await readFile(new URL('../staff-register.html', import.meta.url), 'utf8');
const serviceWorker = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const workerEntry = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');
const aiUsageHandler = await readFile(new URL('../src/handlers/ai-usage.mjs', import.meta.url), 'utf8');
const aiIntelligenceHandler = await readFile(new URL('../src/handlers/ai-intelligence.mjs', import.meta.url), 'utf8');
const learningIntelligenceHandler = await readFile(new URL('../src/handlers/learning-intelligence.mjs', import.meta.url), 'utf8');
const d1ProviderKeys = await readFile(new URL('../src/lib/d1-provider-keys.mjs', import.meta.url), 'utf8');
const materialsHtml = await readFile(new URL('../materials.html', import.meta.url), 'utf8');
const learnClient = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const welcomePage = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const legalPage = await readFile(new URL('../legal.html', import.meta.url), 'utf8');
const connectRoute = await readFile(new URL('../connect.html', import.meta.url), 'utf8');
const aiChat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
const aiProvider = await readFile(new URL('../src/lib/ai-provider.mjs', import.meta.url), 'utf8');
const aiTutorPage = await readFile(new URL('../ai-tutor.html', import.meta.url), 'utf8');
const aiTutorScript = await readFile(new URL('../ai-tutor.js', import.meta.url), 'utf8');
const aiConversationMigration = await readFile(new URL('../supabase/migrations/20261216005818_prime_ai_conversation_management.sql', import.meta.url), 'utf8');
const lessonImage = await readFile(new URL('../api/lesson-image.js', import.meta.url), 'utf8');
const aiAttachmentHandler = await readFile(new URL('../src/handlers/ai-attachments.mjs', import.meta.url), 'utf8');
const aiChatHistoryHandler = await readFile(new URL('../src/handlers/ai-chat-history.mjs', import.meta.url), 'utf8');
const aiMessageFeedbackMigration = await readFile(new URL('../supabase/migrations/20261216010446_prime_ai_message_feedback.sql', import.meta.url), 'utf8');

const aiAccessScript = await readFile(new URL('../prime-ai-access.js', import.meta.url), 'utf8');
const aiAccessMigration = await readFile(new URL('../supabase/migrations/20261216110000_prime_ai_access_lock.sql', import.meta.url), 'utf8');
const premiumCentralMigration = await readFile(new URL('../supabase/migrations/20261223083949_prime_premium_central_entitlements.sql', import.meta.url), 'utf8');
const premiumPlanVisibilityMigration = await readFile(new URL('../supabase/migrations/20261223084238_prime_pro_status_active_plan_visibility.sql', import.meta.url), 'utf8');
const premiumLearnBasicMigration = await readFile(new URL('../supabase/migrations/20261223084349_prime_learn_basic_lesson_entitlement.sql', import.meta.url), 'utf8');
const premiumPlanCatalogMigration = await readFile(new URL('../supabase/migrations/20261223084944_prime_public_plan_entitlement_catalog.sql', import.meta.url), 'utf8');
const premiumPlanSalesMigration = await readFile(new URL('../supabase/migrations/20261223085145_prime_plan_sales_require_premium_live.sql', import.meta.url), 'utf8');
const basicLockdownMigration = await readFile(new URL('../supabase/migrations/20261216065722_prime_basic_only_launch_lockdown.sql', import.meta.url), 'utf8');
const basicSecurityMigration = await readFile(new URL('../supabase/migrations/20261216065834_prime_basic_only_security_followup.sql', import.meta.url), 'utf8');
const basicConcurrencyMigration = await readFile(new URL('../supabase/migrations/20261216070239_prime_basic_session_concurrency.sql', import.meta.url), 'utf8');
const basicExplanationMigration = await readFile(new URL('../supabase/migrations/20261216070608_prime_basic_explanation_gating.sql', import.meta.url), 'utf8');
const privateAdminControlsMigration = await readFile(new URL('../supabase/migrations/20261216070909_prime_private_admin_control_tables.sql', import.meta.url), 'utf8');
const studentContentMigration = await readFile(new URL('../supabase/migrations/20261216071308_prime_student_content_readonly.sql', import.meta.url), 'utf8');
const topicBindingMigration = await readFile(new URL('../supabase/migrations/20261216071342_fix_student_topic_material_binding.sql', import.meta.url), 'utf8');

const cbtPage = await readFile(new URL('../cbt.html', import.meta.url), 'utf8');

test('PRIME Tutor uses the new Supabase Auth project and D1 for application context and provider keys', () => {
  assert.match(assistant, /AUTH_URL/);
  assert.ok(assistant.includes("/auth/v1/user"));
  assert.match(assistant, /listD1ProviderKeys/);
  assert.match(assistant, /updateD1ProviderKey/);
  assert.match(assistant, /FROM student_profiles/);
  assert.match(assistant, /FROM test_results/);
  assert.match(assistant, /FROM learning_progress/);
  assert.match(assistant, /FROM question_bank/);
  assert.ok(!assistant.includes("/rest/v1/"));
  assert.doesNotMatch(assistant, /ibuqvaqlkpcqqreybiec|SUPABASE_SERVICE_KEY|SUPABASE_SERVICE_ROLE_KEY|retrieveCourseKnowledge/);
});

test('AI usage, provider keys and PDF explanation cache are D1-backed with Supabase Auth-only verification', () => {
  assert.match(workerEntry, /reserveAiUsage/);
  assert.match(workerEntry, /finishAiUsageReservationD1/);
  assert.match(workerEntry, /settleAiUsageResponse/);
  assert.match(aiUsageHandler, /SUPABASE_AUTH_URL/);
  assert.match(aiUsageHandler, /ai_usage_reservations/);
  assert.match(aiUsageHandler, /ai_usage_events/);
  assert.match(aiUsageHandler, /premium_unlimited_users/);
  assert.ok(aiUsageHandler.includes("Africa/Lagos"));
  assert.doesNotMatch(aiUsageHandler, /ibuqvaqlkpcqqreybiec|prime_reserve_ai_usage|prime_finish_ai_usage/);
  assert.ok(!aiUsageHandler.includes("/rest/v1/"));
  assert.doesNotMatch(explainHandler, /ibuqvaqlkpcqqreybiec|studentRpc|reserve_ai_explanation/);
  assert.ok(!explainHandler.includes("/rest/v1/"));
  assert.doesNotMatch(aiProvider, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.ok(!aiProvider.includes("/rest/v1/api_keys"));
  assert.match(explainHandler, /page_explanations/);
});

test('AI provider-key pools used by Worker AI features are read and updated through D1', () => {
  assert.match(d1ProviderKeys, /FROM api_keys/);
  assert.match(d1ProviderKeys, /UPDATE api_keys/);
  assert.match(studyTools, /listD1ProviderKeys/);
  assert.match(studyTools, /updateD1ProviderKey/);
  assert.match(aiIntelligenceHandler, /listD1ProviderKeys/);
  assert.match(aiIntelligenceHandler, /updateD1ProviderKey/);
  assert.match(learningIntelligenceHandler, /listD1ProviderKeys/);
  const studyKeyBlock = studyTools.slice(studyTools.indexOf("async function loadGeminiKeys"), studyTools.indexOf("async function callGemini"));
  const learningKeyBlock = learningIntelligenceHandler.slice(learningIntelligenceHandler.indexOf("async function learningProviderKeys"), learningIntelligenceHandler.indexOf("export async function learningText"));
  const intelligenceKeyBlock = aiIntelligenceHandler.slice(aiIntelligenceHandler.indexOf("async function activeGeminiKeys"), aiIntelligenceHandler.indexOf("async function embed"));
  const keyPoolCode = studyKeyBlock + learningKeyBlock + intelligenceKeyBlock;
  assert.doesNotMatch(keyPoolCode, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.ok(!keyPoolCode.includes("/rest/v1/api_keys"));
});

test('student-facing AI routes enforce the matching Premium feature entitlement', () => {
  assert.match(workerEntry, /AI_PROTECTED_PATHS/);
  assert.match(workerEntry, /reserveAiUsage/);
  assert.match(workerEntry, /settleAiUsageResponse/);
  assert.match(aiUsageHandler, /PREMIUM_FEATURE_RESTRICTED/);
  assert.match(workerEntry, /premiumFeatureForRequest/);
  assert.match(aiAccessScript, /premium_access_status/);
  assert.match(aiAccessScript, /ai_pdf_explanations/);
  assert.match(aiAccessScript, /learn_ai_tutor/);
  assert.match(premiumCentralMigration, /premium_unlimited_users/);
  assert.match(premiumCentralMigration, /pro_test_emails/);
  assert.match(premiumCentralMigration, /premium_preview_emails/);
  assert.match(premiumCentralMigration, /premium_plan_features/);
  assert.match(premiumCentralMigration, /prime_premium_feature_allowed/);
  assert.match(premiumCentralMigration, /prime_full_practice_access/);
  assert.match(premiumPlanVisibilityMigration, /public\.is_pro\(uid\)/);
  assert.ok(assistant.includes('.slice(-16)'));
  assert.ok(assistant.includes('body.document_context'));
});

test('Premium Management controls test-only access, global features and Basic Pro Elite entitlements', () => {
  assert.match(admin, /PREMIUM_LAUNCH_MODES = \['off', 'test', 'live'\]/);
  assert.match(admin, /premium_plan_features/);
  assert.match(admin, /plan_features/);
  assert.match(admin, /LIVE opens Premium to all students; payment routing remains independently configured/);
  assert.match(adminHtml, /Premium Access Control/);
  assert.match(adminHtml, /Coming Soon · OFF/);
  assert.match(adminHtml, /Test accounts ON/);
  assert.match(adminHtml, /Premium LIVE/);
  assert.match(adminHtml, /premiumPlanFeatureFlag/);
  assert.match(adminHtml, /ai_pdf_explanations/);
});


test('plan checkout requires both the Premium master switch and subscription sales to be LIVE', () => {
  assert.match(premiumPlanSalesMigration, /m='live' and premium_mode='live'/);
  assert.match(premiumPlanSalesMigration, /can_subscribe/);
  assert.match(premiumPlanSalesMigration, /or pro/);
});

test('Manage Your Plan receives the same plan matrix and global switches used by Premium Management', () => {
  assert.match(premiumPlanCatalogMigration, /create or replace function public\.premium_plan_catalog/);
  assert.match(premiumPlanCatalogMigration, /premium_plan_features/);
  assert.match(premiumPlanCatalogMigration, /premium_feature_flags/);
});

test('Basic full lessons use the effective Basic feature flag without requiring paid Premium access', () => {
  assert.match(premiumLearnBasicMigration, /feature_flags.*learn_full_lessons/);
  assert.doesNotMatch(premiumLearnBasicMigration, /has_premium_access/);
  assert.match(premiumCentralMigration, /learn_full_lessons/);
});

test('PRIME AI web search and deep research use grounded providers with a safe fallback', () => {
  assert.ok(assistant.includes('async function groqSearchStream'));
  assert.ok(assistant.includes('async function geminiSearchStream'));
  assert.ok(assistant.includes("tools: [{ type: 'browser_search' }]"));
  assert.ok(assistant.includes("tools: [{ googleSearch: {} }]"));
  assert.ok(assistant.includes("'openai/gpt-oss-120b'"));
  assert.ok(assistant.includes('await geminiSearchStream(env, providerMessages, maxTokens, deepResearch)'));
  assert.ok(assistant.includes('Never silently answer a requested web search with an ungrounded chat completion.'));
  assert.ok(assistant.includes("webSearchMode === 'deep'"));
});

test('PRIME AI conversations preserve existing messages and expose owner-scoped history controls', () => {
  assert.match(aiChat, /async function ensureConversation/);
  assert.match(aiChat, /conversation_id: activeConversationId/);
  assert.match(aiChat, /async function loadConversation/);
  assert.match(aiChat, /async function restoreConversation/);
  const freshChat = aiChat.match(/async function newChat\(\) \{[\s\S]*?\n  \}/)?.[0] || '';
  assert.doesNotMatch(freshChat, /\.delete\(/);
  assert.match(aiTutorScript, /tutorConversationSearch/);
  assert.match(aiTutorScript, /Previous 30 days/);
  assert.match(aiTutorScript, /renameConversation/);
  assert.match(aiTutorScript, /archiveConversation/);
  assert.match(aiConversationMigration, /enable row level security/i);
  assert.match(aiConversationMigration, /auth\.uid\(\)/);
});

test('PRIME AI conversation restore loads the newest D1 messages and restores recent R2 attachments', () => {
  const loader = aiChat.match(/async function loadConversation\(id\) \{[\s\S]*?\n  \}\n  async function renameConversation/)?.[0] || '';
  assert.match(loader, /historyRequest\('load', \{ id: id \}\)/);
  assert.match(aiChatHistoryHandler, /ORDER BY created_at DESC,id DESC LIMIT 100/);
  assert.match(aiChatHistoryHandler, /ai_message_attachments/);
  assert.match(loader, /var restoreWindow = entries\.slice\(-20\)/);
  assert.match(loader, /for \(var attachmentIndex = 0; attachmentIndex < entry\.attachments\.length; attachmentIndex\+\+\)/);
  assert.match(loader, /entry\.image = dataUrl/);
  assert.match(loader, /entry\.document = dataUrl/);
  assert.match(loader, /entry\.generatedImage = dataUrl/);
});

test('PRIME AI composer exposes voice, camera, image creation and web research controls', () => {
  assert.match(aiTutorPage, /id="voiceInput"/);
  assert.match(aiTutorPage, /id="voiceModeBtn"/);
  assert.match(aiTutorPage, /id="cameraUploadInput"/);
  assert.match(aiTutorPage, /id="createImageBtn"/);
  assert.match(aiTutorPage, /id="deepResearchBtn"/);
  assert.match(aiChat, /function startVoiceMode/);
  assert.match(aiChat, /async function speakVoiceAnswer/);
  assert.match(aiChat, /action: 'speech'/);
  assert.match(aiChat, /speakBrowserVoiceFallback/);
  assert.match(aiChat, /Groq voice is unavailable\. Switching to your device voice/);
  assert.match(aiProvider, /canopylabs\/orpheus-v1-english/);
  assert.match(assistant, /body\.action === 'speech'/);
  assert.match(aiChat, /double-tap or long-press/i);
  assert.match(aiChat, /Edit your message/);
  assert.match(aiTutorScript, /tutorDrawerNewChat/);
  assert.match(aiTutorScript, /tutorSearchToggle/);
  assert.doesNotMatch(aiTutorScript, /Workspace|learning workspace/);
  assert.match(aiTutorPage, /--bg:#070D1C/);
  assert.match(aiTutorPage, /--prime-ai-panel:#10192B/);
});

test('PRIME AI Tutor keeps study tools in the separate Learning Studio and formats voice dictation', () => {
  assert.doesNotMatch(aiTutorPage, /id="openStudyTools"|Study tools · Summaries|Study and learn · AI tools/);
  assert.doesNotMatch(aiChat, /openTools\(|Summaries and flashcards/);
  assert.match(aiChat, /function formatVoiceDictation/);
  assert.match(aiChat, /formattedTranscript/);
  assert.match(aiTutorPage, /white-space:pre-wrap;overflow-wrap:anywhere/);
});

test('PRIME AI image creation is authenticated and calls the configured image generation API', () => {
  assert.match(lessonImage, /auth\/v1\/user/);
  assert.match(lessonImage, /api\.openai\.com\/v1\/images\/generations/);
  assert.match(lessonImage, /OPENAI_API_KEY/);
});

test('PRIME AI chat attachments are private, owner-scoped, stored in R2 and indexed in D1', () => {
  assert.match(aiAttachmentHandler, /auth\/v1\/user/);
  assert.match(aiAttachmentHandler, /INSERT INTO ai_message_attachments/);
  assert.match(aiAttachmentHandler, /PDF_BUCKET\.put/);
  assert.match(aiAttachmentHandler, /PDF_BUCKET\.get/);
  assert.match(workerEntry, /handleAIAttachments/);
  assert.match(aiChat, /persistChatAttachment/);
  assert.match(aiChat, /blobToDataUrl/);
  assert.match(aiChatHistoryHandler, /ai_message_attachments/);
  assert.doesNotMatch(aiChat, /\.from\(['"]ai_message_attachments['"]\)/);
});

test('PRIME AI response feedback is persisted with row-level ownership policies', () => {
  assert.doesNotMatch(aiChat, /ai_message_feedback/); // Keep individual assistant replies free of attached action buttons.
  assert.match(aiMessageFeedbackMigration, /enable row level security/i);
  assert.match(aiMessageFeedbackMigration, /auth\.uid\(\)/);
  assert.match(aiMessageFeedbackMigration, /unique \(message_id, user_id\)/);
});

test('homepage reveals all dashboard sections together after first-screen initialization settles', () => {
  const settled = home.indexOf('await Promise.allSettled(firstPaintTasks)');
  const reveal = home.indexOf("document.documentElement.classList.remove('session-checking')", settled);
  const ready = home.indexOf("$('appRoot').classList.add('ready')", reveal);
  assert.ok(settled >= 0 && reveal > settled && ready > reveal,
    'the complete home page must remain hidden until all first-screen sections have initialized');
  assert.match(home, /href="my-courses\.html"/);
});

test('staff portal access is kept only in the profile dropdown', () => {
  assert.match(home, /id="staffPortalLink"/);
  assert.doesNotMatch(home, /id="staffPortalSidebarLink"/);
  assert.doesNotMatch(home, /Staff Portal \/ Apply[\s\S]{0,120}site-menu/);
});

test('all homepage reviews and support complaints continue through WhatsApp, not email or review inserts', () => {
  assert.match(home, /wa\.me\/2349059538257/);
  assert.match(home, /Request type: ' \+ categoryLabel/);
  assert.doesNotMatch(home, /from\('reviews'\)\.insert/);
  assert.doesNotMatch(home, /\/api\/email\?action=ping/);
  assert.doesNotMatch(home, /Email: ' \+ email/);
});

test('legacy PRIME Connect route opens the new Community Connect workspace', () => {
  assert.match(connectRoute, /community\.html\?tab=connect/);
  assert.doesNotMatch(home, /connect\.html|>Connect</);
});

test('authentication and staff profile inline scripts parse without duplicate declarations', async () => {
  const staffRegister = await readFile(new URL('../staff-register.html', import.meta.url), 'utf8');
  const pages = [auth, staffRegister, adminHtml];
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const scripts = [...pages[pageIndex].matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (let scriptIndex = 0; scriptIndex < scripts.length; scriptIndex++) {
      const match = scripts[scriptIndex];
      if (/\bsrc\s*=/.test(match[1])) continue;
      new vm.Script(match[2], { filename: 'inline-page-' + pageIndex + '-script-' + scriptIndex + '.js' });
    }
  }
});

test('signup asks for role before university details and branches staff applicants to profile setup', () => {
  const roleStep = auth.indexOf('id="requestedRole"');
  const universityStep = auth.indexOf('<div class="reg-step" data-step="inst"');
  assert.ok(roleStep >= 0 && roleStep < universityStep);
  assert.match(auth, /id="roleContinue"/);
  assert.match(auth, /requestedStaffRole[\s\S]*?staff-register\.html/);
  assert.match(auth, /staffState\.application_status === 'pending'[\s\S]*?staff-pending\.html/);
});

test('lecturer profile setup adds course assignments through the D1 staff API', async () => {
  const staffRegister = await readFile(new URL('../staff-register.html', import.meta.url), 'utf8');
  assert.match(staffRegister, /id="lecturerCourses"/);
  assert.match(staffRegister, /api\('\?action=catalogue'\)/);
  assert.match(staffRegister, /course_ids:ids/);
  assert.doesNotMatch(staffRegister, /db\.from\('department_courses'\)|submit_staff_role_application/);
});

test('HOC and AHOC applications reuse an existing student login instead of creating duplicate accounts', () => {
  assert.match(auth, /role === 'hoc' \|\| role === 'ahoc'[\s\S]*?setMode\('login'\)/);
  assert.match(auth, /Use your existing PRIME CBT student account to apply/);
  assert.equal((auth.match(/const requestedRoleInput =/g) || []).length, 1);
});

test('lecturer signup collects a phone number without changing student registration', () => {
  assert.match(auth, /id="staffPhoneField" hidden/);
  assert.match(auth, /staffPhoneInput\.required = isLecturer/);
  assert.match(auth, /if \(requestedRole === 'lecturer'\) meta\.phone = staffPhone/);
  assert.match(staffRegisterSource, /profile\.phone_number/);
  assert.match(staffRegisterSource, /phone_number:\$\('phone'\)\.value/);
});

test('staff approval writes role and course assignments atomically in D1 and generates lecturer Staff IDs', () => {
  assert.match(admin, /staff_application_review/);
  assert.match(admin, /prime_staff_id_sequence/);
  assert.match(admin, /PRIME-STF-/);
  assert.match(admin, /db\.batch\(statements\)/);
  assert.match(admin, /staff_course_assignments/);
  assert.doesNotMatch(admin, /rpc\/approve_staff_role_application/);
  assert.match(adminHtml, /reviewed\.staff_id/);
});

test('admin staff review can confirm lecturer college, department and course assignments', () => {
  assert.match(adminHtml, /data-staff-college/);
  assert.match(adminHtml, /data-staff-department/);
  assert.match(adminHtml, /data-assigned-course/);
  assert.match(admin, /department_courses\?select=id/);
  assert.match(admin, /staff_course_assignments/);
  assert.match(admin, /assigned_course_ids/);
});

test('staff decisions are transactional and recorded in the D1 admin audit trail', async () => {
  const migration = await readFile(new URL('../migrations/0037_staff_id_sequence.sql', import.meta.url), 'utf8');
  assert.match(migration, /prime_staff_id_sequence/);
  assert.match(admin, /INSERT INTO audit_logs/);
  assert.match(admin, /staff_role_approved/);
  assert.match(admin, /staff_role_rejected/);
  assert.match(admin, /db\.batch/);
  assert.doesNotMatch(admin, /rpc\/reject_staff_role_application/);
});

test('staff application notification requires the applicant token and configured recipient', async () => {
  const email = await readFile(new URL('../src/handlers/email.mjs', import.meta.url), 'utf8');
  assert.match(email, /action === "staff-application"/);
  assert.match(email, /auth\/v1\/user/);
  assert.match(email, /STAFF_APPLICATION_NOTIFY_EMAIL/);
  assert.match(email, /notification_sent_at/);
});

test('staff application email failures are logged and retried by the minute scheduler', async () => {
  const email = await readFile(new URL('../src/handlers/email.mjs', import.meta.url), 'utf8');
  const worker = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');
  assert.match(email, /staff-application-retry/);
  assert.ok(email.includes('ATTEMPT '));
  assert.match(email, /attempts >= 8/);
  assert.match(worker, /handleEmail\(new Request\("https:\/\/internal\/api\/email\?action=staff-application-retry"/);
});


test('My Courses uses the authenticated D1 course-selection API instead of retired direct database tables', () => {
  assert.match(myCourses, /prime-auth\.js/);
  assert.match(myCourses, /PrimeAuth\.waitForInitialSession/);
  assert.match(myCourses, /\/api\/student-course-selections/);
  assert.match(myCourses, /method:'PUT'/);
  assert.doesNotMatch(myCourses, /\.from\(/);
  assert.doesNotMatch(myCourses, /student_department_courses|department_courses/);
});

test('assistant limits oversized requests before expensive work', () => {
  assert.match(assistant, /contentLength > 20000000/);
  assert.match(assistant, /\}, 413\)/);
});

test('assistant extracts PDF text in the browser before sending document context to Groq', () => {
  assert.ok(aiChat.includes('pdfjsLib.getDocument'));
  assert.ok(aiChat.includes('EXTRACTED DOCUMENT CONTENT'));
  assert.ok(assistant.includes('body.document_context'));
  assert.ok(assistant.includes('Please reattach this PDF so PRIME CBT can extract its text for Groq'));
});

test('assistant routes image uploads through Groq vision', () => {
  assert.ok(assistant.includes("env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b'"));
  assert.ok(assistant.includes('const finalMessages = image'));
  assert.ok(assistant.includes("type: 'image_url'"));
});

test('assistant sends only the fields needed for recent test-result context', () => {
  const block = assistant.match(/async function resultsBlock[\s\S]*?\n}\n/);
  assert.ok(block, 'resultsBlock should exist');
  assert.match(block[0], /SELECT score,total_questions,course_title,course_code,created_at FROM test_results/);
  assert.doesNotMatch(block[0], /select=\*/);
});


test('PRIME COMMAND routes common admin requests instead of falling through to Gemini', () => {
  const start = admin.indexOf('async prime_command(req, res, b) {');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start, 'prime_command handler should exist');
  assert.match(block, /if \(\/\\b\(question bank/);
  assert.doesNotMatch(block, /\\\\b/);
  const questionBankIntent = /\b(question bank|recent questions|review questions|show questions|list questions)\b/i;
  assert.equal(questionBankIntent.test('Show me the latest questions in the question bank.'), true);
  assert.equal(questionBankIntent.test('Show latest questions'), false);
});

test('question generator topic loading survives optional lesson and count failures', () => {
  const start = admin.indexOf('async generation_sources(req, res, b) {');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start, 'generation_sources handler should exist');
  assert.match(block, /split\('\+'\)\.indexOf\('lessons'\)/);
  assert.match(block, /catch \(lessonError\)/);
  assert.match(block, /safeCount\('questions'/);
  const topicHelper = admin.match(/async function getPracticeCourseTopics\(course\) \{[\s\S]*?\n\}/);
  assert.ok(topicHelper, 'Practice topic helper should exist');
  assert.doesNotMatch(topicHelper[0], /loadMaterialText|extractAndSaveMaterialTopics/, 'PDF extraction must not block topic-list requests');
  const uncachedTopicHelper = admin.match(/async function getPracticeCourseTopicsUncached\(course\) \{[\s\S]*?\n\}/);
  assert.ok(uncachedTopicHelper, 'Uncached Practice topic loader should exist');
  assert.match(uncachedTopicHelper[0], /\/rest\/v1\/rpc\/get_course_topics/, 'Already-indexed PDF topics should remain available');
  assert.match(uncachedTopicHelper[0], /could not load indexed PDF topics/, 'PDF topic lookup failures must remain optional');
});

test('Material and bulk topic workflows use exact course IDs and mirror topics to Admin Content Studio', () => {
  assert.match(adminHtml, /Use the real database ID as the option value/);
  assert.match(adminHtml, /data\.course = selectedCourseRow\.code \|\| selectedCourseRow\.title/);
  assert.match(adminHtml, /data\.course_id = data\.course/);
  assert.match(adminHtml, /course_id: selected, text: source/);
  assert.match(adminHtml, /openBulkTopicImporter/);
  const start = admin.indexOf('async bulk_topic_import_selected(req,res,b){');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start, 'bulk_topic_import_selected handler should exist');
  assert.match(block, /courses WHERE id = \\?/);
  assert.match(block, /FROM department_courses WHERE course_id = \\?/);
  assert.match(block, /learning_topics/);
  assert.match(block, /course_syllabus_topics/);
});

test('bulk topic preview parses PDF text into course-code groups', () => {
  const start = admin.indexOf('async bulk_topic_preview(req,res,b){');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start, 'bulk_topic_preview handler should exist');
  assert.match(block, /codeMatchers/);
  assert.match(block, /courseKey/);
  assert.match(block, /source\.split\(/);
  assert.match(block, /Course code and course title may share a PDF line/);
});

test('admin Supabase requests have a bounded timeout', () => {
  assert.match(admin, /const abortTimer = setTimeout\(function \(\) \{ controller\.abort\(\); \}, 19000\)/);
  assert.match(admin, /signal: controller\.signal/);
  assert.match(admin, /withStageTimeout\(fetch\(supabaseUrl\(\) \+ path,[\s\S]*?20000, 'Supabase request/);
  assert.match(admin, /clearTimeout\(abortTimer\)/);
});

test('PRIME COMMAND approval decisions are pending-only and action-allowlisted', () => {
  const block = admin.match(/async pc_decide_approval\([\s\S]*?\n  },\n\n  \/\/ Common commands/);
  assert.ok(block, 'approval decision handler should exist');
  assert.match(block[0], /status=eq\.pending/);
  assert.match(block[0], /approval\.action_type === 'queue_generation'/);
  assert.match(block[0], /approval\.action_type === 'create_question'/);
  assert.match(block[0], /approval\.action_type === 'update_question'/);
  assert.match(block[0], /Approved action is not on the allowlist/);
});

test('maintenance settings are exposed only through the PIN-authenticated admin API', () => {
  const getBlock = admin.match(/async maintenance_get\([\s\S]*?\n  },/);
  const setBlock = admin.match(/async maintenance_set\([\s\S]*?\n  },/);
  assert.ok(getBlock, 'maintenance_get action should exist');
  assert.ok(setBlock, 'maintenance_set action should exist');
  assert.match(getBlock[0], /await requireAuth\(req\)/);
  assert.match(setBlock[0], /await requireAuth\(req\)/);
  assert.match(setBlock[0], /Array\.isArray\(b\.p_emails\)/);
  assert.match(setBlock[0], /allowed email addresses are invalid/);
});

test('admin maintenance UI no longer calls public maintenance RPCs directly', async () => {
  const html = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(html, /api\('maintenance_get'\)/);
  assert.match(html, /api\('maintenance_set'/);
  assert.doesNotMatch(html, /site_settings_set|site_settings_get|MM_APIKEY/);
});

test('assistant database and Groq calls have bounded durations', () => {
  assert.ok(assistant.includes('AbortSignal.timeout(8000)'));
  assert.ok(assistant.includes('const timeoutMs = learningMode || webSearchMode ? 90000 : 35000'));
  assert.ok(aiProvider.includes('AbortSignal.timeout(options.timeoutMs || 45000)'));
});

test('maintenance RPC migration revokes public and authenticated access', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261126194500_revoke_public_maintenance_settings_access.sql', import.meta.url), 'utf8');
  assert.match(migration, /revoke execute on function public\.site_settings_get\(\) from public, anon, authenticated/i);
  assert.match(migration, /revoke execute on function public\.site_settings_set\(boolean, text, text\[\]\) from public, anon, authenticated/i);
});

test('database performance migration preserves scoped RLS and adds missing FK indexes', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261126195500_backend_rls_and_fk_performance.sql', import.meta.url), 'utf8');
  assert.match(migration, /create index if not exists question_jobs_course_id_idx/i);
  assert.match(migration, /create index if not exists prime_command_audit_approval_id_idx/i);
  assert.match(migration, /create index if not exists payment_refunds_payment_id_idx/i);
  assert.match(migration, /using \(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(migration, /using \(user_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(migration, /drop policy if exists "Public can read schools"/i);
});

test('database migration pins function search paths and removes duplicate indexes', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261126195500_backend_rls_and_fk_performance.sql', import.meta.url), 'utf8');
  assert.match(migration, /alter function public\._norm_school\(text\) set search_path = pg_catalog/i);
  assert.match(migration, /alter function public\.qt_text\(public\.questions\) set search_path = pg_catalog, public/i);
  assert.match(migration, /alter function tex_tmp\.pw\(text\) set search_path = pg_catalog, tex_tmp/i);
  assert.match(migration, /drop index if exists public\.departments_school_id_idx/i);
  assert.match(migration, /drop index if exists public\.idx_faculties_school_id/i);
});


test('course question-generation jobs resume through the durable worker', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async run_jobs(req)');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(block.includes('processJobs('));
  assert.ok(!block.includes('actions.cancel_jobs'));
  const queueStart = admin.indexOf('async queue_generation(req, res, b)');
  const queueEnd = admin.indexOf('\n  },', queueStart);
  const queue = admin.slice(queueStart, queueEnd);
  assert.match(queue, /question_jobs/);
  assert.match(queue, /background\(processJobs/);
  assert.doesNotMatch(queue, /generation is paused/);
});

test('PDF explanations use a shared refundable daily allowance while Premium bypasses it', async () => {
  const study = await readFile(new URL('../src/handlers/study-tools.mjs', import.meta.url), 'utf8');
  const explain = await readFile(new URL('../src/handlers/explain.mjs', import.meta.url), 'utf8');
  assert.ok(!study.includes('ai_use_quota'));
  assert.doesNotMatch(study, /AI_DAILY_LIMIT/);
  assert.match(explain, /page_explanations/);
  assert.match(explain, /D1 Gemini key lookup failed/);
  assert.doesNotMatch(explain, /prime_premium_feature_allowed|reserve_ai_explanation|finish_ai_explanation|studentRpc/);
  assert.ok(workerEntry.includes("crypto.randomUUID()"));
  assert.match(study, /maxOutputTokens: 3000/);
  assert.match(explain, /const MAX_ATTEMPTS = 2/);
});

test('Practice course identity comes from D1 and published topics and question counts come from authenticated Turso', async () => {
  assert.match(admin, /async function extractAndSaveMaterialTopics\(/);
  assert.match(admin, /await extractAndSaveMaterialTopics\(mat, course, text\)/);
  assert.match(admin, /Uploaded course PDF content:/);
  assert.match(adminHtml, /uploaded PDFs/);
  assert.ok(practiceHtml.includes('/api/academic-courses'));
  assert.ok(!practiceHtml.includes('sb.from('));
  assert.ok(!practiceHtml.includes('sb.rpc('));
  assert.ok(workerEntry.includes('handleAcademicCourses'));
  assert.ok(workerEntry.includes('/api/academic-courses'));
  assert.ok(workerEntry.includes('handlePracticeQuestions'));
  assert.ok(workerEntry.includes('/api/practice-questions'));
  assert.ok(academicCoursesHandler.includes('@libsql/client/web'));
  assert.ok(academicCoursesHandler.includes('FROM courses c LEFT JOIN institutions i'));
  assert.ok(academicCoursesHandler.includes("FROM course_topics t LEFT JOIN eligible_questions eq"));
  assert.ok(academicCoursesHandler.includes("JOIN question_set_items qi ON qi.question_id=q.id"));
  assert.ok(academicCoursesHandler.includes("qs.status='published'"));
  assert.ok(academicCoursesHandler.includes('env.DB.prepare'));
  assert.ok(!practiceHtml.includes('sb.from('));
});

test('admin question generation resumes persisted course jobs after a page reload', async () => {
  assert.match(admin, /topic_ids: Array\.isArray\(job\.topic_ids\) \? job\.topic_ids : \[\]/);
  assert.match(admin, /total_target: \(Number\(job\.total_before\) \|\| 0\) \+ Number\(job\.target\)/);
  assert.match(admin, /async job_status\(req\)/);
  assert.match(adminHtml, /async function resumeQuestionGenerationJobs\(\)/);
  assert.match(adminHtml, /resumeQuestionGenerationJobs\(\);/);
  assert.match(adminHtml, /localStorage\.setItem\('prime-gq-last-completed'/);
});

test('PDF question-generation queue creates a per-material 100-question job', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async queue_pdf_generation(req');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(block, /const target = 100/);
  assert.match(block, /job_kind: 'pdf'/);
  assert.doesNotMatch(block, /actions\.cancel_jobs/);
  assert.match(admin, /const picked = await courseForMaterial\(mat\)/);
  assert.match(admin, /Selected course does not match this material/);
  assert.match(admin, /const materialCourse = await courseForMaterial\(mat\)/);
  assert.match(admin, /generateForMaterial\(mat, generationCourse\.id, \{ target: job\.target, jobId: job\.id, batchNo: job\.batch_no \}\)/);
});

test('legacy PDF question generation recognises past-question materials by title', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /function isPastQuestionMaterial\(mat\)/);
  assert.match(admin, /return detectMaterialCategory\(mat\) === 'Past questions'/);
  assert.match(admin, /if \(isPastQuestionMaterial\(mat\)\)/);
});

test('R2 verifies the complete upload before writing bytes to the bucket', async () => {
  const r2 = await readFile(new URL('../src/handlers/r2-materials.mjs', import.meta.url), 'utf8');
  assert.match(r2, /const bytes = await request\.arrayBuffer\(\)/);
  assert.match(r2, /crypto\.createHash\("sha256"\)\.update\(Buffer\.from\(bytes\)\)/);
  assert.ok(r2.indexOf('if (actualHash !== expectedHash)') < r2.indexOf('await env.PDF_BUCKET.put(key, bytes'));
  assert.doesNotMatch(r2, /const verifiedStream = new ReadableStream/);
});

test('PDF uploads and reads use the private Cloudflare R2 binding', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const r2 = await readFile(new URL('../src/handlers/r2-materials.mjs', import.meta.url), 'utf8');
  const index = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');
  assert.match(admin, /setting\('PDF_BUCKET'/);
  assert.match(r2, /env\.PDF_BUCKET\.put/);
  assert.match(r2, /bucket\.get/);
  assert.match(index, /handleR2Upload/);
  assert.match(index, /handleR2Pdf/);
});

test('course question generation uses bounded 50-question batches and structured output', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(adminHtml, /var GQ_BATCH = 50/);
  assert.match(admin, /askGemini\(prompt, \{/);
  assert.match(admin, /generationConfig: \{ temperature: 0\.3, maxOutputTokens: 9000, responseMimeType: 'application\/json', responseSchema: QUESTIONS_SCHEMA \}/);
  assert.match(admin, /let want = Math\.min\(Math\.max\(parseInt\(b\.count, 10\) \|\| 10, 1\), 50\)/);
  assert.match(admin, /combineAbortSignals\(options && options\.signal, Math\.min\(timeoutMs \|\| 25000/);
  assert.match(admin, /for \(const candidate of candidates\.slice\(0, 2\)\)/);
  const writerStart = admin.indexOf('async function askQuestionBankWriter(prompt, customBody, options)');
  const writerEnd = admin.indexOf('\n}', writerStart);
  const writerBlock = admin.slice(writerStart, writerEnd);
  assert.ok(writerBlock.indexOf("['gemini', askGemini]") < writerBlock.indexOf("['groq', askGroq]"));
  assert.match(admin, /Gemini is the primary question writer because the configured Gemini pool is larger/);
  assert.match(admin, /response\.status === 429/);
  assert.match(admin, /retry-after/);
  const start = admin.indexOf('async generate_course_questions(req, res, b)');
  const end = admin.indexOf('\n  },', start);
  const generator = admin.slice(start, end);
  assert.match(generator, /materials\?course=eq\./);
  assert.match(generator, /Uploaded course PDF content:/);
});


test('admin manages the canonical institution directory through D1', async () => {
  const adminPage = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(adminPage, /table: 'institutions'/);
  assert.match(adminPage, /table: 'faculties'/);
  assert.match(adminPage, /table: 'departments'/);
  assert.match(adminPage, /fetchAllRows\('programmes'/);
  assert.match(adminPage, /table: 'academic_levels'/);
  assert.match(admin, /institutions: \{ cols: \['id','name','slug','status','institution_type','ownership','state'\]/);
  assert.match(admin, /faculties: \{ cols: \['id','institution_id','name','slug'\]/);
  assert.match(admin, /departments: \{ cols: \['id','institution_id','faculty_id','name','slug'\]/);
  assert.match(adminD1, /academic_levels: \['id','institution_id','name','sort_order'/);
});

test('registration selectors use the public read-only D1 academic directory', async () => {
  const directory = await readFile(new URL('../src/handlers/academic-directory.mjs', import.meta.url), 'utf8');
  assert.match(workerEntry, /incomingUrl\.pathname === "\/api\/academic-directory"/);
  for (const page of [auth, login, signup]) {
    assert.match(page, /async function loadD1Directory\(list, params\)/);
    assert.match(page, /loadD1Directory\('institutions'/);
    assert.match(page, /loadD1Directory\('faculties'/);
    assert.match(page, /loadD1Directory\('departments'/);
    assert.match(page, /fetch\('\/api\/academic-directory\?' \+ query\.toString\(\)/);
    assert.doesNotMatch(page, /supabaseClient\.from\('(institutions|colleges|departments)'\)/);
  }
  assert.match(directory, /FROM institutions WHERE status='active'/);
  assert.match(directory, /institution_type,ownership,state/);
  assert.match(directory, /public, max-age=60/);
  assert.doesNotMatch(directory, /authenticate\(request, env\)/);
  assert.match(auth, /College of Biosciences', \['Biochemistry', 'Biotechnology', 'Microbiology', 'Public Health'/);
});

test('authentication institution search remains typeable when the mobile keyboard opens', () => {
  for (const [pageName, page] of [['auth', auth], ['login', login], ['signup', signup]]) {
    assert.match(page, /if \(searchable\) search\.focus\(\{ preventScroll: true \}\)/, pageName + ' must focus the institution search on touch devices');
    assert.match(page, /visualViewport\.addEventListener\('resize', \(\) => \{\s*openDropdowns\.forEach\(dropdown => dropdown\.resize\(\)\)/, pageName + ' must resize, not close, its dropdown when the keyboard opens');
    assert.doesNotMatch(page, /visualViewport\.addEventListener\('resize', \(\) => openDropdowns\.forEach\(d => d\.close\(\)\)/, pageName + ' must not close the dropdown on keyboard resize');
    assert.doesNotMatch(page, /window\.addEventListener\('focus', \(\) => loadAcademics\(\)\)/, pageName + ' must not refetch academic records on every focus');
    assert.match(page, /function scheduleAcademicsRefresh\(\)/, pageName + ' must debounce admin list updates');
  }
  assert.match(authStyles, /\.dd-search input[\s\S]*?user-select:\s*text/);
  assert.match(authStyles, /overscroll-behavior:\s*contain/);
});

test('academic selectors keep bundled options immediately and refresh canonical D1 records in the background', () => {
  assert.match(auth, /academics\.js\?v=20261229/);
  assert.match(auth, /let academicsRefreshPromise = null/);
  assert.match(auth, /function scheduleAcademicsRefresh\(\)/);
  assert.match(auth, /loadD1Directory\('faculties'/);
  assert.match(auth, /loadD1Directory\('departments'/);
  assert.match(auth, /No departments available for this/);
  assert.doesNotMatch(auth, /supabaseClient\.from\('(institutions|colleges|departments)'\)/);
});

test('admin exposes canonical institution and faculty directory management', () => {
  assert.match(adminHtml, /id: 'universities'/);
  assert.match(adminHtml, /table: 'institutions'/);
  assert.match(adminHtml, /table: 'faculties'/);
  assert.match(adminHtml, /table: 'departments'/);
  assert.match(adminHtml, /table: 'academic_levels'/);
});

test('admin dashboard refresh never starts automatic PDF question generation', () => {
  const start = admin.indexOf('async stats(req)');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start, 'stats handler should exist');
  assert.ok(!block.includes('background(sweep())'));
  assert.ok(!block.includes('autoGenerate('));
});

test('assistant routes academic tasks across Gemini, Groq and OpenRouter while keeping research grounded', () => {
  assert.ok(assistant.includes('OpenAI is the first-choice model'));
  assert.ok(assistant.includes("['openai', 'gemini', 'groq', 'openrouter']"));
  assert.ok(assistant.includes("['openai', 'groq', 'gemini', 'openrouter']"));
  assert.ok(assistant.includes("providerChatStream('gemini'"));
  assert.ok(assistant.includes('loadProviderKeys(provider)'));
  assert.ok(assistant.includes('AI_PROVIDERS_UNAVAILABLE'));
  assert.ok(assistant.includes('groqChatDetailed(env, AUTH_URL, providerMessages'));
  assert.ok(assistant.includes('async function groqSearchStream'));
  assert.ok(assistant.includes('async function geminiSearchStream'));
  assert.ok(assistant.includes('Never silently answer a requested web search with an ungrounded chat completion.'));
});


test('home dashboard paints cached identity and avatar before network refresh', () => {
  assert.match(home, /if \(sn\.avatar\)[\s\S]*?topAvatarPhoto/);
  assert.match(home, /putSnap\(\{ name: firstName, avatar: photo \|\| '' \}\)/);
});

test('home dashboard boot watchdog exits the invisible startup state and offers recovery actions', () => {
  assert.match(home, /window\.setTimeout\(function \(\) \{/);
  assert.match(home, /}, 15000\)/);
  assert.match(home, /document\.documentElement\.classList\.remove\('session-checking'\)/);
  assert.match(home, /root\.classList\.add\('ready'\)/);
  assert.match(home, /PRIME CBT is having trouble starting/);
  assert.match(home, /id="primeBootRetry"/);
  assert.match(home, /window\.location\.reload\(\)/);
  assert.match(home, /href="\/login\.html\?mode=login"/);
  assert.match(home, /Boot watchdog displayed recovery UI/);
});


test('home startup tolerates removed optional More and AI card controls', () => {
  assert.match(home, /const moreButton = \$\('moreBtn'\);\s*if \(moreButton && moreSheet\)/);
  assert.match(home, /const aiCard = \$\('aiCard'\);\s*if \(aiCard\)/);
  assert.doesNotMatch(home, /\$\('moreBtn'\)\.addEventListener/);
  assert.doesNotMatch(home, /\$\('aiCard'\)\.href/);
});

test('service worker invalidates old caches and takes control after dashboard recovery deploy', () => {
  assert.match(serviceWorker, /const VERSION = ["']v[0-9]+-[a-z0-9-]+["']/);
  assert.doesNotMatch(serviceWorker, /v95-wem-topic-counts-catalogue-merge-20261216/);
  assert.match(serviceWorker, /caches\.keys\(\)/);
  assert.match(serviceWorker, /caches\.delete\(key\)/);
  assert.match(serviceWorker, /self\.skipWaiting\(\)/);
  assert.match(serviceWorker, /self\.clients\.claim\(\)/);
});

test('worker serves versioned PRIME theme assets after brand rollout', () => {
  assert.ok(workerEntry.includes('/prime-unified-theme.css?v=12'));
  assert.ok(!workerEntry.includes('prime-theme.css'));
  assert.ok(!workerEntry.includes('theme-rollout.css'));
  assert.ok(!workerEntry.includes('theme-rollout.js'));
  assert.ok(!workerEntry.includes('/api/theme-rollout'));
});

test('student lessons have no hidden Premium upsell or client-side entitlement gate', () => {
  assert.doesNotMatch(materialsHtml, /learnPremiumLock|PRIME PREMIUM|Explore PRIME Premium/);
  assert.doesNotMatch(learnClient, /premium_access_status|learnPremiumLock|generateLessonPreview/);
  assert.match(learnClient, /Full AI-generated lessons are available to every signed-in student/);
});

test('welcome page always exposes a working Get Started path to sign-up and sign-in', () => {
  assert.doesNotMatch(welcomePage, /id="pcbtGetStarted"|class="pcbt-start"/);
  assert.match(welcomePage, /id="pcbtAccount"[^>]*hidden/);
  assert.match(welcomePage, /href="\/signup\.html" class="pcbt-account-signup"/);
  assert.match(welcomePage, /href="\/login\.html\?mode=login" class="pcbt-account-signin"/);
  assert.match(welcomePage, /finalSlideVisible\?'Get Started/);
  assert.match(welcomePage, /if\(active===slides\.length-1\)\{showAccount\(\);return;\}/);
  assert.doesNotMatch(welcomePage, /pcbtAccountBack|pcbt-account-back|Back to welcome/i);
  assert.match(welcomePage, /class="pcbt-account-visual"/);
  assert.match(welcomePage, /root\.classList\.add\('is-account-stage'\)/);
  assert.match(welcomePage, /window\.setTimeout\(reveal,4200\)/);
  assert.match(welcomePage, /try \{ animateLogo\(\); \} catch\(error\)/);
  assert.doesNotMatch(welcomePage, /window\.setTimeout\(reveal,7200\)/);
});

test('PRIME CBT support and privacy contact use WhatsApp instead of email', () => {
  assert.match(welcomePage, /wa\.me\/2349059538257/);
  assert.match(legalPage, /wa\.me\/2349059538257/);
  assert.doesNotMatch(welcomePage + legalPage, /mailto:support@prime-cbt\.com/);
  assert.doesNotMatch(legalPage, /email us and we will review it promptly/i);
});

test('Gemini environment fallbacks cannot bypass persisted database cooldowns', () => {
  assert.match(assistant, /databaseKeyValues\.has\(env\.GEMINI_API_KEY\)/);
  assert.match(studyTools, /databaseKeyValues\.has\(fallback\)/);
  assert.match(explainHandler, /databaseKeyValues\.has\(cfg\.geminiFallback\)/);
});

test('text-based study tools try OpenAI and Cloudflare before loading Gemini keys', () => {
  const block = studyTools.match(/async function generateStudyJson\([\s\S]*?\n}\n/);
  assert.ok(block, 'generateStudyJson should exist');
  const openai = block[0].indexOf('env.OPENAI_API_KEY');
  const cloudflare = block[0].indexOf('env.CLOUDFLARE_API_TOKEN');
  const gemini = block[0].indexOf('loadGeminiKeys(env, url)');
  assert.ok(openai >= 0 && cloudflare > openai && gemini > cloudflare);
  assert.match(studyTools, /await generateStudyJson\(env, url, parts, SYSTEM, materialText,/);
});

test('PDF page explanations race configured AI providers and preserve Gemini cooldowns', () => {
  assert.match(explainHandler, /const addAttempt = \(label, task\)/);
  assert.match(explainHandler, /Promise\.any\(attempts\)/);
  assert.match(explainHandler, /addAttempt\("OpenAI"/);
  assert.match(explainHandler, /addAttempt\("Groq"/);
  assert.match(explainHandler, /addAttempt\("Cloudflare AI"/);
  assert.match(explainHandler, /addAttempt\("Gemini"/);
  assert.match(explainHandler, /nextPacificMidnight\(\)/);
  assert.match(explainHandler, /if \(ctx\?\.waitUntil\) ctx\.waitUntil\(persist\)/);
});

test('explain-details filters exhausted Gemini keys and persists daily cooldowns without key-pool fanout', () => {
  assert.match(explainDetails, /const MAX_ATTEMPTS = 2/);
  assert.match(explainDetails, /\.filter\(\(k: any\) => !k\.exhausted_until/);
  assert.match(explainDetails, /exhausted_until: new Date\(until\)\.toISOString\(\)/);
  assert.match(explainDetails, /if \(daily\) return null/);
});

test('PRIME COMMAND uses OpenAI and Cloudflare before its Gemini fallback', () => {
  const block = admin.match(/async function primeCommandAiReply\([\s\S]*?\n}\n/);
  assert.ok(block, 'primeCommandAiReply should exist');
  const openai = block[0].indexOf('OPENAI_API_KEY');
  const cloudflare = block[0].indexOf('CLOUDFLARE_API_TOKEN');
  const gemini = block[0].indexOf('geminiCall(');
  assert.ok(openai >= 0 && cloudflare > openai && gemini > cloudflare);
});

test('Gemini daily quota cooldowns use the shared Pacific midnight reset', () => {
  assert.match(assistant, /daily \? nextPacificMidnight\(\)/);
  assert.match(studyTools, /daily \? nextPacificMidnight\(\)/);
  assert.match(explainHandler, /daily \? nextPacificMidnight\(\)/);
});

test('More Details tries OpenAI and Cloudflare before Gemini, even when the Gemini pool is empty', () => {
  const openai = explainDetails.indexOf('let answer = await openAiDetails(prompt, image)');
  const cloudflare = explainDetails.indexOf('answer = await cloudflareDetails(prompt)');
  const gemini = explainDetails.indexOf('up = await openStream(keys, MODELS, parts, admin, attempts)');
  assert.ok(openai >= 0 && cloudflare > openai && gemini > cloudflare);
  assert.doesNotMatch(explainDetails, /if \(!keys\.length\) return json/);
  assert.match(explainDetails, /if \(up!\.key\?\.id\)/);
});


test('Admin supports Google Drive folder browsing and idempotent PDF imports', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(admin, /async drive_browse/);
  assert.match(admin, /async drive_import/);
  assert.match(admin, /GOOGLE_DRIVE_API_KEY/);
  assert.match(admin, /drive_file_id/);
  assert.match(adminHtml, /Google Drive Import/);
  assert.match(adminHtml, /data-drive-folder/);
  assert.match(adminHtml, /data-drive-file/);
});

test('Add Material is a simple course-and-PDF flow; PDF processing syncs topics and queues 100 questions', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(admin, /async import_scanned_material_topics/);
  assert.match(admin, /async function inferMaterialCourse/);
  assert.match(admin, /async function processUploadedMaterial\(materialId, explicitCourseId, courseShard\)/);
  assert.match(admin, /extractMaterialTopicCandidates\(text\)/);
  assert.match(admin, /course_syllabus_topics/);
  assert.match(admin, /material_topics/);
  assert.match(admin, /learning_topics/);
  assert.match(admin, /background\(processUploadedMaterial\(savedId, explicitMaterialCourseId\)\)/);
  assert.match(admin, /explicitMaterialCourseId/);
  assert.match(admin, /source_text: text.slice\(0, 100000\)/);
  assert.match(admin, /target: 100,/);
  assert.match(adminHtml, /label: 'Select Course \(optional — auto-detect if blank\)'/);
  assert.match(adminHtml, /key: 'course_id', type: 'hidden'/);
  assert.match(adminHtml, /openBulkTopicImporter/);
  assert.match(adminHtml, /Similarity check is temporarily unavailable/);
});

test('Course topics reconcile PDF materials, published syllabus and admin lesson topics', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(admin, /async sync_course_topics/);
  assert.match(admin, /course_syllabus_topics/);
  assert.match(admin, /material_topics\?course_key=eq\./);
  assert.match(admin, /learning_topics/);
  assert.match(admin, /const nativeSeen = new Set\(nativeTopics\.map/);
  assert.match(adminHtml, /sync_course_topics/);
});

test('Bulk Topic Import is a separate tool with optional course selection and PDF outline scanning', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(adminHtml, /openBulkTopicImporter/);
  assert.match(adminHtml, /Bulk Import/);
  assert.match(adminHtml, /Auto-detect courses from headings/);
  assert.match(adminHtml, /bulkTopicPdf/);
  assert.match(adminHtml, /bulk_topic_preview/);
  assert.match(adminHtml, /bulk_topic_import/);
  assert.match(admin, /async bulk_topic_preview/);
  assert.match(admin, /codeMatchers/);
  assert.match(admin, /courseKey\(group.code\)/);
  assert.match(admin, /Course code and course title may share a PDF line/);
  assert.match(admin, /byTitle\[normText\(candidate\)\]/);
  assert.match(admin, /async bulk_topic_import\(/);
  assert.match(admin, /async bulk_topic_import_selected/);
  assert.match(admin, /adminTopicsAdded/);
});
test('Material save distinguishes missing metadata columns from true duplicate PDFs and starts processing after save', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const saveStart = admin.indexOf('async save(req, res, b)');
  const saveEnd = admin.indexOf('\n  async remove(', saveStart);
  const saveBlock = admin.slice(saveStart, saveEnd);
  assert.ok(saveStart >= 0 && saveEnd > saveStart);
  assert.match(saveBlock, /schema cache\|column .* does not exist\|could not find .* column/i);
  assert.match(saveBlock, /duplicate key value\|unique constraint/i);
  assert.match(saveBlock, /duplicate_candidates/);
  assert.match(saveBlock, /background\(processUploadedMaterial\(savedId, explicitMaterialCourseId\)\)/);
  assert.doesNotMatch(saveBlock, /file_hash\|duplicate\|unique\/i\.test\(e\.message\)/);
});

test('PDF uploads generate at most 100 source-checked questions total and retry only incomplete runs', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(admin, /QUESTIONS_PER_PDF', '100'/);
  assert.match(admin, /const target = 100;/);
  assert.match(admin, /target: 100,/);
  assert.match(admin, /target: requested/);
  assert.match(admin, /qgen_status\.eq\.partial/);
  assert.match(admin, /Extracted topic coverage:/);
  assert.match(adminHtml, /var QUESTIONS_PER_PDF = 100/);
  assert.doesNotMatch(admin, /target: 500/);
  assert.doesNotMatch(adminHtml, /QUESTIONS_PER_PDF = 500/);
});

test('Material similarity checks use normalized fingerprints and a durable background index queue', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../supabase/migrations/20261212233000_material_similarity_and_drive_import.sql', import.meta.url), 'utf8');
  const indexMigration = await readFile(new URL('../supabase/migrations/20261212234500_material_fingerprint_background_queue.sql', import.meta.url), 'utf8');
  assert.match(admin, /function simHash64/);
  assert.match(admin, /function processMaterialIndexJobs/);
  assert.match(admin, /async document_similarity_check/);
  assert.match(indexMigration, /content_fingerprint/);
  assert.match(migration, /drive_file_id/);
});

test('Shared Groq provider is used by assistant, explanations and text-based study tools', async () => {
  const provider = await readFile(new URL('../src/lib/ai-provider.mjs', import.meta.url), 'utf8');
  const assistant = await readFile(new URL('../api/assistant.js', import.meta.url), 'utf8');
  const explain = await readFile(new URL('../src/handlers/explain.mjs', import.meta.url), 'utf8');
  const study = await readFile(new URL('../src/handlers/study-tools.mjs', import.meta.url), 'utf8');
  assert.match(provider, /export async function groqChat/);
  assert.match(provider, /export async function groqChatDetailed/);
  assert.match(provider, /openai\/gpt-oss-120b/);
  assert.match(provider, /max_completion_tokens/);
  assert.match(provider, /reasoning_effort/);
  assert.match(provider, /exhausted_until/);
  assert.match(assistant, /groqChat/);
  assert.match(explain, /groqText/);
  assert.match(study, /groqText/);
});

test('R2 materials accept supported office and text formats with server-verified hashes', async () => {
  const r2 = await readFile(new URL('../src/handlers/r2-materials.mjs', import.meta.url), 'utf8');
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(r2, /docx/);
  assert.match(r2, /pptx/);
  assert.match(r2, /text\/plain/);
  assert.match(r2, /actualHash !== expectedHash/);
  assert.match(admin, /async convert_legacy_doc/);
  assert.match(adminHtml, /'docx'/);
  assert.match(adminHtml, /'txt'/);
});


test('admin dashboard shows all seven unified platform metrics with all-time analytics', () => {
  assert.match(admin, /async function quizDashboardAnalytics\(\)/);
  assert.match(admin, /order=created_at\.asc,id\.asc&limit=1000&offset=/);
  assert.match(admin, /timeZone: 'Africa\/Lagos'/);
  assert.match(admin, /\['test_results', 'user_id'\]/);
  assert.match(admin, /Dashboard activity source unavailable/);
  assert.match(admin, /quiz_analytics: r\[11\]/);
  assert.match(adminHtml, /'Quiz Attempts'/);
  assert.match(adminHtml, /'Top Score'/);
  assert.match(adminHtml, /'Lowest Score'/);
  assert.match(adminHtml, /'Average Score'/);
  assert.match(adminHtml, /'Question Library'/);
  assert.match(adminHtml, /'Total Active Users'/);
  assert.match(adminHtml, /'Quizzes Today'/);
  assert.match(adminHtml, /Unique users active since PRIME CBT launched/);
  assert.match(adminHtml, /Since midnight · Nigeria time/);
});

test('AI Tutor exposes one Explain Course action and sequential Groq PDF/topic explanation', async () => {
  const tutorHtml = await readFile(new URL('../ai-tutor.html', import.meta.url), 'utf8');
  const tutor = await readFile(new URL('../ai-tutor.js', import.meta.url), 'utf8');
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  assert.match(tutorHtml, /id="explainCourseBtn"/);
  assert.match(tutorHtml, /id="tutorPdfList"/);
  assert.match(tutorHtml, /id="tutorTopicList"/);
  assert.match(tutor, /tutorAllPdfs/);
  assert.match(tutor, /tutorAllTopics/);
  assert.match(tutor, /selectedPdfIds/);
  assert.match(tutor, /selectedTopics/);
  assert.match(chat, /explainCourseMaterials/);
  assert.match(chat, /Explaining PDF/);
  assert.match(chat, /readUploadedDocument\(new File/);
  assert.ok(chat.includes('submit(prompt,{learningMode:true,documentContext:true,courseExplainer:true,usageReservationId:usageReservationId}'));
  assert.match(chat, /payload.learning_mode = true/);
  assert.match(chat, /return await requestReply\(\)/);
});

test('Course PDF reading never silently truncates long or image-only PDF pages', async () => {
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  assert.match(chat, /maxChars:1000000/);
  assert.match(chat, /parsed.truncated/);
  assert.match(chat, /parsed.emptyPages/);
  assert.match(chat, /options.skipDataUrl/);
});

test('Question queue allows three concurrent jobs with one PDF job at a time', () => {
  assert.match(admin, /Math\.min\(3, Math\.max\(1, parseInt\(setting\('QUESTION_JOB_CONCURRENCY', '3'\), 10\) \|\| 3\)\)/);
  assert.match(admin, /Math\.min\(1, Math\.max\(1, parseInt\(setting\('PDF_JOB_CONCURRENCY', '1'\), 10\) \|\| 1\)\)/);
});

test('Admin section action buttons use the deep navy and mint design tokens', () => {
  assert.match(adminHtml, /--bg:\s*#070D1C/);
  assert.match(adminHtml, /--surface:\s*#10192B/);
  assert.match(adminHtml, /--accent:\s*#31D3A2/);
  assert.match(adminHtml, /\.subadmin-nav-card\{[^}]*background:var\(--surface\)/);
  assert.match(adminHtml, /\.pc-send\{[^}]*background:var\(--accent\)[^}]*color:var\(--on-accent\)/);
});

test('Question generation rotates Gemini keys across concurrent batches', () => {
  assert.match(admin, /let geminiKeyCursor = 0/);
  assert.match(admin, /const startAt = usable\.length \? \(geminiKeyCursor % usable\.length\) : 0/);
  assert.match(admin, /geminiKeyCursor = \(geminiKeyCursor \+ keyAttemptLimit\) % usable\.length/);
  assert.match(admin, /for \(const k of rotated\.slice\(0, keyAttemptLimit\)\)/);
});

test('Question queue stops retrying inaccessible legacy PDFs until they are migrated', () => {
  assert.ok(admin.includes('Could not download the file \\(402\\)'));
  assert.match(admin, /stop automatic retries until the PDF/);
  assert.match(admin, /status:'failed',saved:countNow,error:failureMessage,retry_at:null/);
});

test('Explain Course paginates material lookup instead of silently limiting course PDFs', async () => {
  const tutor = await readFile(new URL('../ai-tutor.js', import.meta.url), 'utf8');
  assert.match(tutor, /\.range\(offset,offset\+499\)/);
  assert.match(tutor, /allMaterials=allMaterials\.concat\(rows\)/);
  assert.match(tutor, /materials=allMaterials\.filter/);
});

test('Explain Course closes the plus menu without depending on another script private function', async () => {
  const tutor = await readFile(new URL('../ai-tutor.js', import.meta.url), 'utf8');
  assert.match(tutor, /var menu=\$\('attachMenu'\),attach=\$\('attachBtn'\)/);
  assert.doesNotMatch(tutor, /explainCourseBtn'\)\.addEventListener\('click',function\(\)\{menuClose\(\)/);
});

test('Course explainer sends scanned PDF pages to Groq vision one page at a time', async () => {
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  assert.match(chat, /allowScanned:true/);
  assert.match(chat, /parsed.emptyPages/);
  assert.match(chat, /scanPage.render/);
  assert.ok(chat.includes('submit(scanPrompt,{learningMode:true,documentContext:true,courseExplainer:true,usageReservationId:usageReservationId,image:pageImage}'));
});

test('Scanned pages are rendered for Groq vision rather than rejected before processing', async () => {
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  assert.doesNotMatch(chat, /parsed\.emptyPages&&parsed\.emptyPages\.length\)throw/);
  assert.match(chat, /if\(parsed\.emptyPages&&parsed\.emptyPages\.length\)/);
  assert.match(chat, /scanPage\.render/);
});

test('Course explainer does not resend stale scanned-page images with later text sections', async () => {
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  assert.match(chat, /message\.courseExplainer/);
  assert.match(chat, /options\.courseExplainer/);
});

test('Groq TTS preserves chat keys on speech-model 403 and reports actionable failures', async () => {
  const provider = await readFile(new URL('../src/lib/ai-provider.mjs', import.meta.url), 'utf8');
  const assistant = await readFile(new URL('../api/assistant.js', import.meta.url), 'utf8');
  assert.match(provider, /response\.status === 403 \|\| response\.status >= 500/);
  assert.doesNotMatch(provider, /response\.status === 401 \|\| response\.status === 403/);
  assert.match(provider, /no_enabled_groq_keys/);
  assert.match(assistant, /No active Groq API key is available/);
  assert.match(assistant, /Groq denied TTS access/);
  assert.match(provider, /env\.GROQ_TTS_MODEL/);
  assert.match(provider, /const voices = \[preferredVoice/);
  assert.ok(provider.includes("stale.results"));
  assert.match(assistant, /provider_status: status/);
  assert.match(assistant, /providerMessage/);
});
test('Speak again replays the last Groq voice response', async () => {
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  assert.match(chat, /lastGroqVoiceAnswer = String\(answer \|\| ''\)/);
  assert.match(chat, /if \(lastGroqVoiceAnswer\) speakVoiceAnswer\(lastGroqVoiceAnswer\)/);
});

test('Groq TTS recovers only keys disabled by the legacy 403 misclassification', async () => {
  const provider = await readFile(new URL('../src/lib/ai-provider.mjs', import.meta.url), 'utf8');
  assert.match(provider, /\[Groq TTS 403\] Invalid or revoked key/);
  assert.match(provider, /enabled=0/);
  assert.match(provider, /enabled=1,last_error=NULL/);
  assert.ok(provider.includes("stale.results"));
});


test('Basic-only launch lockdown enforces server entitlements, 10-question sessions, and owner-only data', () => {
  assert.match(basicLockdownMigration, /premium_launch_mode','"private"'/);
  assert.match(basicLockdownMigration, /'full_mock_exams',false/);
  assert.match(basicLockdownMigration, /prime_full_practice_access/);
  assert.match(basicLockdownMigration, /else 10 end/);
  assert.match(basicLockdownMigration, /A valid practice session is required/);
  assert.match(basicLockdownMigration, /Basic practice sessions are limited to 10 questions/);
  assert.match(basicLockdownMigration, /read own exam attempts/);
  assert.match(basicLockdownMigration, /revoke all on public\.questions/);
  assert.match(basicLockdownMigration, /premium_access_status/);
  assert.match(basicSecurityMigration, /revoke all on public\.profiles from public,anon,authenticated/);
  assert.match(basicSecurityMigration, /floor\(length\(coalesce\(lesson_row\.content,''\)\)\*0\.30\)/);
  assert.match(cbtPage, /Retake payloads already contain the answer key/);
  assert.match(cbtPage, /q\.correct_index !== undefined && q\.correct_index !== null/);
});


test('Basic answer feedback keeps correctness but withholds Premium explanations', () => {
  assert.match(basicConcurrencyMigration, /pg_advisory_xact_lock/);
  assert.match(basicConcurrencyMigration, /Basic practice sessions are limited to 10 questions/);
  assert.match(basicExplanationMigration, /detailed_answer_explanations/);
  assert.match(basicExplanationMigration, /case when v_show_explanation then/);
});


test('Basic students can see the Mock Exam entry point', () => {
  assert.match(practiceHtml, /Choose Practice Questions for learning or Mock Exam for a timed test/);
  assert.match(practiceHtml, /MODES\.map\(m =>/);
  assert.doesNotMatch(practiceHtml, /MODES\.filter\(m => m\.route !== 'Mock Exam'/);
  assert.doesNotMatch(practiceHtml, /hasFullMockAccess/);
});


test('Students cannot access admin credentials, sub-admin grants, or entitlement control tables directly', () => {
  for (const table of ['admin_config','admin_settings','admin_subadmins','admin_subadmin_invites','admin_subadmin_activity','app_flags','premium_unlimited_users']) {
    assert.match(privateAdminControlsMigration, new RegExp('revoke all on public\\.' + table + ' from public,anon,authenticated'));
  }
});


test('Student content and assessment records are read-only except validated topic suggestions', () => {
  assert.match(studentContentMigration, /revoke all on public\.materials from public,anon,authenticated/);
  assert.match(studentContentMigration, /revoke all on public\.courses from public,anon,authenticated/);
  assert.match(studentContentMigration, /drop policy if exists "results_insert_own"/);
  assert.match(studentContentMigration, /drop policy if exists "insert own exam attempt"/);
  assert.match(studentContentMigration, /revoke all on public\.cbt_sessions/);
  assert.match(studentContentMigration, /revoke all on public\.cbt_session_answers/);
  assert.match(studentContentMigration, /revoke all on public\.practice_quota_sessions/);
  assert.match(topicBindingMigration, /m\.id=material_topics\.material_id/);
  assert.match(topicBindingMigration, /m\.course\)\)=upper\(btrim\(material_topics\.course/);
});


test('PDF question inserts never drop course or source-material relationships', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const insert = admin.match(/async function insertQuestions\(rows\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(insert, /valid course link/);
  assert.match(insert, /isId\(String\(r\.course_id/);
  assert.match(insert, /r\.source_material_id != null/);
  assert.doesNotMatch(insert, /delete c\.source_material_id/);
  assert.doesNotMatch(insert, /delete c\.source_quote/);
  assert.doesNotMatch(insert, /delete c\.ai_generated/);
  assert.match(insert, /r\.ai_generated === true && r\.source_material_id != null/);
  assert.match(insert, /normText\(r\.source_quote\)\.length < 15/);
  assert.match(insert, /course-syllabus questions legitimately have no PDF/);
});


test('legacy STA 201 material codes resolve to the canonical FUNAAB STS 201 course', () => {
  assert.match(admin, /rawWant === 'sta 201' \? 'sts 201' : rawWant/);
  assert.match(admin, /Re-resolve every PDF's course at execution time/);
});


test('Gemini region restrictions bypass model cycling and try the configured Groq fallback immediately', () => {
  assert.match(admin, /User location is not supported for the API use/);
  assert.match(admin, /fallback_reason: 'gemini_region_restriction'/);
  assert.match(admin, /!groqAttempted && timeLeft\(\) > 8000/);
});

test('fast PDF question batches budget Groq completion tokens against the prompt to avoid TPM 413 failures', () => {
  const groqWriter = admin.slice(admin.indexOf('async function askGroqUnqueued'), admin.indexOf('async function askQuestionBankWriter'));
  assert.match(groqWriter, /estimatedInputTokens = Math\.ceil\(messages\.reduce/);
  assert.match(groqWriter, /7600 - estimatedInputTokens/);
  assert.match(groqWriter, /diagnosticContext\s*\?\s*fastOutputBudget/);
});

test('PDF question generation splits long source text before sending fast-provider prompts', () => {
  assert.match(admin, /maxFastSourceChars = 16000/);
  assert.match(admin, /text\.length \/ maxFastSourceChars/);
  assert.match(admin, /Math\.min\(Math\.max\(Math\.ceil\(need \/ 14\), Math\.ceil\(text\.length \/ maxFastSourceChars\), 1\), 50\)/);
});

test('Premium Management clearly marks unwired catalog entries and prevents ineffective toggles', async () => {
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(adminHtml, /PREMIUM_UNWIRED_FEATURES = \[\]/);
  assert.match(adminHtml, /Not connected yet/);
  assert.match(adminHtml, /alwaysFree \? ' checked disabled' : \(notConnected \? ' disabled'/);
  assert.match(adminHtml, /alwaysFree \|\| notConnected \? ' disabled'/);
});


test('API key provider list includes OpenAI and Cloudflare Workers AI, and question generation routes to them', () => {
  assert.match(adminHtml, /\['openai','OpenAI'\]/);
  assert.match(adminHtml, /\['cloudflare','Cloudflare Workers AI'\]/);
  assert.doesNotMatch(adminHtml, /\['cerebras','Cerebras'\]/);
  assert.match(adminHtml, /sambanova:'SambaNova'/);
  assert.match(admin, /openai: \{ base: 'https:\/\/api\.openai\.com\/v1'/);
  assert.match(admin, /cloudflare: \{ base: 'https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\//);
  assert.match(admin, /askAdditionalProvider\('openai'/);
  assert.match(admin, /askAdditionalProvider\('cloudflare'/);
  assert.doesNotMatch(admin, /cerebras/);
});


test('PDF question generation tries the clean Groq key before the slow OpenRouter fallback', () => {
  const providerStart = admin.indexOf('const primaryProviders = [');
  const providerEnd = admin.indexOf('for (const entry of primaryProviders', providerStart);
  assert.ok(providerStart >= 0 && providerEnd > providerStart);
  const providerOrder = admin.slice(providerStart, providerEnd);
  assert.ok(providerOrder.indexOf("['groq'") < providerOrder.indexOf("['openrouter'"));
  assert.match(admin, /OPENROUTER_MODEL', 'openrouter\/free'/);
  assert.match(admin, /configured === 'openai\/gpt-oss-20b:free' \? 'openrouter\/free'/);

  const geminiStart = admin.indexOf('async function askGemini');
  const regionalFallback = admin.indexOf('// Regional fallback is deliberately independent', geminiStart);
  const fastBranchStart = admin.lastIndexOf('if (fastQuestionBatch) {', regionalFallback);
  assert.ok(geminiStart >= 0 && fastBranchStart > geminiStart && regionalFallback > fastBranchStart);
  assert.doesNotMatch(admin.slice(fastBranchStart, regionalFallback), /askGroq\(/);
});

test('All course PDFs remain visible to Basic, Pro and Elite students', async () => {
  const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
  assert.ok(learn.includes('learnResourcesAllowed=true'));
  assert.ok(learn.includes("fetch('/api/materials'"));
  assert.ok(learn.includes("fetch('/api/academic-courses?scope=materials'"));
  assert.ok(learn.includes('isPdfMaterial(m)'));
  assert.ok(!learn.includes('db.from('));
  assert.ok(!learn.includes('db.rpc('));
});


test('AI Tutor course material lookup is scoped to the selected course', async () => {
  const tutor = await readFile(new URL('../ai-tutor.js', import.meta.url), 'utf8');
  assert.match(tutor, /materialQuery\.ilike\('course','%'\+courseKey\+'%'\)/);
  assert.match(tutor, /if\(topicResult\.error\)throw topicResult\.error/);
  assert.doesNotMatch(tutor, /offset>=5000/);
});


test('PRIME AI Tutor Phase 1 scripts use fresh cache-busting URLs', async () => {
  const page = await readFile(new URL('../ai-tutor.html', import.meta.url), 'utf8');
  assert.match(page, /ai-assistant-chat\.js\?v=20261228-phase5-shared-client-provider-diagnostics-v1/);
  assert.match(page, /ai-tutor\.js\?v=20261228-phase5-shared-client-provider-diagnostics-v1/);
});

test('PRIME AI document uploads support PPTX and clearly disclose extraction coverage and omissions', async () => {
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  const tutorPage = await readFile(new URL('../ai-tutor.html', import.meta.url), 'utf8');
  assert.match(tutorPage, /accept="image\/\*,\.pdf,\.pptx,\.docx,\.txt,\.md,\.csv"/);
  assert.match(chat, /ext==='pptx'/);
  assert.ok(chat.includes('ppt\\/slides\\/slide\\d+\\.xml'));
  assert.match(chat, /window\.JSZip\.loadAsync/);
  assert.match(chat, /Only the first 60,000 characters were extracted/);
  assert.match(chat, /image-only PDF page\(s\) were not extracted/);
  assert.match(chat, /Legacy DOC files are not supported; save them as DOCX/);
  assert.match(chat, /Do not assume the rest of the file was read/);
});

test('one Explain Course action shares a single AI usage reservation across all sections', async () => {
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  const worker = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');
  const usage = await readFile(new URL('../src/handlers/ai-usage.mjs', import.meta.url), 'utf8');
  assert.match(chat, /var usageReservationId=crypto\.randomUUID\(\)/);
  assert.match(chat, /usageReservationId:usageReservationId/g);
  assert.match(chat, /payload\.course_explainer = true/);
  assert.match(chat, /payload\.usage_reservation_id = lastEntry\.usageReservationId/);
  assert.match(chat, /action:'finish_usage_reservation'/);
  assert.ok(usage.includes('if (access.deferSettlement && response.ok) {'));
  assert.match(usage, /X-Prime-AI-Usage-Tracked/);
  assert.match(worker, /finishAiUsageReservation/);
  assert.match(worker, /actionBody\.action === "finish_usage_reservation"/);
});
test('PRIME AI browser timeout exceeds the backend 90-second generation timeout', async () => {
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  const assistant = await readFile(new URL('../api/assistant.js', import.meta.url), 'utf8');
  assert.ok(chat.includes("controller.abort('timeout'); } }, 100000);"));
  assert.match(assistant, /const timeoutMs = learningMode \|\| webSearchMode \? 90000 : 35000/);
});


test('PRIME AI Tutor chat and course setup share the single PRIME Auth Supabase client', async () => {
  const primeAuth = await readFile(new URL('../prime-auth.js', import.meta.url), 'utf8');
  const tutorHtml = await readFile(new URL('../ai-tutor.html', import.meta.url), 'utf8');
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  const tutor = await readFile(new URL('../ai-tutor.js', import.meta.url), 'utf8');
  assert.match(primeAuth, /window\.PrimeAuth\s*=\s*\{/);
  assert.match(primeAuth, /window\.supabaseClient\s*=\s*client/);
  assert.match(tutorHtml, /@supabase\/supabase-js@2[\s\S]*?prime-auth\.js[\s\S]*?ai-assistant-chat\.js/);
  assert.match(chat, /window\.PrimeAuth\s*&&\s*window\.PrimeAuth\.client\s*\|\|\s*window\.supabaseClient/);
  assert.match(tutor, /window\.PrimeAuth&&window\.PrimeAuth\.client\|\|window\.supabaseClient/);
  assert.doesNotMatch(chat, /window\.supabase\.createClient/);
  assert.doesNotMatch(tutor, /window\.supabase\.createClient/);
});

test('PRIME AI Tutor branding uses the PRIME navy and mint palette', async () => {
  const tutorHtml = await readFile(new URL('../ai-tutor.html', import.meta.url), 'utf8');
  assert.match(tutorHtml, /--bg:#070D1C/);
  assert.match(tutorHtml, /--panel:#10192B/);
  assert.match(tutorHtml, /#31D3A2/);
  assert.doesNotMatch(tutorHtml, /#C75B12|#F29A55|#1A130F|#15100D/);
});

test('PRIME AI Tutor tries the configured OpenAI Worker secret first and retains provider fallbacks', () => {
  assert.ok(assistant.includes('async function openAiStream(env, messages, maxTokens)'));
  assert.ok(assistant.includes('const key = env.OPENAI_API_KEY'));
  assert.ok(assistant.includes("? ['openai', 'gemini', 'groq', 'openrouter']"));
  assert.ok(assistant.includes(": ['openai', 'groq', 'gemini', 'openrouter']"));
  assert.ok(assistant.includes("if (provider === 'openai')"));
  assert.ok(assistant.includes('openAiStream(env, providerMessages, maxTokens)'));
  assert.ok(assistant.includes("streamHeaders('openai')"));
  assert.ok(assistant.includes('AI_PROVIDERS_UNAVAILABLE'));
});

test('PRIME AI provider routing returns request correlation IDs and records fallback diagnostics', async () => {
  const handler = await readFile(new URL('../api/assistant.js', import.meta.url), 'utf8');
  const chat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
  assert.match(handler, /const requestId =/);
  assert.match(handler, /X-Prime-AI-Request-ID/);
  assert.match(handler, /fallbackOrder: providerOrder/);
  assert.match(handler, /AI_PROVIDERS_UNAVAILABLE/);
  assert.match(chat, /request_id/);
});


test('PRIME AI supports friendly general and personal conversations across Tutor and PDF assistant', () => {
  assert.match(assistant, /GENERAL CONVERSATION — ALWAYS ACTIVE/);
  assert.match(assistant, /general-purpose conversational AI and a high-quality university learning companion/);
  assert.match(assistant, /Do not refuse or redirect a harmless question simply because it is not academic/);
  assert.match(assistant, /Respect privacy/);
  assert.ok(assistant.indexOf('PRIME_CONVERSATION_STANDARD', assistant.indexOf('const systemMessage')) > 0);
  assert.match(explainHandler, /friendly general-purpose conversational AI available inside PRIME CBT/);
  assert.match(explainHandler, /personal, everyday, creative, technical or unrelated to the open PDF/);
  assert.match(explainHandler, /without pretending to be a qualified professional/);
});


test('staff applications have role-filtered bulk approval, main-admin-only checks and a pending dashboard alert', () => {
  assert.match(admin, /staff_application_bulk_approve/);
  assert.match(admin, /requireMain\(actor\)/);
  assert.match(admin, /assigned_course_ids:courseIds/);
  assert.match(admin, /actions\.staff_application_review/);
  assert.match(admin, /lecturer: counts\[0\]/);
  assert.match(adminHtml, /id="bulkStaffRole"/);
  assert.match(adminHtml, /Approve All Pending/);
  assert.match(adminHtml, /staffPendingPanel/);
  assert.match(adminHtml, /Review staff applications/);
});

test('Content Studio exports the loaded department and question-bank course catalogues without student data', async () => {
  const html = await readFile(new URL('../admin/content-studio.html', import.meta.url), 'utf8');
  assert.match(html, /id="exportCatalogue"/);
  assert.match(html, /department_courses:courses\.map/);
  assert.match(html, /question_bank_courses:bankCourses\.map/);
  assert.match(html, /prime-cbt-course-catalogue-export\.json/);
  assert.doesNotMatch(html, /student_profiles|payment_transactions|matriculation_number/);
});


test('Admin registered-student counts come from Auth while student profiles come from D1', () => {
  assert.match(admin, /async function listRegisteredAuthUsers\(\)/);
  assert.match(admin, /\/auth\/v1\/admin\/users\?per_page=1000&page=/);
  assert.match(admin, /async function listD1StudentProfiles\(\)/);
  assert.match(admin, /FROM student_profiles sp[\s\S]*LEFT JOIN institutions[\s\S]*LEFT JOIN departments[\s\S]*LEFT JOIN academic_levels/);
  const statsStart = admin.indexOf('  async stats(req) {');
  const statsEnd = admin.indexOf('  async storage_usage(req)', statsStart);
  const statsAction = admin.slice(statsStart, statsEnd);
  assert.match(statsAction, /const authUsers = await listRegisteredAuthUsers\(\)/);
  assert.match(statsAction, /Promise\.resolve\(authUsers\.length\)/);
  assert.doesNotMatch(statsAction, /safeCount\('profiles'/);
  const studentsStart = admin.indexOf('  async students(req) {');
  const studentsEnd = admin.indexOf('  async announcement_intelligence_metrics(req)', studentsStart);
  const studentsAction = admin.slice(studentsStart, studentsEnd);
  assert.match(studentsAction, /const authUsers = await listRegisteredAuthUsers\(\)/);
  assert.match(studentsAction, /const profiles = await listD1StudentProfiles\(\)/);
  assert.match(studentsAction, /const p = profileById\.get\(String\(u\.id\)\) \|\| \{\}/);
  assert.match(studentsAction, /total: authUsers\.length/);
  assert.doesNotMatch(studentsAction, /rest\/v1\/profiles/);
});



test('Admin AI provider key pool is stored in D1', () => {
  assert.match(adminD1, /api_keys: \['id','label','key','provider','priority','enabled','uses','exhausted_until','last_error','last_used','created_at','updated_at'\]/);
  assert.match(adminD1, /api_keys: \['id'\]/);
  assert.match(adminAiKeysMigration, /CREATE TABLE IF NOT EXISTS api_keys/);
  assert.match(adminAiKeysMigration, /UNIQUE\(provider,key\)/);
  assert.match(adminAiKeysMigration, /CREATE INDEX IF NOT EXISTS api_keys_provider_enabled_priority_idx/);
  assert.match(adminD1, /content-range/);
  assert.match(adminD1, /const alternatives = raw.replace/);
  assert.match(adminD1, /const terms = order.split/);
  assert.match(adminD1, /SELECT COUNT\(\*\) AS total FROM/);
});


test('Admin course catalogue CRUD maps legacy course code to the D1 canonical course schema', () => {
  assert.ok(coreMigration.includes('CREATE TABLE IF NOT EXISTS courses'));
  assert.ok(coreMigration.includes('course_code TEXT NOT NULL'));
  assert.ok(adminD1.includes("courses: ['id','course_code','title','description'"));
  assert.ok(adminD1.includes("params.has('code')"));
  assert.ok(adminD1.includes('course_code AS code'));
  assert.ok(adminD1.includes('normalized.course_code = normalized.code'));
  assert.ok(adminD1.includes('out.code = out.course_code'));
  assert.ok(adminD1.includes("value.startsWith('ilike.')"));
  assert.ok(adminD1.includes("params.get('or').replace"));
  assert.ok(adminD1.includes('normalized.id = crypto.randomUUID()'));
});


test('Admin exam result analytics read from the canonical D1 exam ledger', () => {
  assert.ok(adminExamResultsMigration.includes('CREATE VIEW IF NOT EXISTS test_results'));
  assert.ok(adminExamResultsMigration.includes('ea.correct_count AS score'));
  assert.ok(adminExamResultsMigration.includes("ea.status IN ('submitted','graded')"));
  assert.ok(adminExamResultsMigration.includes('JOIN courses c ON c.id = ea.course_id'));
  assert.ok(adminD1.includes("test_results: ['id','user_id','course_code','course_title','score','total_questions','created_at']"));
  assert.ok(adminD1.includes("table === 'test_results' && method !== 'GET'"));
});


test('Admin staff lookup and unlimited-access checks read student profiles from D1', () => {
  assert.ok(admin.includes('async function listD1StudentProfilesByIds(userIds)'));
  assert.ok(admin.includes('FROM student_profiles'));
  const lookup = admin.slice(admin.indexOf('  async subadmin_lookup('), admin.indexOf('  async subadmin_invite_create('));
  assert.ok(lookup.includes('listD1StudentProfilesByIds([user.id])'));
  assert.ok(!lookup.includes('/rest/v1/profiles'));
  const staffList = admin.slice(admin.indexOf('  async subadmin_list('), admin.indexOf('  async subadmin_activity_list('));
  assert.ok(staffList.includes('listD1StudentProfilesByIds(ids)'));
  assert.ok(!staffList.includes('/rest/v1/profiles'));
  const unlimitedGrant = admin.slice(admin.indexOf('  async premium_unlimited_grant('), admin.indexOf('  async premium_unlimited_revoke('));
  assert.ok(unlimitedGrant.includes('listD1StudentProfilesByIds([user.id])'));
  assert.ok(!unlimitedGrant.includes('/rest/v1/profiles'));
});
