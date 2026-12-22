import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { readFile } from 'node:fs/promises';

const assistant = await readFile(new URL('../api/assistant.js', import.meta.url), 'utf8');
const studyTools = await readFile(new URL('../src/handlers/study-tools.mjs', import.meta.url), 'utf8');
const explainHandler = await readFile(new URL('../src/handlers/explain.mjs', import.meta.url), 'utf8');
const explainDetails = await readFile(new URL('../index.ts', import.meta.url), 'utf8');
const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
const auth = await readFile(new URL('../signup.html', import.meta.url), 'utf8');
const academics = await readFile(new URL('../academics.js', import.meta.url), 'utf8');
const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
const practiceHtml = await readFile(new URL('../practice.html', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');
const myCourses = await readFile(new URL('../my-courses.html', import.meta.url), 'utf8');
const staffRegisterSource = await readFile(new URL('../staff-register.html', import.meta.url), 'utf8');
const serviceWorker = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const workerEntry = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');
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
const aiMessageFeedbackMigration = await readFile(new URL('../supabase/migrations/20261216010446_prime_ai_message_feedback.sql', import.meta.url), 'utf8');

const aiAccessScript = await readFile(new URL('../prime-ai-access.js', import.meta.url), 'utf8');
const aiAccessMigration = await readFile(new URL('../supabase/migrations/20261216110000_prime_ai_access_lock.sql', import.meta.url), 'utf8');
const basicLockdownMigration = await readFile(new URL('../supabase/migrations/20261216065722_prime_basic_only_launch_lockdown.sql', import.meta.url), 'utf8');
const basicSecurityMigration = await readFile(new URL('../supabase/migrations/20261216065834_prime_basic_only_security_followup.sql', import.meta.url), 'utf8');
const basicConcurrencyMigration = await readFile(new URL('../supabase/migrations/20261216070239_prime_basic_session_concurrency.sql', import.meta.url), 'utf8');
const basicExplanationMigration = await readFile(new URL('../supabase/migrations/20261216070608_prime_basic_explanation_gating.sql', import.meta.url), 'utf8');
const privateAdminControlsMigration = await readFile(new URL('../supabase/migrations/20261216070909_prime_private_admin_control_tables.sql', import.meta.url), 'utf8');
const studentContentMigration = await readFile(new URL('../supabase/migrations/20261216071308_prime_student_content_readonly.sql', import.meta.url), 'utf8');
const topicBindingMigration = await readFile(new URL('../supabase/migrations/20261216071342_fix_student_topic_material_binding.sql', import.meta.url), 'utf8');
const studentTopicKeyMigration = await readFile(new URL('../supabase/migrations/20261220180000_student_topic_question_key_normalization.sql', import.meta.url), 'utf8');
const studentPracticeTopicMigration = await readFile(new URL('../supabase/migrations/20261220190000_persist_student_practice_topic_results.sql', import.meta.url), 'utf8');
const materialProcessingMigration = await readFile(new URL('../supabase/migrations/20261220200000_durable_material_processing_jobs.sql', import.meta.url), 'utf8');
const materialProcessingCourseBindingMigration = await readFile(new URL('../supabase/migrations/20261220200500_material_processing_course_binding.sql', import.meta.url), 'utf8');

const cbtPage = await readFile(new URL('../cbt.html', import.meta.url), 'utf8');

test('all student-facing AI routes and pages are locked to approved testers and Unlimited users', () => {
  assert.match(workerEntry, /AI_PROTECTED_PATHS/);
  assert.match(workerEntry, /prime_ai_access_allowed/);
  assert.match(workerEntry, /AI_ACCESS_RESTRICTED/);
  assert.match(aiAccessScript, /Coming Soon/);
  assert.match(aiAccessScript, /prime_ai_access_allowed/);
  assert.match(aiAccessScript, /learn-ai-panel/);
  assert.match(aiAccessMigration, /premium_unlimited_users/);
  assert.match(aiAccessMigration, /pro_test_emails/);
  assert.match(aiAccessMigration, /premium_preview_emails/);
  assert.match(aiAccessMigration, /prime_ai_access_allowed/);
  assert.match(explainDetails, /prime_ai_access_allowed/);
  assert.ok(assistant.includes('.slice(-16)'));
  assert.ok(assistant.includes('body.document_context'));
});


test('PRIME AI web search and deep research use Groq browser search', () => {
  assert.ok(assistant.includes('async function groqSearchStream'));
  assert.ok(assistant.includes("tools: [{ type: 'browser_search' }]"));
  assert.ok(assistant.includes("'openai/gpt-oss-120b'"));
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
  assert.match(aiTutorPage, /--bg:#050B1A/);
  assert.match(aiTutorPage, /--prime-ai-panel:#0B1530/);
});

test('PRIME AI image creation is authenticated and calls the configured image generation API', () => {
  assert.match(lessonImage, /auth\/v1\/user/);
  assert.match(lessonImage, /api\.openai\.com\/v1\/images\/generations/);
  assert.match(lessonImage, /OPENAI_API_KEY/);
});

test('PRIME AI chat attachments are private, owner-scoped and stored in R2', () => {
  assert.match(aiAttachmentHandler, /auth\/v1\/user/);
  assert.match(aiAttachmentHandler, /ai_message_attachments/);
  assert.match(aiAttachmentHandler, /PDF_BUCKET\.put/);
  assert.match(aiAttachmentHandler, /PDF_BUCKET\.get/);
  assert.match(workerEntry, /handleAIAttachments/);
  assert.match(aiChat, /persistChatAttachment/);
  assert.match(aiChat, /blobToDataUrl/);
  assert.match(aiChat, /ai_message_attachments/);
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
  assert.match(auth, /application\.data\?\.status === 'pending'[\s\S]*?staff-pending\.html/);
});

test('lecturer profile setup adds course assignments without requiring college or department at signup', async () => {
  const staffRegister = await readFile(new URL('../staff-register.html', import.meta.url), 'utf8');
  assert.match(staffRegister, /id="lecturerCourses"/);
  assert.match(staffRegister, /p_college_id:role==='lecturer'\?null/);
  assert.match(staffRegister, /p_department:role==='lecturer'\?null/);
  assert.match(staffRegister, /p_requested_course_ids:ids/);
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
  assert.match(staffRegisterSource, /profile\.phone\|\|meta\.phone/);
});


test('staff approval uses the atomic database approval RPC and generates lecturer Staff IDs', () => {
  assert.match(admin, /rpc\/approve_staff_role_application/);
  assert.match(admin, /p_assigned_course_ids/);
  assert.match(adminHtml, /reviewed\.staff_id/);
});

test('admin staff review can confirm lecturer college, department and course assignments', () => {
  assert.match(adminHtml, /data-staff-college/);
  assert.match(adminHtml, /data-staff-department/);
  assert.match(adminHtml, /data-assigned-course/);
  assert.match(admin, /p_college_id: b\.college_id/);
  assert.match(admin, /p_department: String\(b\.department/);
});

test('staff decisions are atomic and recorded in the central admin audit trail', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261206160000_staff_admin_assignment_audit.sql', import.meta.url), 'utf8');
  assert.match(migration, /staff_role_approved/);
  assert.match(migration, /staff_role_rejected/);
  assert.match(migration, /PIN-authenticated Admin Panel/);
  assert.match(migration, /assign_prime_staff_id/);
  assert.match(admin, /rpc\/reject_staff_role_application/);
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


test('My Courses reuses saved department-course selections and supports removal', () => {
  assert.match(myCourses, /from\('student_department_courses'\)/);
  assert.match(myCourses, /from\('department_courses'\)/);
  assert.match(myCourses, /\.delete\(\)\.eq\('user_id',user\.id\)/);
  assert.match(myCourses, /home\.html\?manageCourses=1/);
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
  assert.match(block[0], /select=score,total_questions,course_title,course_code,created_at/);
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
  const topicHelper = admin.match(/async function getPracticeCourseTopicsUncached\(course\) \{[\s\S]*?\n\}/);
  assert.ok(topicHelper, 'Practice topic helper should exist');
  assert.doesNotMatch(topicHelper[0], /loadMaterialText|extractAndSaveMaterialTopics/, 'PDF extraction must not block topic-list requests');
  assert.match(topicHelper[0], /\/rest\/v1\/rpc\/get_course_topics/, 'Already-indexed PDF topics should remain available');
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
  assert.match(block, /courses\?id=eq\./);
  assert.match(block, /department_courses\?course_id=eq\./);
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


test('Add Material extraction is durably queued and can recover stalled R2 uploads', () => {
  assert.match(materialProcessingMigration, /material_id uuid not null unique references public\.materials\(id\)/i);
  assert.match(materialProcessingMigration, /enable row level security/i);
  assert.ok(materialProcessingCourseBindingMigration.includes('course_id uuid references public.courses(id)'));
  assert.match(admin, /body\.course_id = String\(courseId\)/);
  assert.match(admin, /processUploadedMaterial\(materialId,job\.course_id \|\| null\)/);
  assert.match(admin, /fastQuestionBatch:true, job_id:opts\.jobId/);
  assert.match(admin, /sourceMatched = parsed\.filter/);
  assert.match(admin, /minimumCount = requestedCount \? Math\.max\(2, Math\.ceil\(requestedCount \* 0\.25\)\) : 1/);
  assert.match(admin, /returned too few questions/);
  assert.match(admin, /requiredMatches = Math\.min\(3, parsed\.length\)/);
  assert.match(admin, /returned too few source-matched questions/);
  assert.match(admin, /source_text:text/);
  assert.match(admin, /compactHaystack = normQ\(text\)/);
  assert.match(admin, /topicMatches\.length === 1/);
  assert.match(admin, /if \(!ok \|\| quote\.length < 15 \|\| !quoteMatches\)/);
  assert.doesNotMatch(admin, /topicByName\.size && !topicKey/);
  assert.match(admin, /quoteCompact\.length >= 15 && compactHaystack\.indexOf\(quoteCompact\) >= 0/);
  const uploadStart = admin.indexOf('async function processUploadedMaterial(');
  const uploadEnd = admin.indexOf('\nasync function ', uploadStart + 1);
  const uploadBlock = admin.slice(uploadStart, uploadEnd);
  assert.ok(uploadStart >= 0 && uploadEnd > uploadStart);
  assert.doesNotMatch(uploadBlock, /background\(processJobs/);
  assert.doesNotMatch(admin, /background\(processMaterialUploadJobs/);
  assert.match(admin, /async function enqueueMaterialProcessingJob\(materialId, reset, courseId\)/);
  assert.match(admin, /async function processMaterialUploadJobs\(limit\)/);
  assert.match(admin, /async function enqueueStalledR2MaterialJobs\(\)/);
  assert.match(admin, /async function enqueueMissingR2MaterialIndexes\(\)/);
  assert.match(admin, /result\.worked \|\| 0\) === 0 && Number\(result\.queued \|\| 0\) === 0 && Number\(result\.running \|\| 0\) === 0\) background\(processMaterialIndexJobs\(\)\)/);
  assert.match(admin, /locked_until:new Date\(Date\.now\(\)\+180000\)/);
  assert.match(admin, /await enqueueStalledR2MaterialJobs\(\)/);
  assert.match(admin, /await processMaterialUploadJobs\(1\)/);
  assert.match(admin, /material_processing_jobs/);
  assert.match(adminHtml, /Upload course PDF/);
  assert.doesNotMatch(adminHtml, /key: 'category', label: 'Document type/);
});

test('admin Supabase requests have a bounded timeout', () => {
  assert.match(admin, /const controller = new AbortController\(\)/);
  assert.match(admin, /setTimeout\(function \(\) \{ controller\.abort\(\); \}, 19000\)/);
  assert.match(admin, /signal: controller\.signal/);
  assert.match(admin, /withStageTimeout\(fetch\(supabaseUrl\(\) \+ path/);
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


test('question scheduler prioritises recent uploads without starving the older backlog', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /const WORKER_LOCK_MS = 45000/);
  assert.match(admin, /const freshSince = new Date\(Date\.now\(\) - 24 \* 60 \* 60000\)/);
  assert.match(admin, /const eligibility = '&status=in\.\(pending,running\)&fails=lt\.' \+ MAX_JOB_FAILURES/);
  assert.match(admin, /created_at=gte\.' \+ enc\(freshSince\) \+ '&order=created_at\.asc/);
  assert.match(admin, /created_at=lt\.' \+ enc\(freshSince\)/);
  assert.match(admin, /order=fails\.asc,saved\.desc,created_at\.asc/);
  assert.match(admin, /const freshTurn = new Date\(now\)\.getUTCMinutes\(\) % 2 === 0/);
  assert.match(admin, /const freshFirstLimit = Math\.min\(freshEligible\.length, slots === 1 \? \(freshTurn \? 1 : 0\) : Math\.floor\(slots \/ 2\)\)/);
  assert.match(admin, /const backlogLimit = Math\.min\(backlogEligibleUnique\.length, slots - freshFirstLimit\)/);
  assert.match(admin, /const extraFreshLimit = Math\.min\(freshEligible\.length - freshFirstLimit, slots - freshFirstLimit - backlogLimit\)/);
  assert.match(admin, /const jobPriority = function \(a, b\)/);
  assert.match(admin, /\.sort\(jobPriority\)/);
  assert.match(admin, /backlogEligibleUnique\.slice\(0, backlogLimit\)/);
  assert.ok(admin.includes('if (savedNow <= previousSaved && batchNow <= previousBatch) {'));
  assert.ok(admin.includes('// The bounded three-pass loop is over.'));
});

test('course question-generation jobs resume through the durable worker', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async run_jobs(req)');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(block.includes('processJobs('));
  assert.ok(block.indexOf('await processJobs(') < block.indexOf('background(processMaterialIndexJobs())'));
  assert.match(block, /if \(!result\.skipped && Number\(result\.worked \|\| 0\) === 0 && Number\(result\.queued \|\| 0\) === 0 && Number\(result\.running \|\| 0\) === 0\) background\(processMaterialIndexJobs\(\)\)/);
  assert.ok(!block.includes('actions.cancel_jobs'));
  const queueStart = admin.indexOf('async queue_generation(req, res, b)');
  const queueEnd = admin.indexOf('\n  },', queueStart);
  const queue = admin.slice(queueStart, queueEnd);
  assert.match(queue, /question_jobs/);
  assert.match(queue, /background\(processJobs/);
  assert.doesNotMatch(queue, /generation is paused/);
});

test('material indexing permanently fails unrecoverable storage errors instead of starving the retry queue', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function processMaterialIndexJobs()');
  const end = admin.indexOf('/* ---------- PDF conversion validation ---------- */', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(block, /permanentStorageFailure/);
  assert.ok(block.includes('Could not download the file') && block.includes('402'));
  assert.match(block, /PDF not found in Cloudflare R2/);
  assert.match(block, /status:permanentStorageFailure\?'failed':'pending'/);
  assert.match(block, /retry_at:permanentStorageFailure\?null:/);
  assert.match(block, /locked_until:null/);
});

test('study tools and PDF explanations do not enforce legacy daily AI caps for Premium users', async () => {
  const study = await readFile(new URL('../src/handlers/study-tools.mjs', import.meta.url), 'utf8');
  const explain = await readFile(new URL('../src/handlers/explain.mjs', import.meta.url), 'utf8');
  assert.ok(!study.includes('ai_use_quota'));
  assert.doesNotMatch(study, /AI_DAILY_LIMIT/);
  assert.doesNotMatch(explain, /reserve_ai_explanation/);
  assert.match(study, /maxOutputTokens: 7000/);
  assert.match(explain, /const MAX_ATTEMPTS = 2/);
});

test('course generation combines published topics and uploaded PDF material and extracts PDF topics for Practice', async () => {
  assert.match(admin, /async function extractAndSaveMaterialTopics\(/);
  assert.match(admin, /await extractAndSaveMaterialTopics\(mat, course, text\)/);
  assert.match(admin, /Uploaded course PDF content:/);
  assert.match(admin, /get_course_topics/);
  assert.match(adminHtml, /uploaded PDFs/);
  assert.match(practiceHtml, /get_course_topics/);
  assert.match(practiceHtml, /PDF-derived course topics/);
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
  assert.match(admin, /materialCourse\.ambiguous\.some\(function \(candidate\) \{ return String\(candidate\.id\) === String\(courseId\); \}\)/);
  assert.match(admin, /generateForMaterial\(mat, generationCourse\.id, \{ target: job\.target, jobId: job\.id, batchNo: job\.batch_no \}\)/);
});

test('exhausted-job cleanup is batched and cannot block generation queue selection', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const cleanupStart = admin.indexOf('async function cleanupExhaustedQuestionJobs(now)');
  const schedulerStart = admin.indexOf('async function processJobs(req)');
  const claimStart = admin.indexOf('const claimedJobs = []', schedulerStart);
  assert.ok(cleanupStart >= 0 && schedulerStart > cleanupStart);
  assert.ok(claimStart > schedulerStart);
  const cleanup = admin.slice(cleanupStart, schedulerStart);
  assert.match(cleanup, /id=in\.\('/);
  assert.match(cleanup, /flatMap\(function \(job\)/);
  assert.match(cleanup, /method:'PATCH'/);
  assert.match(admin.slice(schedulerStart, claimStart), /background\(cleanupExhaustedQuestionJobs\(now\)/);
  assert.doesNotMatch(admin.slice(schedulerStart, claimStart), /for \(const exhausted of exhaustedJobs\)/);
});

test('question jobs stop retrying after a bounded failure count and preserve failed records for manual review', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /const MAX_JOB_FAILURES = 8/);
  assert.match(admin, /fails >= MAX_JOB_FAILURES/);
  assert.match(admin, /status:exhausted\?'failed':'pending'/);
  assert.match(admin, /retry_at:exhausted\?null:/);
  assert.match(admin, /status:'failed',locked_until:null,retry_at:null/);
  assert.match(admin, /Automatic retries stopped after /);
  assert.match(admin, /qgen_status:exhausted\?'failed':'pending'/);
  assert.match(admin, /retryFails >= MAX_JOB_FAILURES/);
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
  assert.match(r2, /env\.PDF_BUCKET\.get/);
  assert.match(index, /handleR2Upload/);
  assert.match(index, /handleR2Pdf/);
});

test('course question generation uses bounded 50-question batches and structured output', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(adminHtml, /var GQ_BATCH = 50/);
  assert.match(admin, /askQuestionBankWriter\(prompt, \{/);
  assert.match(admin, /maxOutputTokens: Math\.min\(14000, Math\.max\(2600, want \* 260\)\), responseMimeType: 'application\/json', responseSchema: schema/);
  assert.match(admin, /let want = Math\.min\(Math\.max\(parseInt\(b\.count, 10\) \|\| 10, 1\), 50\)/);
  assert.match(admin, /signal: controller\.signal/);
  assert.match(admin, /rotatedGroqCandidates\.slice\(0, 2\)/);
  const askStart = admin.indexOf('async function askGemini(prompt, customBody, options)');
  const askEnd = admin.indexOf('\n}', askStart);
  const askBlock = admin.slice(askStart, askEnd);
  assert.ok(askBlock.indexOf('geminiCall(model, body, fastQuestionBatch ? 9000 : 12000, { fastQuestionBatch: fastQuestionBatch, signal: options && options.signal, diagnosticContext: options && options.diagnosticContext })') < askBlock.indexOf('askGroq(prompt, body)'));
  assert.match(askBlock, /Gemini Flash-Lite is the fast primary writer/);
  assert.match(admin, /response\.status === 429/);
  assert.match(admin, /retry-after/);
  const start = admin.indexOf('async generate_course_questions(req, res, b)');
  const end = admin.indexOf('\n  },', start);
  const generator = admin.slice(start, end);
  assert.match(generator, /materials\?course=eq\./);
  assert.match(generator, /Uploaded course PDF content:/);
  assert.match(generator, /pdfGroupSize = Math\.max\(1, Math\.min\(4, generationConcurrency\(\)\)\)/);
  assert.match(generator, /Promise\.all\(pdfGroup\.map/);
  assert.match(generator, /pdfCharacters < 16000/);
  assert.match(generator, /PARALLEL SHARD/);
  assert.match(generator, /b\.defer_insert !== true/);
  assert.match(admin, /Promise\.allSettled\(shardPromises\)/);
  assert.match(admin, /candidate_rows/);
  assert.match(admin, /const seen = Object\.create\(null\)/);
  assert.match(admin, /uniqueRows\.push\(Object\.assign\(\{\}, row, \{ generation_job_id: job\.id \}\)\)/);
  assert.match(admin, /await jobPatch\(job\.id, \{\s*saved: saved, batch_no: batchNo, empty_batches: empty, fails: 0, error: null,/);
  assert.match(admin, /const budgetMs = Math\.min\(RUN_BUDGET_MS, Math\.max\(15000, requestedBudget\)\)/);
  assert.match(admin, /const shardBudget = Math\.max\(15000, Math\.min\(110000, 120000 - elapsed\)\)/);
  assert.match(admin, /const WORKER_LOCK_MS = 45000/);
  assert.match(generator, /provider_elapsed_ms: providerElapsedMs/);
  assert.match(generator, /validation_elapsed_ms: validationElapsedMs/);
  assert.match(admin, /provider_max_ms/);
  assert.match(admin, /source_max_ms/);
  assert.match(admin, /materialTextInFlight/);
  assert.match(admin, /MATERIAL_TEXT_INFLIGHT_TTL_MS = 45000/);
  assert.match(admin, /PRACTICE_TOPICS_INFLIGHT_TTL_MS = 20000/);
  assert.match(admin, /practiceCourseTopicsInFlight/);
  assert.match(admin, /fastQuestionBatch/);
  assert.match(admin, /withStageTimeout\(actions\.generate_course_questions/);
  assert.match(admin, /const primaryProviders = \[/);
  assert.match(admin, /for \(const entry of primaryProviders\)/);
  assert.match(admin, /controller\.abort\(\)/);
  assert.match(admin, /combineAbortSignals\(requestSignal,/);
  assert.match(admin, /Worker-local controller instead of AbortSignal\.any/);
  assert.match(admin, /timer = setTimeout\(abort, Math\.max\(1000, Number\(timeoutMs\)/);
  assert.match(admin, /combineAbortSignals\(options && options\.signal,/);
  assert.match(admin, /signal: options && options\.signal/);
  assert.match(admin, /function combineAbortSignals\(primarySignal, timeoutMs\)/);
  assert.match(admin, /combineAbortSignals\(requestSignal,/);
  assert.match(admin, /fastQuestionBatch: internalJob \|\| !!b\.job_id/);
  assert.match(admin, /askGemini\(prompt, customBody, options\)/);
  assert.match(admin, /askGroq\(prompt, customBody, signal, diagnosticContext\)/);
  assert.match(admin, /askXkiro\(prompt, customBody\)/);
  assert.match(admin, /askNvidia\(prompt, customBody\)/);
  assert.match(admin, /if \(!fastQuestionBatch && timeLeft\(\) < 12000\) break/);
  assert.match(admin, /fastQuestionBatch \? geminiModels\(\)\.slice\(0, 2\)/);
  assert.match(admin, /course batch performance metric write/);
  assert.match(admin, /withStageTimeout\(insertQuestions\(uniqueRows\), 15000, 'course question database insert'\)/);
  assert.match(admin, /inserted_count: shardInserted/);
  assert.match(admin, /The inserted rows carry generation_job_id/);
  assert.match(admin, /validation_max_ms/);
  assert.match(admin, /insert_ms: insertElapsedMs/);
  assert.match(admin, /question_generation_batch_metrics/);
  assert.match(admin, /batch_metrics: batchMetricRows/);
  assert.match(admin, /elapsed_ms: Date\.now\(\) - batchStartedAt/);
  assert.match(admin, /Question generation performance metric write failed/);
  assert.match(admin, /PDF question generation performance metric write failed/);
  assert.match(admin, /This item is still in use by other records/);
  assert.match(admin, /PDF batch performance metric write/);
  assert.match(admin, /job_kind: 'pdf', batch_no: processed \+ pdfPass/);
  assert.match(admin, /const requestedPdf = Math.min\(50, Math.max\(0, Number\(job\.target\) - beforeCount\)\)/);
  const metricsMigration = await readFile(new URL('../supabase/migrations/20261220050000_question_generation_performance_metrics.sql', import.meta.url), 'utf8');
  assert.match(metricsMigration, /create table if not exists public\.question_generation_batch_metrics/i);
  assert.match(metricsMigration, /create table if not exists public\.question_generation_shard_metrics/i);
  assert.match(metricsMigration, /enable row level security/i);
  assert.match(adminHtml, /Generation performance · recent batches/);
  assert.match(adminHtml, /pqMetrics/);
  assert.match(adminHtml, /questions\/min/);
  assert.match(admin, /All parallel generation shards failed/);
});


test('admin sign-up lists can manage colleges and their departments', async () => {
  const admin = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  const api = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const auth = await readFile(new URL('../signup.html', import.meta.url), 'utf8');
  assert.match(admin, /id: 'colleges'.*table: 'colleges'/);
  assert.match(admin, /id: 'departments'.*table: 'departments'/);
  assert.match(admin, /key: 'college_id'.*lookup: 'colleges'/);
  assert.match(api, /colleges: \{ cols: \['name', 'sort_order', 'is_active'\]/);
  assert.ok(api.includes("departments: { cols: ['school_id', 'faculty_id', 'college_id', 'name', 'sort_order', 'is_active']"));
  assert.match(auth, /'Public Health'/);
});

test('FUNAAB Auth college and department dropdowns use admin-managed live records', () => {
  assert.match(auth, /if \(regSchool\.value === FUNAAB_SCHOOL\) return academics/);
  assert.match(auth, /from\('colleges'\)\.select\('id,name,sort_order'\)/);
  assert.match(auth, /from\('departments'\)\.select\('name,college_id,sort_order'\)/);
  assert.match(auth, /table: 'colleges'/);
  assert.match(auth, /table: 'departments'/);
  assert.doesNotMatch(auth, /\.filter\(col => col\.departments\.length\)/);
  assert.match(academics, /College of Biosciences', \['Biochemistry', 'Microbiology', 'Public Health'/);
});

test('admin exposes college creation and department-to-college assignment', () => {
  assert.match(adminHtml, /id: 'colleges', label: 'Registration Colleges'/);
  assert.match(adminHtml, /id: 'departments', label: 'Departments by College'/);
  assert.match(adminHtml, /key: 'college_id', label: 'College', type: 'select', lookup: 'colleges'/);
  assert.match(adminHtml, /This college appears on the student Auth page/);
});


test('admin dashboard refresh never starts automatic PDF question generation', () => {
  const start = admin.indexOf('async stats(req)');
  const end = admin.indexOf('\n  },', start);
  const block = admin.slice(start, end);
  assert.ok(start >= 0 && end > start, 'stats handler should exist');
  assert.ok(!block.includes('background(sweep())'));
  assert.ok(!block.includes('autoGenerate('));
});

test('assistant uses Groq exclusively without provider fallbacks', () => {
  assert.ok(assistant.includes('PRIME CBT AI Tutor uses Groq exclusively'));
  assert.ok(assistant.includes('groqChatDetailed(env, SUPABASE_URL, providerMessages'));
  assert.ok(assistant.includes('No other AI provider was used'));
  assert.ok(!assistant.includes('openAiStream(env, providerMessages'));
  assert.ok(!assistant.includes('cloudflareAssistantResponse(env, providerMessages'));
  assert.ok(!assistant.includes('geminiVisionStream(env, providerMessages'));
});


test('home dashboard paints cached identity and avatar before network refresh', () => {
  assert.match(home, /if \(sn\.avatar\)[\s\S]*?topAvatarPhoto/);
  assert.match(home, /putSnap\(\{ name: firstName, avatar: photo \|\| '' \}\)/);
});

test('home dashboard waits for Supabase INITIAL_SESSION and preserves sessions on network failure', () => {
  assert.match(home, /await window\.PrimeAuth\.waitForInitialSession\(\)/);
  assert.match(home, /catch \(error\)[\s\S]*?showSessionRecovery\(\)/);
  assert.match(home, /primeSessionRetry/);
  assert.match(home, /appRoot'\)\.classList\.add\('ready'\)/);
  assert.doesNotMatch(home, /Session restore timed out/);
  assert.doesNotMatch(home, /Promise\.race\(\[\s*supabaseClient\.auth\.getSession/);
});


test('home startup tolerates removed optional More and AI card controls', () => {
  assert.match(home, /const moreButton = \$\('moreBtn'\);\s*if \(moreButton && moreSheet\)/);
  assert.match(home, /const aiCard = \$\('aiCard'\);\s*if \(aiCard\)/);
  assert.doesNotMatch(home, /\$\('moreBtn'\)\.addEventListener/);
  assert.doesNotMatch(home, /\$\('aiCard'\)\.href/);
});

test('service worker invalidates old static assets after dashboard recovery deploy', () => {
  assert.match(serviceWorker, /const VERSION = 'v[0-9]+-[a-z0-9-]+'/);
  assert.doesNotMatch(serviceWorker, /v95-wem-topic-counts-catalogue-merge-20261216/);
  assert.match(serviceWorker, /keys\.filter\(\(k\) => !keep\.includes\(k\)\)/);
});

test('worker serves versioned PRIME theme assets after brand rollout', () => {
  assert.ok(workerEntry.includes('/prime-unified-theme.css?v=10'));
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

test('page explanations use OpenAI and Cloudflare before Gemini and respect cooldowns', () => {
  const openai = explainHandler.indexOf('await openAiExplanation(env, prompt, image)');
  const cloudflare = explainHandler.indexOf('await cloudflareExplanation(env, prompt)');
  const gemini = explainHandler.indexOf('const keys = await loadKeys(cfg)');
  assert.ok(openai >= 0 && cloudflare > openai && gemini > cloudflare);
  assert.match(explainHandler, /nextPacificMidnight\(\)/);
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
  assert.match(admin, /function detectMaterialCategory\(/);
  assert.match(admin, /function detectMaterialCourses\(/);
  assert.match(admin, /function splitMaterialTextByCourse\(/);
  assert.match(admin, /function cacheMaterialCourseText\(/);
  assert.match(admin, /extracted_text:normalizedText/);
  assert.match(admin, /sections.some\(function\(section\).*length < 180/);
  assert.match(admin, /material_index_jobs\?on_conflict=material_id/);
  assert.match(admin, /await enqueueMaterialProcessingJob\(reusable\.id,true,shardCourse\.id\)/);
  assert.match(admin, /category === 'Past questions'/);
  assert.match(admin, /qgen_status:'skipped'/);
  assert.match(admin, /target:\s*100/);
  assert.match(admin, /extractMaterialTopicCandidates\(text\)/);
  assert.match(admin, /course_syllabus_topics/);
  assert.match(admin, /material_topics/);
  assert.match(admin, /learning_topics/);
  assert.match(admin, /background\(processUploadedMaterial\(savedId, explicitMaterialCourseId\)\)/);
  assert.match(admin, /explicitMaterialCourseId/);
  assert.match(admin, /source_text: text.slice\(0, 100000\)/);
  assert.match(admin, /target: 100,/);
  assert.match(adminHtml, /label: 'Select Course \(optional — auto-detect if blank\)'/);
  assert.match(adminHtml, /Auto-detect/);
  assert.match(admin, /Past questions/);
  assert.match(adminHtml, /key: 'course_id', type: 'hidden'/);
  assert.match(adminHtml, /materialTopicReview/);
  assert.match(adminHtml, /materialAddTopics/);
  assert.match(adminHtml, /material-topic-lines/);
  assert.match(admin, /groups: groups/);
  assert.match(admin, /unmatched_course_headings/);
  assert.match(admin, /requestedCategory/);
  assert.match(admin, /material_topics_added/);
  assert.match(admin, /scan_material_topics:'materials_add'/);
  assert.match(admin, /import_scanned_material_topics:'materials_add'/);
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
  assert.match(adminHtml, /materialAddTopics/);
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

test('PDF uploads generate 100 source-checked questions per independently sharded course and retry only incomplete runs', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(admin, /QUESTIONS_PER_PDF', '100'/);
  assert.match(admin, /const target = 100;/);
  assert.match(admin, /target: 100,/);
  assert.match(admin, /target: requested/);
  assert.match(admin, /state\.qgen_status !== 'partial'/);
  assert.match(admin, /Extracted topic coverage:/);
  assert.match(adminHtml, /var QUESTIONS_PER_PDF = 100/);
  assert.doesNotMatch(admin, /target: 500/);
  assert.doesNotMatch(adminHtml, /QUESTIONS_PER_PDF = 500/);
});

test('PDF 100-question jobs continue their second 50-question batch in the same worker run', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const runStart = admin.indexOf('async function runJob(req, job, t0, runState)');
  const pdfStart = admin.indexOf("if (job.job_kind === 'pdf')", runStart);
  const courseStart = admin.indexOf('// Recover a completely failed parallel wave', pdfStart);
  const pdfJob = admin.slice(pdfStart, courseStart);
  assert.ok(runStart >= 0 && pdfStart > runStart && courseStart > pdfStart);
  assert.match(pdfJob, /while \(countNow < job\.target && pdfPass < 2 && Date\.now\(\) - t0 < 100000\)/);
  assert.match(pdfJob, /await generateForMaterial\(mat, generationCourse\.id, \{ target: job\.target, jobId: job\.id, batchNo: job\.batch_no \}\)/);
  assert.match(pdfJob, /state\.qgen_status !== 'partial'/);
  assert.match(pdfJob, /batch_no: processed \+ pdfPass/);
  assert.match(pdfJob, /countNow <= beforeCount/);
  assert.match(pdfJob, /Question generation made no further progress/);
});

test('Material similarity checks use normalized fingerprints and a durable background index queue', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../supabase/migrations/20261212233000_material_similarity_and_drive_import.sql', import.meta.url), 'utf8');
  const indexMigration = await readFile(new URL('../supabase/migrations/20261212234500_material_fingerprint_background_queue.sql', import.meta.url), 'utf8');
  assert.match(admin, /function simHash64/);
  const generationStart = admin.indexOf('async function generateForMaterialInner');
  const generationEnd = admin.indexOf('/* ---------- fix old questions', generationStart);
  const generationPath = admin.slice(generationStart, generationEnd);
  assert.doesNotMatch(generationPath, /simHash64\(text\)/);
  assert.match(admin, /const fingerprint = simHash64\(text\)/);
  const fingerprintStart = admin.indexOf('function simHash64');
  const fingerprintEnd = admin.indexOf('\nfunction simHashDistance', fingerprintStart);
  const fingerprint = admin.slice(fingerprintStart, fingerprintEnd);
  assert.match(fingerprint, /sampleStride = Math\.max\(1, Math\.ceil\(sourceCount \/ 4096\)\)/);
  assert.doesNotMatch(fingerprint, /crypto\.createHash/);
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
  assert.match(chat, /submit\(prompt,\{learningMode:true,documentContext:true,courseExplainer:true\}\)/);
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

test('question writer prioritises Gemini and retains the other providers as fallbacks', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function askQuestionBankWriter(prompt, customBody, options)');
  const end = admin.indexOf('\nasync function askGemini', start);
  const writer = admin.slice(start, end);
  assert.match(writer, /\['groq', askGroq\]/);
  assert.match(writer, /\['xkiro', askXkiro\]/);
  assert.match(writer, /\['nvidia', askNvidia\]/);
  assert.match(writer, /\['gemini', askGemini\]/);
  assert.ok(writer.indexOf("['gemini', askGemini]") < writer.indexOf("['groq', askGroq]"));
  assert.match(admin, /gemini-3\.1-flash-lite/);
  assert.match(admin, /geminiKeyCursor = \(geminiKeyCursor \+ keyAttemptLimit\) % usable\.length/);
  assert.match(admin, /const INTERNAL_JOB_GENERATION = Symbol/);
  assert.match(admin, /if \(fastQuestionBatch\) \{[\s\S]{0,1000}askGroq\(prompt, body, options && options\.signal, options && options\.diagnosticContext\)/);
  assert.match(admin, /throw new HttpError\(lastStatus \|\| 503, lastMsg \|\| 'Gemini fast question-generation request returned no answer\.'/);
  assert.match(admin, /\[INTERNAL_JOB_GENERATION\]: true/);
  assert.match(admin, /if \(!inheritedContext \|\| !inheritedContext\.fastQuestionBatch\)/);
  assert.match(admin, /recordShardStage\('context_missing'/);
  assert.match(admin, /Internal question shard is missing its shared generation deadline context/);
  assert.match(admin, /const shardResults = await runCtx\.run\(\{ deadline: Date\.now\(\) \+ shardBudget, fastQuestionBatch: true \}/);
  assert.match(admin, /getPracticeCourseTopicsUncached\(sharedCourse\)/);
  assert.match(admin, /preloaded_practice: sharedPractice/);
  assert.match(admin, /preloaded_course: sharedCourse/);
  assert.match(admin, /preloaded_course_count: sharedCourseCount/);
  assert.match(admin, /preloaded_existing_questions: sharedExistingQuestions/);
  assert.match(admin, /preloaded_existing_keys: Object\.assign\(Object\.create\(null\), sharedExistingKeys\)/);
  assert.match(admin, /preloaded_existing_stems: sharedExistingStems\.slice\(0\)/);
  assert.match(admin, /const sharedExistingKeys = Object\.create\(null\)/);
  assert.match(admin, /recordShardStage\('existing_questions_start'\)/);
  assert.match(admin, /recordShardStage\('existing_questions_success'/);
  assert.match(admin, /preloaded_topics: sharedTopics/);
  assert.match(admin, /preloaded_topic_ids: sharedTopicIds/);
  assert.match(admin, /preloaded_lessons: sharedLessons/);
  assert.match(admin, /preloaded_topic_source: sharedTopicSource/);
  assert.match(admin, /Number\.isFinite\(Number\(b\.preloaded_course_count\)\)/);
  assert.match(admin, /preloaded_pdf_parts: sharedPdfParts/);
  assert.match(admin, /material_processing_cache\?material_id=in\.\(/);
  assert.match(admin, /source_signature/);
  assert.match(admin, /stage: 'batch_prepared'/);
  assert.match(admin, /const shardPromises = \[\]/);
  assert.match(admin, /for \(let shard = 0; shard < shardSizes\.length; shard\+\+\)/);
  assert.match(admin, /return await pending\.promise/);
  assert.match(admin, /fastQuestionBatch: true/);
  assert.match(admin, /const keyAttemptLimit = hasInlineData \? Math\.min\(usable\.length, 16\) : Math\.min\(usable\.length, fastQuestionBatch \? 2 : 3\)/);
});

test('Gemini quota and temporary model failures advance to the next configured model', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function askGemini(prompt, customBody, options)');
  const end = admin.indexOf('\nasync function ', start + 20);
  const gemini = admin.slice(start, end);
  assert.match(gemini, /if \(res\.status === 429\) \{[\s\S]*?continue;/);
  assert.match(gemini, /if \(res\.status === 503\) \{[\s\S]*?continue;/);
});

test('PDF generation persists question counts after each successful batch', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /function reportProgress\(\)/);
  assert.match(admin, /qgen_count: count/);
  assert.match(admin, /body: \{ saved: count, updated_at:/);
  assert.match(admin, /locked_until: new Date\(Date\.now\(\) \+ JOB_LOCK_MS\)/);
  assert.match(admin, /await reportProgress\(\)/);
  assert.match(admin, /const need = Math\.min\(target - have, 50\)/);
  assert.match(admin, /count: shardSize/);
  assert.match(admin, /Promise\.allSettled\(shardPromises\)/);
  assert.match(admin, /stats\.saved >= need && total < target/);
  assert.match(admin, /generateForMaterial\(mat, generationCourse\.id, \{ target: job\.target, jobId: job\.id, batchNo: job\.batch_no \}\)/);
});

test('question writer keeps each Gemini key attempt short enough to rotate the pool', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function askGemini(prompt, customBody, options)');
  const end = admin.indexOf('\nasync function ', start + 20);
  const writer = admin.slice(start, end);
  assert.match(writer, /geminiCall\(model, body, fastQuestionBatch \? 9000 : 12000, \{ fastQuestionBatch: fastQuestionBatch, signal: options && options\.signal, diagnosticContext: options && options\.diagnosticContext \}\)/);
});

test('question provider attempts have a hard timeout within the job runtime budget', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function askQuestionBankWriter(prompt, customBody, options)');
  const end = admin.indexOf('\nasync function askGemini', start);
  const writer = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(writer, /Math\.min\(fastQuestionBatch \? 25000 : 45000, timeLeft\(\) - 5000\)/);
  assert.match(writer, /withStageTimeout\(call\(prompt, customBody\), providerTimeout, 'question-bank ' \+ name\)/);
});

test('question shard telemetry cannot block the serialized insert queue', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const metricWriter = admin.slice(admin.indexOf('function persistQuestionShardMetric'), admin.indexOf('function recordQuestionGenerationShardMetric'));
  assert.match(metricWriter, /background\(write\)/);
  assert.match(metricWriter, /return Promise\.resolve\(\)/);
  assert.doesNotMatch(metricWriter, /return write/);
});

test('course jobs resume partial 50-question batches within the same scheduler invocation', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /const runClaimedJob = async function \(job\)/);
  assert.match(admin, /if \(job\.job_kind === 'pdf'\) return runJob\(req, job, started\)/);
  assert.match(admin, /for \(let pass = 0; pass < 3 && Date\.now\(\) - started < 100000; pass\+\+\)/);
  assert.match(admin, /await runJob\(req, current, started, runState\)/);
  assert.match(admin, /if \(saved < Number\(job\.target\)\) return/);
  assert.match(admin, /const taggedSaved = await count\('questions'/);
  assert.match(admin, /background\(jobPatch\(job\.id, \{/);
  assert.match(admin, /savedNow >= Number\(refreshed\.target\)/);
  assert.match(admin, /Continuing partial course job within the same scheduler invocation/);
});

test('course generation bounds supplemental PDF extraction to one parallel wave', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /material_processing_cache\?material_id=in\.\(/);
  assert.match(admin, /source_signature/);
  assert.doesNotMatch(admin.slice(admin.indexOf('async function runJob(req, job, t0, runState)'), admin.indexOf('async function cleanupExhaustedQuestionJobs')), /loadMaterialTextUncached\(material\)/);
  assert.match(admin, /Course topics and published lessons are the primary sources/);
  assert.match(admin, /never download or parse course PDFs inside a time-critical generation job/);
});

test('Question queue limits concurrent jobs to protect provider rate limits', () => {
  assert.match(admin, /setting\('QUESTION_JOB_CONCURRENCY', '3'\)/);
  assert.match(admin, /setting\('PDF_JOB_CONCURRENCY', '1'\)/);
  assert.match(admin, /select=id,job_kind&status=eq\.running/);
  assert.match(admin, /const activePdf = busy\.filter/);
  assert.match(admin, /job\.job_kind === 'pdf' && claimedPdf >= maxPdfParallel/);
  assert.match(admin, /function generationConcurrency\(\) \{ return Math\.min\(Math\.max\(parseInt\(setting\('GEN_CONCURRENCY', '4'\), 10\) \|\| 4, 1\), 4\); \}/);
  assert.match(admin, /let groqKeyCursor = 0/);
  assert.match(admin, /const JOB_LOCK_MS = RUN_BUDGET_MS \+ 10000/);
  assert.match(admin, /const COURSE_JOB_LOCK_MS = RUN_BUDGET_MS \+ 30000/);
  assert.match(admin, /job\.job_kind === 'pdf' \? JOB_LOCK_MS : COURSE_JOB_LOCK_MS/);
  assert.match(admin, /const WORKER_LOCK_MS = 45000/);
  assert.match(admin, /Date\.now\(\) \+ WORKER_LOCK_MS/);
  assert.doesNotMatch(admin, /setInterval\(/, 'scheduled queue workers must not depend on request-context timers');
});

test('Question jobs run every minute while Community sync runs on odd minutes', async () => {
  const worker = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');
  const config = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const start = worker.indexOf('if (controller.cron === "* * * * *")');
  const end = worker.indexOf('if (controller.cron === "0 7 * * *")', start);
  const minuteCron = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(minuteCron, /action: "run_jobs"/);
  assert.ok(minuteCron.indexOf('action: "run_jobs"') < minuteCron.indexOf('getUTCMinutes() % 2 === 1'));
  assert.match(minuteCron, /runCommunityNewsSync\(env\)/);
  assert.doesNotMatch(minuteCron, /getUTCMinutes\(\) % 2 === 0/);
  assert.doesNotMatch(config, /"\*\/2 \* \* \* \*"/, 'the duplicate every-two-minute trigger must be removed');
});
test('background stage timeouts use an independent timer race and Supabase requests unwind', () => {
  const block = admin.match(/function withStageTimeout\([\s\S]*?\n\}/);
  assert.ok(block, 'withStageTimeout helper should exist');
  assert.match(block[0], /setTimeout\(function \(\)/);
  assert.match(block[0], /clearTimeout\(timer\)/);
  assert.match(block[0], /Promise\.resolve\(promise\)\.then/);
  assert.match(admin, /withStageTimeout\(fetch\(supabaseUrl\(\) \+ path/);
  assert.match(admin, /controller\.abort\(\)/);
});

test('Legacy material downloads have bounded request and body-read timeouts', () => {
  assert.match(admin, /fetch\(mat\.file_url, \{ signal: AbortSignal\.timeout\(25000\) \}\)/);
  assert.match(admin, /withStageTimeout\(dl\.arrayBuffer\(\), 45000, 'material file download'\)/);
});

test('Admin processing queue keeps its controls aligned with the black and burnt-orange theme', () => {
  assert.match(adminHtml, /data-pq-filter="active"/);
  assert.match(adminHtml, /background:#C65D1E/);
  assert.doesNotMatch(adminHtml, /background: #06142E !important/);
  assert.doesNotMatch(adminHtml, /color: #62F5D0 !important/);
});

test('Question generation rotates Gemini keys across concurrent batches', () => {
  assert.match(admin, /let geminiKeyCursor = 0/);
  assert.match(admin, /const startAt = usable\.length \? \(geminiKeyCursor % usable\.length\)/);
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
  assert.match(chat, /submit\(scanPrompt,\{learningMode:true,documentContext:true,courseExplainer:true,image:pageImage\}\)/);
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
  assert.match(provider, /if \(response\.status === 400 && \/voice\/i\.test\(message\)\) continue/);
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
  assert.match(provider, /enabled=eq\.false/);
  assert.match(provider, /enabled: true, last_error: null/);
  assert.match(provider, /if \(stale\.length\) cache\.clear\(\)/);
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
  assert.doesNotMatch(cbtPage, /Retake payloads already contain the answer key/);
  assert.doesNotMatch(cbtPage, /q\.correct_index !== undefined && q\.correct_index !== null/);
  assert.match(cbtPage, /check_practice_answer_feedback/);
  assert.match(cbtPage, /feedback\.selected_index === i/);
  assert.match(cbtPage, /S\.feedbackLoading\[q\.id\] = i/);
  assert.match(cbtPage, /const instant = false/);
});


test('Basic answer feedback keeps correctness but withholds Premium explanations', () => {
  assert.match(basicConcurrencyMigration, /pg_advisory_xact_lock/);
  assert.match(basicConcurrencyMigration, /Basic practice sessions are limited to 10 questions/);
  assert.match(basicExplanationMigration, /detailed_answer_explanations/);
  assert.match(basicExplanationMigration, /case when v_show_explanation then/);
});


test('Basic students do not see the full Mock Exam entry point', () => {
  assert.match(practiceHtml, /MODES\.filter\(m => m\.route !== 'Mock Exam' \|\| premiumFeatureFlags\.full_mock_exams === true\)/);
  assert.match(practiceHtml, /hasFullMockAccess/);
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
  assert.match(insert, /delete c\.source_quote/);
  assert.match(insert, /course-syllabus questions legitimately have no PDF/);
});


test('legacy STA 201 material codes resolve to the canonical FUNAAB STS 201 course', () => {
  assert.match(admin, /rawWant === 'sta 201' \? 'sts 201' : rawWant/);
  assert.match(admin, /Re-resolve every PDF's course at execution time/);
});


test('Gemini region errors try the second bounded fast model before Groq fallback', () => {
  assert.match(admin, /locationUnsupportedAttempts \+= 1/);
  assert.match(admin, /fastQuestionBatch && locationUnsupportedAttempts < modelCandidates\.length/);
  assert.match(admin, /fallback_reason: 'gemini_region_restriction'/);
  assert.match(admin, /!groqAttempted && timeLeft\(\) > 8000/);
});


test('internal course-generation shards enforce their own deadline and emit per-shard stage diagnostics', () => {
  assert.match(admin, /if \(!inheritedContext \|\| !inheritedContext\.fastQuestionBatch\)/);
  assert.match(admin, /recordShardStage\('context_missing'/);
  assert.match(admin, /Internal question shard is missing its shared generation deadline context/);
  assert.match(admin, /const shardResults = await runCtx\.run\(\{ deadline: Date\.now\(\) \+ shardBudget, fastQuestionBatch: true \}/);
  assert.match(admin, /fastQuestionBatch \? geminiModels\(\)\.slice\(0, 2\)/);
  assert.match(admin, /\['gemini', function \(signal\)/);
  assert.match(admin, /\['groq', function \(signal\) \{ return askGroq\(prompt, customBody, signal, diagnosticContext\); \}, 12000\]/);
  assert.match(admin, /const primaryProviders = \[/);
  assert.match(admin, /for \(const entry of primaryProviders\)/);
  assert.match(admin, /parallel course question shard/);
  assert.match(admin, /course batch performance metric write/);
  assert.match(admin, /question_generation_shard_metrics/);
  assert.match(admin, /function recordQuestionGenerationShardMetric\(row\)/);
  assert.match(admin, /background\(write\)/);
  assert.match(admin, /recordShardStage\('source_start'\)/);
  assert.match(admin, /const recordShardStage = function \(stage, extra\)/);
  assert.doesNotMatch(admin, /await recordShardStage\(/);
  assert.match(admin, /recordShardStage\('provider_start', \{ provider: internalJob \? 'fast-batch' : 'interactive' \}\)/);
  assert.match(admin, /recordShardStage\('provider_success'/);
  assert.match(admin, /recordShardStage\('topic_filter_start'/);
  assert.match(admin, /recordShardStage\('topic_filter_success'/);
  assert.match(admin, /recordShardStage\('lesson_ids_resolved'/);
  assert.match(admin, /recordShardStage\('validated'/);
  assert.match(admin, /recordShardStage\('failed'/);
  assert.match(admin, /stage: 'insert_success'/);
  assert.match(admin, /stage: 'provider_attempt_start'/);
  assert.match(admin, /stage: 'provider_attempt_success'/);
  assert.match(admin, /stage: 'provider_attempt_failed'/);
  assert.match(admin, /job_batch_no: batchNo/);
});


test('fast 50-question batches rotate a second Gemini key and recover partial shard waves in-run', () => {
  assert.match(admin, /const keyAttemptLimit = hasInlineData \? Math\.min\(usable\.length, 16\) : Math\.min\(usable\.length, fastQuestionBatch \? 2 : 3\)/);
  assert.match(admin, /let noProgressRetries = 0/);
  assert.match(admin, /noProgressRetries <= 1 && Date\.now\(\) - t0 < 80000/);
  assert.match(admin, /retrying a zero-save shard wave immediately/);
  assert.match(admin, /await sleep\(1200\);\s*continue;/);
  assert.match(admin, /Keep every valid shard result and immediately start another wave for the/);
  assert.match(admin, /Do not park a partially completed job until the next cron/);
  assert.match(admin, /const shardCount = Math\.ceil\(requested \/ 17\)/);
  assert.match(admin, /return Math\.min\(19, Math\.ceil\(requested \/ shardCount\) \+ 2\)/);
  assert.match(admin, /const remainingSlots = Math\.max\(0, requested - inserted\)/);
  assert.match(admin, /if \(uniqueRows\.length >= remainingSlots\) return/);
  assert.match(admin, /preloaded_existing_keys: Object\.assign\(Object\.create\(null\), sharedExistingKeys\)/);
  assert.match(admin, /preloaded_existing_stems: sharedExistingStems\.slice\(0\)/);
  assert.match(admin, /let cachedJobSource = runState\.cachedJobSource \|\| null/);
  assert.match(admin, /if \(!cachedJobSource\) \{/);
  assert.match(admin, /reuse them when a partial batch needs/);
  assert.match(admin, /Refresh deduplication data for every batch/);
  assert.match(admin, /const jobPatch = async function \(id, body\)/);
  assert.match(admin, /question job state checkpoint/);
  assert.match(admin, /for \(let attempt = 0; attempt < 2; attempt\+\+\)/);
  assert.match(admin, /background\(jobPatch\(job\.id, \{/);
  assert.match(admin, /Return after one course batch/);
  assert.match(admin, /batch_no: batchNo \* 3 \+ shard/);  assert.match(admin, /if \(fastQuestionBatch\)[\s\S]{0,900}askGroq\(prompt, body, options && options\.signal, options && options\.diagnosticContext\)/);
});

test('late course-generation shards cannot insert after their job leaves running state', () => {
  assert.match(admin, /if \(!cur \|\| cur\.status !== 'running'\) return/);
  assert.match(admin, /question_jobs\?id=eq\.' \+ enc\(job\.id\) \+ '&status=eq\.running&select=id/);
  assert.match(admin, /Skipped late question shard insert because its job is no longer running/);
});

test('Groq provider fetch receives the parallel-shard cancellation signal', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function askGroqUnqueued(prompt, customBody, requestSignal, diagnosticContext)');
  const end = admin.indexOf('\nasync function ', start + 20);
  const writer = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(writer, /signal: combineAbortSignals\(requestSignal,/);
  assert.match(writer, /Math.min\(16000, Math.max\(timeLeft\(\) - 5000, 5000\)\)/);
});

test('course job continuations reuse prepared sources and advance the preloaded course count', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /async function runJob\(req, job, t0, runState\)/);
  assert.match(admin, /let cachedJobSource = runState\.cachedJobSource \|\| null/);
  assert.match(admin, /runState\.cachedJobSource = cachedJobSource/);
  assert.match(admin, /savedAtSourceStart: saved/);
  assert.match(admin, /preloaded_course_count: sharedCourseCount \+ Math\.max\(0, saved - Number\(cachedJobSource\.savedAtSourceStart \|\| 0\)\)/);
  assert.match(admin, /const runState = \{\};[\s\S]{0,500}await runJob\(req, current, started, runState\)/);
});

test('Groq structured-output schema validation failures retry once in JSON-object mode', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function askGroqUnqueued(prompt, customBody, requestSignal, diagnosticContext)');
  const end = admin.indexOf('\nasync function ', start + 20);
  const writer = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(writer, /response\.status === 400 && requestBody\.response_format && requestBody\.response_format\.type === 'json_schema'/);
  assert.match(writer, /response_format: \{ type: 'json_object' \}/);
  assert.match(writer, /provider_json_mode_fallback/);
  assert.match(writer, /if \(unwrapArray\)/);
});

test('provider calls are invoked only after their hard timeout is armed', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function askQuestionBankWriter(prompt, customBody, options)');
  const end = admin.indexOf('\nasync function askGemini', start);
  const writer = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(writer, /withStageTimeout\(\s*function \(\) \{ return entry\[1\]\(controller\.signal\); \},\s*entry\[2\]/);
  const fastStart = writer.indexOf('if (fastQuestionBatch) {');
  const standardStart = writer.indexOf('for (const entry of providers)', fastStart);
  const fastWriter = writer.slice(fastStart, standardStart);
  assert.ok(fastStart >= 0 && standardStart > fastStart);
  assert.match(fastWriter, /const primaryProviders = \[/);
  assert.match(fastWriter, /18000[\s\S]*?12000[\s\S]*?fast provider/);
  assert.doesNotMatch(fastWriter, /askXkiro|askNvidia/);
  assert.match(fastWriter, /Fast question-generation providers failed/);
  assert.match(writer, /18000[\s\S]*?12000[\s\S]*?fast provider/);
});

test('provider cancellation reaches Gemini and Groq key-pool lookups', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.ok(admin.includes('function getKeys(requestSignal)'));
  assert.ok(admin.includes('await getKeys(options && options.signal)'));
  const groqStart = admin.indexOf('async function askGroqUnqueued(prompt, customBody, requestSignal, diagnosticContext)');
  const groqEnd = admin.indexOf('\nasync function ', groqStart + 20);
  const groqWriter = admin.slice(groqStart, groqEnd);
  assert.ok(groqStart >= 0 && groqEnd > groqStart);
  assert.ok(groqWriter.includes('{ signal: requestSignal }'));
  const sbStart = admin.indexOf('async function sb(path, opts)');
  const sbEnd = admin.indexOf('\nfunction ', sbStart + 20);
  const sbWriter = admin.slice(sbStart, sbEnd);
  assert.ok(sbStart >= 0 && sbEnd > sbStart);
  assert.ok(sbWriter.includes('const requestSignal = opts.signal || null'));
  assert.ok(sbWriter.includes("requestSignal.addEventListener('abort'"));
});


test('multi-course material text splits isolated course sections without code-prefix collisions', async () => {
  const lines = [
    'WMA 201',
    'Introduction to quantitative methods and measurement in agriculture.',
    'This section covers descriptive statistics, probability distributions, sampling methods, regression analysis, correlation, hypothesis testing, and interpretation of experimental results.',
    'Students will calculate measures of central tendency and dispersion, select suitable statistical tests, and explain the meaning of confidence intervals in research.',
    'WMA 2010 is a different course code and must not be mistaken for WMA 201.',
    'STS 201',
    'Introduction to soil science, soil formation, and the physical properties of agricultural soils.',
    'This section covers soil texture, soil structure, water retention, soil air, soil temperature, bulk density, porosity, and the relationship between soil properties and crop productivity.',
    'Students will examine soil profiles, explain weathering processes, classify soil particles, and relate soil management practices to sustainable agricultural production.',
    'DTS 105',
    'Fundamentals of data and digital technology in modern organisations.',
    'This section covers data representation, information systems, computer hardware, software applications, digital communication, database concepts, information security, and responsible technology use.',
    'Students will distinguish data from information, describe basic computing systems, explain database organisation, and identify safe practices for handling digital information.'
  ];
  const parsed = { text: lines.join('\n') };
  assert.ok(parsed.text.includes('WMA 201') && parsed.text.includes('STS 201') && parsed.text.includes('DTS 105'));
  const normalizerStart = admin.indexOf('const normText = function (s) {');
  const normalizerEnd = admin.indexOf('\n', normalizerStart);
  const splitterStart = admin.indexOf('function splitMaterialTextByCourse(documentText, courses) {');
  const splitterEnd = admin.indexOf('\n}\n', splitterStart);
  const normalizer = admin.slice(normalizerStart, normalizerEnd).trim();
  const splitter = admin.slice(splitterStart, splitterEnd + 2);
  assert.ok(normalizer && splitter, 'production course splitter and normalizer must be available');
  const split = vm.runInNewContext(normalizer + ';' + splitter + '; splitMaterialTextByCourse');
  const courses = [
    { id: 'wma-201', code: 'WMA 201', title: 'Work Measurement and Analysis' },
    { id: 'sts-201', code: 'STS 201', title: 'Soil Science' },
    { id: 'dts-105', code: 'DTS 105', title: 'Digital Technology' }
  ];
  const sections = split(parsed.text, courses);
  assert.deepEqual(Array.from(sections, section => section.course.code), ['WMA 201', 'STS 201', 'DTS 105']);
  assert.ok(sections.every(section => section.text.length >= 180), 'every course must have enough isolated text to process');
  assert.ok(!sections[0].text.includes('STS 201'));
  assert.ok(!sections[1].text.includes('DTS 105'));
  assert.ok(sections[0].text.includes('WMA 2010 is a different course code'));
});


test('material auto-classification correctly separates course outlines, past papers, and study PDFs', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const normalizerStart = admin.indexOf('const normText = function (s) {');
  const normalizerEnd = admin.indexOf('\n', normalizerStart);
  const pastStart = admin.indexOf('function isPastQuestionCategory(value) {');
  const pastEnd = admin.indexOf('\n}', pastStart) + 2;
  const detectStart = admin.indexOf('function detectMaterialCategory(mat, documentText) {');
  const detectEnd = admin.indexOf('\n}', detectStart) + 2;
  assert.ok(normalizerStart >= 0 && normalizerEnd > normalizerStart && pastEnd > pastStart && detectEnd > detectStart);
  const normalizer = admin.slice(normalizerStart, normalizerEnd);
  const past = admin.slice(pastStart, pastEnd);
  const detect = admin.slice(detectStart, detectEnd);
  const classify = vm.runInNewContext(normalizer + ';' + past + ';' + detect + '; detectMaterialCategory');
  assert.equal(classify({title:'WMA 201 Course Outline',material_type:'PDF'}, 'WMA 201 Course Outline\nTopics to be covered'), 'Course Outline');
  assert.equal(classify({title:'STS 201 Past Questions',material_type:'PDF'}, 'STS 201\nPast examination questions and answers'), 'Past questions');
  assert.equal(classify({title:'AGR 201 Summary and Past Questions',material_type:'PDF'}, 'AGR 201 lecture summary and revision notes'), 'Study Material');
  assert.equal(classify({title:'CHM 102',category:'Past questions',material_type:'PDF'}, 'CHM 102 examination paper'), 'Past questions');
  assert.equal(classify({title:'DTS 105 Lecture Notes',material_type:'PDF'}, 'DTS 105 digital systems and data processing'), 'Study Material');
});

test('student course library separates Past Questions and never extracts topics from question papers', async () => {
  const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
  assert.match(learn, /select\('id,title,course,category,file_url,topic,created_at'\)/);
  assert.match(learn, /appendGroup\('Study PDFs',studyMaterials/);
  assert.match(learn, /appendGroup\('Past Questions',pastQuestions/);
  assert.match(learn, /const studyMaterials=courseMaterials\.filter\(m=>!isPastQuestionMaterial\(m\)\)/);
  const loaderStart = learn.indexOf('async function loadCoursePdfMaterials()');
  const loaderEnd = learn.indexOf('const topicCacheKey', loaderStart);
  const loader = learn.slice(loaderStart, loaderEnd);
  assert.ok(loaderStart >= 0 && loaderEnd > loaderStart);
  assert.match(loader, /const ids=studyMaterials\.map/);
  assert.match(loader, /for\(const m of studyMaterials\)/);
  assert.doesNotMatch(loader, /for\(const m of courseMaterials\)/);
});


test('PDF question generation never marks a material complete below its configured target', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function generateForMaterialInner');
  const end = admin.indexOf('/* ---------- fix old questions', start);
  const writer = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(writer, /} else if \(total < target\)/);
  assert.match(writer, /status = 'failed';/);
  assert.match(writer, /Only ' \+ total \+ ' source-supported questions have been saved out of ' \+ target/);
  assert.doesNotMatch(writer, /This file only supports about .*good questions/);
});

test('Past Questions classification in the student library is driven by the saved category, not a mixed study-material title', async () => {
  const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
  const start = learn.indexOf('function isPastQuestionMaterial(material)');
  const end = learn.indexOf('\nfunction renderCoursePdfMaterials', start);
  const classifier = learn.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(classifier, /material\?\.category/);
  assert.doesNotMatch(classifier, /material\?\.title/);
});


test('Past Questions are blocked from both manual PDF queueing and legacy generation jobs', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const queueStart = admin.indexOf('async queue_pdf_generation');
  const queueEnd = admin.indexOf('async job_status', queueStart);
  const queue = admin.slice(queueStart, queueEnd);
  const generatorStart = admin.indexOf('async function generateForMaterialInner');
  const generatorEnd = admin.indexOf('/* ---------- fix old questions', generatorStart);
  const generator = admin.slice(generatorStart, generatorEnd);
  assert.ok(queueStart >= 0 && queueEnd > queueStart);
  assert.ok(generatorStart >= 0 && generatorEnd > generatorStart);
  assert.match(queue, /select=id,title,course,category,file_url/);
  assert.match(queue, /classified as Past Questions/);
  assert.match(generator, /Guard legacy or manually queued jobs too/);
  assert.match(generator, /qgen_status: 'skipped'/);
});


test('Past Questions are excluded from shared course generation and Practice topic-source material lists', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /sharedPdfRows = sharedCourse\.code[\s\S]{0,450}select=id,title,category,file_url,file_hash,material_type[\s\S]{0,300}!isPastQuestionCategory\(m\.category\)/);
  assert.match(admin, /const pdfRows = preloadedPdfParts[\s\S]{0,700}select=id,title,category,file_url,material_type[\s\S]{0,300}!isPastQuestionCategory\(m\.category\)/);
  assert.match(admin, /select=id,title,category&limit=1000/);
  assert.match(admin, /if\(isPastQuestionCategory\(m\.category\)\)return false/);
});


test('Material processing persists the 100-question target and zero-question Past Questions target', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  assert.match(admin, /qgen_target:category==='Past questions'\?0:100/);
  assert.match(admin, /qgen_status:'skipped',qgen_count:preservedQuestions,qgen_target:0/);
  assert.match(admin, /target:m\.qgen_target==null\?100:Number\(m\.qgen_target\)/);
});


test('material type detection keeps mixed summary-and-past-question packs as Study Material', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const normalizerStart = admin.indexOf('const normText = function (s) {');
  const normalizerEnd = admin.indexOf('\n', normalizerStart);
  const helperStart = admin.indexOf('function isPastQuestionCategory(value) {');
  const helperEnd = admin.indexOf('\n}', helperStart) + 2;
  const classifierStart = admin.indexOf('function detectMaterialCategory(mat, documentText) {');
  const classifierEnd = admin.indexOf('\nfunction findMaterialCourseMentions', classifierStart);
  const source = [
    admin.slice(normalizerStart, normalizerEnd),
    admin.slice(helperStart, helperEnd),
    admin.slice(classifierStart, classifierEnd)
  ].join('\n') + '\n({detectMaterialCategory})';
  const { detectMaterialCategory } = vm.runInNewContext(source);
  assert.equal(detectMaterialCategory({category:'PDF',title:'AGR 201 Summary & Past Questions'}, 'Course summary and worked examples.'), 'Study Material');
  assert.equal(detectMaterialCategory({category:'PDF',title:'CHM 104 Past Questions'}, 'Question 1. Select the correct option.'), 'Past questions');
  assert.equal(detectMaterialCategory({category:'Past questions',title:'CHM 104 Notes'}, 'Lecture notes and exercises.'), 'Past questions');
  assert.equal(detectMaterialCategory({category:'PDF',title:'CHM 104 Course Outline'}, 'Topics to be covered.'), 'Course Outline');
});


test('material progress does not display a done status when fewer than 100 questions are linked', async () => {
  const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  assert.match(adminHtml, /qDone=q>=target/);
  assert.match(adminHtml, /qFail=m\.qgen_status==='failed'\|\|\(m\.qgen_status==='done'&&q<target\)/);
});


test('fast question provider attempts record key lookup, HTTP response, body parsing, and terminal outcome', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function askQuestionBankWriter(prompt, customBody, options)');
  const end = admin.indexOf('async function askGemini', start);
  const writer = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(writer, /stage: 'provider_attempt_start'/);
  assert.match(writer, /stage: 'provider_attempt_success'/);
  assert.match(writer, /stage: 'provider_attempt_failed'/);
  assert.match(writer, /diagnosticContext: diagnosticContext/);
  assert.match(admin, /stage: 'provider_key_lookup_start'/);
  assert.match(admin, /stage: 'provider_key_lookup_success'/);
  assert.match(admin, /stage: 'provider_http_start'/);
  assert.match(admin, /stage: 'provider_http_response'/);
  assert.match(admin, /stage: 'provider_body_parsed'/);
  assert.match(admin, /withStageTimeout\(res\.json\(\)/);
})

test('provider diagnostics are compacted to stay within Worker subrequest limits', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const helperStart = admin.indexOf('const providerTraceStates = new Map()');
  const helperEnd = admin.indexOf('/* ---------- run locks ---------- */', helperStart);
  const helper = admin.slice(helperStart, helperEnd);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  assert.match(helper, /providerTraceStages/);
  assert.match(helper, /retainedShardMetricStages/);
  assert.match(helper, /stage === 'provider_attempt_start'/);
  assert.match(helper, /events: \[providerTraceEvent\(row\)\]/);
  assert.match(helper, /provider_trace: trace/);
  assert.match(helper, /return persistQuestionShardMetric\(terminalRow\)/);
  assert.match(helper, /if \(!retainedShardMetricStages\.has\(stage\)\) return Promise\.resolve\(\)/);
  assert.doesNotMatch(helper, /'shard_dispatch'.*'provider_attempt_start'/s);
  const migration = await readFile(new URL('../supabase/migrations/20261220101000_question_provider_trace_compaction.sql', import.meta.url), 'utf8');
  assert.match(migration, /add column if not exists provider_trace jsonb/i);

  assert.match(admin, /geminiModels\(\)\.slice\(0, 2\)/);
  assert.match(admin, /let groqRequestQueue = Promise\.resolve\(\)/);
  assert.match(admin, /let groqCooldownUntil = 0/);
  assert.match(admin, /tokens per minute|\bTPM\b/i);
  assert.match(admin, /for \(const entry of primaryProviders\)/);
  assert.doesNotMatch(admin, /Promise\.any\(attempts\)/);
});;


test('question jobs reconcile committed progress after interruption and fence cancelled jobs', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../supabase/migrations/20261220103000_question_job_progress_recovery.sql', import.meta.url), 'utf8');
  const runStart = admin.indexOf('async function runJob(req, job, t0, runState)');
  const runEnd = admin.indexOf('async function cleanupExhaustedQuestionJobs', runStart);
  const runJob = admin.slice(runStart, runEnd);
  const schedulerStart = admin.indexOf('async function processJobs(req)');
  const schedulerEnd = admin.indexOf('async function processMaterialIndexJobs', schedulerStart);
  const scheduler = admin.slice(schedulerStart, schedulerEnd);

  assert.ok(runStart >= 0 && runEnd > runStart);
  assert.match(admin, /status=eq\.running/);
  assert.match(runJob, /generation_job_id=eq\.' \+ enc\(job\.id\)/);
  assert.match(runJob, /const taggedSaved = await safeCount\('questions', '&generation_job_id=eq\.'/);
  assert.match(runJob, /const reconciledSaved = Math\.min\(Number\(job\.target\)/);
  assert.match(runJob, /Object\.assign\(\{\}, row, \{ generation_job_id: job\.id \}\)/);
  assert.match(runJob, /jobExistingQuestions/);
  assert.match(scheduler, /order=updated_at\.asc&limit=100/);
  assert.match(migration, /add column if not exists generation_job_id uuid/i);
  assert.match(migration, /questions_generation_job_id_idx/);
  assert.match(runJob, /permanentSourceFailure/);
});


test('admin generation queue exposes verified progress, provider summaries, and shard diagnostics', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const page = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
  const start = admin.indexOf('async job_status(req)');
  const end = admin.indexOf('async cancel_jobs(req)', start);
  const status = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(status, /saved_verified/);
  assert.match(status, /progress_mismatch/);
  assert.match(status, /legacy_unlinked/);
  assert.match(status, /question_generation_shard_metrics/);
  assert.match(status, /provider_summary/);
  assert.match(status, /provider_attempt_success/);
  assert.match(status, /provider_attempt_failed/);
  assert.match(status, /shard_metrics: shardMetricRows/);
  assert.match(page, /pqProviderSummary/);
  assert.match(page, /pqShardMetrics/);
  assert.match(page, /Progress mismatch/);
  assert.match(page, /saved_verified/);
});


test('question scheduler self-seeds its singleton lease and bounds stuck generation shards', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function processJobs(req)');
  assert.ok(start >= 0);
  const scheduler = admin.slice(start);
  assert.match(scheduler, /question_job_worker_lock\?on_conflict=id/);
  assert.match(scheduler, /resolution=ignore-duplicates,return=minimal/);
  assert.match(admin, /Math\.min\(60000, shardBudget - 5000\)/);
});

test('fast Groq fallback caps completion tokens to avoid the 8k TPM request ceiling', () => {
  assert.match(admin, /max_completion_tokens: Math\.min\(Math\.max\(Number\(generation\.maxOutputTokens\) \|\| 9000, 256\), diagnosticContext \? 6000 : 16000\)/);
});

test('structured question schema allows extracted material topic labels', () => {
  assert.match(admin, /topic: \{ type: 'STRING' \}/);
});

test('PDF question generation preserves source-grounded questions and links exact topic matches when available', async () => {
  const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
  const start = admin.indexOf('async function generateForMaterialInner');
  const end = admin.indexOf('/* ---------- fix old questions', start);
  const generator = admin.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(generator, /const topicByName = new Map/);
  assert.match(generator, /topicCoverage\.length \? '- Every question must include a/);
  assert.match(generator, /topicByName\.get\(requestedTopic\)/);
  assert.match(generator, /topicMatches\.length === 1/);
  assert.match(generator, /lastIndexOf\(heading, quoteAt\)/);
  assert.match(generator, /const stopWords = new Set/);
  assert.match(generator, /ranked\[0\]\.score > ranked\[1\]\.score/);
  assert.match(generator, /quoteMatches/);
  assert.doesNotMatch(generator, /topicByName\.size && !topicKey/);
  assert.match(generator, /_topic_key: topicKey/);
  assert.match(generator, /question_topics\?on_conflict=question_id,topic_key/);
  assert.match(admin, /Prefer: 'return=representation'/);
});


test('student PDF topic practice normalizes stored hyphenated topic keys across listing and question lookup', () => {
  assert.match(studentTopicKeyMigration, /regexp_replace\(lower\(mt\.topic_key\), '\[\^a-z0-9\]', '', 'g'\)/);
  assert.match(studentTopicKeyMigration, /regexp_replace\(lower\(qt\.topic_key\), '\[\^a-z0-9\]', '', 'g'\)/);
  assert.match(studentTopicKeyMigration, /qt\.material_id::text = mats\.mid/);
  assert.match(practiceHtml, /get_course_topics/);
  assert.match(cbtPage, /get_practice_questions/);
  assert.match(cbtPage, /idsParam\.length/);
});


test('student topic practice submissions persist their topic into result review and progress', () => {
  assert.match(studentPracticeTopicMigration, /ADD COLUMN IF NOT EXISTS topic text/);
  assert.match(studentPracticeTopicMigration, /p_topic_key text/);
  assert.match(studentPracticeTopicMigration, /p_topic_name text/);
  assert.match(studentPracticeTopicMigration, /nullif\(trim\(p_topic_name\), ''\)/);
  assert.match(studentPracticeTopicMigration, /'topic', a\.topic/);
  assert.match(cbtPage, /p_topic_key:topicKey \|\| null/);
  assert.match(cbtPage, /p_topic_name:topicName \|\| null/);
});


test('admin processing dashboard reports true material targets and provides working queue filters', () => {
  assert.match(admin, /qgen_target,qgen_error/);
  assert.match(admin, /material_summary = \{/);
  assert.match(admin, /failed_indexes: indexing\.failed/);
  assert.match(admin, /material_summary: material_summary/);
  assert.match(admin, /safeCount\('question_jobs','&job_kind=eq\.pdf&status=eq\.'/);
  assert.match(adminHtml, /data-pq-filter="active"/);
  assert.match(adminHtml, /data-pq-filter="failed"/);
  assert.match(adminHtml, /data-pq-filter="history"/);
  assert.match(adminHtml, /data-pq-filter="all"/);
  assert.match(adminHtml, /\$\('sheetBody'\)\.querySelectorAll\('\[data-pq-filter\]'\)/);
  assert.match(adminHtml, /background:#C65D1E/);
});


test('PDF page explanation routes teach meaning instead of transcribing page text or repeating questions', () => {
  assert.match(explainHandler, /YOUR JOB IS TO TEACH, NOT TRANSCRIBE/);
  assert.match(explainHandler, /Do not copy, rewrite, paraphrase line-by-line/);
  assert.match(explainHandler, /explain what it means in your own teaching language/);
  assert.match(explainDetails, /NON-NEGOTIABLE TEACHING RULE/);
  assert.match(explainDetails, /instead of copying the question/);
  assert.match(explainDetails, /explain their meaning and patterns rather than copying their contents/);
});

test('PDF explanation prompt upgrades bypass stale cached copy-style answers without changing the daily allowance key', () => {
  assert.match(explainHandler, /EXPLANATION_CACHE_VERSION = "teach-v2"/);
  assert.match(explainHandler, /explanationCacheKey = materialKey/);
  assert.match(explainDetails, /explanation_cache_key = material_key/);
  assert.match(explainDetails, /qkey =/);
});
