// PRIME-CBT admin API. Runtime configuration is supplied through Cloudflare Worker environment bindings.
const { adminPinD1 } = require('./admin-pin-d1');
const { adminD1 } = require('./admin-d1');
const extractDraftTopics = require('./academic-topic-extraction');
// Keep all secrets in Cloudflare Worker Secrets; never commit keys to this file.
//   SUPABASE_URL                 URL of the current Supabase project (Auth + Paystack ledger)
//   SUPABASE_SERVICE_ROLE_KEY    service-role key for Auth Admin API and the restricted Paystack payment ledger tables only
//   ADMIN_SESSION_SECRET         any long random text (40+ characters)
//   CRON_SECRET                  secret that lets the Supabase every-minute schedule start background question writing
//   GEMINI_API_KEY               (optional now) last-resort fallback key. Your main keys live in Admin > API Keys.
//   STORAGE_BUCKET               (optional) Supabase Storage bucket for uploads. Defaults to "materials".
//   GEMINI_MODEL                 (optional) force one Gemini model first. Otherwise the newest available one is used.
//   QUESTIONS_PER_PDF            (optional) questions to write for every file. Defaults to 100.
//   GEN_CONCURRENCY              (optional) parallel question-writing calls. Defaults to 4, bounded to four concurrent requests.
//   OCR_CONCURRENCY              (optional) parallel OCR calls for scanned PDFs. Defaults to 3 (use 2 on a free Gemini key).
//
// API KEY ROTATION: provider keys are stored in the Cloudflare D1 api_keys table (Admin > API Keys).
// When one key hits its limit, the same request is retried on the next key straight away.
//
// BACKGROUND JOBS: "queue_generation" saves jobs in "question_jobs". The Cloudflare Worker schedule
// invokes "run_jobs" every 2 minutes; each invocation safely claims, processes, and checkpoints work.
//
// PRIME PRO: the unified mode lives in admin_settings; approved testers use premium_preview_emails. The waitlist is the table pro_waitlist
// (notified_at). Payments are in pro_payments. Packages are in pro_packages.
//
// Needs in package.json (project root): "pdf-parse": "1.1.1", "jszip": "3.10.1", "cfb": "1.2.2", "pdf-lib": "1.17.1"
// Runs inside the Cloudflare Worker; background tasks use the Worker execution context.
// The PDF / PowerPoint (.pptx) / Word (.docx) reader is built into this file. No api/_extract.js needed.
// Pictures (PNG / JPG / WEBP / GIF) and scanned PDFs are read with Gemini vision (equations come out as LaTeX).
// Needs in Supabase: run setup.sql once, then (for maths + diagrams):
//   alter table questions add column if not exists image_url text;
//   alter table questions add column if not exists svg text;
// Also needs the SQL function question_counts() (already created) for the fast question counts.

const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');

// Time budget for one question-writing run. The Worker execution budget is bounded, so a run stops starting
// new work after 150 seconds, saves what it has, and the next run writes only what is still missing.
const runCtx = new AsyncLocalStorage();
let adminTursoModulePromise = null;
const INTERNAL_JOB_GENERATION = Symbol('prime-cbt-internal-job-generation');
const executionCtx = new AsyncLocalStorage();
const RUN_BUDGET_MS = 150000;
// A worker pass is bounded to 150 seconds. Keep the singleton lease 20 seconds
// beyond that budget and longer than every per-job lease, so abandoned rows can be
// safely recovered by the next scheduler tick without overlapping a live invocation.
const WORKER_LOCK_MS = RUN_BUDGET_MS + 20000;
const timeLeft = function () { const c = runCtx.getStore(); return c ? c.deadline - Date.now() : Infinity; };
const deadModel = {};   // a model that answered "not found" is skipped for 6 hours
let lastSweep = 0;      // the automatic sweep starts at most once every 2 minutes

// Read Cloudflare bindings per request. Module-level process.env snapshots are unreliable for Worker secrets.
const configCtx = new AsyncLocalStorage();
function setting(name, fallback) {
  const env = configCtx.getStore() || {};
  const value = env[name] !== undefined ? env[name] : process.env[name];
  return value === undefined || value === null || value === '' ? fallback : value;
}
const supabaseUrl = function () { return 'https://ndwoatgzmrsvedvgbrpe.supabase.co'; };
const serviceKey = function () { return String(setting('SUPABASE_SECRET_KEY', setting('SUPABASE_SERVICE_ROLE_KEY', ''))); };
const adminSecret = function () { return String(setting('ADMIN_SESSION_SECRET', '')); };
const storageBucket = function () { return String(setting('STORAGE_BUCKET', 'materials')); };
const geminiKey = function () { return String(setting('GEMINI_API_KEY', setting('GOOGLE_API_KEY', ''))); };
const questionTarget = function () { return Math.min(Math.max(parseInt(setting('QUESTIONS_PER_PDF', '100'), 10) || 100, 10), 100); };
const cronSecret = function () { return String(setting('CRON_SECRET', '')); };
const geminiModels = function () {
  return Array.from(new Set([setting('GEMINI_MODEL', 'gemini-3.5-flash-lite'), 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'].filter(Boolean)));
};
// Model fallback order is read from the current request's Worker environment.
const COOKIE = 'admin_session';
const WEEK = 7 * 24 * 3600;
const UPLOAD_EXT = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'csv', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'heic'];
const PRO_MODE_LIST = ['off', 'coming_soon', 'test', 'live'];
const PREMIUM_FEATURE_KEYS = ["unlimited_practice","full_mock_exams","advanced_practice_modes","detailed_answer_explanations","advanced_performance_insights","ai_tutor","ai_summaries","ai_flashcards","ai_quiz_me","ai_mind_maps","audio_explainer","ai_video_recommendations","ai_image_understanding","ai_pdf_explanations","offline_study_downloads","reading_progress_tracker","gpa_cgpa_planner","smart_revision_planner","learn_full_lessons","learn_study_resources","learn_ai_tutor","learn_ai_summaries","learn_mastery_tests","learn_ai_flashcards","learn_audio_learning","learn_exam_insights","learn_personalised_learning"];
const PREMIUM_METERED_FEATURE_KEYS = ["ai","offline_study_downloads","reading_progress_tracker","gpa_cgpa_planner"];
const PREMIUM_LAUNCH_MODES = ['off', 'test', 'live'];
function defaultPremiumPlanFeatures() {
  const result = { basic: {}, pro: {}, elite: {} };
  // Basic users keep the 10-question mock allowance and the metered daily
  // trials; the backend verifies every entitlement and quota. Unlimited practice,
  // advanced modes and premium-only lessons remain
  // paid entitlements; server-side quotas enforce the Basic trial limits.
  const basicTrialFeatures = new Set([
    'full_mock_exams',
    'ai_tutor', 'learn_ai_tutor', 'ai_summaries', 'learn_ai_summaries',
    'ai_flashcards', 'learn_ai_flashcards', 'ai_quiz_me', 'ai_mind_maps',
    'audio_explainer', 'ai_video_recommendations', 'ai_image_understanding',
    'ai_pdf_explanations', 'advanced_performance_insights', 'smart_revision_planner',
    'learn_mastery_tests', 'learn_exam_insights', 'learn_personalised_learning',
    'offline_study_downloads', 'reading_progress_tracker', 'gpa_cgpa_planner'
  ]);
  PREMIUM_FEATURE_KEYS.forEach(function (key) {
    result.basic[key] = basicTrialFeatures.has(key);
    result.pro[key] = true;
    result.elite[key] = true;
  });
  return result;
}

// Background work is registered with the Cloudflare execution context by the Worker adapter.
let PDFLib = null;
try { PDFLib = require('pdf-lib'); } catch (e) { PDFLib = null; }

/* ---------- file reader: PDF, PowerPoint (.pptx), Word (.docx) ---------- */
// Built in on purpose, so it can never go missing from the deployment.
const xmlDecode = function (s) {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
    .replace(/&amp;/g, '&');
};
function xmlText(xml) {
  return xmlDecode(
    xml
      .replace(/<\/a:p>|<\/w:p>/g, '\n')
      .replace(/<a:br\s*\/>|<w:br\s*\/>/g, '\n')
      .replace(/<w:tab\s*\/>/g, ' ')
      .replace(/<[^>]+>/g, '')
  ).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function fileNum(name) { const m = name.match(/(\d+)\.xml$/); return m ? parseInt(m[1], 10) : 0; }

// Old PowerPoint (.ppt): reads the text records inside the binary file
function pptText(buf) {
  let CFB;
  try { CFB = require('cfb'); }
  catch (e) { throw new Error('The .ppt reader failed to load: ' + ((e && e.message) || e) + ' (add "cfb": "1.2.2" to package.json)'); }
  const cf = CFB.read(buf, { type: 'buffer' });
  const entry = CFB.find(cf, 'PowerPoint Document');
  if (!entry || !entry.content) throw new Error('This is not a PowerPoint .ppt file. Save it as .pptx and upload again.');
  const d = Buffer.from(entry.content);
  const seen = {}, out = [];
  function add(t) {
    t = t.replace(/\r\n?/g, '\n').replace(/[\u000b\u2028]/g, '\n').replace(/[\u0000-\u0008\u000c\u000e-\u001f]/g, '').trim();
    if (t && !seen[t]) { seen[t] = 1; out.push(t); }
  }
  function walk(start, end) {
    let p = start;
    while (p + 8 <= end) {
      const verInst = d.readUInt16LE(p), type = d.readUInt16LE(p + 2), len = d.readUInt32LE(p + 4);
      const body = p + 8, next = body + len;
      if (next > end) break;
      if ((verInst & 0xF) === 0xF) walk(body, next);                                  // container: look inside
      else if (type === 0x0FA0) add(d.slice(body, next).toString('utf16le'));        // text (unicode)
      else if (type === 0x0FA8) add(d.slice(body, next).toString('latin1'));         // text (plain)
      p = next;
    }
  }
  walk(0, d.length);
  return out.join('\n\n');
}

// Pictures are read by Gemini vision, so we only need to recognise them by their first bytes.
function imageMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xFF && buf[1] === 0xD8) return 'image/jpeg';
  if (buf.slice(0, 4).toString() === 'GIF8') return 'image/gif';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

async function extractText(buf, fileName) {
  if (!buf || !buf.length) throw new Error('The file is empty.');
  if (/\.txt$/i.test(String(fileName || ''))) return { text: buf.toString('utf8').replace(/^\uFEFF/, '') };

  // Old PowerPoint .ppt (binary format starts with D0 CF 11 E0)
  if (buf[0] === 0xD0 && buf[1] === 0xCF && buf[2] === 0x11 && buf[3] === 0xE0) return { text: pptText(buf) };

  // PDF
  if (buf.slice(0, 5).toString() === '%PDF-') {
    let pdfParse;
    try { pdfParse = require('pdf-parse/lib/pdf-parse.js'); }
    catch (e) {
      try { pdfParse = require('pdf-parse'); }
      catch (e2) { throw new Error('PDF reader failed to load: ' + ((e2 && e2.message) || e2) + ' (add "pdf-parse": "1.1.1" to package.json)'); }
    }
    const r = await pdfParse(buf);
    return { text: r.text || '' };
  }

  // PPTX / DOCX are zip files (they start with "PK")
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    let JSZip;
    try { JSZip = require('jszip'); }
    catch (e) { throw new Error('PowerPoint/Word reader failed to load: ' + ((e && e.message) || e) + ' (add "jszip": "3.10.1" to package.json in the project root)'); }
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files);

    // PowerPoint: slide text, then that slide's speaker notes
    const slides = names
      .filter(function (n) { return /^ppt\/slides\/slide\d+\.xml$/.test(n); })
      .sort(function (a, b) { return fileNum(a) - fileNum(b); });
    if (slides.length) {
      let out = '';
      for (const s of slides) {
        const i = fileNum(s);
        out += '\n' + xmlText(await zip.file(s).async('string')) + '\n';
        const notes = zip.file('ppt/notesSlides/notesSlide' + i + '.xml');
        if (notes) out += xmlText(await notes.async('string')) + '\n';
      }
      return { text: out };
    }

    // Word
    if (zip.file('word/document.xml')) {
      return { text: xmlText(await zip.file('word/document.xml').async('string')) };
    }
  }

  throw new Error('Unsupported file. Use PDF, PPTX, DOCX or a picture. Old .doc files must be saved as .docx first.');
}

// Speed + size settings
const MAX_TEXT = 800000;      // max characters read from one file
function generationConcurrency() { return Math.min(Math.max(parseInt(setting('GEN_CONCURRENCY', '4'), 10) || 4, 1), 4); }
function ocrConcurrency() { return Math.min(Math.max(parseInt(setting('OCR_CONCURRENCY', '3'), 10) || 3, 1), 4); }
const OCR_PAGES = 6;                     // smaller batches reduce vision payload/token failures
const OCR_MAX_BYTES = 8 * 1024 * 1024;   // keep inline vision payloads below provider request limits

// What the panel may touch. columns = fields it may write. search = fields the search box looks in.
const TABLES = {
  support_tickets: { cols: ['status'], search: ['subject', 'email', 'message'], order: 'created_at', del: true },
  department_courses: { cols: ['course_id'], search: ['course_code', 'course_title', 'department', 'institution'], order: 'course_code', asc: true, del: false },
  learning_topics: { cols: ['department_course_id', 'title', 'description', 'sort_order', 'status', 'published_at'], search: ['title', 'description'], order: 'sort_order', asc: true, del: true },
  learning_lessons: { cols: ['topic_id', 'title', 'content', 'summary', 'estimated_minutes', 'sort_order', 'status', 'version', 'published_at'], search: ['title', 'summary'], order: 'sort_order', asc: true, del: true },
  learning_question_drafts: { cols: ['status'], search: ['question'], order: 'created_at', del: false },
  courses: { cols: ['institution_id','department_id','title','code','description','status'], search: ['title', 'code'], order: 'title', asc: true, del: true },
  questions: { cols: ['course_id', 'question', 'options', 'correct_index', 'explanation', 'image_url', 'svg', 'hint'], search: ['question'], order: 'created_at', del: true },
  materials: { cols: ['title', 'course', 'category', 'material_type', 'file_url', 'page_count', 'size_bytes', 'file_hash', 'content_fingerprint', 'drive_file_id', 'source_url', 'file_type', 'duplicate_flag', 'duplicate_candidates'], search: ['title', 'course'], order: 'created_at', del: true },
  material_topics: { cols: [], search: ['topic', 'course'], order: 'id', asc: false, del: false },
  achievements: { cols: ['title', 'slug', 'description', 'icon', 'metric', 'threshold', 'sort_order'], search: ['title', 'slug'], order: 'sort_order', asc: true, del: true },
  discussion_posts: { cols: ['title', 'body', 'is_pinned'], search: ['title', 'body'], order: 'created_at', del: true },
  connect_live_classes: { cols: ['title','description','course','instructor','instructor_id','cover_image_url','transcript_text','starts_at','ends_at','meeting_url','replay_url','status'], search: ['title','course','instructor'], order: 'starts_at', del: true },
  connect_campus_posts: { cols: ['title','body','image_url','attachment_url','attachment_name','attachment_type','attachment_size','is_pinned','category','audience_scope','school_id','source_tag','content_tags','is_published','source_url','application_deadline','opportunity_status','source_verified','full_content','application_steps','application_url','employer_name','job_location','job_state','job_type','job_work_mode','job_industry','job_qualifications','job_experience','salary_range','eligibility_text','offer_business_name','offer_discount','offer_valid_until','offer_terms','offer_status','moderation_status','moderation_note'], search: ['title','body','category','source_tag','employer_name','job_location'], order: 'created_at', del: true },
  connect_campus_events: { cols: ['title','description','event_type','starts_at','ends_at','venue','image_url','registration_url','audience_scope','school_id','source_tag','content_tags','is_published'], search: ['title','description','venue','source_tag'], order: 'starts_at', del: true },
  connect_groups: { cols: ['name','description','course','visibility','cover_image_url','is_active','sort_order'], search: ['name','description','course'], order: 'sort_order', asc: true, del: false },
  connect_message_reports: { cols: ['status','resolution_note','reviewed_at','conversation_kind','reported_content'], search: ['reason','reported_content'], order: 'created_at', del: false },
  community_categories: { cols: ['slug','name','content_type','sort_order','is_active'], search: ['slug','name'], order: 'sort_order', asc: true, del: false },
  community_opportunity_sources: { cols: ['name','website_url','feed_url','source_type','category','is_active','check_interval_minutes'], search: ['name','website_url','feed_url','category'], order: 'name', asc: true, del: true },
  community_news_sync_runs: { cols: [], search: ['status','error_message'], order: 'started_at', del: false },
  community_rejected_items: { cols: ['status','review_category','review_note','reviewed_by','reviewed_at'], search: ['title','source_name','rejection_reason'], order: 'created_at', del: false },
  discussion_replies: { cols: [], search: ['body'], order: 'created_at', asc: true, del: true },
  test_results: { cols: [], search: ['course_title', 'course_code'], order: 'created_at', del: false },
  institutions: { cols: ['id','name','slug','status','institution_type','ownership','state'], search: ['name','state'], order: 'name', asc: true, del: false },
  schools: { cols: ['name', 'institution_type', 'unit_label', 'sort_order'], search: ['name'], order: 'sort_order', asc: true, del: true },
  colleges: { cols: ['name', 'sort_order', 'is_active'], search: ['name'], order: 'sort_order', asc: true, del: true },
  departments: { cols: ['id','institution_id','faculty_id','name','slug'], search: ['name'], order: 'name', asc: true, del: true },
  faculties: { cols: ['id','institution_id','name','slug'], search: ['name'], order: 'name', asc: true, del: true },
  programmes: { cols: ['id','institution_id','department_id','name','award','slug','status'], search: ['name','award'], order: 'name', asc: true, del: false },
  academic_levels: { cols: ['id','institution_id','name','sort_order'], search: ['name'], order: 'sort_order', asc: true, del: true },
  app_settings: { cols: ['value'], search: ['id'], order: 'id', asc: true, del: false },
  levels: { cols: ['name', 'sort_order'], search: ['name'], order: 'sort_order', asc: true, del: true },
  reviews: { cols: ['status'], search: ['user_name', 'user_email', 'message'], order: 'created_at', del: true },
  material_levels: { cols: ['enabled'], search: [], order: 'level', asc: true, del: false },
  api_keys: { cols: ['label', 'key', 'provider', 'priority', 'enabled'], search: ['label'], order: 'created_at', asc: true, del: true },
  pro_packages: { cols: ['code', 'name', 'price_kobo', 'original_price_kobo', 'months', 'sort_order', 'active', 'benefits'], search: ['name'], order: 'sort_order', asc: true, del: true }
};


class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

/* ---------- Supabase REST (server-side, service key) ---------- */
async function sb(path, opts) {
  opts = opts || {};
  // The main administrator PIN configuration is owned by Cloudflare D1. Route this
  // resource locally before any legacy Supabase request can be attempted.
  const workerEnv = configCtx.getStore() || {};
  const pinD1Result = await adminPinD1(path, opts, workerEnv.DB);
  if (pinD1Result) return pinD1Result;
  if (/^\/rest\/v1\/(courses|questions)(?:\?|$)/.test(String(path || ''))) {
    adminTursoModulePromise = adminTursoModulePromise || import('./admin-turso.mjs');
    const tursoResult = await (await adminTursoModulePromise).handleAdminTurso(path, opts, workerEnv);
    if (tursoResult) return tursoResult;
  }
  let d1Result;
  try {
    d1Result = await adminD1(path, opts, workerEnv.DB);
  } catch (error) {
    const route = String(path || '').split('?')[0];
    console.error('[admin-d1] request failed', route, String(error && error.message || error).slice(0, 300));
    throw new HttpError(500, 'D1 admin adapter failed for ' + route + ': ' + String(error && error.message || error).slice(0, 180));
  }
  if (d1Result) return d1Result;
  // D1 owns operational admin data. The new Supabase project is used only for
  // Auth identity and the explicitly payment-specific Paystack ledger tables.
  const authPath = String(path || '').startsWith('/auth/v1/');
  const paymentPath = /^\/rest\/v1\/(pro_payments|payment_refunds|payment_webhook_events)(?:\?|$)/.test(String(path || ''));
  if (!authPath && !paymentPath) {
    throw new HttpError(503, 'This admin database operation has no D1/Turso/R2 adapter yet. Supabase access is restricted to Auth and Paystack payment records.');
  }
  if (!supabaseUrl() || !serviceKey()) {
    throw new HttpError(503, 'Supabase Auth identity lookup is not configured.');
  }
  const requestSignal = opts.signal || null;
  const controller = new AbortController();
  if (requestSignal) {
    if (requestSignal.aborted) controller.abort();
    else requestSignal.addEventListener('abort', function () { controller.abort(); }, { once: true });
  }
  const abortTimer = setTimeout(function () { controller.abort(); }, 19000);
  let res;
  try {
    res = await withStageTimeout(fetch(supabaseUrl() + path, {
      method: opts.method || 'GET',
      headers: Object.assign({ apikey: serviceKey(), 'Content-Type': 'application/json' }, serviceKey() && serviceKey().startsWith('eyJ') ? { Authorization: 'Bearer ' + serviceKey() } : {}, opts.headers || {}),
      body: opts.body == null ? undefined : JSON.stringify(opts.body),
      signal: controller.signal
    }), 20000, 'Supabase request ' + String(path).slice(0, 100));
  } finally {
    clearTimeout(abortTimer);
  }
  const text = await withStageTimeout(res.text(), 10000, 'Supabase response body');
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  if (!res.ok) {
    const msg = (data && (data.message || data.msg || data.error_description || data.error)) || 'Database error';
    if (String(path || '').startsWith('/auth/v1/') && (res.status === 401 || res.status === 403) && /invalid api key|invalid authentication credentials|not authorized|unauthorized/i.test(String(msg))) {
      console.error('PRIME admin Auth identity lookup rejected the configured current-project service key.');
      throw new HttpError(503, 'Supabase Auth Admin rejected its configured key. Check the Cloudflare Worker SUPABASE_URL and SUPABASE_SECRET_KEY (or legacy SUPABASE_SERVICE_ROLE_KEY) for the current project; no database records were changed.');
    }
    if (/foreign key|violates/i.test(msg)) {
      // Preserve the exact constraint/column detail for queue diagnostics. The previous
      // generic message hid which relationship rejected generated question rows.
      const detail = data && [data.details, data.hint].filter(Boolean).join(' ');
      const diagnostic = [msg, detail].filter(Boolean).join(' | ').slice(0, 700);
      console.error('Supabase foreign-key constraint failure:', { path: path, diagnostic: diagnostic });
      throw new HttpError(409, 'Database relationship error: ' + diagnostic);
    }
    throw new HttpError(res.status >= 500 ? 502 : 400, msg);
  }
  return { data: data, res: res };
}
const enc = encodeURIComponent;

// Idempotent in-app challenge notifications use deterministic IDs in the existing
// D1 notifications table. This avoids a dependency on a separate legacy delivery table.
async function createChallengeNotifications(challengeId, eventKey, userIds, title, body) {
  const uniqueIds = [...new Set((userIds || []).filter(Boolean).map(String))];
  let sent = 0;
  for (let i = 0; i < uniqueIds.length; i += 500) {
    const batch = uniqueIds.slice(i, i + 500);
    const rows = batch.map(function (userId) {
      const deliveryKey = [String(challengeId), String(eventKey), userId].join(':');
      const id = 'challenge-' + crypto.createHash('sha256').update(deliveryKey).digest('hex').slice(0, 40);
      return {
        id: id,
        user_id: userId,
        title: title,
        body: body,
        type: 'exam',
        is_read: false,
        send_email: false,
        action_url: '/practice'
      };
    });
    if (rows.length) {
      const result = await sb('/rest/v1/notifications', { method: 'POST', body: rows });
      sent += (result.data || []).length;
    }
  }
  return sent;
}


/* ---------- PIN + session ---------- */
function hashPin(pin, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pin, salt, 32).toString('hex');
}
function checkPin(pin, stored) {
  const parts = String(stored).split(':');
  const a = Buffer.from(hashPin(pin, parts[0]).split(':')[1], 'hex');
  const b = Buffer.from(parts[1] || '', 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function sign(str) { return crypto.createHmac('sha256', adminSecret()).update(str).digest('base64url'); }
function makeToken(version) {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + WEEK, v: version })).toString('base64url');
  return payload + '.' + sign(payload);
}
function readToken(req) {
  const m = (req.headers.cookie || '').split(';').map(function (s) { return s.trim(); }).filter(function (s) { return s.indexOf(COOKIE + '=') === 0; })[0];
  if (!m) return null;
  const tok = m.slice(COOKIE.length + 1), i = tok.indexOf('.');
  if (i < 1) return null;
  const payload = tok.slice(0, i), sig = tok.slice(i + 1);
  const good = Buffer.from(sign(payload)), got = Buffer.from(sig);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch (e) { return null; }
}
function setCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', [
    COOKIE + '=' + value + '; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=' + maxAge,
    SUBADMIN_COOKIE + '=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0'
  ]);
}
async function getConfig() {
  const r = await sb('/rest/v1/admin_config?id=eq.1&select=*');
  return r.data && r.data[0] ? r.data[0] : null;
}
const SUBADMIN_COOKIE = 'admin_subadmin_session';
const ADMIN_PERMISSION_OPTIONS = ["duplicatesquality_view","duplicatesquality_scan","duplicatesquality_upgrade","duplicatesquality_review","dashboard_view","students_view","support_view","support_edit","support_delete","reviews_view","reviews_delete","courses_view","courses_add","courses_edit","courses_delete","courses_merge_duplicates","materials_view","materials_add","materials_edit","materials_delete","materials_bulk_import","materials_drive_import","materials_processing_queue","materials_retry_failed_index","topics_view","questions_view","questions_add","questions_edit","questions_delete","questions_generate","achievements_view","achievements_add","achievements_edit","achievements_delete","notifications_view","notifications_manage","posts_view","posts_delete","connect-classes_view","connect-classes_add","connect-classes_edit","connect-classes_delete","campus-feed_view","campus-feed_add","campus-feed_edit","campus-feed_delete","community-categories_view","community-categories_add","community-categories_edit","community-categories_delete","campus-events_view","campus-events_add","campus-events_edit","campus-events_delete","announcement-sources_view","announcement-sources_add","announcement-sources_edit","announcement-sources_delete","announcement-sources_manage","announcement-review_view","announcement-review_edit","announcement-review_manage","announcement-logs_view","results_view","results_export","schools_view","schools_add","schools_edit","schools_delete","colleges_view","colleges_add","colleges_edit","colleges_delete","departments_view","departments_add","departments_edit","departments_delete","levels_view","levels_add","levels_edit","levels_delete","primecommand_view","primecommand_manage","security_view","security_manage","learningstudio_view","learningstudio_manage","supabaseusage_view","supabaseusage_manage","maintenance_view","maintenance_manage","apikeys_view","apikeys_add","apikeys_delete","pro_view","pro_manage","pro_unlimited_grant","examprep_view","examprep_manage","universities_view","universities_manage","quizchallenges_view","quizchallenges_manage","staffroles_view","staffroles_manage","themerollout_view","themerollout_manage"];
function readCookie(req, name) {
  const m = (req.headers.cookie || '').split(';').map(function (s) { return s.trim(); }).filter(function (s) { return s.indexOf(name + '=') === 0; })[0];
  if (!m) return null;
  const tok = m.slice(name.length + 1), i = tok.indexOf('.');
  if (i < 1) return null;
  const payload = tok.slice(0, i), sig = tok.slice(i + 1);
  const good = Buffer.from(sign(payload)), got = Buffer.from(sig);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try { const p = JSON.parse(Buffer.from(payload, 'base64url').toString()); return p.exp > Date.now() / 1000 ? p : null; } catch (e) { return null; }
}
function readSubToken(req) { return readCookie(req, SUBADMIN_COOKIE); }
function makeSubToken(row) {
  const payload = Buffer.from(JSON.stringify({ role:'subadmin', uid:row.user_id, v:row.session_version, exp:Math.floor(Date.now()/1000)+WEEK })).toString('base64url');
  return payload + '.' + sign(payload);
}
function setSubCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', [
    COOKIE + '=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0',
    SUBADMIN_COOKIE + '=' + value + '; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=' + maxAge
  ]);
}
async function getSubadminFromToken(req) {
  const tok = readSubToken(req);
  if (!tok || tok.role !== 'subadmin' || !tok.uid) return null;
  const row = ((await sb('/rest/v1/admin_subadmins?user_id=eq.' + enc(tok.uid) + '&select=*&limit=1')).data || [])[0];
  if (!row || row.status !== 'active' || Number(row.session_version) !== Number(tok.v)) return null;
  return { role:'subadmin', user_id:row.user_id, email:row.email, permissions:Array.isArray(row.permissions) ? row.permissions : [], session_version:row.session_version, subadmin_id:row.id };
}
async function requireAuth(req) {
  if (req && req.cronOk) return { role:'cron' };
  if (req && req.adminActor) return req.adminActor;
  const tok = readToken(req), cfg = await getConfig();
  if (tok && cfg && tok.v === cfg.pin_version) {
    req.adminActor = Object.assign({role:'main'}, cfg);
    return req.adminActor;
  }
  const sub = await getSubadminFromToken(req);
  if (sub) { req.adminActor = sub; return sub; }
  throw new HttpError(401, 'Please sign in again.');
}
function requireMain(actor) {
  if (!actor || actor.role !== 'main') throw new HttpError(403, 'Only the main administrator can manage sub-admin access.');
}
function validPermissions(value) {
  if (!Array.isArray(value)) throw new HttpError(400, 'Choose at least one valid access option.');
  const out = [...new Set(value.map(String))];
  if (!out.length || out.some(function (x) { return ADMIN_PERMISSION_OPTIONS.indexOf(x) < 0; })) throw new HttpError(400, 'One or more selected access options are invalid.');
  return out;
}
async function findAuthUserByEmail(email) {
  const wanted = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(wanted)) throw new HttpError(400, 'Enter a valid email address.');
  for (let page = 1; page <= 10; page++) {
    const r = await sb('/auth/v1/admin/users?per_page=1000&page=' + page);
    const users = r.data && r.data.users || [];
    const found = users.find(function (u) { return String(u.email || '').toLowerCase() === wanted; });
    if (found) return found;
    if (users.length < 1000) break;
  }
  return null;
}
async function getInvite(token) {
  const raw = String(token || '');
  if (!/^[a-f0-9]{48,128}$/i.test(raw)) throw new HttpError(400, 'This invitation link is invalid.');
  const digest = crypto.createHash('sha256').update(raw).digest('hex');
  const row = ((await sb('/rest/v1/admin_subadmin_invites?token_hash=eq.' + enc(digest) + '&select=*&limit=1')).data || [])[0];
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) throw new HttpError(410, 'This invitation has expired or has already been used. Ask the main administrator for a new link.');
  return row;
}
async function authorizeSubadmin(actor, b) {
  if (!actor || actor.role !== 'subadmin') return;
  const action = String(b.action || '');
  if (action === 'pro_payments_list') throw new HttpError(403,'Payment records are available to the main administrator only.');
  if (['status','logout','subadmin_login','subadmin_invite_info','subadmin_send_otp','subadmin_verify_otp','subadmin_set_pin','subadmin_activity_mine'].includes(action)) return;
  if (['staff_pending_summary','staff_application_review','staff_application_bulk_approve','subadmin_lookup','subadmin_invite_create','subadmin_list','subadmin_update','subadmin_suspend','subadmin_remove','subadmin_activity_list','setup','change_pin','upgrade_pin','storage_usage_snapshot'].includes(action)) throw new HttpError(403,'This action is available to the main administrator only.');
  const allowed = actor.permissions || [];
  const has = (key) => allowed.includes(key) || allowed.includes(key.replace(/_(view|add|edit|delete)$/,'_manage')) || (key === 'pro_view' && allowed.includes('pro_unlimited_grant'));
  const tableSections = {support_tickets:'support',reviews:'reviews',courses:'courses',materials:'materials',material_topics:'topics',questions:'questions',achievements:'achievements',discussion_posts:'posts',discussion_replies:'posts',connect_live_classes:'connect-classes',connect_campus_posts:'campus-feed',connect_campus_events:'campus-events',community_categories:'community-categories',community_opportunity_sources:'announcement-sources',community_news_sync_runs:'announcement-logs',community_rejected_items:'announcement-review',connect_groups:'connectgroups',connect_message_reports:'connectreports',test_results:'results',schools:'schools',institutions:'universities',colleges:'colleges',departments:'departments',faculties:'universities',programmes:'universities',academic_levels:'levels',levels:'levels',app_settings:'security',material_levels:'levels',api_keys:'apikeys',pro_packages:'pro',learning_topics:'learningstudio',learning_lessons:'learningstudio',learning_question_drafts:'learningstudio'};
  let permission = null;
  if (['list','save','remove'].includes(action)) {
    const table=String(b.table||'');
    if (table==='connect_groups') throw new HttpError(403,'Only the main administrator can manage official Connect groups.');
    if (table==='connect_message_reports') throw new HttpError(403,'Only the main administrator can review Connect reports.');
    const section=tableSections[table];
    if (table==='app_settings' && ((b.filters&&String(b.filters.id||'')==='exam_prep')||String(b.id||'')==='exam_prep')) permission=action==='list'?'examprep_view':'examprep_manage';
    else if (section) permission=section+'_'+(action==='list'?'view':action==='remove'?'delete':(b.id?'edit':'add'));
    if (table==='courses' && action==='list' && (has('materials_add') || has('materials_view') || has('materials_bulk_import') || has('materials_drive_import') || has('courses_merge_duplicates') || has('questions_generate'))) return;
    if (table==='schools' && action==='list' && (has('campus-feed_view') || has('campus-feed_add') || has('campus-feed_edit') || has('campus-events_view') || has('campus-events_add') || has('campus-events_edit'))) return;
    if (['schools','institutions','departments','faculties','programmes'].includes(table) && action==='list' && has('universities_view')) return;
    if (['schools','institutions','departments','faculties','programmes'].includes(table) && action!=='list' && has('universities_manage')) return;
    if (table==='academic_levels' && action==='list' && (has('levels_view') || has('universities_view'))) return;
    if (table==='academic_levels' && action!=='list' && (has('levels_manage') || has('universities_manage'))) return;
    if (table==='test_results' && action==='list' && has('results_export')) return;
    if (!permission || !has(permission)) throw new HttpError(403,'You do not have permission to '+action+' '+(section||'this data')+'.');
    return;
  }
  if (action === 'upload_url' && ['campus-feed_add','campus-feed_edit','campus-events_add','campus-events_edit','materials_add'].some(has)) return;
  const actionMap={stats:'dashboard_view',students:'students_view',question_counts:'questions_view',pro_get:'pro_view',pro_set_semester:'pro_manage',pro_extend_subscription:'pro_manage',pro_set_mode:'pro_manage',premium_get:'pro_view',premium_analytics:'pro_view',premium_admin_audit_list:'pro_view',premium_subscribers_list:'pro_view',premium_subscription_update:'pro_manage',premium_set:'pro_manage',premium_unlimited_list:'pro_view',premium_unlimited_grant:'pro_unlimited_grant',premium_unlimited_revoke:'pro_unlimited_grant',premium_test_account_add:'pro_manage',premium_test_account_remove:'pro_manage',referral_admin_get:'students_view',referral_admin_config_set:'pro_manage',referral_admin_reward_update:'pro_manage',checkin_admin_get:'students_view',checkin_admin_config_set:'pro_manage',checkin_admin_award:'pro_manage',checkin_admin_award_delivered:'pro_manage',theme_rollout_get:'themerollout_view',theme_rollout_set:'themerollout_manage',staff_applications_list:'staffroles_view',staff_pending_summary:'staffroles_view',staff_application_review:'staffroles_manage',staff_application_bulk_approve:'staffroles_manage',pro_notify_waitlist:'pro_manage',upload_url:'community_upload',queue_pdf_generation:'materials_add',convert_pdf:'materials_add',document_similarity_check:'materials_add',convert_legacy_doc:'materials_add',scan_material_topics:'materials_add',bulk_topic_preview:'materials_bulk_import',bulk_topic_course_topics:'materials_bulk_import',bulk_topic_import_selected:'materials_bulk_import',bulk_topic_import:'materials_bulk_import',drive_browse:'materials_drive_import',drive_import:'materials_drive_import',pdf_question_bank_preview:'questions_generate',pdf_question_bank_start_course:'questions_generate',process_pdf_question_banks_now:'questions_generate',job_status:'materials_processing_queue',retry_material_index_jobs:'materials_retry_failed_index',retry_material_job:'materials_processing_queue',sync_course_topics:'topics_manage',import_scanned_material_topics:'materials_add',generate_questions:'questions_generate',generation_sources:'questions_generate',generate_course_questions:'questions_generate',queue_generation:'questions_generate',cancel_jobs:'questions_generate',quality_review_status:'duplicatesquality_view',quality_review_list:'duplicatesquality_review',quality_review_decide:'duplicatesquality_review',content_duplicates_scan:'duplicatesquality_scan',content_quality_queue:'duplicatesquality_upgrade',quality_review_process:'duplicatesquality_upgrade',fix_math:'questions_manage',refile_questions:'questions_manage',question_sources:'questions_view',move_material_questions:'questions_manage',duplicate_courses:'courses_merge_duplicates',merge_courses:'courses_merge_duplicates',normalize_material_courses:'courses_manage',notify:'notifications_manage',notif_history:'notifications_view',del_notifs:'notifications_manage',import_questions:'questions_manage',pc_task_history:'primecommand_view',pc_approvals:'primecommand_view',pc_audit_history:'primecommand_view',pc_questions:'primecommand_view',pc_create_approval:'primecommand_manage',pc_decide_approval:'primecommand_manage',prime_command:'primecommand_manage',quiz_challenge_visibility_get:'quizchallenges_view',quiz_challenges_list:'quizchallenges_view',quiz_challenge_control_room:'quizchallenges_view',quiz_challenge_announce:'quizchallenges_manage',quiz_challenge_courses:'quizchallenges_view',quiz_challenge_create:'quizchallenges_manage',quiz_challenge_publish:'quizchallenges_manage',quiz_challenge_cancel:'quizchallenges_manage',quiz_challenge_visibility_set:'quizchallenges_manage',build_rollout_get:'staffroles_view',build_rollout_set:'staffroles_manage',lesson_ai:'learningstudio_manage',publish_lesson:'learningstudio_manage',review_lesson_question:'learningstudio_manage',lesson_library:'learningstudio_view',scan_learning_topic_duplicates:'learningstudio_manage',remove_learning_topic_duplicates:'learningstudio_manage',import_course_outlines:'learningstudio_manage',storage_usage:'supabaseusage_view',storage_quota_update:'supabaseusage_manage',maintenance_get:'maintenance_view',maintenance_set:'maintenance_manage',community_source_probe:'announcement-sources_manage',community_source_verify:'announcement-sources_manage',community_sources_probe_batch:'announcement-sources_manage',announcement_intelligence_metrics:'announcement-logs_view',community_rejected_restore:'announcement-review_manage'};
  permission=actionMap[action]||null;
  if(action==='job_status' && (has('materials_processing_queue')||has('materials_add')||has('questions_generate'))) return;
  if (!permission || !has(permission)) throw new HttpError(403,'You do not have permission to use this feature.');
}

/* ---------- helpers ---------- */
const clean = function (s) { return String(s == null ? '' : s).replace(/[,()*%\\"']/g, ' ').trim().slice(0, 80); };
const isId = function (s) { return typeof s === 'string' && /^[0-9a-zA-Z_-]{1,64}$/.test(s); };
// A file the question writer can read: PDF, PowerPoint (.pptx), Word (.docx) or a picture (PNG, JPG, WEBP, GIF).
const isPdfUrl = function (u) { return /\.(pdf|pptx?|docx?|txt|png|jpe?g|webp|gif)(\?|#|$)/i.test(String(u || '')); };
const isR2MaterialUrl = function (u) { try { return new URL(String(u || '')).pathname.startsWith('/api/material-pdf/'); } catch (e) { return false; } };
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
function tableOf(name) {
  if (!Object.prototype.hasOwnProperty.call(TABLES, name)) throw new HttpError(400, 'Unknown section.');
  return TABLES[name];
}
function pick(obj, cols) {
  const out = {};
  cols.forEach(function (c) { if (obj && Object.prototype.hasOwnProperty.call(obj, c)) out[c] = obj[c]; });
  return out;
}
function countSafeFeedEntries(xml) {
  const blocks = String(xml || '').match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) || [];
  return blocks.filter(function (block) {
    const title = block.match(/<(?:title)(?:\s[^>]*)?>([\s\S]*?)<\/title>/i);
    if (!title || !String(title[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim()) return false;
    const links = [];
    const rssLink = block.match(/<link(?:\s[^>]*)?>([\s\S]*?)<\/link>/i);
    if (rssLink) links.push(String(rssLink[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim());
    const atomLinks = block.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi);
    for (const match of atomLinks) links.push(match[1]);
    return links.some(function (candidate) {
      try {
        const url = new URL(candidate.replace(/&amp;/g, '&'));
        return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
      } catch (_) { return false; }
    });
  }).length;
}
function communityProbeCooldown(status, name) {
  if (Number(status) === 429) return 30 * 60 * 1000;
  if (Number(status) === 503) return /grants\.gov/i.test(String(name || '')) ? 6 * 60 * 60 * 1000 : 60 * 60 * 1000;
  if (Number(status) >= 200 && Number(status) < 300) return 15 * 60 * 1000;
  return 10 * 60 * 1000;
}
async function count(table, filter) {
  const r = await sb('/rest/v1/' + table + '?select=id' + (filter || '') + '&limit=1', { headers: { Prefer: 'count=exact' } });
  const cr = r.res.headers.get('content-range') || '';
  return parseInt(cr.split('/')[1], 10) || 0;
}
async function safeCount(table, filter) { try { return await count(table, filter); } catch (e) { return 0; } }

async function listD1StudentProfilesByIds(userIds) {
  const ids = Array.from(new Set((userIds || []).map(String).filter(id => /^[0-9a-f-]{36}$/i.test(id)))).slice(0, 500);
  if (!ids.length) return [];
  const db = (configCtx.getStore() || {}).DB;
  if (!db || typeof db.prepare !== 'function') throw new HttpError(503, 'Cloudflare D1 is unavailable for student profile lookup.');
  const marks = ids.map(() => '?').join(',');
  const result = await db.prepare(
    `SELECT auth_user_id AS id, display_name AS full_name, matriculation_number AS student_id,
            COALESCE(json_extract(metadata_json, '$.staff_id'), '') AS staff_id
       FROM student_profiles
      WHERE auth_user_id IN (${marks}) AND deleted_at IS NULL`
  ).bind(...ids).all();
  return result.results || [];
}


 // Supabase Auth is the identity source only. Include every registered account,
 // even when its optional D1 student profile has not yet been created.
 async function listRegisteredAuthUsers() {
   const users = [];
   for (let page = 1; page <= 10000; page++) {
     const response = await sb('/auth/v1/admin/users?per_page=1000&page=' + page);
     const batch = response.data && Array.isArray(response.data.users) ? response.data.users : [];
     users.push(...batch);
     if (batch.length < 1000) return users;
   }
   throw new HttpError(503, 'Student directory exceeded the safe Auth pagination limit.');
 }

 // Application profile and academic fields are read from Cloudflare D1 only.
 async function listD1StudentProfiles() {
   const env = configCtx.getStore() || {};
   const db = env.DB;
   if (!db || typeof db.prepare !== 'function') throw new HttpError(503, 'Student profiles are unavailable because the Cloudflare D1 binding is missing.');
   const result = await db.prepare(
     `SELECT sp.auth_user_id, sp.matriculation_number, sp.display_name, sp.phone_number,
             sp.verification_status, sp.profile_status, sp.metadata_json, sp.created_at,
             i.name AS institution, d.name AS department, al.name AS level, p.name AS programme,
             (SELECT s.plan_code FROM subscriptions s
              WHERE s.auth_user_id = sp.auth_user_id AND s.status = 'active'
                AND (s.ends_at IS NULL OR s.ends_at > strftime('%Y-%m-%dT%H:%M:%fZ','now'))
              ORDER BY s.created_at DESC LIMIT 1) AS plan
        FROM student_profiles sp
        LEFT JOIN institutions i ON i.id = sp.institution_id
        LEFT JOIN departments d ON d.id = sp.department_id
        LEFT JOIN academic_levels al ON al.id = sp.academic_level_id
        LEFT JOIN programmes p ON p.id = sp.programme_id
       WHERE sp.deleted_at IS NULL`
   ).all();
   return result.results || [];
 }

// Counts rows of a table that has no "id" column (for example pro_waitlist, whose key is user_id).
async function countBy(table, col, filter) {
  try {
    const r = await sb('/rest/v1/' + table + '?select=' + col + (filter || '') + '&limit=1', { headers: { Prefer: 'count=exact' } });
    return parseInt((r.res.headers.get('content-range') || '').split('/')[1], 10) || 0;
  } catch (e) { return 0; }
}

// Count distinct student owners without counting each selected course as a separate student.
async function distinctCountBy(table, col, filter) {
  const values = new Set();
  let offset = 0;
  while (offset < 50000) {
    const r = await sb('/rest/v1/' + table + '?select=' + col + (filter || '') +
      '&order=' + col + '.asc&limit=1000&offset=' + offset);
    const rows = r.data || [];
    rows.forEach(function (row) { if (row[col] != null) values.add(String(row[col])); });
    if (rows.length < 1000) break;
    offset += rows.length;
  }
  return values.size;
}

// Register background work with the active Cloudflare execution context.
function background(promise) {
  const safe = Promise.resolve(promise).catch(function (e) { console.error('background job failed:', e && e.message); });
  const context = executionCtx.getStore();
  if (context && typeof context.waitUntil === 'function') {
    try { context.waitUntil(safe); } catch (e) { console.error('Could not register background work:', e && e.message); }
  } else {
    console.error('Background work was requested without an execution context.');
  }
}

/* ---------- question writing (Gemini) ---------- */
const normText = function (s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
// Maths-safe key: keeps + - = ^ and so on, so "x+2=5" and "x-2=5" are NOT treated as the same question,
// and the options "+3" and "-3" are not treated as the same option.
const normQ = function (s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '').replace(/[.,;:?!"'`]/g, ''); };
// Only accepts a small, plain SVG drawing. No scripts, no links, no embedded images.
const cleanSvg = function (s) {
  s = String(s == null ? '' : s).trim();
  if (!/^<svg[\s>]/i.test(s) || s.length > 8000) return null;
  if (/<script|<foreignObject|<iframe|<image|\son\w+\s*=|javascript:|href\s*=\s*["']?(?!#)/i.test(s)) return null;
  return s;
};

function parseJsonArray(text) {
  text = String(text || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  const start = text.indexOf('[');
  if (start < 0) return null;
  const end = text.lastIndexOf(']');
  if (end > start) { try { return JSON.parse(text.slice(start, end + 1)); } catch (e) { /* try to salvage below */ } }
  const lastObj = text.lastIndexOf('}');
  if (lastObj > start) { try { return JSON.parse(text.slice(start, lastObj + 1) + ']'); } catch (e) { /* give up */ } }
  return null;
}

const QUESTIONS_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      question: { type: 'STRING' },
      options: { type: 'ARRAY', items: { type: 'STRING' } },
      correct_index: { type: 'INTEGER' },
      explanation: { type: 'STRING' },
      difficulty: { type: 'STRING', enum: ['easy', 'medium', 'hard'] },
      source_quote: { type: 'STRING' },
      topic: { type: 'STRING' },
      svg: { type: 'STRING' }
    },
    required: ['question', 'options', 'correct_index', 'explanation', 'difficulty', 'source_quote']
  }
};

/* ---------- API key rotation ---------- */
// Keys live in the Supabase table "api_keys" (Admin > API Keys). The Worker GEMINI_API_KEY is only a last-resort fallback.
// When a key hits its limit it is parked and the SAME request is retried on the next key straight away.
const keyCool = {};   // "keyId|model" -> time (ms) when that key can be used again for that model
let groqKeyCursor = 0; // spread concurrent question-writing calls across the active Groq key pool

function nextPacificMidnight() {
  const now = new Date();
  const la = new Date(now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const next = new Date(la); next.setHours(24, 0, 0, 0);
  return now.getTime() + (next - la);
}
function isDailyQuota(msg) {
  const s = String(msg || '');
  return /per[_ ]?day|daily|free_tier_requests/i.test(s) || (/quota exceeded/i.test(s) && !/retry in/i.test(s));
}
function coolUntil(msg) {
  if (isDailyQuota(msg)) return nextPacificMidnight();
  const m = String(msg).match(/retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  const secs = m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 60;
  return Date.now() + Math.max(secs, 5) * 1000;
}
// The key list is remembered for 20 seconds, so a burst of question-writing calls does not ask the database for it every time.
let keyCache = { at: 0, list: null };
// Spread concurrent generation calls across the Gemini key pool instead of making every
// worker grab the same first three keys during a burst.
let geminiKeyCursor = 0;
async function getKeys(requestSignal) {
  if (requestSignal && requestSignal.aborted) throw new Error('Question-generation request was cancelled.');
  if (keyCache.list && Date.now() - keyCache.at < 20000) return keyCache.list;
  let rows = [];
  try { rows = (await sb('/rest/v1/api_keys?select=id,key,uses,exhausted_until,last_error&enabled=eq.true&provider=eq.gemini&order=priority.asc,uses.asc,created_at.asc', { signal: requestSignal })).data || []; }
  catch (e) { rows = []; }   // table not created yet: fall back to the Worker key
  const list = rows.map(function (r) { return { id: String(r.id), key: r.key, uses: r.uses || 0, exhausted_until: r.exhausted_until || null, last_error: r.last_error || '', db: true }; });
  if (geminiKey() && !list.some(function (k) { return k.key === geminiKey(); })) list.push({ id: 'env', key: geminiKey(), uses: 0, db: false });
  keyCache = { at: Date.now(), list: list };
  return list;
}
async function hasKeys() { return (await getKeys()).length > 0; }

// One Gemini request. Asks for low "thinking" (much faster); if a model rejects that setting, it is switched off for good.
let thinkingOk = true;
async function geminiCall(model, body, timeoutMs, options) {
  const diagnosticContext = options && options.diagnosticContext;
  const keyLookupStartedAt = Date.now();
  if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_key_lookup_start', provider: 'gemini' }));
  const keys = await getKeys(options && options.signal);
  if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_key_lookup_success', provider: 'gemini', elapsed_ms: Date.now() - keyLookupStartedAt, key_count: keys.length }));
  if (!keys.length) return { res: { ok: false, status: 401 }, data: { error: { message: 'No API key. Add one in the API Keys section.' } } };
  const now = Date.now();
  const hasInlineData = (body.contents || []).some(function (item) { return (item.parts || []).some(function (part) { return !!(part && part.inlineData); }); });
  const usable = keys.filter(function (k) {
    const ck = k.id + '|' + model;
    if (keyCool[ck] && keyCool[ck] > now) return false;
    const tagged = String(k.last_error || '').match(/^\[([^\]]+)\]/);
    const dailyQuota = isDailyQuota(k.last_error);
    // Daily quota belongs to the key's Google project across models. Only ordinary
    // model-specific rate limits may be retried on a different Gemini model.
    const appliesToModel = dailyQuota || !tagged || tagged[1] === model;
    return !(appliesToModel && k.exhausted_until && new Date(k.exhausted_until).getTime() > now);
  }).sort(function (a, b) {
    // Keys with no previous quota/error history are tested first; the least-used
    // but previously exhausted keys must not hide the few still-clean keys.
    const ae = a.last_error ? 1 : 0, be = b.last_error ? 1 : 0;
    return ae - be || (Number(a.uses) || 0) - (Number(b.uses) || 0);
  });
  if (!usable.length) {
    const dailyBlocked = keys.some(function (k) { return isDailyQuota(k.last_error) && k.exhausted_until && new Date(k.exhausted_until).getTime() > now; });
    return { res: { ok: false, status: 429 }, data: { error: { message: dailyBlocked ? 'All available Gemini keys are in their daily quota cooldown for ' + model + '.' : 'All available Gemini keys are temporarily rate-limited for ' + model + '.' } } };
  }
  // Rotate the starting key for each concurrent request. Without this, parallel
  // question batches all choose the same three least-used keys and trigger a 429 stampede.
  // Give concurrent requests disjoint key slices instead of making all of them
  // stampede the same first three keys. Text generation uses three keys per call;
  // vision can rotate through a wider pool.
  const fastQuestionBatch = !!(options && options.fastQuestionBatch);
  const keyAttemptLimit = options && options.pdfOcr ? Math.min(usable.length, 4) : (hasInlineData ? Math.min(usable.length, 16) : Math.min(usable.length, fastQuestionBatch ? 2 : 3));
  const startAt = usable.length ? (geminiKeyCursor % usable.length) : 0;
  if (usable.length) geminiKeyCursor = (geminiKeyCursor + keyAttemptLimit) % usable.length;
  const rotated = usable.slice(startAt).concat(usable.slice(0, startAt));

  // Every request has a time limit, so one slow answer can never use up the whole 5 minutes.
  const send = async function (bd, key) {
    const httpStartedAt = Date.now();
    if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_http_start', provider: 'gemini', model: model }));
    return withStageTimeout(fetch('https://generativelanguage.googleapis.com/v1beta/models/' + enc(model) + ':generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(bd),
      signal: combineAbortSignals(options && options.signal, Math.min(timeoutMs || 25000, Math.max(timeLeft(), 5000)))
    }).catch(function () {
      return { ok: false, status: 503, json: async function () { return { error: { message: 'The question writer took too long to answer.' } }; } };
    }), (timeoutMs || 9000) + 1000, 'Gemini HTTP response').then(async function (res) {
      if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_http_response', provider: 'gemini', model: model, elapsed_ms: Date.now() - httpStartedAt, http_status: res.status }));
      return res;
    });
  };
  let last = null;
  // Vision requests need a wider key rotation pool: a text-generation key may be
  // available while its per-model vision quota is exhausted.
  for (const k of rotated.slice(0, keyAttemptLimit)) {
    const ck = k.id + '|' + model;
    if (keyCool[ck] && keyCool[ck] > Date.now()) continue;   // this key is at its limit for this model: skip it
    let bd = body;
    if (thinkingOk) bd = Object.assign({}, body, { generationConfig: Object.assign({}, body.generationConfig, { thinkingConfig: { thinkingLevel: 'low' } }) });
    let res = await send(bd, k.key);
    let data = await withStageTimeout(res.json().catch(function () { return {}; }), 7000, 'Gemini response body');
    if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_body_parsed', provider: 'gemini', model: model, http_status: res.status }));
    if (res.status === 400 && thinkingOk && /thinking/i.test((data.error && data.error.message) || '')) {
      thinkingOk = false;
      res = await send(body, k.key);
      data = await res.json().catch(function () { return {}; });
    }
    if (res.ok) {
      // the usage counter is saved in the background, so it never slows the answer down
      if (k.db) { k.uses = (k.uses || 0) + 1; k.exhausted_until = null; k.last_error = ''; sb('/rest/v1/api_keys?id=eq.' + enc(k.id), { method: 'PATCH', body: { uses: k.uses, last_used: new Date().toISOString(), exhausted_until: null, last_error: null } }).catch(function () { /* ignore */ }); }
      return { res: res, data: data };
    }
    last = { res: res, data: data };
    const msg = JSON.stringify(data.error || {});
    if (res.status === 429) {                                  // limit hit: park this key, use the next one straight away
      const until = coolUntil(msg);
      keyCool[ck] = until;
      if (k.db) {
        k.exhausted_until = new Date(until).toISOString();
        k.last_error = '[' + model + ']' + (isDailyQuota(msg) ? '[DAILY_QUOTA] ' : ' ') + msg.slice(0, 240);
        try { await sb('/rest/v1/api_keys?id=eq.' + enc(k.id), { method: 'PATCH', body: { exhausted_until: k.exhausted_until, last_error: k.last_error } }); } catch (e) { /* ignore */ }
      }
      // A daily quota belongs to this key/model, not to every key. Keep rotating.
      continue;
    }
    if (res.status === 503 || /took too long to answer|temporarily unavailable/i.test(msg)) {
      // A 503/timeout is a model/service outage, not normally a key-specific quota.
      // Retrying the same model against more keys burns most of the job budget.
      // Cool this key/model briefly, then let askGemini switch to an independent provider.
      const until = Date.now() + 60000;
      keyCool[ck] = until;
      if (k.db) {
        try {
          await sb('/rest/v1/api_keys?id=eq.' + enc(k.id), {
            method: 'PATCH',
            body: { exhausted_until: new Date(until).toISOString(), last_error: '[' + model + '][TRANSIENT] ' + msg.slice(0, 220) }
          });
        } catch (e) { /* ignore transient key-status write errors */ }
      }
      console.warn('Gemini model unavailable; stopping key retries and switching provider.', {
        model: model, status: res.status, elapsed_ms: Date.now() - now
      });
      break;
    }
    if ((res.status === 400 || res.status === 401 || res.status === 403) && /api key/i.test(msg)) {   // bad or revoked key
      keyCool[ck] = Date.now() + 3600000;
      keyCache = { at: 0, list: null };
      if (k.db) { try { await sb('/rest/v1/api_keys?id=eq.' + enc(k.id), { method: 'PATCH', body: { enabled: false, last_error: msg.slice(0, 300) } }); } catch (e) { /* ignore */ } }
      continue;
    }
    return last;   // any other error: let the model fallback in askGemini handle it
  }
  return last || { res: { ok: false, status: 429 }, data: { error: { message: 'All API keys are at their limit for this model.' } } };
}

// Gemini Flash-Lite is primary for text generation; Groq is the bounded text-only fallback.
// Gemini also handles scanned-PDF and image vision requests.
function toGroqJsonSchema(schema) {
  if (!schema || typeof schema !== 'object') return null;
  const types = { STRING: 'string', INTEGER: 'integer', NUMBER: 'number', BOOLEAN: 'boolean', OBJECT: 'object', ARRAY: 'array', NULL: 'null' };
  const out = {};
  if (schema.type) out.type = types[String(schema.type).toUpperCase()] || String(schema.type).toLowerCase();
  if (schema.description) out.description = schema.description;
  if (Array.isArray(schema.enum)) out.enum = schema.enum;
  if (Array.isArray(schema.required)) out.required = schema.required.slice();
  if (schema.properties && typeof schema.properties === 'object') {
    out.properties = {};
    Object.keys(schema.properties).forEach(function (key) {
      out.properties[key] = toGroqJsonSchema(schema.properties[key]);
    });
    if (out.type === 'object') out.additionalProperties = false;
  }
  if (schema.items) out.items = toGroqJsonSchema(schema.items);
  if (schema.minItems != null) out.minItems = schema.minItems;
  if (schema.maxItems != null) out.maxItems = schema.maxItems;
  if (schema.minLength != null) out.minLength = schema.minLength;
  if (schema.maxLength != null) out.maxLength = schema.maxLength;
  return out;
}

async function askNvidia(prompt, customBody) {
  const nowIso = new Date().toISOString();
  let rows = [];
  try {
    rows = (await sb('/rest/v1/api_keys?select=id,label,key,uses,exhausted_until&provider=eq.nvidia&enabled=eq.true&or=(exhausted_until.is.null,exhausted_until.lt.' + enc(nowIso) + ')&order=priority.asc,last_used.asc.nullsfirst&limit=3')).data || [];
  } catch (error) { console.warn('NVIDIA key pool lookup failed:', error && error.message || String(error)); }
  const candidates = rows.filter(function (item) { return item.key; });
  const envNvidia = String(setting('NVIDIA_API_KEY', ''));
  if (envNvidia && !candidates.some(function (item) { return item.key === envNvidia; })) candidates.push({ id: null, label: 'Cloudflare NVIDIA_API_KEY secret', key: envNvidia, uses: 0 });
  if (!candidates.length) return null;
  const body = customBody || {
    systemInstruction: { parts: [{ text: 'You write multiple-choice exam questions for university students strictly from the course material provided. Never use outside knowledge. Return valid JSON only.' }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 9000 }
  };
  const messages = [];
  const systemText = (body.systemInstruction && Array.isArray(body.systemInstruction.parts) ? body.systemInstruction.parts : [])
    .map(function (part) { return part && part.text ? String(part.text) : ''; }).filter(Boolean).join('\\n');
  if (systemText) messages.push({ role: 'system', content: systemText });
  for (const item of (body.contents || [])) {
    const parts = Array.isArray(item.parts) ? item.parts : [];
    if (parts.some(function (part) { return part && part.inlineData; })) return null;
    const content = parts.map(function (part) { return part && part.text ? String(part.text) : ''; }).filter(Boolean).join('\\n');
    if (content) messages.push({ role: item.role === 'model' ? 'assistant' : 'user', content: content });
  }
  if (!messages.length && prompt) messages.push({ role: 'user', content: String(prompt) });
  if (!messages.length) return null;
  const generation = body.generationConfig || {};
  const model = String(setting('NVIDIA_MODEL', 'meta/llama-3.3-70b-instruct'));
  const requestBody = { model: model, messages: messages, max_tokens: Math.min(Math.max(Number(generation.maxOutputTokens) || 9000, 256), 16000), temperature: Number(generation.temperature) > 0 ? Math.min(Number(generation.temperature), 2) : 0.2 };
  const schema = toGroqJsonSchema(generation.responseSchema);
  let unwrapArray = false;
  if (schema) {
    let outputSchema = schema;
    if (schema.type === 'array') {
      outputSchema = { type: 'object', properties: { questions: schema }, required: ['questions'], additionalProperties: false };
      unwrapArray = true;
      messages.push({ role: 'system', content: 'Return the requested array inside the JSON object property named questions.' });
    }
    requestBody.response_format = { type: 'json_schema', json_schema: { name: 'prime_cbt_output', strict: false, schema: outputSchema } };
  }
  let lastError = 'NVIDIA request failed.';
  for (const candidate of candidates.slice(0, 2)) {
    const startedAt = Date.now();
    let response, data = {};
    try {
      response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + candidate.key, 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: combineAbortSignals(requestSignal, Math.min(20000, Math.max(timeLeft() - 5000, 5000)))
      });
      data = await response.json().catch(function () { return {}; });
    } catch (error) { lastError = error && error.message || 'xKiro request timed out.'; continue; }
    if (response.ok) {
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!content || typeof content !== 'string') { lastError = 'NVIDIA returned an empty answer.'; continue; }
      sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: { last_used: new Date().toISOString(), uses: (Number(candidate.uses) || 0) + 1, last_error: null }}).catch(function () {});
      console.info('PRIME CBT xKiro generation metrics', JSON.stringify({ elapsed_ms: Date.now() - startedAt, model: model, usage: data.usage || null }));
      if (unwrapArray) {
        try { const parsed = JSON.parse(content); if (Array.isArray(parsed)) return content; if (parsed && Array.isArray(parsed.questions)) return JSON.stringify(parsed.questions); } catch (_) {}
      }
      return content;
    }
    lastError = data && data.error && data.error.message || 'NVIDIA request failed (' + response.status + ').';
    if (candidate.id && response.status === 429) {
      const retry = Number(response.headers.get('retry-after') || 60);
      await sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: { exhausted_until: new Date(Date.now() + Math.max(60, retry) * 1000).toISOString(), last_error: '[NVIDIA 429] ' + String(lastError).slice(0, 180) }}).catch(function () {});
      continue;
    }
    if (candidate.id && (response.status === 401 || response.status === 403)) {
      await sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: { enabled: false, last_error: '[NVIDIA ' + response.status + '] Invalid or revoked API key' }}).catch(function () {});
      continue;
    }
    if (response.status >= 500) continue;
    break;
  }
  throw new HttpError(503, 'NVIDIA AI request failed: ' + String(lastError).slice(0, 240));
}

async function askXkiro(prompt, customBody) {
  const nowIso = new Date().toISOString();
  let rows = [];
  try {
    rows = (await sb('/rest/v1/api_keys?select=id,label,key,uses,exhausted_until&provider=eq.xkiro&enabled=eq.true&or=(exhausted_until.is.null,exhausted_until.lt.' + enc(nowIso) + ')&order=priority.asc,last_used.asc.nullsfirst&limit=3')).data || [];
  } catch (error) { console.warn('xKiro key pool lookup failed:', error && error.message || String(error)); }
  const candidates = rows.filter(function (item) { return item.key; });
  const envXkiro = String(setting('XKIRO_API_KEY', ''));
  if (envXkiro && !candidates.some(function (item) { return item.key === envXkiro; })) candidates.push({ id: null, label: 'Cloudflare XKIRO_API_KEY secret', key: envXkiro, uses: 0 });
  if (!candidates.length) return null;
  const body = customBody || {
    systemInstruction: { parts: [{ text: 'You write multiple-choice exam questions for university students strictly from the course material provided. Never use outside knowledge. Return valid JSON only.' }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 9000 }
  };
  const messages = [];
  const systemText = (body.systemInstruction && Array.isArray(body.systemInstruction.parts) ? body.systemInstruction.parts : [])
    .map(function (part) { return part && part.text ? String(part.text) : ''; }).filter(Boolean).join('\\n');
  if (systemText) messages.push({ role: 'system', content: systemText });
  for (const item of (body.contents || [])) {
    const parts = Array.isArray(item.parts) ? item.parts : [];
    if (parts.some(function (part) { return part && part.inlineData; })) return null;
    const content = parts.map(function (part) { return part && part.text ? String(part.text) : ''; }).filter(Boolean).join('\\n');
    if (content) messages.push({ role: item.role === 'model' ? 'assistant' : 'user', content: content });
  }
  if (!messages.length && prompt) messages.push({ role: 'user', content: String(prompt) });
  if (!messages.length) return null;
  const generation = body.generationConfig || {};
  const model = String(setting('XKIRO_MODEL', 'Qwen 3.7 Flash'));
  const requestBody = { model: model, messages: messages, max_tokens: Math.min(Math.max(Number(generation.maxOutputTokens) || 9000, 256), 16000), temperature: Number(generation.temperature) > 0 ? Math.min(Number(generation.temperature), 2) : 0.2 };
  const schema = toGroqJsonSchema(generation.responseSchema);
  let unwrapArray = false;
  if (schema) {
    let outputSchema = schema;
    if (schema.type === 'array') {
      outputSchema = { type: 'object', properties: { questions: schema }, required: ['questions'], additionalProperties: false };
      unwrapArray = true;
      messages.push({ role: 'system', content: 'Return the requested array inside the JSON object property named questions.' });
    }
    requestBody.response_format = { type: 'json_schema', json_schema: { name: 'prime_cbt_output', strict: false, schema: outputSchema } };
  }
  let lastError = 'xKiro request failed.';
  for (const candidate of candidates.slice(0, 2)) {
    const startedAt = Date.now();
    let response, data = {};
    try {
      response = await fetch('https://api.xkiro.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + candidate.key, 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: combineAbortSignals(requestSignal, Math.min(20000, Math.max(timeLeft() - 5000, 5000)))
      });
      data = await response.json().catch(function () { return {}; });
    } catch (error) { lastError = error && error.message || 'NVIDIA request timed out.'; continue; }
    if (response.ok) {
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!content || typeof content !== 'string') { lastError = 'xKiro returned an empty answer.'; continue; }
      sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: { last_used: new Date().toISOString(), uses: (Number(candidate.uses) || 0) + 1, last_error: null }}).catch(function () {});
      console.info('PRIME CBT NVIDIA generation metrics', JSON.stringify({ elapsed_ms: Date.now() - startedAt, model: model, usage: data.usage || null }));
      if (unwrapArray) {
        try { const parsed = JSON.parse(content); if (Array.isArray(parsed)) return content; if (parsed && Array.isArray(parsed.questions)) return JSON.stringify(parsed.questions); } catch (_) {}
      }
      return content;
    }
    lastError = data && data.error && data.error.message || 'xKiro request failed (' + response.status + ').';
    if (candidate.id && response.status === 429) {
      const retry = Number(response.headers.get('retry-after') || 60);
      await sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: { exhausted_until: new Date(Date.now() + Math.max(60, retry) * 1000).toISOString(), last_error: '[xKiro 429] ' + String(lastError).slice(0, 180) }}).catch(function () {});
      continue;
    }
    if (candidate.id && (response.status === 401 || response.status === 403)) {
      await sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: { enabled: false, last_error: '[xKiro ' + response.status + '] Invalid or revoked API key' }}).catch(function () {});
      continue;
    }
    if (response.status >= 500) continue;
    break;
  }
  throw new HttpError(503, 'xKiro AI request failed: ' + String(lastError).slice(0, 240));
}


let groqRequestQueue = Promise.resolve();
let groqCooldownUntil = 0;
async function askGroq(prompt, customBody, requestSignal, diagnosticContext) {
  const previous = groqRequestQueue;
  let release;
  groqRequestQueue = new Promise(function (resolve) { release = resolve; });
  await previous.catch(function () {});
  try {
    if (requestSignal && requestSignal.aborted) throw new Error('Groq request cancelled before execution.');
    const waitMs = Math.max(0, groqCooldownUntil - Date.now());
    if (waitMs > 0) {
      await withStageTimeout(new Promise(function (resolve) { setTimeout(resolve, waitMs); }), waitMs + 1000, 'Groq organisation rate-limit cooldown');
    }
    if (requestSignal && requestSignal.aborted) throw new Error('Groq request cancelled before execution.');
    return await askGroqUnqueued(prompt, customBody, requestSignal, diagnosticContext);
  } finally {
    release();
  }
}

async function askGroqUnqueued(prompt, customBody, requestSignal, diagnosticContext) {
  let groqRows = [];
  const keyLookupStartedAt = Date.now();
  if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_key_lookup_start', provider: 'groq' }));
  try {
    const nowIso = new Date().toISOString();
    groqRows = (await sb('/rest/v1/api_keys?select=id,label,key,provider,uses,exhausted_until,last_error,priority,last_used&provider=eq.groq&enabled=eq.true&or=(exhausted_until.is.null,exhausted_until.lt.' + enc(nowIso) + ')&order=priority.asc,last_used.asc.nullsfirst&limit=8', { signal: requestSignal })).data || [];
    if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_key_lookup_success', provider: 'groq', elapsed_ms: Date.now() - keyLookupStartedAt, key_count: groqRows.length }));
  } catch (error) {
    if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_key_lookup_failed', provider: 'groq', elapsed_ms: Date.now() - keyLookupStartedAt, error: String(error && error.message || error).slice(0, 240) }));
    console.warn('Groq key pool lookup failed:', error && error.message || String(error));
  }
  const groqCandidates = groqRows.filter(function (item) { return item.key; });
  const envGroq = String(setting('GROQ_API_KEY', ''));
  if (envGroq && !groqCandidates.some(function (item) { return item.key === envGroq; })) groqCandidates.push({ id: null, label: 'Worker secret fallback', key: envGroq, uses: 0 });
  if (!groqCandidates.length) return null;
  // Prefer keys with no recorded quota/auth error. In this installation two Groq
  // keys previously hit the shared TPD ceiling, while one key has no error history.
  const cleanGroqCandidates = groqCandidates.filter(function (item) { return !String(item.last_error || '').trim(); });
  const groqPool = cleanGroqCandidates.length ? cleanGroqCandidates : groqCandidates;
  const body = customBody || {
    systemInstruction: { parts: [{ text: 'You write multiple-choice exam questions for university students strictly from the course material you are given. Never use outside knowledge. Reply with a JSON array only, no other text.' }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 9000 }
  };
  const messages = [];
  const systemText = (body.systemInstruction && Array.isArray(body.systemInstruction.parts) ? body.systemInstruction.parts : [])
    .map(function (part) { return part && part.text ? String(part.text) : ''; }).filter(Boolean).join('\n');
  if (systemText) messages.push({ role: 'system', content: systemText });
  const contents = Array.isArray(body.contents) ? body.contents : [];
  for (const item of contents) {
    const parts = Array.isArray(item.parts) ? item.parts : [];
    // Groq text chat cannot process Gemini inlineData. Keep scanned PDFs/images on Gemini vision.
    if (parts.some(function (part) { return part && part.inlineData; })) return null;
    const content = parts.map(function (part) { return part && part.text ? String(part.text) : ''; }).filter(Boolean).join('\n');
    if (content) messages.push({ role: item.role === 'model' ? 'assistant' : (item.role === 'system' ? 'system' : 'user'), content: content });
  }
  if (!messages.length && prompt) messages.push({ role: 'user', content: String(prompt) });
  if (!messages.length) return null;

  const generation = body.generationConfig || {};
  const model = String(setting('GROQ_MODEL', 'openai/gpt-oss-20b'));
  // Groq enforces a shared input+output tokens-per-minute budget. Fast PDF question
  // shards previously always reserved 6,000 output tokens, even when a long source
  // prompt had already consumed most of the 8k TPM allowance (HTTP 413). Budget the
  // completion against a conservative 7,600-token total and leave provider headroom.
  const estimatedInputTokens = Math.ceil(messages.reduce(function (total, message) {
    return total + String(message.content || '').length;
  }, 0) / 3.5);
  const fastOutputBudget = Math.max(256, Math.min(6000, 7600 - estimatedInputTokens));
  const requestBody = {
    model: model,
    messages: messages,
    max_completion_tokens: diagnosticContext
      ? fastOutputBudget
      : Math.min(Math.max(Number(generation.maxOutputTokens) || 9000, 256), 16000)
  };
  if (Number(generation.temperature) > 0) requestBody.temperature = Math.min(Number(generation.temperature), 2);

  let unwrapArray = false;
  const convertedSchema = toGroqJsonSchema(generation.responseSchema);
  if (convertedSchema) {
    let outputSchema = convertedSchema;
    // Groq's structured-output mode expects an object at the root. Wrap array schemas
    // and unwrap them after the response so the existing question parser stays unchanged.
    if (convertedSchema.type === 'array') {
      outputSchema = {
        type: 'object',
        properties: { questions: convertedSchema },
        required: ['questions'],
        additionalProperties: false
      };
      unwrapArray = true;
    }
    requestBody.response_format = {
      type: 'json_schema',
      json_schema: { name: 'prime_cbt_output', strict: false, schema: outputSchema }
    };
    if (unwrapArray) {
      messages.push({ role: 'system', content: 'Return the requested array inside the JSON object property named questions.' });
    }
  }

  // Rotate the starting key across concurrent calls. Without this, parallel PDF batches
  // all select the same first keys before their asynchronous usage updates are saved.
  const groqStart = groqPool.length ? (groqKeyCursor++ % groqPool.length) : 0;
  const rotatedGroqCandidates = groqPool.slice(groqStart).concat(groqPool.slice(0, groqStart));
  // Try up to two keys per call; rate-limited/invalid keys are parked before fallback.
  const startedAt = Date.now();
  let response = null, data = {}, selectedGroqKey = null;
  for (const candidate of rotatedGroqCandidates.slice(0, 2)) {
    for (let attempt = 0; attempt < 1; attempt++) {
      const httpStartedAt = Date.now();
      if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_http_start', provider: 'groq' }));
      response = await withStageTimeout(fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + candidate.key, 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: combineAbortSignals(requestSignal, Math.min(16000, Math.max(timeLeft() - 5000, 5000)))
      }), 17000, 'Groq HTTP response');
      if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_http_response', provider: 'groq', elapsed_ms: Date.now() - httpStartedAt, http_status: response.status }));
      data = await withStageTimeout(response.json().catch(function () { return {}; }), 7000, 'Groq response body');
      if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, { stage: 'provider_body_parsed', provider: 'groq', elapsed_ms: Date.now() - httpStartedAt, http_status: response.status }));
      let groqErrorMessage = String(data && data.error && data.error.message || '');
      // Some Groq models reject the converted strict JSON Schema even though they
      // support JSON-object output. Retry that specific validation failure once in
      // JSON mode; the normal question parser still validates every returned field.
      if (response.status === 400 && requestBody.response_format && requestBody.response_format.type === 'json_schema'
          && /failed to validate json|json_schema|response_format|schema/i.test(groqErrorMessage)) {
        console.warn('Groq rejected the structured schema; retrying once in JSON-object mode.');
        const fallbackBody = Object.assign({}, requestBody, { response_format: { type: 'json_object' } });
        const fallbackStartedAt = Date.now();
        response = await withStageTimeout(fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + candidate.key, 'Content-Type': 'application/json' },
          body: JSON.stringify(fallbackBody),
          signal: combineAbortSignals(requestSignal, Math.min(16000, Math.max(timeLeft() - 5000, 5000)))
        }), 17000, 'Groq JSON-object fallback response');
        data = await withStageTimeout(response.json().catch(function () { return {}; }), 7000, 'Groq fallback response body');
        if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, {
          stage: 'provider_json_mode_fallback', provider: 'groq', elapsed_ms: Date.now() - fallbackStartedAt,
          http_status: response.status
        }));
        groqErrorMessage = String(data && data.error && data.error.message || '');
      }
      if (response.status === 429 && /tokens per minute|\\bTPM\\b/i.test(groqErrorMessage)) {
        const retryHeader = Number(response.headers.get('retry-after') || 0);
        const retryText = groqErrorMessage.match(/try again in\\s+(\d+(?:\.\d+)?)\\s*s/i);
        const resetText = String(response.headers.get('x-ratelimit-reset-tokens') || '').match(/([\d.]+)s?/i);
        const retrySeconds = Math.max(1, retryHeader, retryText ? Number(retryText[1]) : 0, resetText ? Number(resetText[1]) : 0);
        groqCooldownUntil = Math.max(groqCooldownUntil, Date.now() + Math.min(30, retrySeconds) * 1000);
        console.warn('Groq organisation TPM limit reached; key rotation skipped.', { retry_seconds: Math.min(30, retrySeconds) });
        break;
      }
      if (response.ok) { selectedGroqKey = candidate; break; }
      break;
    }
    if (response && response.ok) break;
    if (candidate.id && response && response.status === 429) {
      const retryHeader = Number(response.headers.get('retry-after') || 0);
      const cooldown = Math.max(60, retryHeader || 60);
      await sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: {
        exhausted_until: new Date(Date.now() + cooldown * 1000).toISOString(),
        last_error: '[Groq 429] ' + String(data && data.error && data.error.message || 'Rate limited').slice(0, 180)
      }}).catch(function () {});
      continue;
    }
    if (candidate.id && response && (response.status === 401 || response.status === 403)) {
      await sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: {
        enabled: false, last_error: '[Groq ' + response.status + '] Invalid or revoked API key'
      }}).catch(function () {});
      continue;
    }
    if (response && response.status >= 500) continue;
    break;
  }
  if (!response || !response.ok) {
    const detail = data && data.error && data.error.message ? data.error.message : 'Groq request failed.';
    const status = response.status === 429 ? 429 : (response.status === 401 || response.status === 403 ? 503 : 502);
    console.warn('PRIME CBT Groq generation request failed', JSON.stringify({
      status: response.status,
      elapsed_ms: Date.now() - startedAt,
      retry_after: response.headers.get('retry-after'),
      remaining_tokens: response.headers.get('x-ratelimit-remaining-tokens'),
      remaining_requests: response.headers.get('x-ratelimit-remaining-requests')
    }));
    throw new HttpError(status, 'Groq AI request failed (' + response.status + '): ' + String(detail).slice(0, 260));
  }
  if (selectedGroqKey && selectedGroqKey.id) {
    sb('/rest/v1/api_keys?id=eq.' + enc(selectedGroqKey.id), { method: 'PATCH', body: {
      last_used: new Date().toISOString(), uses: (Number(selectedGroqKey.uses) || 0) + 1, last_error: null
    }}).catch(function () {});
  }
  console.info('PRIME CBT Groq generation metrics', JSON.stringify({
    elapsed_ms: Date.now() - startedAt,
    prompt_tokens: data.usage && data.usage.prompt_tokens,
    completion_tokens: data.usage && data.usage.completion_tokens,
    cached_tokens: data.usage && data.usage.prompt_tokens_details && data.usage.prompt_tokens_details.cached_tokens,
    remaining_tokens: response.headers.get('x-ratelimit-remaining-tokens')
  }));
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content || typeof content !== 'string') throw new HttpError(502, 'Groq returned an empty answer. Please try again.');
  if (unwrapArray) {
    try {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return content;
      if (parsed && Array.isArray(parsed.questions)) return JSON.stringify(parsed.questions);
    } catch (error) { /* the existing parser will provide the final validation */ }
  }
  return content;
}


/* OpenAI-compatible independent providers: OpenAI, OpenRouter, SambaNova, Cohere and Cloudflare Workers AI. */
async function askAdditionalProvider(provider, prompt, customBody, requestSignal, requestOptions) {
  const cloudflareAccountId = String(setting('CLOUDFLARE_ACCOUNT_ID', '')).trim();
  if (provider === 'cloudflare' && !cloudflareAccountId) return null;
  const configs = {
    openai: { base: 'https://api.openai.com/v1', model: setting('OPENAI_QGEN_MODEL', 'gpt-4.1-mini'), env: 'OPENAI_API_KEY' },
    openrouter: { base: 'https://openrouter.ai/api/v1', model: (function () { const configured = String(setting('OPENROUTER_MODEL', 'openrouter/free') || '').trim(); return configured === 'openai/gpt-oss-20b:free' ? 'openrouter/free' : configured; })(), env: 'OPENROUTER_API_KEY' },
    sambanova: { base: 'https://api.sambanova.ai/v1', model: setting('SAMBANOVA_MODEL', 'Meta-Llama-3.3-70B-Instruct'), env: 'SAMBANOVA_API_KEY' },
    cohere: { base: 'https://api.cohere.com/compatibility/v1', model: setting('COHERE_MODEL', 'command-r-08-2024'), env: 'COHERE_API_KEY' },
    cloudflare: { base: 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(cloudflareAccountId) + '/ai/v1', model: setting('CLOUDFLARE_QGEN_MODEL', '@cf/meta/llama-3.1-8b-instruct'), env: 'CLOUDFLARE_API_TOKEN' }
  };
  const config = configs[provider];
  if (!config) return null;
  const nowIso = new Date().toISOString();
  let rows = [];
  try {
    rows = (await sb('/rest/v1/api_keys?select=id,label,key,uses,exhausted_until&provider=eq.' + enc(provider) +
      '&enabled=eq.true&or=(exhausted_until.is.null,exhausted_until.lt.' + enc(nowIso) +
      ')&order=priority.asc,last_used.asc.nullsfirst&limit=8', { signal: requestSignal })).data || [];
  } catch (error) { console.warn(provider + ' key pool lookup failed:', error && error.message || String(error)); }
  const candidates = rows.filter(function (item) { return item.key; });
  const envKey = String(setting(config.env, ''));
  if (envKey && !candidates.some(function (item) { return item.key === envKey; })) {
    candidates.push({ id: null, label: 'Cloudflare ' + config.env + ' secret', key: envKey, uses: 0 });
  }
  if (!candidates.length) return null;

  const body = customBody || {
    systemInstruction: { parts: [{ text: 'Write university multiple-choice exam questions strictly from the supplied course material. Return valid JSON only.' }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.25, maxOutputTokens: 6000 }
  };
  const messages = [];
  const systemText = (body.systemInstruction && Array.isArray(body.systemInstruction.parts) ? body.systemInstruction.parts : [])
    .map(function (part) { return part && part.text ? String(part.text) : ''; }).filter(Boolean).join('\n');
  if (systemText) messages.push({ role: 'system', content: systemText });
  for (const item of (Array.isArray(body.contents) ? body.contents : [])) {
    const parts = Array.isArray(item.parts) ? item.parts : [];
    if (parts.some(function (part) { return part && part.inlineData; })) return null;
    const content = parts.map(function (part) { return part && part.text ? String(part.text) : ''; }).filter(Boolean).join('\n');
    if (content) messages.push({ role: item.role === 'model' ? 'assistant' : 'user', content: content });
  }
  if (!messages.length && prompt) messages.push({ role: 'user', content: String(prompt) });
  if (!messages.length) return null;
  const generation = body.generationConfig || {};
  const maxTokens = Math.min(Math.max(Number(generation.maxOutputTokens) || 5000, 256), 9000);
  const requestBody = { model: config.model, messages: messages, max_tokens: maxTokens,
    temperature: Number(generation.temperature) > 0 ? Math.min(Number(generation.temperature), 1) : 0.2 };
  if (provider === 'openai') {
    requestBody.max_completion_tokens = maxTokens;
    delete requestBody.max_tokens;
    delete requestBody.temperature;
  }
  if (generation.responseSchema || generation.responseMimeType === 'application/json') {
    requestBody.response_format = { type: 'json_object' };
    messages.unshift({ role: 'system', content: 'Return the complete answer as valid JSON. Do not include markdown fences.' });
  }

  let lastError = provider + ' request failed.';
  for (const candidate of candidates.slice(0, requestOptions && requestOptions.fastQuestionBatch ? 2 : 3)) {
    let response, data = {};
    try {
      response = await withStageTimeout(fetch(config.base + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + candidate.key, 'Content-Type': 'application/json',
          ...(provider === 'openrouter' ? { 'HTTP-Referer': 'https://prime-cbt.name.ng', 'X-Title': 'PRIME CBT' } : {}) },
        body: JSON.stringify(requestBody),
        signal: combineAbortSignals(requestSignal, Math.min(18000, Math.max(timeLeft() - 5000, 5000)))
      }), 19000, provider + ' HTTP response');
      data = await withStageTimeout(response.json().catch(function () { return {}; }), 7000, provider + ' response body');
    } catch (error) { lastError = String(error && error.message || error); continue; }
    if (response.ok) {
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (typeof content !== 'string' || !content.trim()) { lastError = provider + ' returned an empty answer.'; continue; }
      if (candidate.id) sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH',
        body: { last_used: new Date().toISOString(), uses: (Number(candidate.uses) || 0) + 1, exhausted_until: null, last_error: null }}).catch(function () {});
      console.info('PRIME CBT provider generation metrics', JSON.stringify({ provider: provider, model: config.model, usage: data.usage || null }));
      return content;
    }
    lastError = data && data.error && (data.error.message || data.error) || provider + ' request failed (' + response.status + ').';
    if (candidate.id && response.status === 429) {
      const retry = Math.max(60, Number(response.headers.get('retry-after') || 60));
      await sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH', body: {
        exhausted_until: new Date(Date.now() + retry * 1000).toISOString(),
        last_error: '[' + provider + ' 429] ' + String(lastError).slice(0, 180)
      }}).catch(function () {});
      continue;
    }
    if (candidate.id && (response.status === 401 || response.status === 403)) {
      await sb('/rest/v1/api_keys?id=eq.' + enc(candidate.id), { method: 'PATCH',
        body: { enabled: false, last_error: '[' + provider + ' ' + response.status + '] Invalid or revoked API key' }}).catch(function () {});
      continue;
    }
    if (response.status >= 500) continue;
    break;
  }
  throw new HttpError(503, provider + ' AI request failed: ' + String(lastError).slice(0, 220));
}

// Gemini is the primary question writer because the configured Gemini pool is larger.
// Groq remains a fallback, but its shared organisation token limit must not block every batch.
async function askQuestionBankWriter(prompt, customBody, options) {
  const failures = [];
  const providers = [
    ['gemini', askGemini],
    ['groq', askGroq],
    ['xkiro', askXkiro],
    ['nvidia', askNvidia],
    ['openai', function (p,b) { return askAdditionalProvider('openai',p,b); }],
    ['openrouter', function (p,b) { return askAdditionalProvider('openrouter',p,b); }],
    ['sambanova', function (p,b) { return askAdditionalProvider('sambanova',p,b); }],
    ['cohere', function (p,b) { return askAdditionalProvider('cohere',p,b); }],
    ['cloudflare', function (p,b) { return askAdditionalProvider('cloudflare',p,b); }]
  ];
  const fastQuestionBatch = !!(options && options.fastQuestionBatch);
  const diagnosticContext = options && options.job_id ? {
    job_id: options.job_id,
    batch_no: Math.max(0, Number(options.job_batch_no) || 0),
    shard_no: Math.max(0, Number(options.shard_no) || 0),
    requested: Math.max(0, Number(options.requested) || 0)
  } : null;
  if (fastQuestionBatch) {
    // Keep background PDF batches bounded: try Gemini, then the Groq key pool
    // (clean keys first), followed by OpenAI and the short OpenRouter fallback.
    // A 4,200-token ceiling is enough for an 18-question shard and prevents the
    // default 9,000-token Gemini completion reservation on every fallback attempt.
    const fastBody = customBody || {
      systemInstruction: { parts: [{ text: 'Write university multiple-choice questions strictly from the supplied course material. Return valid JSON only.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: Math.min(4200, Math.max(700, Math.max(1, Number(options && options.requested) || 18) * 700)), responseMimeType: 'application/json', responseSchema: QUESTIONS_SCHEMA }
    };
    const fastProviderOptions = { fastQuestionBatch: true };
    const primaryProviders = [
      // Gemini's key pool is quota-paused but fails quickly; then try the Groq key
      // without prior quota errors before paid/slow alternatives.
      ['gemini', function (signal) { return askGemini(prompt, fastBody, Object.assign({}, options || {}, { fastQuestionBatch: true, signal: signal, diagnosticContext: diagnosticContext })); }, 18000],
      ['groq', function (signal) { return askGroq(prompt, fastBody, signal, diagnosticContext); }, 18000],
      ['openai', function (signal) { return askAdditionalProvider('openai', prompt, fastBody, signal, fastProviderOptions); }, 10000],
      // OpenRouter is retained as a no-cost fallback, but bounded tightly because
      // live calls to its free router have been timing out at 15 seconds.
      ['openrouter', function (signal) { return askAdditionalProvider('openrouter', prompt, fastBody, signal, fastProviderOptions); }, 10000],
      ['sambanova', function (signal) { return askAdditionalProvider('sambanova', prompt, fastBody, signal, fastProviderOptions); }, 10000],
      ['cohere', function (signal) { return askAdditionalProvider('cohere', prompt, fastBody, signal, fastProviderOptions); }, 10000],
      ['cloudflare', function (signal) { return askAdditionalProvider('cloudflare', prompt, fastBody, signal, fastProviderOptions); }, 10000]
    ];
    for (const entry of primaryProviders) {
      const controller = new AbortController();
      const startedAt = Date.now();
      if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, {
        stage: 'provider_attempt_start', provider: entry[0]
      }));
      try {
        const raw = await withStageTimeout(
          function () { return entry[1](controller.signal); },
          entry[2],
          'fast provider ' + entry[0]
        );
        const parsed = parseJsonArray(raw);
        if (!Array.isArray(parsed) || !parsed.length) throw new Error(entry[0] + ' returned no usable JSON question array.');
        const requestedCount = Math.max(0, Number(options && options.requested) || 0);
        const minimumCount = requestedCount ? Math.max(1, Math.ceil(requestedCount * 0.25)) : 1;
        if (parsed.length < minimumCount) throw new Error(entry[0] + ' returned too few questions (' + parsed.length + '/' + requestedCount + ' requested); trying the next provider.');
        const sourceText = String(options && options.source_text || '');
        if (sourceText) {
          const normalizedSource = normQ(sourceText);
          const sourceMatched = parsed.filter(function (item) {
            const quote = normQ(item && item.source_quote || '');
            return quote.length >= 15 && normalizedSource.indexOf(quote) >= 0;
          });
          const requiredMatches = Math.min(3, parsed.length);
          if (sourceMatched.length < requiredMatches) throw new Error(entry[0] + ' returned too few source-matched questions (' + sourceMatched.length + '/' + parsed.length + ').');
        }
        if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, {
          stage: 'provider_attempt_success', provider: entry[0],
          elapsed_ms: Date.now() - startedAt, response_chars: String(raw || '').length
        }));
        console.info('Question-generation provider selected:', { provider: entry[0], duration_ms: Date.now() - startedAt });
        return raw;
      } catch (error) {
        try { controller.abort(); } catch (_) { /* already aborted */ }
        failures.push(entry[0] + ': ' + String(error && error.message || error).slice(0, 220));
        if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, {
          stage: 'provider_attempt_failed', provider: entry[0],
          elapsed_ms: Date.now() - startedAt,
          error: String(error && error.message || error).slice(0, 300)
        }));
      }
    }

    // Keep the fast background path bounded to the providers currently configured
    // for this installation. Xkiro/NVIDIA remain available to the standard path,
    // but probing unconfigured providers adds delay to every failed fast shard.
    throw new Error('Fast question-generation providers failed. ' + failures.join(' | '));
  }
  for (const entry of providers) {
    const name = entry[0], call = entry[1];
    if (timeLeft() < 9000) break;
    const startedAt = Date.now();
    if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, {
      stage: 'provider_attempt_start', provider: name + ':standard'
    }));
    try {
      const fastQuestionBatch = !!(runCtx.getStore() && runCtx.getStore().fastQuestionBatch);
      const providerTimeout = Math.max(5000, Math.min(fastQuestionBatch ? 25000 : 45000, timeLeft() - 5000));
      const answer = await withStageTimeout(call(prompt, customBody), providerTimeout, 'question-bank ' + name);
      if (typeof answer === 'string' && answer.trim()) {
        if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, {
          stage: 'provider_attempt_success', provider: name + ':standard',
          elapsed_ms: Date.now() - startedAt, response_chars: answer.length
        }));
        console.info('PRIME CBT question-bank provider selected', JSON.stringify({
          provider: name, elapsed_ms: Date.now() - startedAt, response_chars: answer.length
        }));
        return answer;
      }
      failures.push(name + ': no usable response');
      if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, {
        stage: 'provider_attempt_empty', provider: name + ':standard', elapsed_ms: Date.now() - startedAt
      }));
      console.warn('PRIME CBT question-bank provider returned no usable response', {
        provider: name, elapsed_ms: Date.now() - startedAt
      });
    } catch (error) {
      const message = String(error && error.message || error).slice(0, 180);
      failures.push(name + ': ' + message);
      if (diagnosticContext) await recordQuestionGenerationShardMetric(Object.assign({}, diagnosticContext, {
        stage: 'provider_attempt_failed', provider: name + ':standard',
        elapsed_ms: Date.now() - startedAt, error: message
      }));
      console.error('PRIME CBT question-bank provider failed', JSON.stringify({
        provider: name, elapsed_ms: Date.now() - startedAt, error: message
      }));
    }
  }
  throw new Error('All question-generation providers failed. ' + failures.join(' | '));
}

async function askGemini(prompt, customBody, options) {
  const body = customBody || {
    systemInstruction: { parts: [{ text: 'You write multiple-choice exam questions for university students strictly from the course material you are given. Never use outside knowledge. Write all mathematics, formulas and chemical equations in LaTeX. Reply with a JSON array only, no other text.' }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 9000, responseMimeType: 'application/json', responseSchema: QUESTIONS_SCHEMA }
  };

  // Gemini Flash-Lite is the fast primary writer. Groq is a bounded fallback,
  // not a provider that can delay every request by cycling through a large key pool.
  const hasInlineData = (body.contents || []).some(function (item) {
    return (item.parts || []).some(function (part) { return !!(part && part.inlineData); });
  });
  let lastMsg = '', lastStatus = 0, groqAttempted = false, locationUnsupportedAttempts = 0;
  const generationStartedAt = Date.now();
  // Keep the newer Gemini 4 vision model as an OCR-only fallback so routine text generation
  // does not silently move to a different pricing/performance tier.
  const fastQuestionBatch = !!(options && options.fastQuestionBatch);
  const modelCandidates = hasInlineData ? geminiModels().concat(['gemini-4-hydrogen']) : (fastQuestionBatch ? geminiModels().slice(0, 2) : geminiModels());
  for (const model of Array.from(new Set(modelCandidates))) {
    if (deadModel[model] && deadModel[model] > Date.now()) continue;
    if (!fastQuestionBatch && timeLeft() < 12000) break;
    const r = await geminiCall(model, body, fastQuestionBatch ? 9000 : 12000, { fastQuestionBatch: fastQuestionBatch, pdfOcr: !!(options && options.pdfOcr), signal: options && options.signal, diagnosticContext: options && options.diagnosticContext }), res = r.res, data = r.data;
    if (res.ok) {
      const cand = (data.candidates || [])[0];
      if (!cand) {
        const why = data.promptFeedback && data.promptFeedback.blockReason;
        lastStatus = 502;
        lastMsg = 'The question writer returned no answer' + (why ? ' (' + why + ')' : '') + '.';
        continue;
      }
      const answerText = ((cand.content && cand.content.parts) || []).map(function (p) { return p.text || ''; }).join('').trim();
      if (!answerText) {
        // A successful HTTP response can still contain no readable vision transcription.
        // Do not stop on that empty candidate: try the next configured Gemini model/key pool.
        lastStatus = 502;
        lastMsg = 'Gemini returned an empty transcription for this document; trying the next vision model.';
        continue;
      }
      console.info('Question-generation provider benchmark:', { provider: 'gemini', model: model, duration_ms: Date.now() - generationStartedAt, status: 'success' });
      return answerText;
    }
    lastStatus = res.status;
    lastMsg = (data && data.error && data.error.message) || 'The question writer is not available.';
    if (/User location is not supported for the API use/i.test(lastMsg)) {
      // A location error can be model/key-specific in the configured pool. The fast
      // path is limited to two Gemini models, so try the second before using Groq.
      locationUnsupportedAttempts += 1;
      if (fastQuestionBatch && locationUnsupportedAttempts < modelCandidates.length) continue;
      break;
    }
    if (res.status === 404) { deadModel[model] = Date.now() + 6 * 3600000; continue; }
    // Quotas are model-specific. For image/PDF OCR, try the next configured
    // Gemini model instead of falling through to text-only providers (which
    // cannot read inlineData). Text generation keeps its fast provider fallback.
    if (res.status === 429) {
      console.warn('Gemini model quota reached.', { model: model, vision: hasInlineData, message: String(lastMsg).slice(0, 180) });
      // Quotas are model-specific for both text and vision. Try the next configured
      // Gemini model before falling back to a different provider.
      continue;
    }
    if (res.status === 503) {
      console.warn('Gemini model unavailable.', {
        model: model, vision: hasInlineData, duration_ms: Date.now() - generationStartedAt, message: String(lastMsg).slice(0, 160)
      });
      continue;
    }
    if (res.status === 400 || res.status === 403) continue;
    break;
  }

  // A parallel question shard gets one bounded Gemini attempt only. It must
  // return quickly so other completed shards can be saved; normal interactive
  // generation retains the full provider fallback chain below.
  if (fastQuestionBatch) {
    // Keep provider failover in askQuestionBankWriter. Calling Groq here bypassed
    // the independent OpenRouter pool and exhausted the shared Groq organisation
    // quota before the other configured providers could be tried.
    throw new HttpError(lastStatus || 503, lastMsg || 'Gemini fast question-generation request returned no answer.');
  }

  // Regional fallback is deliberately independent of the Gemini model list.
// When Gemini explicitly rejects the caller's region, use the already-configured
  // Groq text endpoint immediately instead of cycling through other Gemini models.
  if (!hasInlineData && /User location is not supported for the API use/i.test(lastMsg) && timeLeft() > 8000) {
    groqAttempted = true;
    try {
      const groqAnswer = await askGroq(prompt, body);
      if (groqAnswer) {
        console.info('Question-generation provider benchmark:', { provider: 'groq', fallback_reason: 'gemini_region_restriction', duration_ms: Date.now() - generationStartedAt, status: 'success' });
        return groqAnswer;
      }
      lastMsg = 'Gemini API access is restricted for this request location, and Groq returned no answer.';
    } catch (error) {
      lastStatus = error.status || 502;
      lastMsg = 'Gemini API access is restricted for this request location. Groq fallback failed: ' + String(error.message || error).slice(0, 220);
    }
  }

  // NVIDIA NIM is the first text-only fallback after Gemini. Its hosted API is OpenAI-compatible.
  if (!hasInlineData && timeLeft() > 10000) {
    try {
      const nvidiaAnswer = await askNvidia(prompt, body);
      if (nvidiaAnswer) { console.info('Question-generation provider benchmark:', { provider: 'nvidia', duration_ms: Date.now() - generationStartedAt, status: 'success' }); return nvidiaAnswer; }
    } catch (error) {
      console.warn('NVIDIA fallback question-generation request failed:', error && error.message ? error.message : String(error));
      if (!lastMsg) { lastStatus = error.status || 502; lastMsg = error.message || 'NVIDIA fallback failed.'; }
    }
  }

  // xKiro (Qwen 3.7 Flash) is the next OpenAI-compatible text fallback.
  if (!hasInlineData && timeLeft() > 9000) {
    try {
      const xkiroAnswer = await askXkiro(prompt, body);
      if (xkiroAnswer) { console.info('Question-generation provider benchmark:', { provider: 'xkiro', duration_ms: Date.now() - generationStartedAt, status: 'success' }); return xkiroAnswer; }
    } catch (error) {
      console.warn('xKiro fallback question-generation request failed:', error && error.message ? error.message : String(error));
      if (!lastMsg) { lastStatus = error.status || 502; lastMsg = error.message || 'xKiro fallback failed.'; }
    }
  }

  // Groq remains the final text-only fallback.
  if (!hasInlineData && !groqAttempted && timeLeft() > 8000) {
    try {
      const groqAnswer = await askGroq(prompt, body);
      if (groqAnswer) { console.info('Question-generation provider benchmark:', { provider: 'groq', duration_ms: Date.now() - generationStartedAt, status: 'success' }); return groqAnswer; }
    } catch (error) {
      console.error('Groq fallback question-generation request failed:', error && error.message ? error.message : String(error));
      if (!lastMsg) { lastStatus = error.status || 502; lastMsg = error.message || 'Groq fallback failed.'; }
    }
  }
  throw new HttpError(lastStatus || 503, lastMsg || 'No available AI model is ready. Check the API key status.');
}

// Splits long text into n parts, cutting at a line break where possible.
function splitText(text, n) {
  if (n <= 1) return [text];
  const size = Math.ceil(text.length / n), out = [];
  let pos = 0;
  while (pos < text.length && out.length < n) {
    let end = Math.min(text.length, pos + size);
    if (end < text.length) { const nl = text.indexOf('\n', end); if (nl > -1 && nl - end < 800) end = nl; }
    out.push(text.slice(pos, end));
    pos = end;
  }
  if (pos < text.length && out.length) out[out.length - 1] += text.slice(pos);
  return out;
}

// Mixes the options so the right answer is not always in the same place. Skips "all of the above" style options.
function shuffleOptions(options, correct) {
  if (options.some(function (o) { return /\b(all|none|both)\b.*\b(above|these|them)\b|\bany of the above\b/i.test(o); })) return { options: options, correct_index: correct };
  const items = options.map(function (t, i) { return { t: t, ok: i === correct }; });
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const x = items[i]; items[i] = items[j]; items[j] = x;
  }
  return { options: items.map(function (i) { return i.t; }), correct_index: items.findIndex(function (i) { return i.ok; }) };
}

// Scanned PDFs and pictures have no text layer. Gemini reads them as images, so it writes the text out for us.
// One OCR request for one small PDF piece or one picture.
async function ocrPiece(bytes, mime) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString('base64');
  const body = {
    contents: [{ role: 'user', parts: [
      { inlineData: { mimeType: mime || 'application/pdf', data: data } },
      { text: 'Transcribe all the text in this document in reading order, page by page. Write every equation and formula in LaTeX inside \\( ... \\). Do not summarise, translate or comment. Output the transcription only.' }
    ] }],
    generationConfig: { temperature: 0, maxOutputTokens: 24000 }
  };
  const transcript = String(await askGemini('', body, { pdfOcr: true }) || '').trim();
  const readable = transcript.replace(/\\s+/g, '').replace(/[^\\p{L}\\p{N}]/gu, '');
  if (readable.length < 20) {
    throw new HttpError(502, 'Gemini vision returned no usable OCR text for this scanned PDF page group. Check the Gemini vision model quota/access or upload a clearer scan.');
  }
  return transcript;
}

// Scanned PDF of ANY size: cut into small page groups and read them in parallel.
async function ocrPdfWithGemini(buf) {
  let src = null;
  if (PDFLib) { try { src = await PDFLib.PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false }); } catch (e) { src = null; } }
  if (!src) {
    if (buf.length > 14 * 1024 * 1024) throw new HttpError(400, 'Large scanned PDFs need the "pdf-lib" package. Add "pdf-lib": "1.17.1" to package.json and redeploy.');
    return ocrPiece(new Uint8Array(buf));
  }
  const total = src.getPageCount(), ranges = [];
  for (let i = 0; i < total; i += OCR_PAGES) ranges.push([i, Math.min(i + OCR_PAGES, total)]);
  const results = new Array(ranges.length).fill('');
  let next = 0, chars = 0, lastErr = '';

  async function piece(from, to) {
    const doc = await PDFLib.PDFDocument.create();
    const idx = []; for (let k = from; k < to; k++) idx.push(k);
    (await doc.copyPages(src, idx)).forEach(function (p) { doc.addPage(p); });
    const bytes = await doc.save({ useObjectStreams: false });
    if (bytes.length > OCR_MAX_BYTES) {
      if (to - from <= 1) throw new HttpError(413, 'A scanned PDF page is too large for OCR. Reduce the PDF scan resolution or split that page into a separate, smaller PDF.');
      const mid = from + Math.ceil((to - from) / 2);
      return (await piece(from, mid)) + '\n' + (await piece(mid, to));
    }
    try {
      return await ocrPiece(bytes);
    } catch (ocrError) {
      // A large page group can exceed a vision model's useful input window even
      // when the PDF payload is under the byte limit. Split only the failed group,
      // preserving page order and avoiding repeat work for successful groups.
      if (to - from > 1 && timeLeft() > 90000) {
        const mid = from + Math.ceil((to - from) / 2);
        console.warn('Retrying failed PDF OCR group as smaller page ranges:', {
          from_page: from + 1, to_page: to, error: String(ocrError && ocrError.message || ocrError).slice(0, 180)
        });
        return (await piece(from, mid)) + '\n' + (await piece(mid, to));
      }
      throw ocrError;
    }
  }
  async function worker() {
    // stop starting new pieces when the time budget is nearly used up
    while (next < ranges.length && chars < MAX_TEXT && timeLeft() > 90000) {
      const i = next++;
      try { results[i] = await piece(ranges[i][0], ranges[i][1]); chars += results[i].length; }
      catch (e) { lastErr = (e && e.message) || 'OCR failed'; if (/not valid/i.test(lastErr)) next = ranges.length; }
    }
  }
  await Promise.all(Array.from({ length: ocrConcurrency() }, worker));
  const text = results.join('\n');
  if (!text.replace(/\s+/g, '').length && lastErr) throw new HttpError(502, lastErr);
  return text;
}

// Downloads the file (PDF, .pptx, .docx or picture) and returns its text. Scans and pictures are read with AI (OCR).
// "fallback" is text the admin page already read in the browser; it is used only if the server cannot read the file.
const materialTextCache = new Map();
const materialTextInFlight = new Map();
const MATERIAL_TEXT_INFLIGHT_TTL_MS = 45000;
async function loadMaterialText(mat, fallback) {
  const key = mat && mat.id && mat.file_url ? String(mat.id) + '|' + String(mat.file_hash || mat.file_url) : '';
  if (!key) return loadMaterialTextUncached(mat, fallback);
  const pending = materialTextInFlight.get(key);
  // Await the shared extraction explicitly to preserve sibling shard contexts.
  if (pending && Date.now() - pending.startedAt < MATERIAL_TEXT_INFLIGHT_TTL_MS) return await pending.promise;
  if (pending) materialTextInFlight.delete(key);
  const promise = loadMaterialTextUncached(mat, fallback);
  const entry = { promise: promise, startedAt: Date.now() };
  materialTextInFlight.set(key, entry);
  try { return await promise; }
  finally { if (materialTextInFlight.get(key) === entry) materialTextInFlight.delete(key); }
}
function combineAbortSignals(primarySignal, timeoutMs) {
  // Use a Worker-local controller instead of AbortSignal.any(). This keeps the
  // timeout path explicit and compatible with Cloudflare subrequest cancellation.
  const controller = new AbortController();
  const abort = function () {
    if (!controller.signal.aborted) {
      try { controller.abort(); } catch (_) { /* already aborted */ }
    }
  };
  let timer = null;
  if (primarySignal) {
    if (primarySignal.aborted) abort();
    else primarySignal.addEventListener('abort', abort, { once: true });
  }
  if (!controller.signal.aborted) {
    timer = setTimeout(abort, Math.max(1000, Number(timeoutMs) || 15000));
    controller.signal.addEventListener('abort', function () {
      if (timer) clearTimeout(timer);
      if (primarySignal) primarySignal.removeEventListener('abort', abort);
    }, { once: true });
  }
  return controller.signal;
}

function withStageTimeout(promiseOrFactory, ms, stage) {
  const timeoutError = function () {
    return new Error('Processing timed out during ' + stage + ' after ' + Math.round(ms / 1000) + ' seconds.');
  };
  // Arm the timer before invoking a provider factory. Calling the factory in this
  // same execution context preserves Worker async-local request context while
  // still bounding synchronous setup and the returned asynchronous operation.
  return new Promise(function (resolve, reject) {
    let settled = false;
    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      reject(timeoutError());
    }, ms);
    let promise;
    try {
      promise = typeof promiseOrFactory === 'function' ? promiseOrFactory() : promiseOrFactory;
    } catch (error) {
      settled = true;
      clearTimeout(timer);
      reject(error);
      return;
    }
    Promise.resolve(promise).then(function (value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }, function (error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
  });
}
async function loadMaterialTextUncached(mat, fallback) {
  const cacheKey = mat && mat.id && mat.file_url ? String(mat.id) + '|' + String(mat.file_hash || mat.file_url) : '';
  const sourceSignature = String(mat && (mat.file_hash || mat.file_url) || '');
  const cached = cacheKey ? materialTextCache.get(cacheKey) : null;
  if (cached && Date.now() - cached.at < 15 * 60 * 1000) return cached.text;
  // Durable cache survives Worker restarts and scheduled job invocations.
  if (mat && mat.id && sourceSignature) {
    try {
      const rows = (await sb('/rest/v1/material_processing_cache?material_id=eq.' + enc(mat.id) + '&select=source_signature,extracted_text&limit=1')).data || [];
      if (rows[0] && rows[0].source_signature === sourceSignature && String(rows[0].extracted_text || '').replace(/\\s+/g, '').length >= 80) {
        const durableText = String(rows[0].extracted_text).slice(0, MAX_TEXT);
        materialTextCache.set(cacheKey, { at: Date.now(), text: durableText });
        return durableText;
      }
    } catch (cacheReadError) { console.warn('Material text cache read skipped:', cacheReadError && cacheReadError.message || String(cacheReadError)); }
  }
  let text = '', problem = '', buf = null, usedFallback = false;
  if (mat && mat.file_url) {
    try {
      const fileUrl = new URL(String(mat.file_url));
      const r2Prefix = '/api/material-pdf/';
      if (fileUrl.pathname.startsWith(r2Prefix)) {
        // Read PRIME PDFs directly from the bound R2 bucket. Fetching our own Worker URL
        // from inside the Worker can fail with a Cloudflare 522 on same-zone subrequests.
        const key = decodeURIComponent(fileUrl.pathname.slice(r2Prefix.length));
        if (!/^course-materials\/[A-Za-z0-9_-]+\.(pdf|pptx?|docx?|txt)$/.test(key)) throw new Error('The Cloudflare material path is invalid.');
        const supplied = Buffer.from(String(fileUrl.searchParams.get('s') || ''), 'hex');
        const expected = Buffer.from(crypto.createHmac('sha256', adminSecret()).update('read|' + key).digest('hex'), 'hex');
        if (!supplied.length || supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) throw new Error('The Cloudflare PDF link is invalid or expired.');
        const bucket = setting('PDF_BUCKET', null);
        if (!bucket || typeof bucket.get !== 'function') throw new Error('Cloudflare R2 PDF storage is not connected.');
        const object = await withStageTimeout(bucket.get(key), 20000, 'R2 object read');
        if (!object) throw new Error('PDF not found in Cloudflare R2.');
        buf = Buffer.from(await withStageTimeout(object.arrayBuffer(), 45000, 'R2 file download'));
      } else {
        // Bound both the upstream request and response-body read. A stalled legacy
        // Supabase Storage URL must not hold a question-job worker lease indefinitely.
        const dl = await withStageTimeout(fetch(mat.file_url, { signal: AbortSignal.timeout(25000) }), 25000, 'material file request');
        if (dl.ok) buf = Buffer.from(await withStageTimeout(dl.arrayBuffer(), 45000, 'material file download'));
        else problem = 'Could not download the file (' + dl.status + ').';
      }
    } catch (e) { problem = (e && e.message) || ''; }
  }
  if (buf) { try { text = (await withStageTimeout(extractText(buf, mat && mat.file_url), 45000, 'PDF/text extraction')).text; } catch (e) { problem = (e && e.message) || problem; console.error('Material file-read stage failed:', problem); } }
  text = String(text || '');
  const tooShort = function (t, min) { return String(t).replace(/\s+/g, '').length < (min || 200); };

  // A picture, or a PDF with no text layer: read it with Gemini vision (equations come out as LaTeX)
  if (tooShort(text) && buf && (await hasKeys())) {
    const mime = imageMime(buf);
    try {
      if (buf.slice(0, 5).toString() === '%PDF-') { text = await ocrPdfWithGemini(buf); problem = ''; }
      else if (mime) {
        if (buf.length > 14 * 1024 * 1024) throw new HttpError(400, 'This picture is too large to read. Use a smaller one.');
        text = await ocrPiece(new Uint8Array(buf), mime); problem = '';
      }
    } catch (e) { problem = (e && e.message) || problem; }
  }

  // Last resort: text the admin page read in the browser
  if (tooShort(text) && fallback && !tooShort(fallback, 80)) { text = String(fallback); usedFallback = true; }

  text = String(text || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ');
  if (tooShort(text, usedFallback ? 80 : 200)) throw new HttpError(400, problem || 'No readable text could be found in this file, even after reading its pages as images.');
  const result = text.slice(0, MAX_TEXT);
  if (cacheKey) {
    materialTextCache.set(cacheKey, { at: Date.now(), text: result });
    if (materialTextCache.size > 8) materialTextCache.delete(materialTextCache.keys().next().value);
  }
  if (mat && mat.id && sourceSignature && !usedFallback) {
    try {
      await sb('/rest/v1/material_processing_cache?on_conflict=material_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: { material_id: mat.id, source_signature: sourceSignature, extracted_text: result, extracted_at: new Date().toISOString(), updated_at: new Date().toISOString() } });
    } catch (cacheWriteError) { console.warn('Material text cache write skipped:', cacheWriteError && cacheWriteError.message || String(cacheWriteError)); }
  }
  return result;
}

function fallbackMaterialTopicCandidates(text) {
  const source = String(text || '').slice(0, 120000);
  const lines = source.split(/\r?\n/);
  const seen = new Set(), result = [];
  const ignored = /^(?:contents?|table of contents|references?|bibliography|appendix|acknowledg?ments?|introduction|conclusion|objectives?|learning outcomes?|course outline|course description|general information|page \d+(?: of \d+)?|chapter|unit|module|section|lecture|week)\s*[:.\-\d]*$/i;
  for (const raw of lines) {
    let line = String(raw || '').replace(/^\s*(?:[-*•▪]|\d+(?:\.\d+)*[.)]?)[\s:.-]*/, '').replace(/\s+/g, ' ').trim();
    line = line.replace(/^[:\-–—\s]+|[:\-–—\s]+$/g, '').trim();
    if (line.length < 5 || line.length > 150 || ignored.test(line)) continue;
    if (/^(?:https?:\/\/|www\.)/i.test(line) || /@/.test(line) || /^\d+(?:\.\d+)?$/.test(line)) continue;
    if (line.split(/\s+/).length > 16 || /[.!?]$/.test(line)) continue;
    const explicit = /^(?:chapter|unit|module|topic|lecture|week|section|part)\s*(?:\d+(?:\.\d+)*)?\s*[:.\-–—]?\s*\S/i.test(line);
    const headingLike = line === line.toUpperCase() && /[A-Z]/.test(line) && line.split(/\s+/).length >= 2;
    const numbered = /^\d+(?:\.\d+)*\s+\S/.test(String(raw || '').trim());
    if (!explicit && !headingLike && !numbered) continue;
    const title = line.replace(/^(?:chapter|unit|module|topic|lecture|week|section|part)\s*(?:\d+(?:\.\d+)*)?\s*[:.\-–—]?\s*/i, '').trim();
    if (title.length < 5) continue;
    const key = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({ topic: title.charAt(0).toUpperCase() + title.slice(1), description: '', topic_key: key });
    if (result.length >= 60) break;
  }
  return result;
}

async function extractMaterialTopicCandidates(text) {
  if (!String(text || '').trim()) return [];
  const prompt = 'Extract the actual academic topics and subtopics covered in this course PDF. Return a concise ordered syllabus, not page headings, examples, names, learning outcomes, or generic phrases. Merge repeated/overlapping headings. Preserve meaningful technical terminology. Return 5 to 60 topics when supported by the source; do not invent topics. Source text:\n' + String(text).slice(0, 26000);
  const schema = { type: 'ARRAY', items: { type: 'OBJECT', properties: { topic: { type: 'STRING' }, description: { type: 'STRING' } }, required: ['topic','description'] } };
  const topicBody = { systemInstruction: { parts: [{ text: 'You are a careful academic syllabus extractor. Use only the supplied PDF text. Return valid JSON matching the schema.' }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.1, maxOutputTokens: 5000, responseMimeType: 'application/json', responseSchema: schema } };
  let raw = null;
  try {
    // Use the same bounded fast provider chain as question batches. Topic extraction
    // must not spend the whole Worker lease cycling through exhausted provider pools.
    raw = await askQuestionBankWriter(prompt, topicBody, { fastQuestionBatch: true, requested: 10 });
  } catch (providerError) {
    // The source-heading fallback is deterministic and source-grounded. Do not retry
    // Gemini separately after the fast chain has already tested its available models.
    console.warn('AI topic extraction unavailable; using source-heading fallback:', String(providerError && providerError.message || providerError).slice(0, 180));
  }
  const items = parseJsonArray(raw) || [], clean = [], seen = {};
  items.forEach(function (item) {
    const rawTitle = String(item && item.topic || '').replace(/\s+/g, ' ').trim().slice(0, 180);
    const title = rawTitle ? rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1) : '';
    const key = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150);
    if (title.length < 4 || !key || seen[key]) return;
    seen[key] = 1;
    clean.push({ topic: title, description: String(item && item.description || '').replace(/\s+/g, ' ').trim().slice(0, 500), topic_key: key });
  });
  // AI responses can be empty or malformed even when the PDF is readable.
  // Recover real headings from the extracted source instead of failing the material job.
  return clean.length ? clean : fallbackMaterialTopicCandidates(text);
}

async function extractAndSaveMaterialTopics(mat, course, text) {
  const materialId = String(mat && mat.id || '');
  const courseCode = String(course && course.code || mat && mat.course || '').trim();
  if (!materialId || !courseCode || !String(text || '').trim()) return [];
  const current = (await sb('/rest/v1/material_topics?material_id=eq.' + enc(materialId) + '&select=topic,topic_key&limit=500')).data || [];
  if (current.length) return current;
  let candidates = null;
  const sourceSignature = String(mat.file_hash || mat.file_url || '');
  if (sourceSignature) {
    try {
      const cached = (await sb('/rest/v1/material_processing_cache?material_id=eq.' + enc(materialId) + '&select=source_signature,topic_candidates&limit=1')).data || [];
      if (cached[0] && cached[0].source_signature === sourceSignature && Array.isArray(cached[0].topic_candidates) && cached[0].topic_candidates.length) candidates = cached[0].topic_candidates;
    } catch (cacheReadError) { console.warn('Material topic cache read skipped:', cacheReadError && cacheReadError.message || String(cacheReadError)); }
  }
  if (!candidates) {
    candidates = await extractMaterialTopicCandidates(text);
    if (sourceSignature && candidates.length) {
      try { await sb('/rest/v1/material_processing_cache?on_conflict=material_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: { material_id: materialId, source_signature: sourceSignature, topic_candidates: candidates, topics_extracted_at: new Date().toISOString(), updated_at: new Date().toISOString() } }); }
      catch (cacheWriteError) { console.warn('Material topic cache write skipped:', cacheWriteError && cacheWriteError.message || String(cacheWriteError)); }
    }
  }
  const clean = candidates.map(function (item) {
    return { material_id: materialId, course: courseCode, course_key: courseCode.toLowerCase().replace(/[^a-z0-9]/g, ''), topic: item.topic, topic_key: item.topic_key };
  });
  if (clean.length) await sb('/rest/v1/material_topics', { method: 'POST', body: clean });
  return clean;
}

// Identify the course from the uploaded document itself when no explicit course was selected.
// An explicit admin selection is authoritative.
async function inferMaterialCourse(mat, documentText, courses) {
  const body = normText(String(documentText || '').slice(0, 120000));
  const title = normText(mat && mat.title || '');
  const explicit = String(mat && mat.course || '').trim();
  if (explicit) {
    const selected = pickCourse({ course: explicit, title: mat.title || '', topic: documentText || '' }, courses);
    if (selected.course) return selected.course;
    if (selected.ambiguous) {
      const ranked = selected.ambiguous.map(function (course) {
        return { course: course, score: titleScore(course, ' ' + title + ' ' + body + ' ') };
      }).sort(function (a,b) { return b.score-a.score; });
      if (ranked[0] && ranked[0].score >= 0.35 && (!ranked[1] || ranked[0].score > ranked[1].score)) return ranked[0].course;
      return null;
    }
    // An explicit admin selection is authoritative. Never silently replace it
    // with an automatically inferred course if the selected course cannot be resolved.
    return null;
  }
  let candidates = courses.filter(function (course) {
    const code = normText(course.code);
    return code && (' ' + body + ' ').indexOf(' ' + code + ' ') >= 0;
  });
  if (!candidates.length) {
    candidates = courses.map(function (course) {
      const tokens = normText(course.title).split(' ').filter(function (word) { return word.length >= 4; });
      const hits = tokens.filter(function (word) { return body.indexOf(word) >= 0; }).length;
      return { course: course, score: tokens.length ? hits / tokens.length : 0 };
    }).filter(function (item) { return item.score >= 0.34; })
      .sort(function (a,b) { return b.score-a.score; }).slice(0, 35).map(function (item) { return item.course; });
  }
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  const shortlist = candidates.slice(0, 40).map(function (course) {
    return { id: String(course.id), code: String(course.code || ''), title: String(course.title || '') };
  });
  const prompt = 'Identify which catalogue course this uploaded academic document belongs to. Choose only one exact course from the supplied catalogue. Do not invent a course. If the document does not clearly match any option, return an empty course_id and confidence 0. Return one JSON array item with course_id, confidence (0 to 1), and reason.\nCATALOGUE:\n' + JSON.stringify(shortlist) + '\nDOCUMENT TITLE: ' + String(mat && mat.title || '') + '\nDOCUMENT TEXT:\n' + String(documentText || '').slice(0, 18000);
  try {
    const raw = await askGemini(prompt, {
      systemInstruction: { parts: [{ text: 'You are a cautious university course classifier. Match the document to the exact supplied course. Never guess when evidence is weak.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 500, responseMimeType: 'application/json',
        responseSchema: { type: 'ARRAY', items: { type: 'OBJECT', properties: { course_id: { type: 'STRING' }, confidence: { type: 'NUMBER' }, reason: { type: 'STRING' } }, required: ['course_id','confidence','reason'] } }
      }
    });
    const result = (parseJsonArray(raw) || [])[0] || {};
    const chosen = shortlist.find(function (item) { return item.id === String(result.course_id || ''); });
    if (!chosen || Number(result.confidence) < 0.65) return null;
    return candidates.find(function (course) { return String(course.id) === chosen.id; }) || null;
  } catch (error) {
    console.warn('Automatic course identification failed:', error && error.message);
    return null;
  }
}

function isPastQuestionCategory(value) {
  return /past questions?|previous questions?|question papers?/.test(normText(value || ''));
}

// Apply the same title-aware classification to legacy question_jobs as the
// newer PDF-bank worker. Older records often stored the generic category "PDF"
// even when the uploaded document was explicitly titled as a past-question paper.
function isPastQuestionMaterial(mat) {
  if (!mat) return false;
  if (isPastQuestionCategory(mat.category) || isPastQuestionCategory(mat.material_type)) return true;
  return detectMaterialCategory(mat) === 'Past questions';
}

function hasPastQuestionContent(mat, documentText) {
  if (!mat) return false;
  if (isPastQuestionCategory(mat.category) || isPastQuestionCategory(mat.material_type)) return true;
  const title = normText(mat.title || '');
  const text = String(documentText || '').slice(0,MAX_TEXT);
  const titleSignal = /\b(past questions?|previous examination questions?|exam questions?|question papers?)\b/.test(title);
  const body = normText(text.slice(0,30000));
  const bodySignal = /\b(past questions?|past examination|previous examination questions?|answer key|question paper)\b/.test(body);
  const numbered = (text.slice(0,30000).match(/(?:^|\n)\s*(?:q(?:uestion)?\s*)?\d{1,3}[.)]\s+[^\n]{12,}/gi)||[]).length;
  const options = (text.slice(0,30000).match(/(?:^|\n)\s*(?:A|a)[.)]\s+[^\n]{2,}\n\s*(?:B|b)[.)]\s+/g)||[]).length;
  return titleSignal || (bodySignal && numbered>=2 && options>=2);
}

function detectMaterialCategory(mat, documentText) {
  const declared = normText(mat && (mat.category || mat.material_type) || '');
  if (isPastQuestionCategory(declared)) return 'Past questions';
  if (/course outlines?|syllabus|course content outline/.test(declared)) return 'Course Outline';
  if (/study material|lecture notes?|study pdf/.test(declared)) return 'Study Material';
  const title = normText(mat && mat.title || '');
  const opening = normText(String(documentText || '').slice(0, 12000));
  const courseOutlineSignal = /\b(course outline|course syllabus|course content outline|topics to be covered|course structure)\b/;
  if (courseOutlineSignal.test(title) || courseOutlineSignal.test(opening.slice(0, 5000))) return 'Course Outline';
  // Mixed revision packs often contain the words "Summary" and "Past Questions"
  // in the same title. Do not classify those as question-only papers: they remain
  // study material unless the admin explicitly selects Past Questions.
  const studyContext = /\b(summary|lecture notes?|study material|study pdf|revision pack|revision notes?|course notes?|study guide)\b/;
  const hasStudyContext = studyContext.test(title);
  const pastSignal = /\b(past examination questions?|past questions?|previous examination questions?|question paper|exam paper|supplementary examination|multiple choice examination)\b/;
  const openingHasPastContext = pastSignal.test(opening.slice(0,12000));
  const mcqNumberSignals = (String(documentText||'').slice(0,30000).match(/(?:^|\n)\s*(?:q(?:uestion)?\s*)?\d{1,3}[.)]\s+[^\n]{12,}/gi)||[]).length;
  const mcqOptionSignals = (String(documentText||'').slice(0,30000).match(/(?:^|\n)\s*(?:A|a)[.)]\s+[^\n]{2,}\n\s*(?:B|b)[.)]\s+/g)||[]).length;
  const looksLikeExamPaper = mcqNumberSignals>=3 && mcqOptionSignals>=2;
  if (!hasStudyContext && pastSignal.test(title)) return 'Past questions';
  if (!hasStudyContext && openingHasPastContext && !studyContext.test(opening.slice(0,12000))) return 'Past questions';
  if (!hasStudyContext && looksLikeExamPaper && /\b(examination|exam|test|semester|session|year|answer key|instruction)\b/i.test(opening.slice(0,12000))) return 'Past questions';
  return 'Study Material';
}

function findMaterialCourseMentions(documentText, courses, explicitCourse) {
  const body = ' ' + normText(String(documentText || '').slice(0, 180000)).replace(/\s+/g, ' ') + ' ';
  const groups = new Map();
  (courses || []).forEach(function(course) {
    const code = normText(course && course.code || '').replace(/\s+/g, ' ');
    if (!code || code.length < 3 || body.indexOf(' ' + code + ' ') < 0) return;
    if (!groups.has(code)) groups.set(code, []);
    groups.get(code).push(course);
  });
  const found = [];
  groups.forEach(function(matches) {
    let chosen = null;
    if (explicitCourse && matches.some(function(c){return String(c.id)===String(explicitCourse.id);})) chosen = explicitCourse;
    if (!chosen) {
      const bodyText = body;
      const titleMatches = matches.filter(function(c) {
        const title = normText(c.title || '').replace(/\s+/g, ' ');
        return title.length > 5 && bodyText.indexOf(' ' + title + ' ') >= 0;
      });
      if (titleMatches.length === 1) chosen = titleMatches[0];
      else if (matches.length === 1) chosen = matches[0];
    }
    if (chosen) found.push(chosen);
  });
  if (explicitCourse) {
    const explicitIndex = found.findIndex(function(c){return String(c.id)===String(explicitCourse.id);});
    if (explicitIndex < 0) found.unshift(explicitCourse);
    else if (explicitIndex > 0) found.unshift(found.splice(explicitIndex,1)[0]);
  }
  return found;
}

function splitMaterialTextByCourse(documentText, courses) {
  const source = String(documentText || '');
  const lines = source.split('\n');
  const hits = [];
  let offset = 0;
  lines.forEach(function(line) {
    const normalized = normText(line).replace(/\s+/g, ' ').trim();
    if (normalized && normalized.length <= 220) {
      const matches = (courses || []).filter(function(course) {
        const code = normText(course && course.code || '').replace(/\s+/g, ' ');
        if (!code || code.length < 3) return false;
        const compactLine = String(line).toLowerCase().replace(/\s/g, '');
        const compactCode = code.replace(/\s/g, '');
        const compactPrefix = compactLine.indexOf(compactCode) === 0 && (compactLine.length === compactCode.length || !/[a-z0-9]/.test(compactLine.charAt(compactCode.length)));
        const prefixes = [
          code, 'course ' + code, 'course code ' + code, 'code ' + code,
          'subject ' + code, 'course outline ' + code, 'course outline for ' + code,
          'course material ' + code, 'course materials ' + code, 'course notes ' + code,
          'course content ' + code
        ];
        return prefixes.some(function(prefix) {
          return normalized === prefix || normalized.indexOf(prefix + ' ') === 0 ||
            compactPrefix;
        });
      });
      if (matches.length === 1) hits.push({course:matches[0],start:offset});
    }
    offset += line.length + 1;
  });
  if (!hits.length) return [];
  const grouped = new Map();
  hits.forEach(function(hit,index) {
    const end = index + 1 < hits.length ? hits[index + 1].start : source.length;
    const section = source.slice(hit.start,end).trim();
    if (!section) return;
    const id = String(hit.course.id);
    if (!grouped.has(id)) grouped.set(id,{course:hit.course,parts:[]});
    grouped.get(id).parts.push(section);
  });
  return Array.from(grouped.values()).map(function(item) {
    return {course:item.course,text:item.parts.join('\n\n')};
  });
}

function detectMaterialCourses(documentText, courses, explicitCourse) {
  const sections = splitMaterialTextByCourse(documentText, courses);
  if (sections.length) {
    const found = sections.map(function(section){return section.course;});
    if (explicitCourse) {
      const index = found.findIndex(function(c){return String(c.id)===String(explicitCourse.id);});
      if (index < 0) found.unshift(explicitCourse);
      else if (index > 0) found.unshift(found.splice(index,1)[0]);
    }
    return found;
  }
  return findMaterialCourseMentions(documentText,courses,explicitCourse);
}

async function cacheMaterialCourseText(mat, text, candidates) {
  if (!mat || !mat.id || !mat.file_url || !String(text || '').trim()) return;
  const signature = String(mat.file_hash || mat.file_url || '');
  const key = String(mat.id) + '|' + signature;
  const normalizedText = String(text).slice(0, MAX_TEXT);
  const existing = (await sb('/rest/v1/material_processing_cache?material_id=eq.' + enc(mat.id) + '&select=source_signature,extracted_text,topic_candidates&limit=1')).data || [];
  const sameText = !!(existing[0] && existing[0].source_signature === signature && existing[0].extracted_text === normalizedText);
  const body = {
    material_id:String(mat.id), source_signature:signature, extracted_text:normalizedText,
    extracted_at:new Date().toISOString(), updated_at:new Date().toISOString()
  };
  if (Array.isArray(candidates)) {
    body.topic_candidates = candidates;
    body.topics_extracted_at = new Date().toISOString();
  } else if (!sameText) {
    body.topic_candidates = null;
    body.topics_extracted_at = null;
  }
  await sb('/rest/v1/material_processing_cache?on_conflict=material_id', {
    method:'POST', headers:{Prefer:'resolution=merge-duplicates'}, body:body
  });
  materialTextCache.set(key,{at:Date.now(),text:normalizedText});
}

async function enqueueAutomaticPdfQuestionBank(material) {
  if (!material || !isPdfUrl(String(material.file_url || ''))) return {queued:false,reason:'not_pdf'};
  const category=String(material.category||material.material_type||'').toLowerCase();
  if (/past[\s_-]*questions?/.test(category)) return {queued:false,reason:'past_questions'};
  const signature=String(material.file_hash||material.file_url||'');
  if (!signature) throw new Error('The PDF has no source fingerprint.');
  let bank=((await sb('/rest/v1/pdf_question_banks?material_id=eq.'+enc(material.id)+'&source_signature=eq.'+enc(signature)+'&select=id,status,generated_count&limit=1')).data||[])[0];
  if (bank && bank.status==='ready' && Number(bank.generated_count)===100) return {queued:false,reason:'already_ready'};
  if (!bank) {
    bank=((await sb('/rest/v1/pdf_question_banks',{method:'POST',headers:{Prefer:'return=representation'},body:{material_id:material.id,source_signature:signature,status:'pending',target_count:100,generated_count:0,batch_number:0}})).data||[])[0];
  } else {
    await sb('/rest/v1/pdf_question_banks?id=eq.'+enc(bank.id),{method:'PATCH',body:{status:'pending',last_error:null,updated_at:new Date().toISOString()}});
  }
  if (!bank) throw new Error('Could not create the automatic PDF question bank.');
  await sb('/rest/v1/pdf_question_bank_jobs?on_conflict=bank_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:{bank_id:bank.id,status:'pending',attempts:0,locked_until:null,retry_at:null,error:null,manual_requested:false,updated_at:new Date().toISOString()}});
  console.log('Automatic PDF question bank queued:',{material_id:String(material.id),bank_id:String(bank.id),target:100});
  return {queued:true,bank_id:bank.id};
}

async function enqueueMaterialProcessingJob(materialId, reset, courseId) {
  const id = String(materialId || '');
  if (!isId(id)) throw new Error('A valid material ID is required for background processing.');
  const body = reset
    ? { material_id:id, status:'pending', attempts:0, retry_at:null, locked_until:null, error:null, updated_at:new Date().toISOString() }
    : { material_id:id };
  if (courseId && isId(String(courseId))) body.course_id = String(courseId);
  await sb('/rest/v1/material_processing_jobs?on_conflict=material_id', {
    method:'POST',
    headers:{ Prefer: reset ? 'resolution=merge-duplicates' : 'resolution=ignore-duplicates' },
    body:body
  });
}

async function enqueuePastQuestionImportJob(material, course, options) {
  if (!material || !isId(String(material.id || '')) || !course || !isId(String(course.id || ''))) {
    throw new Error('Past-question import requires a saved source material and an exact course ID.');
  }
  const preserveStatus = !!(options && options.preserveMaterialStatus);
  const signature = String(material.file_hash || material.file_url || '');
  if (!signature) throw new Error('Past-question source PDF has no fingerprint.');
  const existing = ((await sb('/rest/v1/past_question_import_jobs?material_id=eq.' + enc(material.id) + '&select=id,source_signature,status,inserted_count,extracted_count,duplicate_count,preserve_material_status&limit=1')).data || [])[0];
  if (existing && existing.source_signature === signature && existing.status === 'done') {
    if (!preserveStatus) await setStatus(material.id,{qgen_status:'done',qgen_count:Number(existing.inserted_count)||0,qgen_target:Number(existing.extracted_count)||0,qgen_error:null});
    return {queued:false,already_done:true,job_id:existing.id,inserted_count:Number(existing.inserted_count)||0,extracted_count:Number(existing.extracted_count)||0};
  }
  if (existing && existing.source_signature === signature && ['pending','running'].includes(existing.status)) {
    if (!!existing.preserve_material_status !== preserveStatus) {
      await sb('/rest/v1/past_question_import_jobs?id=eq.'+enc(existing.id),{method:'PATCH',body:{preserve_material_status:preserveStatus,updated_at:new Date().toISOString()}});
    }
    if (!preserveStatus) await setStatus(material.id,{qgen_status:'pending',qgen_count:Number(existing.inserted_count)||0,qgen_target:Number(existing.extracted_count)||0,qgen_error:null});
    return {queued:true,already_queued:true,job_id:existing.id,inserted_count:Number(existing.inserted_count)||0,extracted_count:Number(existing.extracted_count)||0};
  }
  const body = {
    material_id:String(material.id),course_id:String(course.id),source_signature:signature,
    status:'pending',next_chunk:0,total_chunks:0,extracted_count:0,inserted_count:0,duplicate_count:0,
    preserve_material_status:preserveStatus,attempts:0,locked_until:null,retry_at:null,error:null,updated_at:new Date().toISOString()
  };
  const saved = (await sb('/rest/v1/past_question_import_jobs?on_conflict=material_id',{
    method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:body
  })).data || [];
  if (!saved.length) throw new Error('Could not queue the past-question import.');
  if (!preserveStatus) await setStatus(material.id,{qgen_status:'pending',qgen_count:0,qgen_target:0,qgen_error:null});
  return {queued:true,job_id:saved[0].id};
}

async function processUploadedMaterial(materialId, explicitCourseId, courseShard) {
  try {
    const mat = ((await sb('/rest/v1/materials?id=eq.' + enc(materialId) + '&select=*')).data || [])[0];
    if (!mat || !isPdfUrl(String(mat.file_url || ''))) return;
    const documentText = await loadMaterialText(mat);
    const courses = (await sb('/rest/v1/courses?select=id,title,code&limit=2000')).data || [];
    const explicitCourse = explicitCourseId ? courses.find(function(item){return String(item.id)===String(explicitCourseId);}) : null;
    const category = detectMaterialCategory(mat, documentText);
    const containsPastQuestionContent = hasPastQuestionContent(mat,documentText);
    let sections = splitMaterialTextByCourse(documentText,courses);

    if (sections.length > 1 && sections.some(function(section){return String(section.text || '').length < 180;})) {
      await setStatus(materialId,{qgen_status:'failed',qgen_error:'PRIME CBT found multiple course headings but could not isolate enough text for every course. Please check that each course section contains its own content before processing.'});
      return;
    }
    if (sections.length > 1 && explicitCourse && !sections.some(function(section){return String(section.course.id)===String(explicitCourse.id);})) {
      await setStatus(materialId,{qgen_status:'failed',qgen_error:'The selected course does not match any course section detected in this multi-course PDF. Clear the course selection or choose a course that appears as a section heading.'});
      return;
    }
    if (sections.length > 1 && explicitCourse) {
      const selectedIndex = sections.findIndex(function(section){return String(section.course.id)===String(explicitCourse.id);});
      if (selectedIndex > 0) sections.unshift(sections.splice(selectedIndex,1)[0]);
    }
    if (sections.length === 1 && explicitCourse && String(sections[0].course.id)!==String(explicitCourse.id)) {
      sections = [{course:explicitCourse,text:documentText}];
    }
    if (!sections.length) {
      const mentions = findMaterialCourseMentions(documentText,courses,explicitCourse);
      if (!explicitCourse && mentions.length > 1) {
        await setStatus(materialId,{qgen_status:'failed',qgen_error:'Several course codes appear in this PDF, but clear course section headings were not found. Add a separate heading for each course code or select the single intended course.'});
        return;
      }
      const course = explicitCourse || mentions[0] || await inferMaterialCourse(mat,documentText,courses);
      if (!course) {
        await setStatus(materialId,{qgen_status:'failed',qgen_error:'The document was saved, but PRIME CBT could not confidently identify its course. Select a course or include the exact course code in the document.'});
        return;
      }
      sections = [{course:course,text:documentText}];
    }

    const primary = sections[0];
    const course = primary.course;
    const courseLabel = String(course.code || course.title || '').trim();
    const courseText = String(primary.text || documentText);
    await sb('/rest/v1/materials?id=eq.' + enc(materialId), {method:'PATCH',body:{course:courseLabel,category:category,qgen_target:category==='Past questions'?0:100,qgen_status:'pending',qgen_error:null}});
    mat.course = courseLabel;
    mat.category = category;
    await cacheMaterialCourseText(mat,courseText);
    if (category !== 'Past questions' && !containsPastQuestionContent) {
      try { await enqueueAutomaticPdfQuestionBank(Object.assign({},mat,{category:category,course:courseLabel})); }
      catch (queueError) { console.error('Automatic PDF question-bank queue failed:',queueError && queueError.message || String(queueError)); throw queueError; }
    }

    // Persist each detected course section as its own source material. The existing
    // durable text cache stores that section, so retries and generation never re-read
    // the whole multi-course PDF or mix another course's topics into this one.
    if (!courseShard && sections.length > 1) {
      for (let i=1;i<sections.length;i++) {
        const section = sections[i], shardCourse = section.course;
        const shardLabel = String(shardCourse.code || shardCourse.title || '').trim();
        const existing = (await sb('/rest/v1/materials?select=id,qgen_status&file_url=eq.'+enc(mat.file_url)+'&course=eq.'+enc(shardLabel)+'&limit=10')).data || [];
        if (existing.length) {
          const reusable = existing.find(function(row){return row.qgen_status!=='processing' && row.qgen_status!=='done';});
          if (reusable) {
            await cacheMaterialCourseText({id:reusable.id,file_url:mat.file_url,file_hash:mat.file_hash},section.text);
            await sb('/rest/v1/material_index_jobs?on_conflict=material_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:{material_id:String(reusable.id)}});
            if (reusable.qgen_status!=='processing' && reusable.qgen_status!=='done') await enqueueMaterialProcessingJob(reusable.id,true,shardCourse.id);
          }
          continue;
        }
        const rows = (await sb('/rest/v1/materials',{method:'POST',headers:{Prefer:'return=representation'},body:{
          title:String(mat.title || 'Course material')+' · '+shardLabel,course:shardLabel,category:category,
          material_type:mat.material_type || 'PDF',file_url:mat.file_url,page_count:mat.page_count || null,
          size_bytes:mat.size_bytes || null,file_hash:mat.file_hash || null,content_fingerprint:null,
          source_url:mat.source_url || null,file_type:mat.file_type || 'pdf'
        }})).data || [];
        if (rows[0] && rows[0].id) {
          await cacheMaterialCourseText(rows[0],section.text);
          await sb('/rest/v1/material_index_jobs?on_conflict=material_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:{material_id:String(rows[0].id)}});
          if (category !== 'Past questions' && !containsPastQuestionContent) await enqueueAutomaticPdfQuestionBank(Object.assign({},rows[0],{category:category}));
          await enqueueMaterialProcessingJob(rows[0].id,false,shardCourse.id);
        }
      }
    }

    // Past-question papers are parsed into the selected course's real CBT question bank.
    // The original R2 PDF remains as a private source/provenance record, not a student-facing PDF material.
    if (category === 'Past questions') {
      const importJob = await enqueuePastQuestionImportJob(mat,course);
      await setStatus(materialId,{qgen_status:importJob.already_done?'done':'pending',qgen_count:importJob.already_done?Number(importJob.inserted_count)||0:0,qgen_target:importJob.already_done?Number(importJob.extracted_count)||0:0,qgen_error:null});
      console.log('Past-question CBT import queued:',{materialId:String(materialId),course_id:String(course.id),job_id:importJob.job_id,already_done:!!importJob.already_done});
      return;
    }
    if (containsPastQuestionContent) {
      const importJob = await enqueuePastQuestionImportJob(mat,course,{preserveMaterialStatus:true});
      console.log('Embedded past questions queued for CBT import while retaining the mixed revision PDF:',{materialId:String(materialId),course_id:String(course.id),job_id:importJob.job_id,already_done:!!importJob.already_done});
    }

    const candidates = await extractMaterialTopicCandidates(courseText);
    await cacheMaterialCourseText(mat,courseText,candidates);
    const linked = (await sb('/rest/v1/material_topics?material_id=eq.'+enc(materialId)+'&select=topic_key&limit=500')).data || [];
    const linkedKeys = new Set(linked.map(function(row){return String(row.topic_key || '');}));
    const courseKey = courseLabel.toLowerCase().replace(/[^a-z0-9]/g,'');
    const materialRows = candidates.filter(function(item){return !linkedKeys.has(item.topic_key);}).map(function(item){
      return {material_id:String(materialId),course:courseLabel,course_key:courseKey,topic:item.topic,topic_key:item.topic_key};
    });
    if(materialRows.length) for(let i=0;i<materialRows.length;i+=100) await sb('/rest/v1/material_topics',{method:'POST',body:materialRows.slice(i,i+100)});

    const existingTopics=(await sb('/rest/v1/course_syllabus_topics?course_id=eq.'+enc(course.id)+'&select=title,sort_order&limit=10000')).data || [];
    const known=new Set(existingTopics.map(function(row){return normQ(row.title);}));
    let order=existingTopics.reduce(function(max,row){return Math.max(max,Number(row.sort_order)||0);},0)+1;
    const newTopics=[];
    candidates.forEach(function(item){const key=normQ(item.topic);if(!key||known.has(key))return;known.add(key);newTopics.push({course_id:String(course.id),title:item.topic,description:item.description||'',sort_order:order++,status:'published'});});
    for(let i=0;i<newTopics.length;i+=100) await sb('/rest/v1/course_syllabus_topics',{method:'POST',body:newTopics.slice(i,i+100)});

    const departmentCourses=(await sb('/rest/v1/department_courses?course_id=eq.'+enc(course.id)+'&select=id&limit=1000')).data || [];
    for(const dc of departmentCourses){
      const current=(await sb('/rest/v1/learning_topics?department_course_id=eq.'+enc(dc.id)+'&select=title,sort_order&limit=10000')).data || [];
      const knownLearning=new Set(current.map(function(row){return normQ(row.title);}));
      let learningOrder=current.reduce(function(max,row){return Math.max(max,Number(row.sort_order)||0);},-1)+1;
      const learningRows=[];
      candidates.forEach(function(item){const key=normQ(item.topic);if(!key||knownLearning.has(key))return;knownLearning.add(key);learningRows.push({department_course_id:dc.id,title:item.topic,description:item.description||'',sort_order:learningOrder++,status:'published',published_at:new Date().toISOString()});});
      for(let i=0;i<learningRows.length;i+=100) await sb('/rest/v1/learning_topics',{method:'POST',body:learningRows.slice(i,i+100)});
    }

    const already=await safeCount('questions','&source_material_id=eq.'+enc(materialId));
    const active=(await sb('/rest/v1/question_jobs?select=id&status=in.(pending,running)&job_kind=eq.pdf&material_ids=cs.'+enc(JSON.stringify([String(materialId)])))).data || [];
    if(already<100&&!active.length){
      const created=(await sb('/rest/v1/question_jobs?select=id',{method:'POST',headers:{Prefer:'return=representation'},body:{
        course_id:String(course.id),course_title:course.title,target: 100, saved:already,status:'pending',
        job_kind:'pdf',material_ids:[String(materialId)],total_before:0
      }})).data || [];
      if(!created.length) throw new Error('Topics were saved, but the 100-question job could not be queued.');
    }
    await setStatus(materialId,{qgen_status:already>=100?'done':'pending',qgen_count:already,qgen_error:null});
    // The scheduled Worker owns question generation; do not start a long PDF job
    // in the short-lived request waitUntil window.
    console.log('Material auto-processing prepared:',{materialId:String(materialId),course:courseLabel,category:category,topicsAdded:newTopics.length,questionsExisting:already});
  } catch(error) {
    console.error('Automatic material processing failed:',error&&error.stack||error);
    await setStatus(materialId,{qgen_status:'failed',qgen_error:String(error&&error.message||'Automatic material processing failed.').slice(0,300)});
  }
}

async function setStatus(matId, patch) {
  try { await sb('/rest/v1/materials?id=eq.' + enc(matId), { method: 'PATCH', body: patch }); } catch (e) { /* columns not added yet: ignore */ }
}

async function insertQuestions(rows) {
  // Every question must belong to a real course. PDF questions must also retain
  // their source-material link; course-syllabus questions legitimately have no PDF.
  if (!Array.isArray(rows) || !rows.length || rows.some(function (r) {
    return !r || !isId(String(r.course_id || '')) ||
      (r.source_material_id != null && !isId(String(r.source_material_id || ''))) ||
      (r.ai_generated === true && r.source_material_id != null &&
        (typeof r.source_quote !== 'string' || normText(r.source_quote).length < 15));
  })) {
    throw new HttpError(400, 'Question save blocked: every AI-generated PDF question needs a valid course link, source-material link and source quote.');
  }
  const payloadRows = rows.map(function (row) {
    const clean = Object.assign({}, row);
    delete clean._topic_key;
    // Difficulty is used to balance generation but the live questions schema has no difficulty column.
    delete clean.difficulty;
    return clean;
  });
  try {
    const inserted = await sb('/rest/v1/questions', {
      method: 'POST', headers: { Prefer: 'return=representation' }, body: payloadRows
    });
    return inserted.data || [];
  } catch (e) {
    // Only optional presentation/annotation fields may be omitted on older schemas.
    // Never remove source_material_id from PDF question rows during a fallback retry.
    if (/column|schema cache/i.test(e.message)) {
      const optionalRows = payloadRows.map(function (r) {
        const c = Object.assign({}, r);
        // Source evidence and the AI-origin flag are required data, not optional presentation fields.
        // Never drop them to work around an older PostgREST schema cache.
        delete c.svg; delete c.image_url; delete c.difficulty;
        return c;
      });
      const inserted = await sb('/rest/v1/questions', {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: optionalRows
      });
      return inserted.data || [];
    } else throw e;
  }
}

const providerTraceStates = new Map();
const providerTraceStages = new Set([
  'provider_key_lookup_start', 'provider_key_lookup_success', 'provider_key_lookup_failed',
  'provider_http_start', 'provider_http_response', 'provider_body_parsed'
]);
const retainedShardMetricStages = new Set([
  'batch_prepared', 'provider_start', 'provider_attempt_success',
  'provider_attempt_failed', 'provider_attempt_empty', 'insert_success'
]);
function providerTraceKey(row) {
  return [row.job_id, Number(row.batch_no) || 0, Number(row.shard_no) || 0, String(row.provider || '')].join('|');
}
function providerTraceEvent(row) {
  const event = { stage: String(row.stage || ''), at: new Date().toISOString() };
  ['elapsed_ms', 'key_count', 'http_status', 'model', 'error'].forEach(function (field) {
    if (row[field] != null) event[field] = field === 'error' ? String(row[field]).slice(0, 240) : row[field];
  });
  return event;
}
function persistQuestionShardMetric(row, options) {
  const write = withStageTimeout(sb('/rest/v1/question_generation_shard_metrics', {
    method: options && options.method || 'POST',
    headers: options && options.headers || {},
    body: options && options.body || row
  }), 2500, 'question shard diagnostic write').catch(function (error) {
    console.warn('Question shard diagnostic write skipped:', String(error && error.message || error).slice(0, 160));
    return null;
  });
  background(write);
  // Metrics are best-effort telemetry; never let a slow diagnostic write block
  // the serialized question inserts or the next 50-question wave.
  return Promise.resolve();
}
function recordQuestionGenerationShardMetric(row) {
  if (!row || !isId(String(row.job_id || ''))) return Promise.resolve();
  const stage = String(row.stage || '');
  const key = providerTraceKey(row);

  // Provider internals are accumulated in memory, then persisted with the terminal
  // attempt row. This keeps a four-shard batch below the Workers subrequest ceiling.
  if (providerTraceStages.has(stage)) {
    const state = providerTraceStates.get(key) || { events: [], key_count: null, http_status: null, model: null };
    state.events.push(providerTraceEvent(row));
    if (row.key_count != null) state.key_count = row.key_count;
    if (row.http_status != null) state.http_status = row.http_status;
    if (row.model) state.model = row.model;
    providerTraceStates.set(key, state);
    return Promise.resolve();
  }

  if (stage === 'provider_attempt_start') {
    providerTraceStates.set(key, {
      events: [providerTraceEvent(row)], key_count: null, http_status: null, model: null
    });
    return Promise.resolve();
  }

  if (stage === 'provider_attempt_success' || stage === 'provider_attempt_failed' || stage === 'provider_attempt_empty') {
    const state = providerTraceStates.get(key);
    const trace = state ? state.events.concat([providerTraceEvent(row)]) : [providerTraceEvent(row)];
    const terminalRow = Object.assign({}, row, {
      provider_trace: trace,
      key_count: row.key_count != null ? row.key_count : state && state.key_count,
      http_status: row.http_status != null ? row.http_status : state && state.http_status,
      model: row.model || state && state.model || null
    });
    delete terminalRow.error_summary;
    providerTraceStates.delete(key);
    // One terminal row per provider attempt carries its complete lifecycle trace.
    return persistQuestionShardMetric(terminalRow);
  }

  // Keep only high-value batch and database-write milestones. The many per-shard
  // source/course/topic lookups were consuming dozens of Worker subrequests.
  if (!retainedShardMetricStages.has(stage)) return Promise.resolve();
  return persistQuestionShardMetric(row);
}


/* ---------- run locks ---------- */
// One question-writing run per file at a time. A lock older than RUN_STALE_MS is treated as dead,
// so a crashed or timed-out run can never leave a file blocked.
const running = {};
const RUN_STALE_MS = 6 * 60000;
function tryLock(key) {
  const t = running[key];
  if (t && Date.now() - t < RUN_STALE_MS) return false;
  running[key] = Date.now();
  return true;
}
function unlock(key) { delete running[key]; }
// Another server instance may be working on the file: the database status tells us.
function recentlyProcessing(mat) {
  return !!(mat && mat.qgen_status === 'processing' && mat.qgen_started_at && Date.now() - new Date(mat.qgen_started_at).getTime() < RUN_STALE_MS);
}

// Writes questions for ONE material until it has `target` questions saved. Safe to run again: it only writes what is missing.
// Each run has a time budget (RUN_BUDGET_MS). When it is used up the run saves what it has and the file is marked "partial",
// so the next run carries on with only the missing questions within the Worker's execution budget.
function generateForMaterial(mat, courseId, opts) {
  return runCtx.run({ deadline: Date.now() + RUN_BUDGET_MS }, function () { return generateForMaterialInner(mat, courseId, opts); });
}
async function generateForMaterialInner(mat, courseId, opts) {
  opts = opts || {};
  const target = opts.target || questionTarget();
  const matKey = String(mat.id);

  const course = ((await sb('/rest/v1/courses?id=eq.' + enc(courseId) + '&select=id,title,code')).data || [])[0];
  if (!course) throw new HttpError(400, 'Course not found.');

  // Enforce the material-to-course relationship at the final write boundary too.
  // This protects direct/manual generation paths as well as queued PDF jobs.
  const materialCourse = await courseForMaterial(mat);
  const selectedCourseMatches = materialCourse.course
    ? String(materialCourse.course.id) === String(courseId)
    : Array.isArray(materialCourse.ambiguous) && materialCourse.ambiguous.some(function (candidate) { return String(candidate.id) === String(courseId); });
  if (!selectedCourseMatches) {
    throw new HttpError(409, 'Question generation stopped: the selected course does not match this material. No questions were saved.');
  }

  const have = await safeCount('questions', '&source_material_id=eq.' + enc(matKey));
  // Guard legacy or manually queued jobs too: Past Questions are revision papers,
  // never sources for a newly generated question bank.
  if (isPastQuestionMaterial(mat)) {
    await setStatus(mat.id, { qgen_status: 'skipped', qgen_count: have, qgen_error: null });
    return { saved: 0, rejected: 0, duplicates: 0, total: have, skipped: true, course_title: course.title };
  }
  // A single scheduled PDF run writes at most 50 questions, then resumes from the saved count.
  const need = Math.min(target - have, 50);
  if (need <= 0) {
    await setStatus(mat.id, { qgen_status: 'done', qgen_count: have, qgen_error: null });
    return { saved: 0, rejected: 0, duplicates: 0, total: have, already: true, course_title: course.title };
  }

  await setStatus(mat.id, { qgen_status: 'processing', qgen_started_at: new Date().toISOString(), qgen_error: null });

  let finished = false;
  try {
    const text = await loadMaterialText(mat, opts.text);
    const materialTopics = await extractAndSaveMaterialTopics(mat, course, text);
    const topicCoverage = (materialTopics || []).map(function (item) { return String(item.topic || '').trim(); }).filter(Boolean).slice(0, 60);
    const topicByName = new Map((materialTopics || []).map(function (item) { return [normQ(item.topic), String(item.topic_key || '')]; }).filter(function (entry) { return entry[0] && entry[1]; }));
    // Similarity fingerprints are calculated by processMaterialIndexJobs in the background.
    // Do not block question generation on document indexing.

    const haystack = normText(text);
    const compactHaystack = normQ(text);
    const existing = {}, stems = [];
    ((await sb('/rest/v1/questions?course_id=eq.' + enc(courseId) + '&select=question&limit=5000')).data || []).forEach(function (q) {
      existing[normQ(q.question)] = 1; stems.push(String(q.question).slice(0, 110));
    });

    const stats = { saved: 0, rejected: 0, duplicates: 0, apiErrors: 0, lastError: '' };
    // Persist progress after each successful insert batch, not only when the whole
    // material run finishes. This keeps the admin counter truthful after slow runs
    // and lets the queue resume from the exact saved question count after interruption.
    let progressWrite = Promise.resolve();
    function reportProgress() {
      const count = have + stats.saved;
      progressWrite = progressWrite.then(async function () {
        const updates = [
          setStatus(mat.id, { qgen_status: 'processing', qgen_count: count, qgen_error: null })
        ];
        if (opts.jobId) {
          updates.push(sb('/rest/v1/question_jobs?id=eq.' + enc(opts.jobId), {
            method: 'PATCH',
            body: { saved: count, updated_at: new Date().toISOString(), locked_until: new Date(Date.now() + JOB_LOCK_MS).toISOString() }
          }));
        }
        await Promise.all(updates);
      }).catch(function (error) {
        console.warn('Question-generation progress update failed:', String(error && error.message || error).slice(0, 180));
      });
      return progressWrite;
    }

    function validateAndKeep(items) {
      const rows = [];
      (items || []).forEach(function (it) {
        if (stats.saved + rows.length >= need) return;
        const options = it && Array.isArray(it.options) ? it.options.map(function (o) { return String(o == null ? '' : o).trim(); }) : [];
        const ok = it && typeof it.question === 'string' && it.question.trim().length > 10 &&
          options.length === 4 && options.every(Boolean) &&
          new Set(options.map(normQ)).size === 4 &&
          Number.isInteger(it.correct_index) && it.correct_index >= 0 && it.correct_index < 4 &&
          ['easy', 'medium', 'hard'].indexOf(String(it.difficulty || '').toLowerCase()) > -1 &&
          typeof it.explanation === 'string' && it.explanation.trim().length >= 40 &&
          typeof it.source_quote === 'string';
        const quote = ok ? normText(it.source_quote) : '';
        const requestedTopic = normQ(it && (it.topic || it.topic_name) || '');
        let topicKey = requestedTopic ? topicByName.get(requestedTopic) || '' : '';
        if (!topicKey && requestedTopic && topicByName.size) {
          const topicMatches = Array.from(topicByName.entries()).filter(function (entry) { return entry[0].includes(requestedTopic) || requestedTopic.includes(entry[0]); });
          if (topicMatches.length === 1) topicKey = topicMatches[0][1];
        }
        const quoteCompact = ok ? normQ(it.source_quote) : '';
        const quoteMatches = quote.length >= 15 && (haystack.indexOf(quote) >= 0 || (quoteCompact.length >= 15 && compactHaystack.indexOf(quoteCompact) >= 0));
        // If the model omits or varies its topic label, recover the closest extracted
        // heading immediately before the verbatim source quote. This keeps questions
        // attached to the correct material topic without weakening source validation.
        if (!topicKey && topicByName.size && quoteCompact.length >= 15) {
          const quoteAt = compactHaystack.indexOf(quoteCompact);
          if (quoteAt >= 0) {
            let nearest = null;
            for (const entry of topicByName.entries()) {
              const heading = normQ(entry[0]);
              const headingAt = compactHaystack.lastIndexOf(heading, quoteAt);
              if (headingAt >= 0 && quoteAt - headingAt <= 4500 && (!nearest || headingAt > nearest.position)) {
                nearest = { key: entry[1], position: headingAt };
              }
            }
            if (nearest) topicKey = nearest.key;
          }
        }
        if (!topicKey && topicByName.size) {
          const hint = normText(String(it.question || '') + ' ' + String(it.source_quote || ''));
          const stopWords = new Set(['the','and','of','in','for','to','with','a','an','is','are','was','were','what','which','when','why','how','this','that','from','according']);
          const ranked = Array.from(topicByName.entries()).map(function (entry) {
            const words = normText(entry[0]).split(' ').filter(function (word) { return word.length >= 4 && !stopWords.has(word); });
            const matched = words.filter(function (word) { return hint.includes(word) || (word.endsWith('s') && hint.includes(word.slice(0,-1))); }).length;
            return { key: entry[1], score: matched };
          }).filter(function (item) { return item.score > 0; }).sort(function (a,b) { return b.score-a.score; });
          if (ranked.length && (ranked.length === 1 || ranked[0].score > ranked[1].score)) topicKey = ranked[0].key;
        }
        if (!ok || quote.length < 15 || !quoteMatches) { stats.rejected++; return; }   // exact source words remain mandatory; topic linkage is best-effort when the model uses a variant label
        const key = normQ(it.question);
        if (existing[key]) { stats.duplicates++; return; }
        existing[key] = 1;
        stems.push(it.question.trim().slice(0, 110));
        const mixed = shuffleOptions(options, it.correct_index);
        rows.push({
          course_id: courseId,
          question: it.question.trim(),
          options: mixed.options,
          correct_index: mixed.correct_index,
          explanation: (it.explanation || '').toString().trim() || null,
          difficulty: ['easy', 'medium', 'hard'].indexOf(it.difficulty) > -1 ? it.difficulty : null,
          source_material_id: matKey,
          source_quote: it.source_quote.trim().slice(0, 400),
          ai_generated: true,
          svg: cleanSvg(it.svg),
          _topic_key: topicKey || null
        });
      });
      return rows;
    }

    function buildPrompt(chunk, n) {
      const avoid = stems.slice(-60).map(function (s) { return '- ' + s; }).join('\n');
      return 'Course: ' + course.title + (course.code ? ' (' + course.code + ')' : '') + '\n' +
        'Material: ' + (mat.title || 'File') + '\n\n' +
        'Write ' + n + ' multiple-choice questions (fewer if the material does not support that many) using ONLY the text between the <material> tags.\n' +
        'Rules:\n' +
        '- Cover many different facts. Never write two questions about the same fact.\n' +
        '- Cover the extracted topics across the complete question set. Distribute questions as evenly as the source material supports, and do not ignore smaller topics.\n' +
        (topicCoverage.length ? '- Extracted topic coverage: ' + topicCoverage.join('; ') + '\n' : '') +
        '- Each question has exactly 4 options and exactly one correct option.\n' +
        '- "source_quote" must be copied word for word from the material (15 to 200 characters) and must support the correct answer. It must stay plain text copied from the material, never LaTeX.\n' +
        '- Do not mention "the text", "the slide" or "the material" inside a question.\n' +
        '- Target difficulty for FUNAAB course banks: about 10% easy, 55% hard, and 35% very challenging university-level items. Because the current database uses only easy/medium/hard labels, store both hard and very challenging items as "hard"; do not invent a new label.\n- Most questions should test application, calculations, interpretation, comparison, analysis, and multi-step reasoning rather than direct recall. Build unfamiliar but course-grounded scenarios. Do not use trick wording or facts outside the supplied PDF.\n- Distractors must be plausible, mutually exclusive, and based on common misconceptions. Exactly one option must be defensibly correct.\n- "explanation" should normally be 2 to 4 sentences: show the principle or essential reasoning and why the answer follows from the PDF.\n' +
        (topicCoverage.length ? '- Every question must include a "topic" field whose value exactly matches one extracted topic above. Choose the topic best supported by the question and source_quote; never invent or rename a topic.\\n' : '') +
        '- "correct_index" is the position of the correct option, starting at 0.\n' +
        '- Write all maths, formulas and chemical equations in LaTeX. Inline: \\( ... \\)  On its own line: \\[ ... \\]  Chemistry: \\(\\ce{H2SO4}\\). Never use a single dollar sign for maths. Inside the JSON every backslash must be doubled.\n' +
        '- Add "svg" only when a question truly needs a diagram you can draw exactly (triangles, number lines, simple angles): a small clean <svg viewBox="0 0 400 300"> with dark strokes, no scripts, no images, under 6000 characters. Otherwise leave "svg" out.\n' +
        (avoid ? '- These questions already exist. Do not repeat or reword them:\n' + avoid + '\n' : '') +
        'Return a JSON array only, in this shape:\n' +
        '[{"question":"","options":["","","",""],"correct_index":0,"explanation":"","difficulty":"easy","source_quote":"","topic":""}]\n\n' +
        '<material>\n' + chunk + '\n</material>';
    }

    async function pass(chunks, perChunk) {
      let next = 0;
      async function worker() {
        // stop starting new calls when the time budget is nearly used up
        while (next < chunks.length && stats.saved < need && timeLeft() > 20000) {
          const i = next++;
          const requestStartedAt = Date.now();
          try {
            const raw = await askQuestionBankWriter(buildPrompt(chunks[i], perChunk), null, opts.jobId ? { fastQuestionBatch:true, job_id:opts.jobId, job_batch_no:Math.max(0,Number(opts.batchNo)||0), requested:perChunk, source_text:text } : null);
            const items = parseJsonArray(raw);
            if (!Array.isArray(items)) {
              throw new Error('AI response was not valid complete JSON; no questions were saved from this batch.');
            }
            const rows = validateAndKeep(items);
            let inserted = 0;
            if (rows.length) {
              const insertedRows = await insertQuestions(rows);
              const topicLinks = (insertedRows || []).map(function (savedRow, index) {
                const topicKey = rows[index] && rows[index]._topic_key;
                return savedRow && savedRow.id && topicKey ? { question_id: savedRow.id, material_id: matKey, topic_key: topicKey } : null;
              }).filter(Boolean);
              for (let linkOffset = 0; linkOffset < topicLinks.length; linkOffset += 100) {
                await sb('/rest/v1/question_topics?on_conflict=question_id,topic_key', {
                  method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' }, body: topicLinks.slice(linkOffset, linkOffset + 100)
                });
              }
              stats.saved += rows.length;
              inserted = rows.length;
              await reportProgress();
            }
            console.info('PRIME CBT question batch completed', JSON.stringify({
              material_id: matKey, course_id: courseId, chunk: i + 1, chunks: chunks.length,
              elapsed_ms: Date.now() - requestStartedAt, response_chars: String(raw || '').length,
              received: items.length, accepted: rows.length, inserted: inserted,
              rejected_total: stats.rejected, duplicate_total: stats.duplicates, saved_total: stats.saved
            }));
          } catch (e) {
            stats.apiErrors++; stats.lastError = e.message || 'Unknown error';
            console.error('PRIME CBT question batch failed', JSON.stringify({
              material_id: matKey, course_id: courseId, chunk: i + 1, chunks: chunks.length,
              elapsed_ms: Date.now() - requestStartedAt, saved_total: stats.saved,
              error: String(stats.lastError).slice(0, 240)
            }));
            if (/not valid/i.test(stats.lastError)) next = chunks.length;   // stop this pass on malformed output
          }
        }
      }
      await Promise.all(Array.from({ length: generationConcurrency() }, worker));
    }

    // Pass 1: split the file into parts and write about 10 to 15 questions per part (asking for a few extra, since weak ones are thrown away).
    // Long files get more parts so every part stays small and fast.
    // Larger chunks reduce serial API overhead while remaining within the JSON response-token budget.
    // Keep every fast-provider source excerpt bounded. The final top-up can be only
    // a handful of questions, so splitting by target count alone may otherwise send
    // an entire long PDF as one prompt and exceed Groq's organisation-wide TPM cap.
    const maxFastSourceChars = 16000;
    const parts = Math.min(Math.max(Math.ceil(need / 14), Math.ceil(text.length / maxFastSourceChars), 1), 50);
    const chunks = splitText(text, parts);
    await pass(chunks, Math.min(Math.max(Math.ceil(need / parts * 1.35), 5), 30));

    // Pass 2: top up whatever is still missing (only if there is enough time left).
    const missing = need - stats.saved;
    if (missing >= 3 && stats.lastError.indexOf('not valid') < 0 && timeLeft() > 60000) {
      await pass(chunks, Math.min(Math.max(Math.ceil(missing / parts * 1.6), 3), 25));
    }

    const total = have + stats.saved;
    let status = 'done', note = null;
    if (stats.saved >= need && total < target) {
      status = 'partial';
      note = 'Saved this run’s 50-question batch. The remaining questions will continue in the next background run.';
    } else if (total < target) {
      if (stats.apiErrors > 0 || timeLeft() < 20000) {
        status = 'partial';   // retry automatically without losing saved questions
        note = timeLeft() < 20000 ? 'Time limit reached. The remaining questions will continue automatically.' : stats.lastError;
      } else {
        // Never report a sub-target PDF as completed. A source-limited result
        // remains visibly incomplete and the queue will make bounded retries;
        // it is only marked failed after the configured retry ceiling.
        status = 'failed';
        note = 'Only ' + total + ' source-supported questions have been saved out of ' + target + '. PRIME CBT will retry before marking this material incomplete.';
      }
    }
    await setStatus(mat.id, { qgen_status: status, qgen_count: total, qgen_error: note });
    finished = true;
    if (!stats.saved && stats.apiErrors > 0) throw new HttpError(502, stats.lastError);
    return { saved: stats.saved, rejected: stats.rejected, duplicates: stats.duplicates, total: total, course_title: course.title };
  } catch (e) {
    // Never leave a file stuck on "processing" if something unexpected went wrong.
    if (!finished) await setStatus(mat.id, { qgen_status: 'failed', qgen_error: (e && e.message) || 'Question writing failed.' });
    throw e;
  }
}

/* ---------- fix old questions: plain-text maths -> LaTeX ---------- */
// Finds equations written as plain text (x^2, sqrt(3), 1/2, H2SO4 ...) in questions that have no LaTeX yet.
const HAS_LATEX = /\\\(|\\\[|\$/;
const MATHY = /(\^|\u221a|\u222b|\u2211|\u03c0|\u2264|\u2265|\u2248|\u2192|\u21cc|\bsqrt\b|\bfrac\b|\b(?:sin|cos|tan|log|ln|lim)\b|[0-9a-z)]\s*[=<>]\s*[-0-9a-z(]|\d\s*\/\s*\d|\b[A-Z][a-z]?\d|\bd[xy]\s*\/\s*d[xy]\b)/;
function needsMathFix(r) {
  if (!r || typeof r.question !== 'string' || !Array.isArray(r.options) || !r.options.every(function (o) { return typeof o === 'string'; })) return false;
  const all = [r.question, r.explanation || ''].concat(r.options).join('\n');
  if (HAS_LATEX.test(all)) return false;
  return MATHY.test(all);
}
// Safety check: the rewrite must keep (almost) all the ordinary words of the original, so the meaning cannot drift.
function wordsKept(a, b) {
  const words = String(a || '').toLowerCase().match(/[a-z]{4,}/g) || [];
  if (!words.length) return true;
  const low = String(b || '').toLowerCase();
  let kept = 0;
  words.forEach(function (w) { if (low.indexOf(w) > -1) kept++; });
  return kept / words.length >= 0.8;
}

/* ---------- automatic runs ---------- */
// Picks the course a material belongs to. Several courses can share one code (e.g. three "CHM 101" courses),
// so when the code is not enough the words of the file name are compared with each course title.
function titleScore(c, hay) {
  const toks = normText(c.title).split(' ').filter(function (t) { return t.length >= 4; });
  if (!toks.length) return 0;
  let hit = 0;
  toks.forEach(function (t) { if (hay.indexOf(t) > -1 || (t.length >= 7 && hay.indexOf(t.slice(0, 6)) > -1)) hit++; });
  return hit / toks.length;
}
function pickCourse(mat, courses) {
  // FUNAAB's official course code is STS 201. Older uploads were incorrectly
  // labelled STA 201; resolve that legacy alias to the canonical STS 201 course.
  const rawWant = normText(mat.course);
  const want = rawWant === 'sta 201' ? 'sts 201' : rawWant;
  const title = normText(mat.title);
  let cands = [];
  if (want) {
    cands = courses.filter(function (c) { return normText(c.title) === want; });
    if (!cands.length) cands = courses.filter(function (c) { return normText(c.code) === want; });
    if (!cands.length) cands = courses.filter(function (c) { const k = normText(c.code); return k && want.indexOf(k) > -1; });
  }
  if (!cands.length) cands = courses.filter(function (c) { const k = normText(c.code); return k && (' ' + title + ' ').indexOf(' ' + k + ' ') > -1; });
  if (cands.length <= 1) return { course: cands[0] || null };
  const hay = ' ' + normText((mat.title || '') + ' ' + (mat.topic || '')) + ' ';
  const scored = cands.map(function (c) { return { c: c, s: titleScore(c, hay) }; }).sort(function (a, b) { return b.s - a.s; });
  if (scored[0].s >= 0.5 && scored[0].s > scored[1].s) return { course: scored[0].c };
  return { course: null, ambiguous: cands };
}
async function courseForMaterial(mat) {
  const courses = (await sb('/rest/v1/courses?select=id,title,code&limit=1000')).data || [];
  return pickCourse(mat, courses);
}

async function autoGenerate(matId) {
  const key = String(matId);
  if (!(await hasKeys()) || !tryLock(key)) return null;
  try {
    const mat = ((await sb('/rest/v1/materials?id=eq.' + enc(matId) + '&select=*')).data || [])[0];
    if (!mat || !isPdfUrl(mat.file_url) || mat.qgen_status === 'done' || recentlyProcessing(mat)) return null;
    const picked = await courseForMaterial(mat);
    if (picked.ambiguous) {
      await setStatus(mat.id, { qgen_status: 'failed', qgen_error: 'Several courses share the code "' + (mat.course || '') + '". Open Questions and use "Questions from PDFs" on the exact course.' });
      return null;
    }
    if (!picked.course) {
      await setStatus(mat.id, { qgen_status: 'failed', qgen_error: 'No course matches "' + (mat.course || mat.title || '') + '". Create a course with that code or title, then press Make questions.' });
      return null;
    }
    return await generateForMaterial(mat, picked.course.id);
  } catch (e) {
    console.error('auto generate failed:', e && e.message);
    return null;
  } finally { unlock(key); }
}

// Picks up any file that has no questions yet (or a stuck / half-finished run). One file at a time.
async function sweep() {
  if (!(await hasKeys())) return;
  let rows;
  try {
    rows = (await sb('/rest/v1/materials?select=id,file_url,qgen_status,qgen_started_at&or=(qgen_status.is.null,qgen_status.eq.partial,qgen_status.eq.processing)&limit=25')).data || [];
  } catch (e) { return; }   // setup.sql has not been run yet
  const stale = Date.now() - RUN_STALE_MS;
  for (const m of rows) {
    if (!isPdfUrl(m.file_url)) { await setStatus(m.id, { qgen_status: 'skipped' }); continue; }
    if (m.qgen_status && m.qgen_started_at && new Date(m.qgen_started_at).getTime() > stale) continue;
    await autoGenerate(m.id);
    return;
  }
}

/* ---------- file uploads (Supabase Storage) ---------- */
let bucketReady = false;
async function ensureBucket() {
  if (bucketReady) return;
  try {
    await sb('/storage/v1/bucket/' + enc(storageBucket()));
  } catch (e) {
    try { await sb('/storage/v1/bucket', { method: 'POST', body: { id: storageBucket(), name: storageBucket(), public: true } }); }
    catch (e2) {
      if (!/already exists|duplicate/i.test(e2.message)) throw new HttpError(500, 'Could not create the "' + storageBucket() + '" storage bucket: ' + e2.message);
    }
  }
  bucketReady = true;
}
async function signUpload(path) {
  const r = await sb('/storage/v1/object/upload/sign/' + storageBucket() + '/' + enc(path), { method: 'POST', body: {} });
  const d = r.data || {};
  let signed = d.url || d.signedURL || d.signedUrl || '';
  if (!signed) throw new HttpError(502, 'Storage did not return an upload link.');
  if (signed.indexOf('http') !== 0) {
    if (signed.indexOf('/storage/v1') !== 0) signed = '/storage/v1' + (signed.charAt(0) === '/' ? '' : '/') + signed;
    signed = supabaseUrl() + signed;
  }
  return signed;
}

/* ---------- background jobs (keep running when you leave the site) ---------- */
// "queue_generation" saves one job per course in the table question_jobs. A Supabase schedule (pg_cron) calls
// "run_jobs" every minute while jobs are waiting. Each run writes questions in parallel batches of up to 100 until its time is used up,
// saves its progress, and the next minute carries on from there.
const JOB_LOCK_MS = RUN_BUDGET_MS + 5000;
// The scheduler runs every 120 seconds. Expire course leases before the next tick so it can resume immediately;
// the global 110-second worker lease still prevents overlap while a bounded run is active.
// Keep a course lease beyond the full Worker run budget; a slow provider response must not be reclaimed mid-flight.
const COURSE_JOB_LOCK_MS = RUN_BUDGET_MS + 10000;
const MAX_JOB_FAILURES = 8;
const jobPatch = async function (id, body) {
  // Fence every checkpoint/release to a currently running job. A late Worker
  // continuation must never revive a job that an admin has cancelled or that
  // another scheduler invocation has already transitioned. Bound the write and
  // retry once: a stalled checkpoint must not hold the whole 50-question batch.
  const path = '/rest/v1/question_jobs?id=eq.' + enc(id) + '&status=eq.running';
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await withStageTimeout(sb(path, {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: Object.assign({ updated_at: new Date().toISOString() }, body)
      }), 8000, 'question job state checkpoint');
    } catch (error) {
      lastError = error;
      if (attempt === 0) await sleep(250);
    }
  }
  throw lastError || new Error('Question job state checkpoint failed.');
};

async function runJob(req, job, t0, runState) {
  runState = runState || {};
  const release = function (extra) { return jobPatch(job.id, Object.assign({ locked_until: null }, extra || {})); };
  try {
    const course = ((await sb('/rest/v1/courses?id=eq.' + enc(job.course_id) + '&select=id,title')).data || [])[0];
    if (!course) { await release({ status: 'failed', error: 'Course no longer exists.' }); return; }
    let saved = Number(job.saved) || 0, batchNo = Number(job.batch_no) || 0, empty = Number(job.empty_batches) || 0, fails = Number(job.fails) || 0;
    if (job.job_kind !== 'pdf') {
      // Reconcile the durable counter against rows actually committed for this job.
      // This closes the crash window between a successful question INSERT and the
      // following progress PATCH. Legacy untagged rows are covered by total_before
      // when that baseline was recorded; future rows carry generation_job_id.
      const taggedSaved = await safeCount('questions', '&generation_job_id=eq.' + enc(job.id));
      const courseTotal = await safeCount('questions', '&course_id=eq.' + enc(job.course_id) + '&is_active=eq.true');
      const legacySaved = Number(job.total_before) > 0
        ? Math.max(0, courseTotal - Number(job.total_before) - taggedSaved) : 0;
      const reconciledSaved = Math.min(Number(job.target) || 0, Math.max(saved, taggedSaved + legacySaved));
      if (reconciledSaved !== saved) {
        saved = reconciledSaved;
        await jobPatch(job.id, { saved: saved, batch_no: batchNo, locked_until: new Date(Date.now() + COURSE_JOB_LOCK_MS).toISOString() });
        console.info('Reconciled interrupted question job progress', JSON.stringify({ job_id: job.id, saved: saved, target: job.target, tagged_saved: taggedSaved, legacy_saved: legacySaved }));
      }
    }
    if (job.job_kind === 'pdf') {
      const ids = Array.isArray(job.material_ids) ? job.material_ids.map(String) : [];
      if (!ids.length) { await release({ status: 'failed', error: 'No PDF materials were attached to this job.' }); return; }
      let totalSaved = 0, processed = 0;
      for (const materialId of ids) {
        const mat = ((await sb('/rest/v1/materials?id=eq.' + enc(materialId) + '&select=*')).data || [])[0];
        if (!mat || !isPdfUrl(mat.file_url)) continue;
        const existing = await safeCount('questions', '&source_material_id=eq.' + enc(materialId));
        if (existing >= job.target) { totalSaved += existing; processed++; continue; }
        // Re-resolve every PDF's course at execution time as a second safety net.
        // Old queued jobs may contain a stale or incorrect course_id from the admin UI.
        const materialCourse = await courseForMaterial(mat);
        let generationCourse = materialCourse.course || null;
        if (materialCourse.ambiguous) {
          generationCourse = materialCourse.ambiguous.filter(function (c) { return String(c.id) === String(job.course_id); })[0] || null;
        }
        if (!generationCourse) {
          const mismatch = 'The queued course does not uniquely match material course "' + String(mat.course || mat.title || 'unknown') + '". Correct the course selection and requeue this material.';
          await setStatus(materialId, { qgen_status: 'failed', qgen_count: existing, qgen_error: mismatch });
          await release({ status: 'failed', saved: existing, error: mismatch, retry_at: null });
          return;
        }
        if (ids.length === 1 && String(generationCourse.id) !== String(job.course_id)) {
          await jobPatch(job.id, { course_id: generationCourse.id, course_title: generationCourse.title });
        }
        // Phase 1 invariant: one PDF job may complete both 50-question waves before yielding.
        let countNow = existing;
        let pdfPass = 0;
        // A PDF target is 100, while each material writer pass is capped at 50.
        // Complete both passes in this scheduler invocation when time remains;
        // otherwise checkpoint and let the next scheduled run resume safely.
        while (countNow < job.target && pdfPass < 2 && Date.now() - t0 < 100000) {
          const beforeCount = countNow;
          const pdfBatchStartedAt = Date.now();
          let pdfBatchError = null;
          try {
            await generateForMaterial(mat, generationCourse.id, { target: job.target, jobId: job.id, batchNo: job.batch_no });
          } catch (generationError) {
            pdfBatchError = generationError;
            throw generationError;
          } finally {
            const elapsedMs = Date.now() - pdfBatchStartedAt;
            const pdfCount = await safeCount('questions', '&source_material_id=eq.' + enc(materialId)).catch(function () { return beforeCount; });
            const requestedPdf = Math.min(50, Math.max(0, Number(job.target) - beforeCount));
            const pdfMetrics = {
              job_id: job.id, course_id: generationCourse.id, course_title: generationCourse.title || '',
              job_kind: 'pdf', batch_no: processed + pdfPass, requested: requestedPdf,
              shard_count: 0, shard_failures: pdfBatchError ? 1 : 0,
              saved: Math.max(0, pdfCount - beforeCount), shortfall: Math.max(0, requestedPdf - Math.max(0, pdfCount - beforeCount)),
              source_max_ms: null, source_avg_ms: null, provider_max_ms: null, provider_avg_ms: null,
              validation_max_ms: null, validation_avg_ms: null, insert_ms: 0, elapsed_ms: elapsedMs,
              error_summary: pdfBatchError ? String(pdfBatchError.message || pdfBatchError).slice(0, 1000) : null
            };
            await withStageTimeout(sb('/rest/v1/question_generation_batch_metrics', { method: 'POST', body: pdfMetrics }),
              8000, 'PDF batch performance metric write').catch(function (metricError) {
                console.warn('PDF question generation performance metric write failed:', String(metricError && metricError.message || metricError).slice(0, 180));
              });
          }
          countNow = await safeCount('questions', '&source_material_id=eq.' + enc(materialId));
          pdfPass++;
          if (countNow >= job.target) break;

          const state = ((await sb('/rest/v1/materials?id=eq.' + enc(materialId) + '&select=qgen_status,qgen_error')).data || [])[0] || {};
          if (state.qgen_status === 'failed') {
            const failureMessage = String(state.qgen_error || 'Question generation failed.');
            // A 402 from a legacy Supabase storage URL is not an AI outage and retrying
            // it every few minutes only starves healthy jobs. Keep existing questions and
            // preserve the job/material records, but stop automatic retries until the PDF
            // is re-uploaded or migrated to the current R2 bucket.
            if (/Could not download the file \(402\)|This item is still in use by other records/i.test(failureMessage)) {
              await release({status:'failed',saved:countNow,error:failureMessage,retry_at:null});
              await setStatus(materialId,{qgen_status:'failed',qgen_count:countNow,qgen_error:failureMessage});
              return;
            }
            const retryFails = (Number(job.fails)||0)+1;
            if (retryFails >= MAX_JOB_FAILURES) {
              await setStatus(materialId,{qgen_status:'failed',qgen_count:countNow,qgen_error:failureMessage});
              await release({status:'failed',saved:countNow,fails:retryFails,error:failureMessage,retry_at:null});
              return;
            }
            const retryMinutes = Math.min(360,Math.max(2,Math.pow(2,Math.min(retryFails,8))));
            await setStatus(materialId,{qgen_status:'pending',qgen_count:countNow,qgen_error:failureMessage});
            await release({status:'pending',saved:countNow,fails:retryFails,error:failureMessage,retry_at:new Date(Date.now()+retryMinutes*60000).toISOString()});
            return;
          }
          if (countNow <= beforeCount || state.qgen_status !== 'partial') {
            await release({ status: 'pending', saved: countNow, batch_no: processed + pdfPass, error: 'Question generation made no further progress; it will resume safely.', retry_at: new Date(Date.now() + 15000).toISOString() });
            return;
          }
        }
        totalSaved += countNow;
        processed++;
        if (countNow < job.target) {
          await release({ status: 'pending', saved: countNow, batch_no: processed, error: 'Continuing question generation in the next background run.', retry_at: new Date(Date.now() + 15000).toISOString() });
          return;
        }
      }
      await release({ status: 'done', saved: totalSaved, batch_no: processed, error: null });
      return;
    }
    // Recover a completely failed parallel wave once inside this invocation instead of
    // waiting for the next minute cron. Partial waves continue immediately for the remainder.
    let noProgressRetries = 0;
    // Reuse immutable course sources across every batch in this job invocation.
    let cachedJobSource = runState.cachedJobSource || null;
    while (saved < job.target) {
      const elapsed = Date.now() - t0;
      if (elapsed >= 110000) {
        await release({ status: saved < job.target ? 'pending' : 'done', saved: saved, batch_no: batchNo, empty_batches: empty, retry_at: saved < job.target ? new Date(Date.now() + 15000).toISOString() : null });
        return;
      }
      const shardBudget = Math.max(15000, Math.min(110000, 120000 - elapsed));
      const cur = ((await sb('/rest/v1/question_jobs?id=eq.' + enc(job.id) + '&select=status')).data || [])[0];
      if (!cur || cur.status !== 'running') return;
      try {
        // Generate up to 50 questions as three balanced shards. Keep requests small enough for Gemini's fast response window; each shard gets an independent dedupe snapshot and the insert queue enforces the exact target.
        // Each completed shard is deduplicated and saved immediately so one slow
        // shard cannot hide progress from the other completed shards.
        const batchStartedAt = Date.now();
        const requested = Math.min(50, job.target - saved);
        const shardCount = Math.ceil(requested / 17);
        const shardSizes = Array.from({ length: shardCount }, function (_, i) {
          return Math.min(19, Math.ceil(requested / shardCount) + 2);
        });
        const savedAtBatchStart = saved;
        let inserted = 0, insertElapsedMs = 0;
        const seen = Object.create(null);
        let writeQueue = Promise.resolve();
        let shardFailures = 0;
        const shardErrors = [];
        const sourceTimes = [], providerTimes = [], validationTimes = [];
        // Run all sibling shards in one AsyncLocalStorage context. The shared
        // topic/PDF in-flight caches rely on sibling callers inheriting the same
        // deadline context; opening a separate runCtx.run per shard can strand
        // waiters on a shared promise in the Worker runtime.
        const shardResults = await runCtx.run({ deadline: Date.now() + shardBudget, fastQuestionBatch: true }, async function () {
          // Course, syllabus, lessons and PDF text are immutable for the duration of
          // this job. Prepare them once, then reuse them when a partial batch needs
          // another pass; this avoids re-downloading/re-extracting PDFs on every wave.
          if (!cachedJobSource) {
            const sharedCourse = ((await sb('/rest/v1/courses?id=eq.' + enc(job.course_id) + '&select=id,title,code,description')).data || [])[0];
            if (!sharedCourse) throw new Error('Course not found while preparing generation source.');
            const sharedCourseCount = await withStageTimeout(count('questions', '&course_id=eq.' + enc(sharedCourse.id) + '&is_active=eq.true'), 20000, 'shared active course question count');
            const sharedPractice = await withStageTimeout(getPracticeCourseTopicsUncached(sharedCourse), 20000, 'shared course practice topics');
            const sharedTopicSource = String(sharedPractice.source || '');
            const requestedTopicIds = Array.isArray(job.topic_ids) ? job.topic_ids.map(String).filter(function (x) { return !!x.trim(); }) : [];
            const sharedTopics = requestedTopicIds.length
              ? sharedPractice.topics.filter(function (topic) { return requestedTopicIds.indexOf(String(topic.id)) >= 0; })
              : sharedPractice.topics;
            if (!sharedTopics.length) throw new Error('No selected course topics were available for generation.');
            const sharedTopicIds = sharedTopicSource.split('+').indexOf('lessons') >= 0
              ? sharedTopics.map(function (topic) { return String(topic.id); }).filter(isId)
              : [];
            const sharedLessons = sharedTopicIds.length
              ? ((await withStageTimeout(sb('/rest/v1/learning_lessons?topic_id=in.(' + sharedTopicIds.map(enc).join(',') + ')&status=eq.published&select=topic_id,title,summary,content,status,sort_order&order=sort_order.asc&limit=2000'), 20000, 'shared course lesson lookup')).data || [])
              : [];
            const sharedPdfRows = sharedCourse.code
              ? ((await sb('/rest/v1/materials?course=eq.' + enc(String(sharedCourse.code).trim()) + '&select=id,title,category,file_url,file_hash,material_type&limit=100')).data || []).filter(function (m) { return isPdfUrl(m.file_url) && !isPastQuestionCategory(m.category); })
              : [];
            // Course topics and published lessons are the primary sources. Reuse only already-extracted PDF text; never download or parse course PDFs inside a time-critical generation job.
            const sharedPdfCacheRows = sharedPdfRows.length
              ? ((await sb('/rest/v1/material_processing_cache?material_id=in.(' + sharedPdfRows.map(function (m) { return enc(m.id); }).join(',') + ')&select=material_id,source_signature,extracted_text&limit=100')).data || [])
              : [];
            const sharedPdfParts = [];
            let sharedPdfCharacters = 0;
            for (const material of sharedPdfRows) {
              if (sharedPdfCharacters >= 16000 || sharedPdfParts.length >= 4) break;
              const cached = sharedPdfCacheRows.filter(function (row) {
                return String(row.material_id) === String(material.id)
                  && String(row.source_signature || '') === String(material.file_hash || material.file_url || '');
              })[0];
              const cachedText = String(cached && cached.extracted_text || '');
              if (cachedText.replace(/\s+/g, '').length < 80) continue;
              const part = 'PDF: ' + (material.title || 'Course PDF') + '\\n' + cachedText.slice(0, Math.max(0, 16000 - sharedPdfCharacters));
              sharedPdfParts.push(part);
              sharedPdfCharacters += part.length;
            }
            cachedJobSource = {
              sharedCourse: sharedCourse,
              sharedCourseCount: sharedCourseCount,
              savedAtSourceStart: saved,
              sharedPractice: sharedPractice,
              sharedTopicSource: sharedTopicSource,
              sharedTopics: sharedTopics,
              sharedTopicIds: sharedTopicIds,
              sharedLessons: sharedLessons,
              sharedPdfParts: sharedPdfParts
            };
            runState.cachedJobSource = cachedJobSource;
          }
          const sharedCourse = cachedJobSource.sharedCourse;
          const sharedCourseCount = cachedJobSource.sharedCourseCount;
          const sharedPractice = cachedJobSource.sharedPractice;
          const sharedTopicSource = cachedJobSource.sharedTopicSource;
          const sharedTopics = cachedJobSource.sharedTopics;
          const sharedTopicIds = cachedJobSource.sharedTopicIds;
          const sharedLessons = cachedJobSource.sharedLessons;
          const sharedPdfParts = cachedJobSource.sharedPdfParts;
          // Refresh deduplication data for every batch so questions saved by an earlier
          // wave in this job are excluded from the next wave.
          const recentExistingQuestions = (await withStageTimeout(sb('/rest/v1/questions?course_id=eq.' + enc(sharedCourse.id) + '&is_active=eq.true&select=question&order=created_at.desc&limit=1000'), 20000, 'shared active existing question lookup')).data || [];
          const jobExistingQuestions = (await withStageTimeout(sb('/rest/v1/questions?generation_job_id=eq.' + enc(job.id) + '&select=question&limit=500'), 12000, 'job-saved question lookup')).data || [];
          const sharedExistingQuestions = recentExistingQuestions.concat(jobExistingQuestions);
          const sharedExistingKeys = Object.create(null);
          const sharedExistingStems = [];
          sharedExistingQuestions.forEach(function (questionRow) {
            const key = normQ(questionRow.question);
            if (key) sharedExistingKeys[key] = 1;
            if (sharedExistingStems.length < 18) sharedExistingStems.push(String(questionRow.question || '').slice(0, 100));
          });
          await recordQuestionGenerationShardMetric({
            job_id: job.id, batch_no: batchNo, shard_no: 0,
            requested: requested, stage: 'batch_prepared', valid_rows: shardSizes.length
          });
          const shardPromises = [];
          for (let shard = 0; shard < shardSizes.length; shard++) {
            const shardSize = shardSizes[shard];
            shardPromises.push((async function () {
              await recordQuestionGenerationShardMetric({
                job_id: job.id, batch_no: batchNo, shard_no: shard,
                requested: shardSize, stage: 'shard_dispatch'
              });
              const value = await withStageTimeout(actions.generate_course_questions(req, null, {
                [INTERNAL_JOB_GENERATION]: true,
                job_id: job.id,
                job_batch_no: batchNo,
                course_id: job.course_id,
                preloaded_course: sharedCourse,
                preloaded_course_count: sharedCourseCount + Math.max(0, saved - Number(cachedJobSource.savedAtSourceStart || 0)),
                preloaded_existing_questions: sharedExistingQuestions,
                preloaded_existing_keys: Object.assign(Object.create(null), sharedExistingKeys),
                preloaded_existing_stems: sharedExistingStems.slice(0),
                preloaded_practice: sharedPractice,
                preloaded_topics: sharedTopics,
                preloaded_topic_ids: sharedTopicIds,
                preloaded_topic_source: sharedTopicSource,
                preloaded_lessons: sharedLessons,
                preloaded_pdf_parts: sharedPdfParts,
                count: shardSize,
                total_target: (Number(job.total_before) || 0) + Number(job.target),
                topic_ids: Array.isArray(job.topic_ids) ? job.topic_ids : [],
                batch_no: batchNo * 3 + shard,
                shard_no: shard,
                defer_insert: true,
                budget_ms: shardBudget
              }), Math.max(15000, Math.min(60000, shardBudget - 5000)), 'parallel course question shard ' + (shard + 1));
              sourceTimes.push(Number(value.source_elapsed_ms) || 0);
              providerTimes.push(Number(value.provider_elapsed_ms) || 0);
              validationTimes.push(Number(value.validation_elapsed_ms) || 0);
              const rows = Array.isArray(value.candidate_rows) ? value.candidate_rows : [];
              let shardInserted = 0;
              const persist = writeQueue.then(async function () {
                const uniqueRows = [], uniqueKeys = [];
                // Shards may overgenerate spare candidates, but the durable batch
                // must never insert more than the remaining target.
                const remainingSlots = Math.max(0, requested - inserted);
                if (!remainingSlots) return;
                rows.forEach(function (row) {
                  if (uniqueRows.length >= remainingSlots) return;
                  const key = normQ(row && row.question);
                  if (!key || seen[key]) return;
                  uniqueRows.push(Object.assign({}, row, { generation_job_id: job.id }));
                  uniqueKeys.push(key);
                });
                if (!uniqueRows.length) return;
                const insertStartedAt = Date.now();
                await recordQuestionGenerationShardMetric({
                  job_id: job.id, batch_no: batchNo, shard_no: shard,
                  requested: shardSize, stage: 'insert_start', valid_rows: uniqueRows.length
                });
                // A late provider response from a timed-out or superseded worker must never
                // insert after this job has been cancelled, completed, or returned to pending.
                const activeJob = ((await sb('/rest/v1/question_jobs?id=eq.' + enc(job.id) + '&status=eq.running&select=id')).data || [])[0];
                if (!activeJob) {
                  console.warn('Skipped late question shard insert because its job is no longer running:', job.id);
                  return;
                }
                await withStageTimeout(insertQuestions(uniqueRows), 15000, 'course question database insert');
                insertElapsedMs += Date.now() - insertStartedAt;
                uniqueKeys.forEach(function (key) { seen[key] = 1; });
                shardInserted = uniqueRows.length;
                await recordQuestionGenerationShardMetric({
                  job_id: job.id, batch_no: batchNo, shard_no: shard,
                  requested: shardSize, stage: 'insert_success', valid_rows: shardInserted,
                  elapsed_ms: Date.now() - insertStartedAt
                });
                inserted += shardInserted;
                saved += shardInserted;
                // The inserted rows carry generation_job_id. The batch checkpoint below persists the count, and the next invocation reconciles tagged rows if this Worker stops mid-batch.
              });
              writeQueue = persist.catch(function (error) {
                shardErrors.push(String(error && error.message || error || 'Question shard insert failed').slice(0, 180));
              });
              await persist;
              return Object.assign({}, value, { inserted_count: shardInserted });
            })());
          }
          return await Promise.allSettled(shardPromises);
        });
        shardResults.forEach(function (result) {
          if (result.status !== 'fulfilled') {
            shardFailures++;
            shardErrors.push(String(result.reason && result.reason.message || result.reason || 'AI shard failed').slice(0, 180));
          }
        });
        await writeQueue;
        inserted = saved - savedAtBatchStart;
        batchNo++;
        empty = inserted ? 0 : empty + 1;
        fails = 0;
        const batchMetrics = {
          job_id: job.id, course_id: job.course_id, course_title: job.course_title || '',
          job_kind: job.job_kind || 'course', batch_no: batchNo - 1,
          requested: requested, shard_count: shardCount, shard_failures: shardFailures,
          saved: inserted, shortfall: Math.max(0, requested - inserted),
          source_max_ms: sourceTimes.length ? Math.max.apply(null, sourceTimes) : null,
          source_avg_ms: sourceTimes.length ? Math.round(sourceTimes.reduce(function (sum, n) { return sum + n; }, 0) / sourceTimes.length) : null,
          provider_max_ms: providerTimes.length ? Math.max.apply(null, providerTimes) : null,
          provider_avg_ms: providerTimes.length ? Math.round(providerTimes.reduce(function (sum, n) { return sum + n; }, 0) / providerTimes.length) : null,
          validation_max_ms: validationTimes.length ? Math.max.apply(null, validationTimes) : null,
          validation_avg_ms: validationTimes.length ? Math.round(validationTimes.reduce(function (sum, n) { return sum + n; }, 0) / validationTimes.length) : null,
          insert_ms: insertElapsedMs, elapsed_ms: Date.now() - batchStartedAt,
          error_summary: shardErrors.length ? shardErrors.join(' | ').slice(0, 1000) : null
        };
        console.info('PRIME CBT parallel course batch', JSON.stringify(Object.assign({
          job_elapsed_ms: Date.now() - t0
        }, batchMetrics)));
        await withStageTimeout(sb('/rest/v1/question_generation_batch_metrics', {
          method: 'POST', body: batchMetrics
        }), 8000, 'course batch performance metric write').catch(function (error) {
          console.warn('Question generation performance metric write failed:', String(error && error.message || error).slice(0, 180));
        });
        if (empty >= 4) {
          await release({ status: 'done', saved: saved, batch_no: batchNo, empty_batches: empty, fails: 0, error: 'Could not find more new questions for this course.' });
          return;
        }
        if (shardFailures && inserted < requested) {
          if (!inserted) {
            noProgressRetries++;
            if (noProgressRetries <= 1 && Date.now() - t0 < 80000) {
              // Persist the attempt number and keep the lease alive while retrying once now.
              await jobPatch(job.id, {
                saved: saved, batch_no: batchNo, empty_batches: empty, fails: fails,
                error: shardErrors.join(' | ') || 'No questions were saved in this parallel wave; retrying immediately.',
                locked_until: new Date(Date.now() + COURSE_JOB_LOCK_MS).toISOString()
              }).catch(function (error) {
                console.warn('Zero-save retry checkpoint delayed:', String(error && error.message || error).slice(0, 180));
              });
              console.warn('PRIME CBT generation retrying a zero-save shard wave immediately', JSON.stringify({
                job_id: job.id, batch_no: batchNo - 1, shard_failures: shardFailures,
                elapsed_ms: Date.now() - t0
              }));
              await sleep(1200);
              continue;
            }
            fails++;
            const exhausted = fails >= MAX_JOB_FAILURES;
            const retryMinutes = Math.min(360, Math.max(2, Math.pow(2, Math.min(fails, 8))));
            await release({
              status: exhausted ? 'failed' : 'pending', saved: saved, batch_no: batchNo, empty_batches: empty,
              fails: fails, error: shardErrors.join(' | ') || 'All parallel generation shards failed.',
              retry_at: exhausted ? null : new Date(Date.now() + retryMinutes * 60000).toISOString()
            });
            return;
          }
          // Keep every valid shard result and immediately start another wave for the
          // missing questions. Do not park a partially completed job until the next cron.
          noProgressRetries = 0;
          console.warn('PRIME CBT generation continuing after partial shard success', JSON.stringify({
            job_id: job.id, batch_no: batchNo - 1, inserted: inserted, requested: requested,
            shard_failures: shardFailures, remaining: Math.max(0, job.target - saved)
          }));
        } else {
          noProgressRetries = 0;
        }
        await jobPatch(job.id, {
          saved: saved, batch_no: batchNo, empty_batches: empty, fails: 0, error: null,
          locked_until: new Date(Date.now() + COURSE_JOB_LOCK_MS).toISOString()
        });
        // Return after one course batch. processJobs resumes incomplete course jobs
        // immediately in the same invocation, with a fresh job snapshot and the
        // remaining shared time budget.
        if (saved < Number(job.target)) return;
      } catch (e) {
        const msg = (e && e.message) || 'Question writing failed.';
        if (/Ran out of time/i.test(msg)) { await release({ saved: saved, batch_no: batchNo, empty_batches: empty }); return; }
        fails++;
        if (fails >= MAX_JOB_FAILURES) {
          await release({status:'failed',error:msg,saved:saved,batch_no:batchNo,empty_batches:empty,fails:fails,retry_at:null});
          return;
        }
        const retryMinutes = Math.min(360,Math.max(2,Math.pow(2,Math.min(fails,8))));
        await release({status:'pending',error:msg,saved:saved,batch_no:batchNo,empty_batches:empty,fails:fails,retry_at:new Date(Date.now()+retryMinutes*60000).toISOString()});
        return;
      }
    }
    await release({ status: 'done', saved: saved, batch_no: batchNo, empty_batches: empty, error: null });
  } catch (e) {
    const msg=(e&&e.message)||'Background job failed.';
    const fails=(Number(job.fails)||0)+1;
    const permanentSourceFailure = job.job_kind === 'pdf' && /Could not download the file \(402\)|This item is still in use by other records|PDF not found in Cloudflare R2|The Cloudflare PDF link is invalid or expired|The Cloudflare material path is invalid/i.test(msg);
    const exhausted = permanentSourceFailure || fails >= MAX_JOB_FAILURES;
    const retryMinutes=Math.min(360,Math.max(2,Math.pow(2,Math.min(fails,8))));
    try {
      await release({status:exhausted?'failed':'pending',error:msg,fails:fails,retry_at:exhausted?null:new Date(Date.now()+retryMinutes*60000).toISOString()});
      if(job.job_kind==='pdf'&&Array.isArray(job.material_ids)){
        for(const materialId of job.material_ids) await setStatus(materialId,{qgen_status:exhausted?'failed':'pending',qgen_error:msg});
      }
    } catch (e2) {}
  }
}
async function cleanupExhaustedQuestionJobs(now) {
  // Batch cleanup: preserve failed job records, saved counts, and material links.
  const exhaustedJobs = (await sb('/rest/v1/question_jobs?select=id,job_kind,material_ids&status=eq.pending&fails=gte.' + MAX_JOB_FAILURES + '&and=(or(locked_until.is.null,locked_until.lt.' + enc(now) + '),or(retry_at.is.null,retry_at.lte.' + enc(now) + '))&limit=100')).data || [];
  if (!exhaustedJobs.length) return 0;
  const ids = exhaustedJobs.map(function (job) { return String(job.id); }).filter(Boolean);
  const failureText = 'Automatic retries stopped after ' + MAX_JOB_FAILURES + ' failed attempts. Review the stored error and explicitly retry after fixing the cause.';
  const failedRows = (await sb('/rest/v1/question_jobs?id=in.(' + ids.map(enc).join(',') + ')&status=eq.pending&fails=gte.' + MAX_JOB_FAILURES + '&and=(or(locked_until.is.null,locked_until.lt.' + enc(now) + '),or(retry_at.is.null,retry_at.lte.' + enc(now) + '))', {
    method:'PATCH', headers:{Prefer:'return=representation'},
    body:{status:'failed',locked_until:null,retry_at:null,updated_at:now,error:failureText}
  })).data || [];
  const materialIds = [...new Set(failedRows.filter(function (job) {
    return job.job_kind === 'pdf' && Array.isArray(job.material_ids);
  }).flatMap(function (job) { return job.material_ids.map(String); }).filter(Boolean))];
  if (materialIds.length) {
    await sb('/rest/v1/materials?id=in.(' + materialIds.map(enc).join(',') + ')', {
      method:'PATCH',
      body:{qgen_status:'failed',qgen_error:failureText}
    });
  }
  return failedRows.length;
}


const PDF_BANK_TARGET = 100;
const PDF_BANK_MAX_FAILURES = 8;

// Dedicated worker for the PDF-reader question banks. It is scheduled separately
// from the legacy course-question worker so PDF banks cannot be starved by that queue.
async function processPdfQuestionBankJobs(limit) {
  const now = new Date().toISOString();
  const maxJobs = Math.min(2, Math.max(1, Number(limit) || 1));
  const picked = (await sb('/rest/v1/pdf_question_bank_jobs?select=id,bank_id,status,attempts&status=in.(pending,running)&attempts=lt.' + PDF_BANK_MAX_FAILURES +
    '&and=(or(locked_until.is.null,locked_until.lt.' + enc(now) + '),or(retry_at.is.null,retry_at.lte.' + enc(now) + '))&order=created_at.asc&limit=' + maxJobs)).data || [];
  const results = [];
  for (const candidate of picked) {
    const claimTime = new Date().toISOString();
    const claimed = (await sb('/rest/v1/pdf_question_bank_jobs?id=eq.' + enc(candidate.id) +
      '&status=in.(pending,running)&and=(or(locked_until.is.null,locked_until.lt.' + enc(claimTime) + '),or(retry_at.is.null,retry_at.lte.' + enc(claimTime) + '))', {
        method:'PATCH', headers:{Prefer:'return=representation'},
        body:{status:'running',locked_until:new Date(Date.now()+210000).toISOString(),updated_at:claimTime,error:null}
      })).data || [];
    if (!claimed.length) continue;
    const job = claimed[0];
    let bank = null;
    try {
      bank = ((await sb('/rest/v1/pdf_question_banks?id=eq.' + enc(job.bank_id) + '&select=*')).data || [])[0];
      if (!bank) throw new Error('PDF question bank no longer exists.');
      if (Number(bank.target_count) !== PDF_BANK_TARGET) throw new Error('PDF question banks must have a target of exactly 100.');
      const material = ((await sb('/rest/v1/materials?id=eq.' + enc(bank.material_id) + '&select=*')).data || [])[0];
      if (!material || !isPdfUrl(String(material.file_url || ''))) throw new Error('The source PDF is missing or is not a valid PDF material.');
      if (isPastQuestionCategory(material.category || material.material_type)) throw new Error('Past-question papers are stored only and must not generate a new practice bank.');
      const currentSignature = String(material.file_hash || material.file_url || '');
      if (!currentSignature || currentSignature !== String(bank.source_signature || '')) throw new Error('The source PDF changed after this bank was queued. Requeue the latest material version.');

      let existingCount = await count('pdf_questions','&bank_id=eq.' + enc(bank.id));
      existingCount = Math.max(0, Number(existingCount) || 0);
      if (existingCount >= PDF_BANK_TARGET) {
        const readyAt = new Date().toISOString();
        await sb('/rest/v1/pdf_question_banks?id=eq.' + enc(bank.id), {method:'PATCH',body:{
          status:'ready',target_count:PDF_BANK_TARGET,generated_count:PDF_BANK_TARGET,last_error:null,ready_at:readyAt,updated_at:readyAt
        }});
        await sb('/rest/v1/pdf_question_bank_jobs?id=eq.' + enc(job.id), {method:'PATCH',body:{
          status:'done',locked_until:null,retry_at:null,error:null,attempts:0,updated_at:readyAt
        }});
        results.push({bank_id:bank.id,status:'ready',generated_count:PDF_BANK_TARGET,reconciled:true});
        continue;
      }

      const startedAt = Date.now();
      await sb('/rest/v1/pdf_question_banks?id=eq.' + enc(bank.id), {method:'PATCH',body:{
        status:'processing',generated_count:existingCount,last_error:null,ready_at:null,updated_at:new Date().toISOString()
      }});
      const materialTitle = normText(material.title || '');
      const titleOnlyPastQuestions = isPastQuestionCategory(material.title) && !/\b(summary|lecture notes?|study material|revision guide)\b/.test(materialTitle);
      if (titleOnlyPastQuestions) throw new Error('Past-question papers are stored only and must not generate a new practice bank.');
      const materialText = await withStageTimeout(loadMaterialText(material),120000,'PDF question-bank source extraction');
      if (String(materialText || '').replace(/\s+/g,'').length < 250) throw new Error('Not enough readable text was extracted from this PDF to create a reliable 100-question bank.');
      const chunks = splitText(String(materialText),Math.max(1,Math.ceil(String(materialText).length/14000)));
      const batchNo = Math.max(0,Number(bank.batch_number)||0);
      const sourceChunk = String(chunks[batchNo % chunks.length] || materialText).slice(0,16000);
      const remaining = PDF_BANK_TARGET - existingCount;
      const requested = Math.min(18,remaining);
      const askFor = remaining <= 4 ? requested : Math.min(25,requested+5);
      const existingRows = (await sb('/rest/v1/pdf_questions?bank_id=eq.' + enc(bank.id) + '&select=question,question_hash&limit=100')).data || [];
      const seenHashes = new Set(existingRows.map(function(row){return String(row.question_hash||'');}).filter(Boolean));
      const seenQuestions = new Set(existingRows.map(function(row){return normQ(row.question||'');}).filter(Boolean));
      const prompt =
        'Course: ' + String(material.course || 'University course') + '\n' +
        'PDF: ' + String(material.title || 'Course material') + '\n\n' +
        'Create exactly ' + askFor + ' distinct, high-quality university-level multiple-choice practice questions using ONLY the source text inside the <pdf_source> tags. ' +
        'The final bank must contain exactly 100 questions. This is batch ' + (batchNo+1) + ' and ' + remaining + ' questions remain.\\n' +
        'Requirements:\\n' +
        '- Each question must test a distinct fact, concept, calculation, interpretation, application or multi-step reasoning supported by this PDF.\\n' +
        '- Exactly four clear, mutually exclusive options and exactly one defensibly correct answer.\\n' +
        '- correct_index is an integer from 0 to 3.\\n' +
        '- explanation must be at least two useful sentences and explain why the answer is correct.\\n' +
        '- source_quote must be copied verbatim from the PDF, 15 to 200 characters, and directly support the answer.\\n' +
        '- Do not invent facts, refer to the PDF/document in the question, repeat an earlier question, or write ambiguous/trick questions.\\n' +
        '- Use easy, medium or hard for difficulty. Write formulas and equations in LaTeX where needed.\\n' +
        (seenQuestions.size ? 'Do not repeat or paraphrase these existing question stems:\\n' + Array.from(seenQuestions).slice(-100).join('\n') + '\n' : '') +
        'Return a JSON array only. Each object must contain question, options, correct_index, explanation, difficulty and source_quote.\\n\\n' +
        '<pdf_source>\\n' + sourceChunk + '\\n</pdf_source>';
      const raw = await runCtx.run({deadline:Date.now()+65000,fastQuestionBatch:true},function(){
        return askQuestionBankWriter(prompt,null,{
          fastQuestionBatch:true,requested:requested,source_text:sourceChunk
        });
      });
      const generated = parseJsonArray(raw);
      if (!Array.isArray(generated) || !generated.length) throw new Error('The AI provider did not return a usable question array.');
      const normalizedSource = normQ(sourceChunk);
      const rows = [];
      for (const item of generated) {
        if (rows.length >= remaining) break;
        const options = item && Array.isArray(item.options) ? item.options.map(function(value){return String(value==null?'':value).trim();}) : [];
        const question = String(item && item.question || '').trim();
        const explanation = String(item && item.explanation || '').trim();
        const quote = String(item && item.source_quote || '').trim();
        const quoteKey = normQ(quote);
        const correct = Number(item && item.correct_index);
        if (question.length < 12 || options.length !== 4 || options.some(function(value){return !value;}) ||
            new Set(options.map(normQ)).size !== 4 || !Number.isInteger(correct) || correct < 0 || correct > 3 ||
            explanation.length < 40 || quoteKey.length < 15 || !normalizedSource.includes(quoteKey)) continue;
        const questionKey = normQ(question);
        if (!questionKey || seenQuestions.has(questionKey)) continue;
        const hash = crypto.createHash('sha256').update(questionKey).digest('hex');
        if (seenHashes.has(hash)) continue;
        seenQuestions.add(questionKey); seenHashes.add(hash);
        const mixed = shuffleOptions(options,correct);
        rows.push({
          bank_id:String(bank.id),question:question,options:mixed.options,
          answer_index:mixed.correct_index,explanation:explanation,
          batch_number:batchNo+1,question_hash:hash
        });
      }
      if (!rows.length) throw new Error('The generated batch did not contain enough distinct, source-verified questions. The worker will retry with another source section.');
      await sb('/rest/v1/pdf_questions?on_conflict=bank_id,question_hash', {
        method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:rows
      });
      const actualCount = Math.min(PDF_BANK_TARGET,Math.max(0,Number(await count('pdf_questions','&bank_id=eq.'+enc(bank.id)))||0));
      const ready = actualCount === PDF_BANK_TARGET;
      const updatedAt = new Date().toISOString();
      await sb('/rest/v1/pdf_question_banks?id=eq.' + enc(bank.id), {method:'PATCH',body:{
        status:ready?'ready':'pending',target_count:PDF_BANK_TARGET,generated_count:actualCount,
        batch_number:batchNo+1,last_error:null,ready_at:ready?updatedAt:null,updated_at:updatedAt
      }});
      await sb('/rest/v1/pdf_question_bank_jobs?id=eq.' + enc(job.id), {method:'PATCH',body:{
        status:ready?'done':'pending',attempts:0,locked_until:null,
        retry_at:ready?null:new Date(Date.now()+15000).toISOString(),error:null,updated_at:updatedAt
      }});
      console.info('PRIME PDF question-bank batch saved',JSON.stringify({
        bank_id:String(bank.id),material_id:String(material.id),batch:batchNo+1,
        accepted:rows.length,generated_count:actualCount,target:PDF_BANK_TARGET,
        ready:ready,elapsed_ms:Date.now()-startedAt
      }));
      results.push({bank_id:bank.id,status:ready?'ready':'pending',generated_count:actualCount,inserted:rows.length});
    } catch (error) {
      const message = String(error && error.message || error || 'PDF question-bank generation failed.').slice(0,500);
      const attempts = (Number(job.attempts)||0)+1;
      const extractionFailure = /source extraction|R2 file download|material file download|PDF\/text extraction|material file request/i.test(message);
      // Extraction failures happen before question-writing. Stop after two bounded
      // attempts instead of repeatedly downloading/parsing the same broken file.
      const terminal = attempts >= (extractionFailure ? Math.min(2, PDF_BANK_MAX_FAILURES) : PDF_BANK_MAX_FAILURES) ||
        /Past-question papers|source PDF changed|source PDF is missing|not a valid PDF/i.test(message);
      const retryAt = terminal ? null : new Date(Date.now()+Math.min(60,Math.pow(2,attempts))*60000).toISOString();
      const actualCount = bank ? Math.min(PDF_BANK_TARGET,Math.max(0,Number(await count('pdf_questions','&bank_id=eq.'+enc(bank.id)).catch(function(){return 0}))||0)) : 0;
      if (bank) await sb('/rest/v1/pdf_question_banks?id=eq.' + enc(bank.id), {method:'PATCH',body:{
        status:terminal?'failed':'pending',generated_count:actualCount,
        batch_number:terminal?(Number(bank.batch_number)||0):(Number(bank.batch_number)||0)+1,
        last_error:message,ready_at:null,updated_at:new Date().toISOString()
      }}).catch(function(){});
      await sb('/rest/v1/pdf_question_bank_jobs?id=eq.' + enc(job.id), {method:'PATCH',body:{
        status:terminal?'failed':'pending',attempts:attempts,locked_until:null,retry_at:retryAt,
        error:message,updated_at:new Date().toISOString()
      }}).catch(function(){});
      console.error('PRIME PDF question-bank worker failed',JSON.stringify({bank_id:String(job.bank_id),attempts:attempts,terminal:terminal,error:message}));
      results.push({bank_id:job.bank_id,status:terminal?'failed':'pending',generated_count:actualCount,error:message});
    }
  }
  return {processed:results.length,results:results};
}

async function processJobs(req) {
  const now = new Date().toISOString();
  // Serialize scheduler invocations. Without this global lease, two minute-cron
  // invocations can both read the same busy count and exceed the configured pool.
  const workerToken = crypto.randomUUID();
  // Self-heal the singleton scheduler lock row before attempting the atomic lease.
  // A missing row would otherwise make every scheduled generation run silently skip.
  await sb('/rest/v1/question_job_worker_lock?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: { id: 1, owner_token: null, locked_until: null, updated_at: now }
  });
  const workerLease = (await sb('/rest/v1/question_job_worker_lock?id=eq.1&or=(locked_until.is.null,locked_until.lt.' + enc(now) + ')', {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: { owner_token: workerToken, locked_until: new Date(Date.now() + WORKER_LOCK_MS).toISOString(), updated_at: now }
  })).data || [];
  if (!workerLease.length) return { skipped: 'another_worker_invocation_is_active' };

  // Cron invocations are not request-context timers. Keep each job bounded by
  // its generation/download deadlines and use a lease longer than the maximum job budget.
  try {
    // The global worker lease is longer than the maximum job run budget. Once this
    // invocation owns that lease, no previous scheduler invocation can still be active.
    // Therefore every leftover running row is abandoned, even if its per-job lock has
    // not expired yet. Recover it now so a stale lease cannot waste another cron tick.
    // Progress (saved questions, batch number and retry time) is deliberately preserved.
    const abandonedJobs = (await sb('/rest/v1/question_jobs?select=id,saved,batch_no,updated_at&status=eq.running&order=updated_at.asc&limit=100')).data || [];
    let staleRecovered = 0;
    if (abandonedJobs.length) {
      const abandonedIds = abandonedJobs.map(function (j) { return j.id; });
      const recovered = (await sb('/rest/v1/question_jobs?id=in.(' + abandonedIds.map(enc).join(',') + ')&status=eq.running', {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: {
          status: 'pending',
          locked_until: null,
          updated_at: now
        }
      })).data || [];
      staleRecovered = recovered.length;
      if (staleRecovered) console.warn('Recovered abandoned question jobs:', staleRecovered);
    }

    // Run a bounded pool of independent courses. Each job has its own lease;
    // the global lease prevents overlapping cron invocations from oversubscribing it.
    // Four independent jobs × four generation calls keeps useful throughput without
    // stampeding the configured provider keys and triggering avoidable 429 cooldowns.
    // One PDF job per Cron invocation protects the Free Worker 50-subrequest budget.
    // That material still generates multiple batches in parallel via generationConcurrency().
    // Course generation and PDF extraction use different resource profiles. A slow
    // PDF must not consume the only scheduler slot and starve course-generation jobs.
    const maxParallel = Math.min(3, Math.max(1, parseInt(setting('QUESTION_JOB_CONCURRENCY', '3'), 10) || 3));
    const maxPdfParallel = Math.min(1, Math.max(1, parseInt(setting('PDF_JOB_CONCURRENCY', '1'), 10) || 1));
    const busy = (await sb('/rest/v1/question_jobs?select=id,job_kind&status=eq.running&locked_until=gt.' + enc(now) + '&limit=' + maxParallel)).data || [];
    const activePdf = busy.filter(function (job) { return job.job_kind === 'pdf'; }).length;
    const slots = Math.max(0, maxParallel - busy.length);
    if (!slots) return { skipped: 'busy', running: busy.length, max_parallel: maxParallel, stale_recovered: staleRecovered };

    // Failed-job housekeeping is registered after queue selection so it cannot delay claims.
    // Fair two-lane scheduling: recent uploads get prompt service, while at least
    // half of the available slots remain reserved for the older backlog. This avoids
    // both the old FIFO backlog blocking new uploads and a continuous stream of new
    // uploads starving older jobs. Retry/lease eligibility is applied in both lanes.
    const freshSince = new Date(Date.now() - 24 * 60 * 60000).toISOString();
    const eligibility = '&status=in.(pending,running)&fails=lt.' + MAX_JOB_FAILURES + '&and=(or(locked_until.is.null,locked_until.lt.' + enc(now) + '),or(retry_at.is.null,retry_at.lte.' + enc(now) + '))';
    const freshRows = (await sb('/rest/v1/question_jobs?select=*' + eligibility + '&created_at=gte.' + enc(freshSince) + '&order=created_at.asc&limit=40')).data || [];
    const backlogRows = (await sb('/rest/v1/question_jobs?select=*' + eligibility + '&created_at=lt.' + enc(freshSince) + '&order=fails.asc,saved.desc,created_at.asc&limit=80')).data || [];
    const jobPriority = function (a, b) {
      // Course jobs are the user-visible priority; a slow PDF must not repeatedly
      // take the only free slot ahead of a course job in the same queue lane.
      const kindPriority = (a.job_kind === 'pdf' ? 1 : 0) - (b.job_kind === 'pdf' ? 1 : 0);
      return kindPriority || String(a.created_at || '').localeCompare(String(b.created_at || ''));
    };
    const freshEligible = freshRows.filter(function (j) { return !j.retry_at || new Date(j.retry_at) <= new Date(); }).sort(jobPriority);
    const backlogEligible = backlogRows.filter(function (j) { return !j.retry_at || new Date(j.retry_at) <= new Date(); }).sort(jobPriority);
    const freshIds = new Set(freshEligible.map(function (j) { return String(j.id); }));
    const backlogEligibleUnique = backlogEligible.filter(function (j) { return !freshIds.has(String(j.id)); });
    // Allocate all available slots. Reserve up to half for fresh uploads, but never
    // leave capacity idle when the fresh lane has fewer jobs (or none).
    // With one worker slot, floor(1 / 2) reserved zero slots for fresh uploads forever.
    // Alternate the single slot evenly between fresh and backlog lanes on successive minute ticks.
    const freshTurn = new Date(now).getUTCMinutes() % 2 === 0;
    const freshFirstLimit = Math.min(freshEligible.length, slots === 1 ? (freshTurn ? 1 : 0) : Math.floor(slots / 2));
    const backlogLimit = Math.min(backlogEligibleUnique.length, slots - freshFirstLimit);
    const extraFreshLimit = Math.min(freshEligible.length - freshFirstLimit, slots - freshFirstLimit - backlogLimit);
    const eligible = freshEligible.slice(0, freshFirstLimit)
      .concat(backlogEligibleUnique.slice(0, backlogLimit), freshEligible.slice(freshFirstLimit, freshFirstLimit + extraFreshLimit));
    // Failure housekeeping runs in waitUntil after queue selection; it cannot block claims.
    background(cleanupExhaustedQuestionJobs(now).then(function (count) {
      if (count) console.info('Question scheduler archived exhausted jobs:', count);
    }));
    const claimedJobs = [];
    let claimedPdf = activePdf;
    for (const job of eligible) {
      if (claimedJobs.length >= slots) break;
      if (job.job_kind === 'pdf' && claimedPdf >= maxPdfParallel) continue;
      // Re-check status, retry time, and lease atomically at claim time.
      const claimNow = new Date().toISOString();
      const claimed = (await sb('/rest/v1/question_jobs?id=eq.' + enc(job.id) + '&status=in.(pending,running)&and=(or(locked_until.is.null,locked_until.lt.' + enc(claimNow) + '),or(retry_at.is.null,retry_at.lte.' + enc(claimNow) + '))', {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: { status: 'running', locked_until: new Date(Date.now() + (job.job_kind === 'pdf' ? JOB_LOCK_MS : COURSE_JOB_LOCK_MS)).toISOString(), updated_at: claimNow }
      })).data || [];
      if (claimed.length) {
        claimedJobs.push(claimed[0]);
        if (job.job_kind === 'pdf') claimedPdf++;
      }
    }
    if (!claimedJobs.length) return { worked: 0, queued: eligible.length, running: busy.length };

    const runClaimedJob = async function (job) {
      const started = Date.now();
      if (job.job_kind === 'pdf') return runJob(req, job, started);
      let current = job;
      let previousSaved = Number(job.saved) || 0;
      let previousBatch = Number(job.batch_no) || 0;
      const runState = {};
      // Some Worker executions return after a completed 50-question wave. Resume
      // the same course job immediately while the invocation budget remains instead
      // of waiting for the next two-minute scheduler tick to start its next wave.
      for (let pass = 0; pass < 3 && Date.now() - started < 100000; pass++) {
        await runJob(req, current, started, runState);
        const refreshed = ((await sb('/rest/v1/question_jobs?id=eq.' + enc(job.id) + '&select=*')).data || [])[0];
        if (!refreshed || refreshed.status !== 'running') return;
        const taggedSaved = await count('questions', '&generation_job_id=eq.' + enc(job.id));
        const savedNow = Math.max(Number(refreshed.saved) || 0, Number(taggedSaved) || 0);
        const batchNow = Math.max(Number(refreshed.batch_no) || 0, savedNow > previousSaved ? previousBatch + 1 : previousBatch);
        if (savedNow >= Number(refreshed.target)) {
          background(jobPatch(job.id, {
            status: 'done', saved: savedNow, batch_no: batchNow, locked_until: null, retry_at: null, error: null
          }));
          return;
        }
        if (savedNow <= previousSaved && batchNow <= previousBatch) {
          // This invocation has finished and made no durable progress. Do not leave
          // a dead job marked running for the full per-job lease; release it so the
          // next scheduler tick can retry promptly.
          await jobPatch(job.id, {
            status: 'pending', locked_until: null,
            retry_at: new Date(Date.now() + 15000).toISOString()
          });
          return;
        }
        console.info('Continuing partial course job within the same scheduler invocation', JSON.stringify({
          job_id: job.id, saved: savedNow, target: refreshed.target, batch_no: batchNow, pass: pass + 1
        }));
        previousSaved = savedNow;
        previousBatch = batchNow;
        current = Object.assign({}, refreshed, { saved: savedNow, batch_no: batchNow });
        background(jobPatch(job.id, {
          locked_until: new Date(Date.now() + COURSE_JOB_LOCK_MS).toISOString()
        }));
      }
      // The bounded three-pass loop is over. If the job is still running, the
      // Worker has no more work in this invocation: checkpoint it for the next
      // scheduler tick instead of retaining a stale running lease.
      const unfinished = ((await sb('/rest/v1/question_jobs?id=eq.' + enc(job.id) + '&select=status')).data || [])[0];
      if (unfinished && unfinished.status === 'running') {
        await jobPatch(job.id, {
          status: 'pending', locked_until: null,
          retry_at: new Date(Date.now() + 15000).toISOString()
        });
      }
    };
    const results = await Promise.allSettled(claimedJobs.map(runClaimedJob));
    return {
      worked: results.filter(function (r) { return r.status === 'fulfilled'; }).length,
      failed_invocations: results.filter(function (r) { return r.status === 'rejected'; }).length,
      job_ids: claimedJobs.map(function (j) { return j.id; }),
      running_before: busy.length,
      max_parallel: maxParallel,
      stale_recovered: staleRecovered
    };
  } finally {
    // Only this invocation may release its own global lease.
    await sb('/rest/v1/question_job_worker_lock?id=eq.1&owner_token=eq.' + enc(workerToken), {
      method: 'PATCH',
      body: { owner_token: null, locked_until: null, updated_at: new Date().toISOString() }
    }).catch(function (e) { console.error('Could not release question worker lease:', e && e.message); });
  }
}


async function processMaterialIndexJobs() {
  // PRIME CBT now uses its current Supabase project and Cloudflare R2 for material files.
  // Purge stale indexing jobs that still point at the retired Supabase storage host so
  // legacy records can never be retried or starve current-project uploads.
  const legacyMaterials = (await sb('/rest/v1/materials?select=id&file_url=ilike.*xuofkjjhupgmrphzgyun.supabase.co*&limit=5000')).data || [];
  const legacyMaterialIds = legacyMaterials.map(function (row) { return String(row.id || '').trim(); }).filter(Boolean);
  for (let i = 0; i < legacyMaterialIds.length; i += 100) {
    const batch = legacyMaterialIds.slice(i, i + 100);
    if (batch.length) await sb('/rest/v1/material_index_jobs?material_id=in.(' + batch.map(enc).join(',') + ')', { method:'DELETE' });
  }
  const now = new Date().toISOString();
  const rows = (await sb('/rest/v1/material_index_jobs?select=id,material_id,attempts&status=in.(pending,running)&or=(retry_at.is.null,retry_at.lt.' + enc(now) + ')&or=(locked_until.is.null,locked_until.lt.' + enc(now) + ')&order=created_at.asc&limit=2')).data || [];
  let completed = 0, failed = 0;
  for (const job of rows) {
    const claimed = (await sb('/rest/v1/material_index_jobs?id=eq.' + enc(job.id) + '&status=in.(pending,running)&or=(locked_until.is.null,locked_until.lt.' + enc(now) + ')', {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: { status:'running', locked_until:new Date(Date.now()+150000).toISOString(), updated_at:now }
    })).data || [];
    if (!claimed.length) continue;
    try {
      const material = ((await sb('/rest/v1/materials?id=eq.' + enc(job.material_id) + '&select=*')).data || [])[0];
      if (!material) {
        await sb('/rest/v1/material_index_jobs?id=eq.' + enc(job.id), { method:'PATCH', body:{status:'failed',error:'Material no longer exists.',locked_until:null,updated_at:new Date().toISOString()} });
        failed++; continue;
      }
      const text = await loadMaterialText(material);
      const fingerprint = simHash64(text);
      const oldRows=(await sb('/rest/v1/materials?select=id,title,course,content_fingerprint&id=neq.'+enc(material.id)+'&content_fingerprint=not.is.null&limit=3000')).data||[];
      const similar=oldRows.map(function(row){const distance=simHashDistance(fingerprint,row.content_fingerprint);return{id:row.id,title:row.title,course:row.course,distance:distance,similarity:Math.round((64-distance)/64*100)};}).filter(function(row){return row.distance<=7;}).sort(function(x,y){return x.distance-y.distance;}).slice(0,5);
      await sb('/rest/v1/materials?id=eq.' + enc(material.id), { method:'PATCH', body:{content_fingerprint:fingerprint,duplicate_flag:similar.length>0,duplicate_candidates:similar} });
      await sb('/rest/v1/material_index_jobs?id=eq.' + enc(job.id), { method:'PATCH', body:{status:'done',error:null,locked_until:null,updated_at:new Date().toISOString()} });
      completed++;
    } catch (error) {
      const message = String(error && error.message || error);
      const permanentStorageFailure = /Could not download the file \(402\)|PDF not found in Cloudflare R2|The Cloudflare PDF link is invalid or expired|The Cloudflare material path is invalid/i.test(message);
      const attempts = (Number(job.attempts)||0)+1;
      // Legacy Supabase Storage 402 responses and invalid/missing R2 objects cannot
      // recover by retrying. Fail these terminally so they cannot monopolize the
      // small indexing queue and starve healthy uploads. Admins can re-upload the
      // source to create a fresh, valid material record.
      await sb('/rest/v1/material_index_jobs?id=eq.' + enc(job.id), { method:'PATCH', body:{
        status:permanentStorageFailure?'failed':'pending',attempts:attempts,error:message.slice(0,300),
        retry_at:permanentStorageFailure?null:new Date(Date.now()+Math.min(360,Math.max(2,Math.pow(2,Math.min(attempts,8))))*60000).toISOString(),
        locked_until:null,updated_at:new Date().toISOString()
      }});
      failed++;
    }
  }
  return {completed:completed,failed:failed};
}


async function processPastQuestionImportJobs(limit) {
  const now = new Date().toISOString();
  const maxJobs = Math.min(Math.max(parseInt(limit,10)||1,1),2);
  const activeImports = (await sb('/rest/v1/past_question_import_jobs?select=id&status=eq.running&locked_until=gt.'+enc(now)+'&limit=1')).data || [];
  if (activeImports.length) return {processed:0,skipped:'another_past_question_import_is_active',results:[]};
  const jobs = (await sb('/rest/v1/past_question_import_jobs?select=*&status=in.(pending,running)&or=(locked_until.is.null,locked_until.lt.'+enc(now)+')&or=(retry_at.is.null,retry_at.lte.'+enc(now)+')&order=created_at.asc&limit='+maxJobs)).data || [];
  const results = [];
  for (const candidate of jobs) {
    const claimTime = new Date().toISOString();
    const attempt = (Number(candidate.attempts)||0)+1;
    const claimed = (await sb('/rest/v1/past_question_import_jobs?id=eq.'+enc(candidate.id)+'&status=in.(pending,running)&or=(locked_until.is.null,locked_until.lt.'+enc(claimTime)+')',{
      method:'PATCH',headers:{Prefer:'return=representation'},
      body:{status:'running',attempts:attempt,locked_until:new Date(Date.now()+240000).toISOString(),retry_at:null,error:null,updated_at:claimTime}
    })).data || [];
    if (!claimed.length) continue;
    const job = claimed[0];
    const materialId = String(job.material_id||'');
    try {
      const material = ((await sb('/rest/v1/materials?id=eq.'+enc(materialId)+'&select=id,title,file_url,file_hash,course,category,material_type')).data||[])[0];
      if (!material || !isPdfUrl(String(material.file_url||''))) throw new Error('The original past-question PDF is missing.');
      const signature = String(material.file_hash||material.file_url||'');
      if (signature !== String(job.source_signature||'')) throw new Error('The source PDF changed after this import was queued. Re-upload or retry the latest file.');
      const course = ((await sb('/rest/v1/courses?id=eq.'+enc(job.course_id)+'&select=id,title,code&limit=1')).data||[])[0];
      if (!course) throw new Error('The selected course no longer exists.');
      const sourceText = String(await withStageTimeout(loadMaterialText(material),120000,'past-question PDF extraction')||'').slice(0,MAX_TEXT);
      if (sourceText.replace(/\\s/g,'').length < 100) throw new Error('Not enough readable question text was extracted. A clearer PDF or scan is required.');
      const chunks = splitText(sourceText,Math.max(1,Math.ceil(sourceText.length/6500)));
      const totalChunks = chunks.length;
      let nextChunk = Math.min(totalChunks,Math.max(0,Number(job.next_chunk)||0));
      let extractedCount = Math.max(0,Number(job.extracted_count)||0);
      let insertedCount = Math.max(0,Number(job.inserted_count)||0);
      let duplicateCount = Math.max(0,Number(job.duplicate_count)||0);
      const known = new Set();
      for(let offset=0;offset<50000;offset+=1000){
        const existing=(await sb('/rest/v1/questions?select=question&course_id=eq.'+enc(course.id)+'&order=id.asc&limit=1000&offset='+offset)).data||[];
        existing.forEach(function(row){const key=normQ(row.question||'');if(key)known.add(key);});
        if(existing.length<1000)break;
        if(offset>=49000)throw new Error('This course question bank is too large to scan safely for duplicates.');
      }
      const deadline = Date.now()+90000;
      let processedThisPass = 0;
      while(nextChunk<totalChunks && processedThisPass<1 && Date.now()<deadline-20000){
        const sourceChunk = String(chunks[nextChunk]||'').trim();
        const prompt =
          'You are PRIME CBT’s past-examination question extractor. Extract existing examination questions from the source exactly; do NOT invent new questions, paraphrase stems, or create practice questions.\\n'+
          'Course: '+String(course.code||course.title)+' — '+String(course.title||'')+'\\n'+
          'Read only the text inside <past_question_source>. Extract every complete multiple-choice question in this section, preserving the original question wording and answer options in their original order. Keep two to eight options as printed; do not fabricate missing options.\\n'+
          'For the correct_index, use an answer key printed in the source when available. If no key is supplied, solve the question independently and return it only when the answer is unambiguous and can be established with high confidence. Omit questions whose correct answer cannot be verified; never guess.\\n'+
          'Each explanation must explain the correct answer clearly. source_quote must be copied verbatim from this section (15–200 characters) and include the question stem or a distinctive exact part of it. Every question and each option must be supported by the source. Preserve mathematical equations, fractions, subscripts, superscripts, Greek symbols, units and chemical formulas; format mathematical expressions as valid LaTeX. Do not invent a diagram or omit a required visual: leave diagram-dependent questions out for administrator review.\\n'+
          'Return a JSON array only. Each item must include question, options, correct_index (zero-based), explanation, difficulty (easy/medium/hard), source_quote and topic. If no complete verifiable MCQs occur in this section, return [].\\n'+
          '<past_question_source>\\n'+sourceChunk+'\\n</past_question_source>';
        const raw = await runCtx.run({deadline:Date.now()+65000,fastQuestionBatch:true},function(){
          return askQuestionBankWriter(prompt,null,{fastQuestionBatch:true,requested:18});
        });
        const parsed = parseJsonArray(raw);
        if (!Array.isArray(parsed)) throw new Error('The AI extractor returned an invalid question list. The import will retry without changing saved questions.');
        const sourceKey = normQ(sourceChunk);
        const accepted = [];
        let validInChunk = 0, duplicatesInChunk = 0;
        for (const item of parsed) {
          const question = String(item&&item.question||'').trim();
          const options = Array.isArray(item&&item.options)?item.options.map(function(x){return String(x==null?'':x).trim();}):[];
          const correct = Number(item&&item.correct_index);
          const explanation = String(item&&item.explanation||'').trim();
          const quote = String(item&&item.source_quote||'').trim();
          const quoteKey = normQ(quote), questionKey = normQ(question);
          const words = question.toLowerCase().match(/[a-z0-9]+/g)||[];
          const quoteWords = new Set(quote.toLowerCase().match(/[a-z0-9]+/g)||[]);
          const stemCoverage = words.length?words.filter(function(word){return quoteWords.has(word);}).length/words.length:0;
          const optionCoverage = options.every(function(option){
            const tokens=option.toLowerCase().match(/[a-z0-9]+/g)||[];
            if(!tokens.length)return false;
            const sourceWords=new Set(sourceChunk.toLowerCase().match(/[a-z0-9]+/g)||[]);
            return tokens.filter(function(token){return sourceWords.has(token);}).length/tokens.length>=0.7;
          });
          if(question.length<12||options.length<2||options.length>8||options.some(function(x){return !x;})||
             new Set(options.map(normQ)).size!==options.length||!Number.isInteger(correct)||correct<0||correct>=options.length||
             explanation.length<20||quote.length<15||quote.length>200||!quoteKey||!sourceKey.includes(quoteKey)||stemCoverage<0.55||!optionCoverage) continue;
          validInChunk++;
          if(known.has(questionKey)){duplicatesInChunk++;continue;}
          const clean = {course_id:String(course.id),question:question,options:options,correct_index:correct,
            explanation:explanation,ai_generated:false,is_active:true,source_material_id:materialId,source_quote:quote};
          accepted.push(clean);
          known.add(questionKey);
        }
        if(accepted.length){
          for(let offset=0;offset<accepted.length;offset+=50){
            const inserted=await insertQuestions(accepted.slice(offset,offset+50));
            insertedCount+=inserted.length;
          }
        }
        extractedCount+=validInChunk;
        duplicateCount+=duplicatesInChunk;
        nextChunk++;
        processedThisPass++;
        await sb('/rest/v1/past_question_import_jobs?id=eq.'+enc(job.id),{method:'PATCH',body:{
          next_chunk:nextChunk,total_chunks:totalChunks,extracted_count:extractedCount,
          inserted_count:insertedCount,duplicate_count:duplicateCount,updated_at:new Date().toISOString()
        }});
        if (!job.preserve_material_status) await setStatus(materialId,{qgen_status:'pending',qgen_count:insertedCount,qgen_target:extractedCount,qgen_error:null});
      }
      if(nextChunk>=totalChunks){
        if(extractedCount===0)throw new Error('No complete multiple-choice questions with verifiable answers were found. Check the PDF scan, answer key and selected course.');
        const finishedAt=new Date().toISOString();
        await sb('/rest/v1/past_question_import_jobs?id=eq.'+enc(job.id),{method:'PATCH',body:{status:'done',next_chunk:totalChunks,total_chunks:totalChunks,extracted_count:extractedCount,inserted_count:insertedCount,duplicate_count:duplicateCount,locked_until:null,retry_at:null,error:null,updated_at:finishedAt}});
        if (!job.preserve_material_status) await setStatus(materialId,{qgen_status:'done',qgen_count:insertedCount,qgen_target:extractedCount,qgen_error:null});
        results.push({material_id:materialId,status:'done',extracted:extractedCount,inserted:insertedCount,duplicates:duplicateCount});
      }else{
        const retryAt=new Date(Date.now()+30000).toISOString();
        await sb('/rest/v1/past_question_import_jobs?id=eq.'+enc(job.id),{method:'PATCH',body:{status:'pending',next_chunk:nextChunk,total_chunks:totalChunks,extracted_count:extractedCount,inserted_count:insertedCount,duplicate_count:duplicateCount,locked_until:null,retry_at:retryAt,error:null,updated_at:new Date().toISOString()}});
        if (!job.preserve_material_status) await setStatus(materialId,{qgen_status:'pending',qgen_count:insertedCount,qgen_target:extractedCount,qgen_error:null});
        results.push({material_id:materialId,status:'partial',next_chunk:nextChunk,total_chunks:totalChunks,inserted:insertedCount});
      }
    } catch(error) {
      const message=String(error&&error.message||error).slice(0,400);
      const terminal=/source PDF is missing|source PDF changed|course no longer exists|No complete multiple-choice questions|Not enough readable question text/i.test(message)||attempt>=8;
      const retryAt=terminal?null:new Date(Date.now()+Math.min(60,Math.pow(2,Math.min(attempt,6)))*60000).toISOString();
      await sb('/rest/v1/past_question_import_jobs?id=eq.'+enc(job.id),{method:'PATCH',body:{status:terminal?'failed':'pending',attempts:attempt,locked_until:null,retry_at:retryAt,error:message,updated_at:new Date().toISOString()}});
      if (!job.preserve_material_status) await setStatus(materialId,{qgen_status:terminal?'failed':'pending',qgen_error:message});
      results.push({material_id:materialId,status:terminal?'failed':'retrying',error:message});
    }
  }
  return {processed:results.length,results:results};
}

async function processMaterialUploadJobs(limit) {
  const now = new Date().toISOString();
  const maxJobs = Math.min(Math.max(parseInt(limit,10) || 1,1),3);
  const rows = (await sb('/rest/v1/material_processing_jobs?select=id,material_id,course_id,attempts&status=in.(pending,running)&or=(retry_at.is.null,retry_at.lt.' + enc(now) + ')&or=(locked_until.is.null,locked_until.lt.' + enc(now) + ')&order=created_at.asc&limit=' + maxJobs)).data || [];
  let completed = 0, failed = 0, retried = 0;
  for (const job of rows) {
    const materialId = String(job.material_id || '');
    const attempt = (Number(job.attempts) || 0) + 1;
    const claimed = (await sb('/rest/v1/material_processing_jobs?id=eq.' + enc(job.id) + '&status=in.(pending,running)&or=(locked_until.is.null,locked_until.lt.' + enc(now) + ')', {
      method:'PATCH', headers:{Prefer:'return=representation'},
      body:{status:'running',attempts:attempt,locked_until:new Date(Date.now()+180000).toISOString(),retry_at:null,error:null,updated_at:now}
    })).data || [];
    if (!claimed.length) continue;
    try {
      const material = ((await sb('/rest/v1/materials?id=eq.' + enc(materialId) + '&select=id,file_url,qgen_status,qgen_count,qgen_target,title,course,category')).data || [])[0];
      if (!material) throw new Error('Material no longer exists.');
      if (!isPdfUrl(material.file_url)) throw new Error('Unsupported material file. Upload a supported PDF or document again.');
      // Similarity indexing is independent from topic extraction and question writing.
      try {
        await sb('/rest/v1/material_index_jobs?on_conflict=material_id', {
          method:'POST', headers:{Prefer:'resolution=ignore-duplicates'}, body:{material_id:materialId}
        });
      } catch (indexError) {
        console.warn('Could not enqueue material similarity index:', indexError && indexError.message || String(indexError));
      }
      await setStatus(materialId,{qgen_status:'processing',qgen_error:null});
      await processUploadedMaterial(materialId,job.course_id || null);
      const latest = ((await sb('/rest/v1/materials?id=eq.' + enc(materialId) + '&select=qgen_status,qgen_error,qgen_count')).data || [])[0] || {};
      const questionJobs = (await sb('/rest/v1/question_jobs?select=id,status&job_kind=eq.pdf&material_ids=cs.' + enc(JSON.stringify([materialId])) + '&limit=10')).data || [];
      if (latest.qgen_status === 'failed') throw new Error(String(latest.qgen_error || 'Material extraction failed.'));
      const pastImportJobs = (await sb('/rest/v1/past_question_import_jobs?select=id,status&material_id=eq.'+enc(materialId)+'&limit=1')).data||[];
      if (latest.qgen_status === 'done' || latest.qgen_status === 'skipped' || questionJobs.length || pastImportJobs.length) {
        await sb('/rest/v1/material_processing_jobs?id=eq.' + enc(job.id), {
          method:'PATCH', body:{status:'done',locked_until:null,retry_at:null,error:null,updated_at:new Date().toISOString()}
        });
        completed++;
        continue;
      }
      throw new Error('Material processing stopped before topics and a question-generation job were saved.');
    } catch (error) {
      const message = String(error && error.message || error).slice(0,300);
      const permanent = /course not confidently identified|several course codes|selected course does not match|multiple course headings|no course matches|unsupported material file|material no longer exists|PDF not found in Cloudflare R2|Cloudflare material path is invalid|Cloudflare PDF link is invalid/i.test(message);
      const terminal = permanent || attempt >= 8;
      const retryAt = terminal ? null : new Date(Date.now() + Math.min(60,Math.pow(2,Math.min(attempt,6))) * 60000).toISOString();
      await setStatus(materialId,{qgen_status:terminal?'failed':'pending',qgen_error:message});
      await sb('/rest/v1/material_processing_jobs?id=eq.' + enc(job.id), {
        method:'PATCH',
        body:{status:terminal?'failed':'pending',attempts:attempt,retry_at:retryAt,locked_until:null,error:message,updated_at:new Date().toISOString()}
      });
      if (terminal) failed++; else retried++;
    }
  }
  return {completed:completed,failed:failed,retried:retried};
}


async function enqueueMissingR2MaterialIndexes() {
  const rows = (await sb('/rest/v1/materials?select=id,file_url,content_fingerprint&file_url=like.*api/material-pdf*&content_fingerprint=is.null&limit=100')).data || [];
  if (!rows.length) return 0;
  const jobs = (await sb('/rest/v1/material_index_jobs?select=id,material_id,status&limit=3000')).data || [];
  const byMaterial = new Map(jobs.map(function(job) { return [String(job.material_id),job]; }));
  const now = new Date().toISOString();
  let enqueued = 0;
  for (const material of rows) {
    if (!isR2MaterialUrl(material.file_url)) continue;
    const existing = byMaterial.get(String(material.id));
    if (existing && existing.status !== 'done') continue;
    if (existing) {
      await sb('/rest/v1/material_index_jobs?id=eq.' + enc(existing.id) + '&status=eq.done', {
        method:'PATCH', body:{status:'pending',attempts:0,retry_at:null,locked_until:null,error:null,updated_at:now}
      });
    } else {
      await sb('/rest/v1/material_index_jobs?on_conflict=material_id', {
        method:'POST', headers:{Prefer:'resolution=ignore-duplicates'}, body:{material_id:String(material.id)}
      });
    }
    enqueued++;
  }
  return enqueued;
}

async function enqueueStalledR2MaterialJobs() {
  const cutoff = new Date(Date.now() - 5 * 60000).toISOString();
  const materials = (await sb('/rest/v1/materials?select=id,file_url,qgen_status,updated_at&file_url=like.*api/material-pdf*&qgen_status=in.(pending,processing,running)&updated_at=lt.' + enc(cutoff) + '&order=updated_at.asc&limit=100')).data || [];
  if (!materials.length) return 0;
  const [questionRows, processingRows] = await Promise.all([
    sb('/rest/v1/question_jobs?select=material_ids&job_kind=eq.pdf&status=in.(pending,running)&limit=3000'),
    sb('/rest/v1/material_processing_jobs?select=material_id,status&limit=3000')
  ]);
  const activeQuestionMaterials = new Set();
  (questionRows.data || []).forEach(function(job) {
    (Array.isArray(job.material_ids) ? job.material_ids : []).forEach(function(id) { activeQuestionMaterials.add(String(id)); });
  });
  const processingByMaterial = new Map((processingRows.data || []).map(function(job) { return [String(job.material_id),job]; }));
  let queued = 0;
  for (const material of materials) {
    const id = String(material.id);
    if (!isR2MaterialUrl(material.file_url) || activeQuestionMaterials.has(id)) continue;
    const existing = processingByMaterial.get(id);
    if (existing && existing.status !== 'done') continue;
    try {
      await enqueueMaterialProcessingJob(id,!!existing);
      queued++;
    } catch (error) {
      console.warn('Could not recover stalled R2 material ' + id + ':', error && error.message || String(error));
    }
  }
  return queued;
}

/* ---------- PDF conversion validation ---------- */
function validateConversionUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 4096) {
    throw new HttpError(400, 'Choose a valid uploaded Office file.');
  }
  let target, base;
  try { target = new URL(raw); base = new URL(supabaseUrl()); }
  catch (e) { throw new HttpError(400, 'The file URL is invalid.'); }
  if (base.protocol !== 'https:' || target.protocol !== 'https:' ||
      target.origin !== base.origin || target.username || target.password ||
      target.search || target.hash) {
    throw new HttpError(400, 'Only public files from this PRIME-CBT project can be converted.');
  }
  const prefix = '/storage/v1/object/public/';
  if (!target.pathname.startsWith(prefix)) throw new HttpError(400, 'The file must be in the public materials bucket.');
  let parts;
  try { parts = target.pathname.slice(prefix.length).split('/').map(decodeURIComponent); }
  catch (e) { throw new HttpError(400, 'The file path is invalid.'); }
  const bucket = parts.shift() || '';
  if (bucket !== storageBucket() || !parts.length ||
      parts.some(function (part) { return !part || part === '.' || part === '..' || /[\\/\u0000-\u001f]/.test(part); })) {
    throw new HttpError(400, 'Only files from the configured materials bucket can be converted.');
  }
  const path = parts.join('/');
  if (!/\.(pptx?|docx?|xlsx?)$/i.test(path)) {
    throw new HttpError(400, 'Only PowerPoint, Word and Excel files can be converted.');
  }
  return raw;
}


function simHash64(text) {
  const tokens = String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(function (x) { return x.length > 2; });
  if (!tokens.length) return '0000000000000000';
  const sourceCount = Math.max(1, tokens.length - 2);
  const sampleStride = Math.max(1, Math.ceil(sourceCount / 4096));
  const weights = new Int32Array(64);
  // Two inexpensive 32-bit FNV-style hashes produce the 64-bit SimHash input.
  // Sampling bounds CPU work for very large PDFs; the fingerprint remains deterministic.
  for (let i = 0; i < sourceCount; i += sampleStride) {
    const token = tokens.length >= 3 ? tokens.slice(i, i + 3).join(' ') : tokens.slice(i).join(' ');
    let h1 = 2166136261, h2 = 0x9e3779b9;
    for (let j = 0; j < token.length; j++) {
      const code = token.charCodeAt(j);
      h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ code, 2246822519) >>> 0;
    }
    for (let bit = 0; bit < 32; bit++) {
      weights[bit] += (h1 & (1 << bit)) ? 1 : -1;
      weights[bit + 32] += (h2 & (1 << bit)) ? 1 : -1;
    }
  }
  let out = 0n;
  for (let bit = 0; bit < 64; bit++) if (weights[bit] >= 0) out |= (1n << BigInt(bit));
  return out.toString(16).padStart(16, '0');
}
function simHashDistance(a, b) {
  try { let v = BigInt('0x' + String(a)) ^ BigInt('0x' + String(b)), n = 0; while (v) { n++; v &= v - 1n; } return n; }
  catch (e) { return 64; }
}
function driveFolderId(raw) {
  const value = String(raw || '').trim(), m = value.match(/(?:\/folders\/|[?&]id=)([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{10,}$/.test(value)) return value;
  throw new HttpError(400, 'Paste a Google Drive folder link or folder ID.');
}
async function driveAccess(workerEnv) {
  // Read Drive credentials directly from the Cloudflare request environment. This avoids
  // relying on AsyncLocalStorage propagation for secret bindings in the Worker runtime.
  // Merge both sources instead of allowing an empty request-env object to mask
  // the AsyncLocalStorage environment supplied by the Cloudflare adapter.
  const env = Object.assign({}, configCtx.getStore() || {}, workerEnv || {});
  const read = function (name) {
    const value = env[name] !== undefined ? env[name] : process.env[name];
    return value === undefined || value === null ? '' : String(value).trim();
  };
  const apiKey = read('GOOGLE_DRIVE_API_KEY');
  const clientId = read('GOOGLE_DRIVE_CLIENT_ID'), clientSecret = read('GOOGLE_DRIVE_CLIENT_SECRET'), refreshToken = read('GOOGLE_DRIVE_REFRESH_TOKEN');
  let token = '';
  if (clientId && clientSecret && refreshToken) {
    let response, data = {};
    try {
      response = await fetch('https://oauth2.googleapis.com/token', {
        method:'POST',
        headers:{'content-type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken,grant_type:'refresh_token'}),
        signal:AbortSignal.timeout(12000)
      });
      data = await response.json().catch(function(){return {};});
    } catch (error) {
      throw new HttpError(502, 'Google OAuth token request could not reach Google. Check the Worker network/runtime and try again.');
    }
    if (response.ok && data.access_token) token = data.access_token;
    else {
      const code = String(data.error || 'unknown').replace(/[^a-z0-9_]/gi, '').slice(0,40);
      const detail = String(data.error_description || '').replace(/[\r\n<>]/g, ' ').slice(0,180);
      throw new HttpError(502, 'Google OAuth rejected the refresh token (' + code + '). ' + (detail || 'Check that the refresh token was issued to this exact OAuth client ID and secret.'));
    }
  }
  if (!apiKey && !token) {
    // Presence-only diagnostics: never return or log secret values.
    const detected = {
      api_key: !!apiKey,
      oauth_client_id: !!clientId,
      oauth_client_secret: !!clientSecret,
      oauth_refresh_token: !!refreshToken
    };
    throw new HttpError(503, 'Google Drive credentials were not detected by the active Worker. Binding presence: ' + JSON.stringify(detected) + '.');
  }
  return {apiKey:apiKey,token:token};
}
async function driveApi(path, access, timeout) {
  const url = new URL('https://www.googleapis.com/drive/v3/' + path);
  if (access.apiKey) url.searchParams.set('key', access.apiKey);
  return fetch(url.toString(), {headers:access.token?{authorization:'Bearer '+access.token}:{},signal:AbortSignal.timeout(timeout||15000)});
}
/* ---------- actions ---------- */
async function primeCommandAiReply(history, message) {
  const system = 'You are PRIME COMMAND, an assistant inside the PRIME CBT admin panel. Be concise and fast. Do not invent live platform figures or claim to perform actions. Common platform data, question generation and approvals are handled by the admin system. Explain how to use the available admin workflows when relevant.';
  const openAiKey = String(setting('OPENAI_API_KEY', ''));
  const openAiMessages = [{ role: 'system', content: system }]
    .concat(history.map(function (item) { return { role: item.role === 'model' ? 'assistant' : 'user', content: (item.parts || []).map(function (p) { return p.text || ''; }).join('') }; }))
    .concat([{ role: 'user', content: message }]);
  if (openAiKey) {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + openAiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: setting('OPENAI_ADMIN_MODEL', setting('OPENAI_ASSISTANT_MODEL', 'gpt-4o-mini')), messages: openAiMessages, max_tokens: 500, temperature: 0.2 }),
        signal: AbortSignal.timeout(12000)
      });
      if (response.ok) {
        const data = await response.json();
        const answer = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        if (typeof answer === 'string' && answer.trim()) return answer.trim();
      } else console.error('PRIME COMMAND OpenAI fallback:', response.status);
    } catch (error) { console.error('PRIME COMMAND OpenAI request failed:', error && error.message || String(error)); }
  }
  const cfToken = String(setting('CLOUDFLARE_API_TOKEN', ''));
  const cfAccount = String(setting('CLOUDFLARE_ACCOUNT_ID', ''));
  if (cfToken && cfAccount) {
    try {
      const model = setting('CLOUDFLARE_ASSISTANT_MODEL', '@cf/meta/llama-3.1-8b-instruct');
      const response = await fetch('https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(cfAccount) + '/ai/run/' + encodeURIComponent(model), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + cfToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: openAiMessages, max_tokens: 500 }),
        signal: AbortSignal.timeout(12000)
      });
      if (response.ok) {
        const data = await response.json();
        const answer = data && data.result && (data.result.response || data.result.output_text || data.result.output);
        if (typeof answer === 'string' && answer.trim()) return answer.trim();
      } else console.error('PRIME COMMAND Cloudflare AI fallback:', response.status);
    } catch (error) { console.error('PRIME COMMAND Cloudflare AI request failed:', error && error.message || String(error)); }
  }
  const body = { systemInstruction: { parts: [{ text: system }] }, contents: history.concat([{ role: 'user', parts: [{ text: message }] }]), generationConfig: { temperature: 0.2, maxOutputTokens: 500 } };
  const response = await geminiCall(geminiModels()[0], body, 12000);
  const parts = response.res.ok ? ((response.data.candidates || [])[0] || {}).content : null;
  return parts && parts.parts ? parts.parts.map(function (p) { return p.text || ''; }).join('').trim() : '';
}
async function collectStorageUsage() {
  const workerEnv = configCtx.getStore() || {};
  const db = workerEnv.DB;
  const bucket = workerEnv.PDF_BUCKET;
  if (!db || typeof db.prepare !== 'function') throw new HttpError(503, 'Cloudflare D1 is not available for storage usage.');
  if (!bucket || typeof bucket.list !== 'function') throw new HttpError(503, 'The R2 PDF_BUCKET binding is not available for storage usage.');

  let pageCount = 0, pageSize = 0;
  try {
    const page = await db.prepare('PRAGMA page_count').first();
    const size = await db.prepare('PRAGMA page_size').first();
    pageCount = Number(page && (page.page_count ?? Object.values(page)[0])) || 0;
    pageSize = Number(size && (size.page_size ?? Object.values(size)[0])) || 0;
  } catch (error) {
    throw new HttpError(502, 'Could not measure the D1 database: ' + String(error && error.message || error).slice(0, 180));
  }
  if (!pageCount || !pageSize) throw new HttpError(502, 'D1 did not return a valid page count and page size.');

  let storageBytes = 0, objectCount = 0, cursor;
  try {
    do {
      const page = await bucket.list({ limit: 1000, cursor });
      for (const object of page.objects || []) {
        storageBytes += Number(object.size) || 0;
        objectCount++;
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  } catch (error) {
    throw new HttpError(502, 'Could not measure the R2 PDF bucket: ' + String(error && error.message || error).slice(0, 180));
  }

  let quota = { plan_label: 'Cloudflare Free-tier reference (editable)', database_quota_bytes: 524288000, storage_quota_bytes: 10737418240 };
  try {
    const saved = await db.prepare("SELECT value FROM admin_settings WHERE key='storage_quota_config' LIMIT 1").first();
    if (saved && saved.value) {
      const parsed = typeof saved.value === 'string' ? JSON.parse(saved.value) : saved.value;
      if (parsed && typeof parsed === 'object') quota = Object.assign({}, quota, parsed);
    }
  } catch (error) {
    throw new HttpError(502, 'Could not read D1 storage quota settings: ' + String(error && error.message || error).slice(0, 180));
  }

  const measuredAt = new Date().toISOString();
  return {
    current: {
      database_bytes: pageCount * pageSize,
      database_page_count: pageCount,
      database_page_size: pageSize,
      storage_bytes: storageBytes,
      storage_object_count: objectCount,
      buckets: [{ bucket_id: 'prime-cbt-pdfs', bytes: storageBytes, object_count: objectCount }],
      largest_tables: [],
      measured_at: measuredAt,
      database_source: 'Cloudflare D1',
      file_source: 'Cloudflare R2'
    },
    history: [],
    quota: quota,
    sampled_at: measuredAt
  };
}

async function findLearningTopicDuplicateGroups() {
  const topics=[];
  for(let offset=0;offset<50000;offset+=1000) {
    const page=(await sb('/rest/v1/learning_topics?select=id,department_course_id,title,sort_order,status,published_at&order=department_course_id.asc&limit=1000&offset='+offset)).data||[];
    topics.push(...page);
    if(page.length<1000) break;
    if(offset===49000) throw new HttpError(413,'The topic catalogue exceeds the 50,000-row duplicate scan safety limit.');
  }
  const courses=[];
  for(let offset=0;offset<20000;offset+=1000) {
    const page=(await sb('/rest/v1/department_courses?select=id,course_code,course_title,department,level&order=course_code.asc&limit=1000&offset='+offset)).data||[];
    courses.push(...page);
    if(page.length<1000) break;
  }
  const courseById=new Map(courses.map(x=>[x.id,x]));
  const norm=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const groups=new Map();
  for(const topic of topics) {
    const titleKey=norm(topic.title);
    if(!titleKey||!topic.department_course_id) continue;
    const key=topic.department_course_id+'|'+titleKey;
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(topic);
  }
  const duplicates=[];
  for(const group of groups.values()) {
    if(group.length<2) continue;
    const ranked=[];
    for(const topic of group) {
      let lessonCount=0;
      for(let offset=0;offset<5000;offset+=1000) {
        const page=(await sb('/rest/v1/learning_lessons?select=id&topic_id=eq.'+enc(topic.id)+'&limit=1000&offset='+offset)).data||[];
        lessonCount+=page.length;
        if(page.length<1000) break;
      }
      ranked.push({topic,lesson_count:lessonCount});
    }
    ranked.sort((a,b)=>b.lesson_count-a.lesson_count||
      (a.topic.status==='published'?0:1)-(b.topic.status==='published'?0:1)||
      Number(a.topic.sort_order||0)-Number(b.topic.sort_order||0));
    const course=courseById.get(group[0].department_course_id)||{};
    duplicates.push({
      course_code:course.course_code||'Unknown course',
      course_title:course.course_title||'',
      department:course.department||'',
      level:course.level||'',
      title:ranked[0].topic.title,
      keeper_id:ranked[0].topic.id,
      duplicate_count:ranked.length-1,
      topics:ranked.map(x=>({id:x.topic.id,title:x.topic.title,lessons:x.lesson_count,status:x.topic.status,keep:x.topic.id===ranked[0].topic.id}))
    });
  }
  return duplicates;
}

// Resolve exactly the same topic source as practice.html. Do not merge sources:
 // Practice uses syllabus first, then published native lessons, then legacy question tags.
const practiceCourseTopicsInFlight = new Map();
const PRACTICE_TOPICS_INFLIGHT_TTL_MS = 20000;
async function getPracticeCourseTopics(course) {
  const courseId = String(course.id);
  const pending = practiceCourseTopicsInFlight.get(courseId);
  // Await the shared promise explicitly so each sibling resumes in its inherited context.
  if (pending && Date.now() - pending.startedAt < PRACTICE_TOPICS_INFLIGHT_TTL_MS) return await pending.promise;
  if (pending) practiceCourseTopicsInFlight.delete(courseId);
  const promise = getPracticeCourseTopicsUncached(course);
  const entry = { promise: promise, startedAt: Date.now() };
  practiceCourseTopicsInFlight.set(courseId, entry);
  try { return await promise; }
  finally { if (practiceCourseTopicsInFlight.get(courseId) === entry) practiceCourseTopicsInFlight.delete(courseId); }
}
async function getPracticeCourseTopicsUncached(course) {
  const courseId = String(course.id);
  let nativeTopics = [], nativeSource = 'none';
  // Keep topic discovery fast and consistent with the student Practice page.
  // Never synchronously download/extract course PDFs while the generator is
  // waiting for its topic list: a slow or large PDF must not block saved topics.
  try {
    const rows = (await sb('/rest/v1/course_syllabus_topics?course_id=eq.' + enc(courseId) + '&status=eq.published&select=id,title,description,sort_order&order=sort_order.asc&limit=1500')).data || [];
    if (rows.length) {
      nativeSource = 'syllabus';
      nativeTopics = rows.map(function (t) {
        return { id: String(t.id), title: String(t.title || ''), description: String(t.description || ''), sort_order: Number(t.sort_order || 0), source: 'syllabus' };
      });
    }
  } catch (e) { console.warn('Question generator could not load syllabus topics:', e && e.message || String(e)); }

  const nativeSeen = new Set(nativeTopics.map(function (t) { return normQ(t.title); }).filter(Boolean));
  try {
    const departmentRows = (await sb('/rest/v1/department_courses?course_id=eq.' + enc(courseId) + '&select=id,course_id,course_code,course_title&limit=1000')).data || [];
    if (departmentRows.length) {
      const ids = departmentRows.map(function (x) { return String(x.id); }).filter(Boolean);
      const rows = (await sb('/rest/v1/learning_topics?department_course_id=in.(' + ids.map(enc).join(',') + ')&status=eq.published&select=id,department_course_id,title,description,sort_order&order=sort_order.asc&limit=2000')).data || [];
      rows.forEach(function (t) {
        const key = normQ(t.title);
        if (!key || nativeSeen.has(key)) return;
        nativeSeen.add(key);
        nativeTopics.push({ id: String(t.id), title: String(t.title || ''), description: String(t.description || ''), sort_order: Number(t.sort_order || 0), department_course_id: String(t.department_course_id || ''), source: 'lessons' });
      });
      if (nativeTopics.some(function (t) { return t.source === 'lessons'; })) nativeSource = nativeSource === 'none' ? 'lessons' : nativeSource + '+lessons';
    }
  } catch (e) { console.warn('Question generator could not load published lesson topics:', e && e.message || String(e)); }

  // Match Practice: read already-indexed PDF topics only. PDF extraction and
  // indexing are handled by the material-processing pipeline, not this request.
  // Return indexed topics immediately; document parsing runs in the material pipeline.
  if (course.code) {
    try {
      const rows = (await sb('/rest/v1/rpc/get_course_topics', { method: 'POST', body: { p_code: String(course.code).trim() } })).data || [];
      rows.forEach(function (t) {
        const topic = { id: String(t.topic_key || t.id || t.topic || ''), title: String(t.topic || t.title || ''), description: String(t.description || ''), sort_order: Number(t.sort_order || 0), question_count: Number(t.question_count || 0), focused_count: Number(t.focused_count || 0), source: 'pdf' };
        const key = normQ(topic.title);
        if (!topic.id || !key) return;
        const existing = nativeTopics.find(function (item) { return normQ(item.title) === key; });
        if (existing) {
          existing.question_count = Math.max(Number(existing.question_count) || 0, topic.question_count);
          existing.focused_count = Math.max(Number(existing.focused_count) || 0, topic.focused_count);
          existing.pdf_topic_key = topic.id;
          return;
        }
        nativeSeen.add(key);
        nativeTopics.push(topic);
      });
      if (nativeTopics.some(function (t) { return t.source === 'pdf'; })) nativeSource = nativeSource === 'none' ? 'pdf' : nativeSource + '+pdf';
    } catch (e) { console.warn('Question generator could not load indexed PDF topics:', e && e.message || String(e)); }
  }
  return { source: nativeSource, topics: nativeTopics };
}

  // Count unique accounts with a recorded app activity, not just profiles that happen to have last_seen populated.
  async function collectDistinctUserIds(table, column, filter) {
    const ids = new Set();
    let offset = 0;
    while (offset < 50000) {
      const page = await sb('/rest/v1/' + table + '?select=' + column + (filter || '') +
        '&' + column + '=not.is.null&order=' + column + '.asc&limit=1000&offset=' + offset);
      const rows = page.data || [];
      rows.forEach(function (row) { if (row[column]) ids.add(String(row[column])); });
      if (rows.length < 1000) break;
      offset += rows.length;
    }
    return ids;
  }

  // All-time quiz analytics are calculated server-side from every completed test result.
  // Results are paged in stable order so the dashboard never mistakes the latest 500 rows for lifetime data.
  let quizDashboardAnalyticsCache = { at: 0, value: null };

async function quizDashboardAnalytics() {
    if (quizDashboardAnalyticsCache.value && Date.now() - quizDashboardAnalyticsCache.at < 60000) return quizDashboardAnalyticsCache.value;
    const attempts = [];
    let offset = 0;
    while (offset < 100000) {
      const page = await sb('/rest/v1/test_results?select=id,user_id,course_code,course_title,score,total_questions,created_at&order=created_at.asc,id.asc&limit=1000&offset=' + offset);
      const rows = page.data || [];
      attempts.push.apply(attempts, rows);
      if (rows.length < 1000) break;
      offset += rows.length;
    }
    const scored = [];
    attempts.forEach(function (row) {
      if (row.score == null || row.total_questions == null) return;
      const score = Number(row.score), total = Number(row.total_questions);
      if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0 || score < 0) return;
      scored.push({
        percentage: Math.max(0, Math.min(100, score / total * 100)),
        course: String(row.course_code || row.course_title || 'Unspecified course'),
        user_id: row.user_id || null,
        created_at: row.created_at || null
      });
    });
    let highest = null, lowest = null, sum = 0;
    scored.forEach(function (row) {
      sum += row.percentage;
      if (!highest || row.percentage > highest.percentage) highest = row;
      if (!lowest || row.percentage < lowest.percentage) lowest = row;
    });
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(now);
    const part = function (name) { return parts.filter(function (x) { return x.type === name; })[0].value; };
    const lagosMidnight = new Date(part('year') + '-' + part('month') + '-' + part('day') + 'T00:00:00+01:00');
    const quizzesToday = attempts.filter(function (row) {
      const created = Date.parse(row.created_at || '');
      return Number.isFinite(created) && created >= lagosMidnight.getTime();
    }).length;
    const activitySources = [
      ['test_results', 'user_id'], ['exam_attempts', 'user_id'], ['practice_results', 'user_id'],
      ['material_reading_progress', 'user_id'], ['ai_messages', 'user_id'], ['learning_progress', 'user_id'],
      ['study_tasks', 'user_id'], ['discussion_posts', 'author_id'], ['discussion_replies', 'author_id'],
      ['external_exam_attempts', 'user_id'], ['external_exam_chat_messages', 'user_id'],
      ['quiz_challenge_attempts', 'user_id'], ['quiz_challenge_participants', 'user_id'],
      ['profiles', 'id', '&last_seen=not.is.null']
    ];
    // Keep the lifetime reach metric available even if an optional activity table is absent
    // in a particular deployment. Each source is independent; a single missing table must
    // not blank all dashboard analytics.
    const activeSets = await Promise.all(activitySources.map(function (source) {
      return collectDistinctUserIds(source[0], source[1], source[2] || '').catch(function (e) {
        console.warn('Dashboard activity source unavailable (' + source[0] + '):', e && e.message || String(e));
        return new Set();
      });
    }));
    const activeUsers = new Set();
    activeSets.forEach(function (ids) { ids.forEach(function (id) { activeUsers.add(id); }); });
    const result = {
      quiz_attempts: attempts.length,
      active_users: activeUsers.size,
      quizzes_today: quizzesToday,
      highest: highest,
      lowest: lowest,
      average_percentage: scored.length ? sum / scored.length : null,
      scored_attempts: scored.length
    };
    quizDashboardAnalyticsCache = { at: Date.now(), value: result };
    return result;
  }

const actions = {
  async pdf_question_bank_preview(req,res,b) {
    await requireAuth(req);
    if (!isId(String(b.course_id||''))) throw new HttpError(400,'Choose a course.');
    const course=((await sb('/rest/v1/courses?id=eq.'+enc(b.course_id)+'&select=id,title,code&limit=1')).data||[])[0];
    if(!course) throw new HttpError(404,'Course not found.');
    if(!course.code) return {course:course,pdfs:[]};
    const materials=(await sb('/rest/v1/materials?select=id,title,course,file_url,file_hash,category,material_type&order=title.asc&limit=5000')).data||[];
    const codeKey=normText(course.code),titleKey=normText(course.title);
    const pdfs=materials.filter(m=>{const key=normText(m.course);return !isPastQuestionMaterial(m)&&(key===codeKey||key===titleKey)&&/\.pdf([?#]|$)/i.test(String(m.file_url||''));});
    const ids=pdfs.map(m=>String(m.id));
    const banks=ids.length?((await sb('/rest/v1/pdf_question_banks?material_id=in.('+ids.map(enc).join(',')+')&select=id,material_id,status,generated_count,source_signature&limit=2000')).data||[]):[];
    return {course:course,pdfs:pdfs.map(m=>{const sig=String(m.file_hash||m.file_url||'');const bank=banks.find(x=>String(x.material_id)===String(m.id)&&String(x.source_signature)===sig);return{id:m.id,title:m.title||'Untitled PDF',ready:!!(bank&&bank.status==='ready'&&Number(bank.generated_count)===100)};})};
  },
  async pdf_question_bank_start_course(req,res,b) {
    await requireAuth(req);
    if (!isId(String(b.course_id||''))) throw new HttpError(400,'Choose a course.');
    const course=((await sb('/rest/v1/courses?id=eq.'+enc(b.course_id)+'&select=id,title,code&limit=1')).data||[])[0];
    if(!course) throw new HttpError(404,'Course not found.');
    if(!course.code) throw new HttpError(409,'This course has no course code to match its uploaded PDFs.');
    const materials=(await sb('/rest/v1/materials?select=id,title,course,file_url,file_hash,category,material_type&order=title.asc&limit=5000')).data||[];
    const codeKey=normText(course.code),titleKey=normText(course.title);
    const coursePdfs=materials.filter(m=>{const key=normText(m.course);return (key===codeKey||key===titleKey)&&/\.pdf([?#]|$)/i.test(String(m.file_url||''));});
    const pastPdfs=coursePdfs.filter(isPastQuestionMaterial);
    let past_import_queued=0;
    for(const pastPdf of pastPdfs){
      const importJob=await enqueuePastQuestionImportJob(pastPdf,course);
      await sb('/rest/v1/materials?id=eq.'+enc(pastPdf.id),{method:'PATCH',body:{category:'Past questions'}});
      await setStatus(pastPdf.id,{qgen_status:importJob.already_done?'done':'pending',qgen_count:importJob.inserted_count||0,qgen_target:importJob.extracted_count||0,qgen_error:null});
      if(!importJob.already_done)past_import_queued++;
    }
    if(past_import_queued)background(processPastQuestionImportJobs(1));
    const pdfs=coursePdfs.filter(m=>!isPastQuestionMaterial(m));
    if(!pdfs.length) return {queued:0,ready:0,found:coursePdfs.length,past_import_queued:past_import_queued};
    let queued=0,ready=0;
    for(const m of pdfs){
      const signature=String(m.file_hash||m.file_url||'');
      let bank=((await sb('/rest/v1/pdf_question_banks?material_id=eq.'+enc(m.id)+'&source_signature=eq.'+enc(signature)+'&select=id,status,generated_count&limit=1')).data||[])[0];
      if(bank&&bank.status==='ready'&&Number(bank.generated_count)===100){ready++;continue;}
      if(!bank){
        bank=((await sb('/rest/v1/pdf_question_banks',{method:'POST',headers:{Prefer:'return=representation'},body:{material_id:m.id,source_signature:signature,status:'pending',target_count:100,generated_count:0,batch_number:0}})).data||[])[0];
      }else{
        await sb('/rest/v1/pdf_question_banks?id=eq.'+enc(bank.id),{method:'PATCH',body:{status:'pending',last_error:null,updated_at:new Date().toISOString()}});
      }
      if(!bank) throw new HttpError(500,'Could not create the PDF question bank for '+(m.title||m.id)+'.');
      await sb('/rest/v1/pdf_question_bank_jobs?on_conflict=bank_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:{bank_id:bank.id,status:'pending',attempts:0,locked_until:null,retry_at:null,error:null,manual_requested:true,updated_at:new Date().toISOString()}});
      queued++;
    }
    return {found:coursePdfs.length,queued:queued,ready:ready,past_import_queued:past_import_queued,questions_target:queued*100};
  },


  async content_duplicates_scan(req) {
    await requireAuth(req);
    const norm=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    async function all(table,fields,max){const out=[];for(let offset=0;offset<max;offset+=1000){const rows=(await sb('/rest/v1/'+table+'?select='+fields+'&order=id.asc&limit=1000&offset='+offset)).data||[];out.push(...rows);if(rows.length<1000)return out;}throw new HttpError(413,'Catalogue too large to scan safely: '+table);}
    function grouped(rows,key){const m=new Map();rows.forEach(r=>{const k=key(r);if(!k)return;if(!m.has(k))m.set(k,[]);m.get(k).push(r);});return Array.from(m.entries()).filter(x=>x[1].length>1).map(x=>({key:x[0],count:x[1].length,items:x[1]}));}
    const [materials,topics,questions,practice]=await Promise.all([all('materials','id,title,course,category,material_type,duplicate_flag,duplicate_candidates',20000),all('material_topics','id,topic,course,course_key,material_id',30000),all('questions','id,course_id,question,difficulty,source_material_id',30000),findLearningTopicDuplicateGroups()]);
    const past=materials.filter(x=>/past[\s_-]*questions?/i.test(String(x.category||x.material_type||''))),regular=materials.filter(x=>!past.includes(x));
    const mg=grouped(regular,x=>norm(x.course)+'|'+norm(x.title)),pg=grouped(past,x=>norm(x.course)+'|'+norm(x.title)),flagged=materials.filter(x=>x.duplicate_flag===true).map(x=>({key:x.title||'Flagged material',count:1,items:[x],candidates:x.duplicate_candidates||[]}));
    const tg=grouped(topics,x=>norm(x.course_key||x.course)+'|'+norm(x.topic)),qg=grouped(questions,x=>String(x.course_id||'')+'|'+norm(x.question));
    return {ok:true,materials:mg,past_questions:pg,flagged_materials:flagged,material_topics:tg,learning_topics:practice,questions:qg,totals:{materials:mg.reduce((n,x)=>n+x.count-1,0)+flagged.length,past_questions:pg.reduce((n,x)=>n+x.count-1,0),material_topics:tg.reduce((n,x)=>n+x.count-1,0),learning_topics:(practice||[]).reduce((n,x)=>n+Number(x.duplicate_count||0),0),questions:qg.reduce((n,x)=>n+x.count-1,0)}};
  },
  async content_quality_queue(req) {
    await requireAuth(req);const questions=[];for(let o=0;o<30000;o+=1000){const rows=(await sb('/rest/v1/questions?select=id,course_id,question,options,correct_index,explanation,difficulty,source_material_id,source_quote&order=id.asc&limit=1000&offset='+o)).data||[];questions.push(...rows);if(rows.length<1000)break;if(o===29000)throw new HttpError(413,'Question bank too large.');}
    const old=[];for(let o=0;o<30000;o+=1000){const rows=(await sb('/rest/v1/question_quality_reviews?select=question_id&limit=1000&offset='+o)).data||[];old.push(...rows);if(rows.length<1000)break;if(o===29000)throw new HttpError(413,'Review history too large.');}
    const seen=new Set(old.map(x=>String(x.question_id))),eligible=questions.filter(x=>x.source_material_id&&!seen.has(String(x.id)));
    const rows=eligible.map(x=>({question_id:x.id,course_id:x.course_id,source_material_id:x.source_material_id,status:'pending',attempts:0,original_question:{question:x.question,options:x.options,correct_index:x.correct_index,explanation:x.explanation,difficulty:x.difficulty,source_quote:x.source_quote},updated_at:new Date().toISOString()}));
    for(let i=0;i<rows.length;i+=100)await sb('/rest/v1/question_quality_reviews?on_conflict=question_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:rows.slice(i,i+100)});
    return {ok:true,queued:rows.length,without_source:questions.filter(x=>!x.source_material_id).length,total:questions.length};
  },
  async quality_review_list(req) {await requireAuth(req);return {reviews:(await sb('/rest/v1/question_quality_reviews?status=eq.draft_ready&select=id,question_id,course_id,source_material_id,original_question,proposed_question,review_notes,updated_at&order=updated_at.asc&limit=100')).data||[]};},
  async quality_review_decide(req,res,b) {
    const actor=await requireAuth(req),id=String(b.review_id||''),decision=String(b.decision||'');if(!isId(id)||!['approve','reject'].includes(decision))throw new HttpError(400,'Invalid review decision.');
    const row=((await sb('/rest/v1/question_quality_reviews?id=eq.'+enc(id)+'&status=eq.draft_ready&select=*')).data||[])[0];if(!row)throw new HttpError(404,'Review draft not found.');
    if(decision==='approve'){const p=row.proposed_question||{},opts=Array.isArray(p.options)?p.options:[];if(!p.question||opts.length!==4||!Number.isInteger(p.correct_index)||p.correct_index<0||p.correct_index>3||!p.explanation||!['medium','hard'].includes(p.difficulty))throw new HttpError(422,'Draft failed validation.');
      if(!row.source_material_id)throw new HttpError(422,'Draft has no source material.');const source=((await sb('/rest/v1/materials?id=eq.'+enc(row.source_material_id)+'&select=id&limit=1')).data||[])[0];if(!source)throw new HttpError(422,'Source material no longer exists.');
      const answered=(await sb('/rest/v1/practice_answer_feedback_attempts?select=id&question_id=eq.'+enc(row.question_id)+'&limit=1')).data||[];if(answered.length)throw new HttpError(409,'Student answer history exists; live question unchanged.');
      await sb('/rest/v1/questions?id=eq.'+enc(row.question_id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:{question:p.question,options:opts,correct_index:p.correct_index,explanation:p.explanation,difficulty:p.difficulty,source_quote:p.source_quote||null}});
    }
    await sb('/rest/v1/question_quality_reviews?id=eq.'+enc(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:{status:decision==='approve'?'approved':'rejected',reviewed_at:new Date().toISOString(),reviewer_id:actor&&actor.user_id||null,updated_at:new Date().toISOString()}});
    return {ok:true,status:decision==='approve'?'approved':'rejected'};
  },


  async benchmark_ai_providers(req, res, b) {
    await requireAuth(req);
    // Small, identical, non-persisting diagnostic prompt. This tests provider latency
    // and basic response validity without generating or saving exam questions.
    const prompt = 'Reply with exactly this JSON object and no other text: {"answer":"PRIME CBT provider benchmark passed"}';
    const body = {
      systemInstruction: { parts: [{ text: 'You are a concise JSON-only assistant. Follow the requested output exactly.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 100, responseMimeType: 'application/json' }
    };
    const results = [];
    async function measure(provider, run) {
      const started = Date.now();
      try {
        const raw = String(await run() || '').trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, '');
        let parsed = null;
        try { parsed = JSON.parse(raw); } catch (_) {}
        const valid = !!(parsed && parsed.answer === 'PRIME CBT provider benchmark passed');
        results.push({ provider, status: valid ? 'passed' : 'invalid_response', duration_ms: Date.now() - started, valid_json: !!parsed, valid_output: valid });
      } catch (error) {
        results.push({ provider, status: 'failed', duration_ms: Date.now() - started, valid_json: false, valid_output: false, error: String(error && error.message || error).slice(0, 180) });
      }
    }
    // Run sequentially to avoid creating an artificial rate-limit burst.
    for (const model of geminiModels()) {
      const started = Date.now();
      try {
        const reply = await geminiCall(model, body, 18000);
        if (reply.res && reply.res.ok) {
          const raw = ((((reply.data.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('').trim();
          let parsed = null; try { parsed = JSON.parse(raw); } catch (_) {}
          results.push({ provider: 'gemini', model, status: parsed && parsed.answer === 'PRIME CBT provider benchmark passed' ? 'passed' : 'invalid_response', duration_ms: Date.now() - started, valid_json: !!parsed, valid_output: !!(parsed && parsed.answer === 'PRIME CBT provider benchmark passed') });
          break;
        }
        results.push({ provider: 'gemini', model, status: 'failed', duration_ms: Date.now() - started, valid_json: false, valid_output: false, error: String(reply.data && reply.data.error && reply.data.error.message || 'Provider unavailable').slice(0, 180) });
        if (reply.res && reply.res.status === 404) continue;
      } catch (error) {
        results.push({ provider: 'gemini', model, status: 'failed', duration_ms: Date.now() - started, valid_json: false, valid_output: false, error: String(error && error.message || error).slice(0, 180) });
      }
    }
    await measure('nvidia', () => askNvidia(prompt, body));
    await measure('xkiro', () => askXkiro(prompt, body));
    await measure('groq', () => askGroq(prompt, body));
    const passed = results.filter(x => x.status === 'passed');
    return {
      ok: passed.length > 0,
      benchmark: 'same_prompt_single_request',
      note: 'Diagnostic only: one short request per provider; no exam questions or database records were created.',
      fastest_passing_provider: passed.sort((a, b) => a.duration_ms - b.duration_ms)[0]?.provider || null,
      results
    };
  },

  async lesson_ai(req,res,b) {
    await requireAuth(req);
    const mode=String(b.mode||''), id=String(b.lesson_id||'');
    if(!['structure','questions','assist'].includes(mode)||!isId(id))throw new HttpError(400,'Invalid lesson assistant request.');
    const lesson=((await sb('/rest/v1/learning_lessons?id=eq.'+enc(id)+'&select=*&limit=1')).data||[])[0];
    if(!lesson)throw new HttpError(404,'Lesson not found.');
    const topic=((await sb('/rest/v1/learning_topics?id=eq.'+enc(lesson.topic_id)+'&select=*&limit=1')).data||[])[0];
    if(!topic)throw new HttpError(404,'Topic not found.');
    const dc=((await sb('/rest/v1/department_courses?id=eq.'+enc(topic.department_course_id)+'&select=id,course_id&limit=1')).data||[])[0];
    if(!dc)throw new HttpError(404,'Course not found.');
    if(mode==='questions'&&!dc.course_id)throw new HttpError(409,'This course is not safely linked to the question bank.');
    const source=String(b.content||lesson.content||'').trim();
    if(source.length<300)throw new HttpError(400,'Add at least 300 characters first.');
    if(source.length>30000)throw new HttpError(400,'Maximum AI input is 30,000 characters.');
    const prompt=mode==='structure'
      ? 'Organise this university lesson without adding unsupported facts. Return JSON only: {"title":"","summary":"","content":""}. Use readable Markdown headings, paragraphs, definitions, supported examples, key takeaways and revision points. Preserve formulas. SOURCE:\n'+source
      : mode==='assist'
      ? 'Answer the admin request using only the lesson as the source. You may explain a difficult concept step by step, identify missing sections, point out weak or unclear explanations, suggest improvements, or quality-check structure and completeness. Do not invent facts. Clearly label suggestions requiring a lecturer/source check. Return JSON only: {"response":"useful Markdown answer"}. ADMIN REQUEST: '+String(b.prompt||'Review this lesson for gaps and unclear explanations.').slice(0,1200)+'\n\nLESSON SOURCE:\n'+source
      : 'Generate exactly five university MCQs based only on this lesson. Return JSON only: {"questions":[{"question":"","options":["","","",""],"correct_index":0,"explanation":"At least four meaningful sentences explaining why the correct answer is right and why a plausible distractor is wrong.","hint":"A clue that does not reveal the answer.","difficulty":"easy|medium|hard"}]}. Four distinct options and one correct answer. LESSON:\n'+source;
    const body={systemInstruction:{parts:[{text:'You are PRIME-CBT PDF Reader, the admin assistant inside the lesson editor. Be accurate and source-faithful. Return valid JSON only.'}]},contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{temperature:.25,maxOutputTokens:6500,responseMimeType:'application/json'}};
    let result=null, status=502, message='AI assistant unavailable.';
    for(const model of geminiModels()){const r=await geminiCall(model,body,45000);if(r.res&&r.res.ok){result=r.data;break;}status=r.res&&r.res.status||502;message=r.data&&r.data.error&&r.data.error.message||message;if(![404,429,503].includes(status))break;}
    if(!result)throw new HttpError(status===429?429:502,message);
    const raw=((((result.candidates||[])[0]||{}).content||{}).parts||[]).map(p=>p.text||'').join('').trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'');
    let parsed;try{parsed=JSON.parse(raw);}catch(_){throw new HttpError(502,'AI returned invalid JSON; nothing was saved.');}
    if(mode==='structure'){
      const title=String(parsed.title||lesson.title).trim(),summary=String(parsed.summary||'').trim(),content=String(parsed.content||'').trim();
      if(content.length<200)throw new HttpError(502,'AI did not return a complete lesson; nothing was published.');
      const now=new Date().toISOString();
      await sb('/rest/v1/learning_topics?id=eq.'+enc(topic.id),{method:'PATCH',body:{status:'published',published_at:now,updated_at:now}});
      await sb('/rest/v1/learning_lessons?id=eq.'+enc(id),{method:'PATCH',body:{title,summary,content,status:'published',published_at:now,updated_at:now}});
      return {title,summary,content,status:'published',approved:true,published:true};
    }
    if(mode==='assist'){if(!String(parsed.response||'').trim())throw new HttpError(502,'The assistant returned no useful response.');return {response:String(parsed.response).slice(0,12000)};}
    const rows=[];
    for(const q of (Array.isArray(parsed.questions)?parsed.questions:[]).slice(0,8)){const opts=Array.isArray(q.options)?q.options.map(x=>String(x).trim()).slice(0,4):[],exp=String(q.explanation||'').trim(),hint=String(q.hint||'').trim(),n=exp.split(/[.!?]+/).map(x=>x.trim()).filter(Boolean).length,ci=Number(q.correct_index),answer=opts[ci]||'',question=String(q.question||'').trim();if(!question||opts.length!==4||opts.some(x=>!x)||new Set(opts.map(x=>x.toLowerCase())).size!==4||!Number.isInteger(ci)||ci<0||ci>3||n<4||(hint&&answer&&hint.toLowerCase().includes(answer.toLowerCase())))continue;if(rows.some(x=>x.question.toLowerCase()===question.toLowerCase()))continue;rows.push({lesson_id:id,department_course_id:dc.id,course_id:dc.course_id,question,options:opts,correct_index:ci,explanation:exp,hint,difficulty:['easy','medium','hard'].includes(q.difficulty)?q.difficulty:'medium'});}
    if(!rows.length)throw new HttpError(502,'No generated questions passed the quality checks. Nothing was published.');
    const approved=[];
    for(const row of rows){
      const dupe=((await sb('/rest/v1/questions?select=id&course_id=eq.'+enc(dc.course_id)+'&question=eq.'+enc(row.question)+'&limit=1')).data||[])[0];
      if(dupe)continue;
      const saved=await sb('/rest/v1/questions',{method:'POST',body:{course_id:dc.course_id,question:row.question,options:row.options,correct_index:row.correct_index,explanation:row.explanation,hint:row.hint,difficulty:row.difficulty,ai_generated:true},headers:{Prefer:'return=representation'}});
      const qid=saved.data&&saved.data[0]&&saved.data[0].id;
      if(!qid)throw new HttpError(502,'A generated question could not be confirmed in the question bank.');
      approved.push({...row,status:'approved',published_question_id:qid,reviewed_at:new Date().toISOString()});
    }
    if(!approved.length)throw new HttpError(409,'All generated questions already exist in this course; no duplicates were added.');
    // Keep an approved audit record, but the live questions are already in the course bank.
    await sb('/rest/v1/learning_question_drafts',{method:'POST',body:approved,headers:{Prefer:'return=minimal'}});
    return {created:approved.length,approved:approved.length,questions:approved};
  },
  async publish_lesson(req,res,b) {
    await requireAuth(req);const id=String(b.lesson_id||'');if(!isId(id))throw new HttpError(400,'Invalid lesson id.');
    const l=((await sb('/rest/v1/learning_lessons?id=eq.'+enc(id)+'&select=id,topic_id,content&limit=1')).data||[])[0];if(!l)throw new HttpError(404,'Lesson not found.');
    if(String(l.content||'').trim().length<200)throw new HttpError(400,'Add at least 200 characters before publishing.');
    const now=new Date().toISOString();await sb('/rest/v1/learning_topics?id=eq.'+enc(l.topic_id),{method:'PATCH',body:{status:'published',published_at:now,updated_at:now}});await sb('/rest/v1/learning_lessons?id=eq.'+enc(id),{method:'PATCH',body:{status:'published',published_at:now,updated_at:now}});return {ok:true};
  },
  async review_lesson_question(req,res,b) {
    await requireAuth(req);const id=String(b.id||''),decision=String(b.decision||'');if(!isId(id)||!['approve','reject'].includes(decision))throw new HttpError(400,'Invalid review action.');
    const d=((await sb('/rest/v1/learning_question_drafts?id=eq.'+enc(id)+'&select=*&limit=1')).data||[])[0];if(!d)throw new HttpError(404,'Draft not found.');if(d.status!=='draft')throw new HttpError(409,'Draft already reviewed.');
    if(decision==='reject'){await sb('/rest/v1/learning_question_drafts?id=eq.'+enc(id),{method:'PATCH',body:{status:'rejected',reviewed_at:new Date().toISOString()}});return {ok:true};}
    if(!d.course_id)throw new HttpError(409,'No verified course mapping exists.');
    if(String(d.explanation||'').split(/[.!?]+/).map(x=>x.trim()).filter(Boolean).length<4)throw new HttpError(400,'Explanation needs at least four meaningful sentences.');
    const dupe=((await sb('/rest/v1/questions?select=id&course_id=eq.'+enc(d.course_id)+'&question=eq.'+enc(d.question)+'&limit=1')).data||[])[0];if(dupe)throw new HttpError(409,'Duplicate question exists in this course.');
    const q=await sb('/rest/v1/questions',{method:'POST',body:{course_id:d.course_id,question:d.question,options:d.options,correct_index:d.correct_index,explanation:d.explanation,hint:d.hint||'',difficulty:d.difficulty,ai_generated:true},headers:{Prefer:'return=representation'}});
    const qid=q.data&&q.data[0]&&q.data[0].id;await sb('/rest/v1/learning_question_drafts?id=eq.'+enc(id),{method:'PATCH',body:{status:'approved',published_question_id:qid,reviewed_at:new Date().toISOString()}});return {ok:true,question_id:qid};
  },
  async lesson_library(req) {
    await requireAuth(req);
    const db=(configCtx.getStore()||{}).DB;
    if(!db)throw new HttpError(503,'Cloudflare D1 is unavailable.');
    const [departmentResult,bankResult]=await Promise.all([
      db.prepare('SELECT id,course_id,institution,department,level,course_code,course_title FROM department_courses ORDER BY course_code ASC LIMIT 10000').all(),
      db.prepare('SELECT id,course_code AS code,title FROM courses ORDER BY course_code ASC LIMIT 10000').all()
    ]);
    return {courses:departmentResult.results||[],question_bank_courses:bankResult.results||[]};
  },

  async scan_learning_topic_duplicates(req,res,b) {
    await requireAuth(req);
    const duplicates=await findLearningTopicDuplicateGroups();
    return {ok:true,groups:duplicates.length,duplicate_topics:duplicates.reduce((n,g)=>n+g.duplicate_count,0),duplicates};
  },

  async remove_learning_topic_duplicates(req,res,b) {
    await requireAuth(req);
    const duplicates=await findLearningTopicDuplicateGroups();
    let removed=0,lessons_moved=0;
    for(const group of duplicates) {
      for(const extra of group.topics.filter(x=>!x.keep)) {
        if(extra.lessons) {
          await sb('/rest/v1/learning_lessons?topic_id=eq.'+enc(extra.id),{
            method:'PATCH',headers:{Prefer:'return=minimal'},body:{topic_id:group.keeper_id}
          });
          lessons_moved+=extra.lessons;
        }
        await sb('/rest/v1/learning_topics?id=eq.'+enc(extra.id),{method:'DELETE'});
        removed++;
      }
    }
    return {ok:true,groups:duplicates.length,duplicates_removed:removed,lessons_moved};
  },

  async import_course_outlines(req,res,b) {
    await requireAuth(req);
    const supplied=b.outlines;
    const required=['MTS105','GNS101','CHM101','CHM103','PHS105','ANP101','PCP101'];
    if(!supplied||typeof supplied!=='object'||required.some(code=>!Array.isArray(supplied[code])||!supplied[code].length)) {
      throw new HttpError(400,'The complete seven-course Agric non-major outline catalogue is required.');
    }
    const normCode=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
    const normTitle=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const courses=[];
    for(let offset=0;offset<10000;offset+=1000) {
      const page=(await sb('/rest/v1/department_courses?select=id,department,level,course_code,course_title,institution,institution_key,created_by,course_id&order=course_code.asc&limit=1000&offset='+offset)).data||[];
      courses.push(...page);
      if(page.length<1000) break;
    }
    // A course may already exist in the main question-bank catalogue but have no
    // department-course row yet. Create the Agric non-major 100L row instead of
    // incorrectly reporting that course code as missing.
    const bankCourses=[];
    for(let offset=0;offset<10000;offset+=1000) {
      const page=(await sb('/rest/v1/courses?select=id,code,title&order=code.asc&limit=1000&offset='+offset)).data||[];
      bankCourses.push(...page);
      if(page.length<1000) break;
    }
    const report={course_records:0,created:0,updated:0,unchanged:0,duplicates_removed:0,missing:[],details:[],failed_course:null};
    const template=courses[0];
    for(const code of required) {
      if(courses.some(x=>normCode(x.course_code)===code)) continue;
      const bank=bankCourses.find(x=>normCode(x.code)===code);
      if(!bank||!template) continue;
      const displayCode=String(bank.code||code).trim();
      const department='Agric Students (Non-Major)';
      const payload={
        institution:template.institution,
        institution_key:template.institution_key,
        department:department,
        department_key:normCode(department).toLowerCase(),
        level:'100L',
        level_key:'100l',
        semester:'First Semester',
        course_title:bank.title||displayCode,
        course_code:displayCode,
        course_code_key:code,
        created_by:template.created_by,
        course_id:bank.id
      };
      const inserted=(await sb('/rest/v1/department_courses?select=id,department,level,course_code,course_title,institution,institution_key,created_by,course_id',{
        method:'POST',headers:{Prefer:'return=representation'},body:payload
      })).data||[];
      if(inserted[0]) courses.push(inserted[0]);
    }
    const now=new Date().toISOString();
    for(const code of required) {
      const outline=supplied[code].map(x=>String(x||'').trim()).filter(Boolean);
      const targets=courses.filter(c=>normCode(c.course_code)===code);
      if(!outline.length||!targets.length) { report.missing.push(code); continue; }
      for(const target of targets) {
        report.failed_course=code;
        report.course_records++;
        const existing=[];
        for(let offset=0;offset<5000;offset+=1000) {
          const page=(await sb('/rest/v1/learning_topics?select=id,title,sort_order,status,published_at&department_course_id=eq.'+enc(target.id)+'&order=sort_order.asc&limit=1000&offset='+offset)).data||[];
          existing.push(...page);
          if(page.length<1000) break;
        }
        // Collapse duplicates by normalized title. Keep the copy with the most lessons,
        // move its sibling lessons to it, then remove the redundant topic safely.
        const groups=new Map();
        for(const topic of existing) {
          const key=normTitle(topic.title);
          if(!key) continue;
          if(!groups.has(key)) groups.set(key,[]);
          groups.get(key).push(topic);
        }
        const keepers=new Map();
        for(const [key,group] of groups) {
          // Most topics are unique. Avoid a database round-trip for every single topic;
          // only inspect lesson counts when there are actual duplicate topic rows.
          if(group.length===1) { keepers.set(key,group[0]); continue; }
          let ranked=[];
          for(const topic of group) {
            const lessons=[];
            for(let offset=0;offset<5000;offset+=1000) {
              const page=(await sb('/rest/v1/learning_lessons?select=id&topic_id=eq.'+enc(topic.id)+'&limit=1000&offset='+offset)).data||[];
              lessons.push(...page);
              if(page.length<1000) break;
            }
            ranked.push({topic,lessons});
          }
          ranked.sort((a,b)=>b.lessons.length-a.lessons.length||
            (a.topic.status==='published'?0:1)-(b.topic.status==='published'?0:1)||
            Number(a.topic.sort_order||0)-Number(b.topic.sort_order||0));
          const keeper=ranked[0];
          keepers.set(key,keeper.topic);
          for(const extra of ranked.slice(1)) {
            if(extra.lessons.length) {
              await sb('/rest/v1/learning_lessons?topic_id=eq.'+enc(extra.topic.id),{
                method:'PATCH',headers:{Prefer:'return=minimal'},body:{topic_id:keeper.topic.id}
              });
            }
            await sb('/rest/v1/learning_topics?id=eq.'+enc(extra.topic.id),{method:'DELETE'});
            report.duplicates_removed++;
          }
        }
        const inserts=[],updates=[];
        for(let i=0;i<outline.length;i++) {
          const title=outline[i],key=normTitle(title),found=keepers.get(key);
          if(found) {
            const needsUpdate=found.title!==title||Number(found.sort_order)!==i||found.status!=='published';
            if(needsUpdate) updates.push({id:found.id,body:{title,sort_order:i,status:'published',published_at:found.published_at||now}});
            else report.unchanged++;
          } else inserts.push({department_course_id:target.id,title,description:'',sort_order:i,status:'published',published_at:now});
        }
        if(inserts.length) {
          await sb('/rest/v1/learning_topics',{method:'POST',body:inserts});
          report.created+=inserts.length;
        }
        for(let i=0;i<updates.length;i+=8) {
          await Promise.all(updates.slice(i,i+8).map(x=>sb('/rest/v1/learning_topics?id=eq.'+enc(x.id),{method:'PATCH',body:x.body})));
        }
        report.updated+=updates.length;
        report.details.push({code,department:target.department||'',level:target.level||'',created:inserts.length,updated:updates.length});
      }
    }
    report.failed_course=null;
    report.ok=true;
    report.already_complete=report.created===0&&report.updated===0&&report.duplicates_removed===0&&report.missing.length===0;
    return report;
  },
  async convert_pdf(req, res, b) {
    await requireAuth(req);
    const fileUrl = validateConversionUrl(b.file_url);
    const response = await fetch(supabaseUrl() + '/functions/v1/convert-to-pdf', {
      method: 'POST',
      headers: {
        apikey: serviceKey(),
        Authorization: 'Bearer ' + serviceKey(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file_url: fileUrl }),
      signal: AbortSignal.timeout(150000)
    });
    const data = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      const status = response.status === 401 || response.status === 403 ? 502 : response.status;
      throw new HttpError(status, data.error || 'The PDF conversion service could not complete the request.');
    }
    if (!data.pdf_url) throw new HttpError(502, 'The conversion service returned no PDF URL.');
    return { ok: true, pdf_url: data.pdf_url, size: Number(data.size) || 0, cached: !!data.cached };
  },

  async maintenance_get(req) {
    await requireAuth(req);
    const db = req.workerEnv && req.workerEnv.DB;
    if (!db || typeof db.prepare !== 'function') throw new HttpError(503, 'Cloudflare D1 is not available for maintenance settings.');
    const row = await db.prepare("SELECT value FROM admin_settings WHERE key='site_access_config' LIMIT 1").first();
    let config = {};
    try { config = row && row.value ? (typeof row.value === 'string' ? JSON.parse(row.value) : row.value) : {}; } catch (_) {}
    return { ok:true, maintenance_mode:config.maintenance===true, message:String(config.message||''), allowed_emails:Array.isArray(config.allowed_emails)?config.allowed_emails:[] };
  },

  async maintenance_set(req, res, b) {
    await requireAuth(req);
    const db = req.workerEnv && req.workerEnv.DB;
    if (!db || typeof db.prepare !== 'function') throw new HttpError(503, 'Cloudflare D1 is not available for maintenance settings.');
    if (typeof b.p_enabled !== 'boolean') throw new HttpError(400, 'Choose whether maintenance mode is on or off.');
    const message = String(b.p_message == null ? '' : b.p_message).trim();
    if (message.length > 1000) throw new HttpError(400, 'The maintenance message must be 1,000 characters or fewer.');
    if (!Array.isArray(b.p_emails) || b.p_emails.length > 100) throw new HttpError(400, 'Enter no more than 100 allowed email addresses.');
    const emails = [...new Set(b.p_emails.map(function (email) { return String(email || '').trim().toLowerCase(); }).filter(Boolean))];
    if (emails.some(function (email) { return email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); })) throw new HttpError(400, 'One or more allowed email addresses are invalid.');
    const config = JSON.stringify({maintenance:b.p_enabled,message,allowed_emails:emails});
    await db.prepare("INSERT INTO admin_settings (key,value,updated_at) VALUES ('site_access_config',?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(config).run();
    return {ok:true,maintenance_mode:b.p_enabled};
  },

  async subadmin_lookup(req, res, b) {
    const actor = await requireAuth(req); requireMain(actor);
    const user = await findAuthUserByEmail(b.email);
    if (!user) throw new HttpError(404, 'No existing PRIME CBT account was found with that email.');
    const profile = (await listD1StudentProfilesByIds([user.id]))[0] || {};
    const existing = ((await sb('/rest/v1/admin_subadmins?user_id=eq.' + enc(user.id) + '&select=id,status,permissions,email&limit=1')).data || [])[0] || null;
    return { user:{id:user.id,email:user.email,name:profile.full_name || (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || '',student_id:profile.student_id || '',staff_id:profile.staff_id || ''}, existing:existing };
  },

  async subadmin_invite_create(req, res, b) {
    const actor = await requireAuth(req); requireMain(actor);
    const user = await findAuthUserByEmail(b.email);
    if (!user) throw new HttpError(404, 'No existing PRIME CBT account was found with that email.');
    const existing = ((await sb('/rest/v1/admin_subadmins?user_id=eq.' + enc(user.id) + '&select=id,status&limit=1')).data || [])[0];
    if (existing) throw new HttpError(409, 'This user already has a sub-admin account (' + existing.status + '). Manage or reactivate the existing account from the Staff Directory instead of sending another invitation.');
    const permissions = validPermissions(b.permissions);
    const raw = crypto.randomBytes(32).toString('hex');
    const digest = crypto.createHash('sha256').update(raw).digest('hex');
    await sb('/rest/v1/admin_subadmin_invites?user_id=eq.' + enc(user.id) + '&used_at=is.null', {method:'DELETE'});
    await sb('/rest/v1/admin_subadmin_invites', {method:'POST',body:{user_id:user.id,email:String(user.email).toLowerCase(),token_hash:digest,permissions:permissions,created_by:'main-admin'}});
    const origin = String(req.headers.origin || 'https://prime-cbt.name.ng').replace(/\/$/,'');
    return {ok:true,invite_url:origin + '/admin/admin.html?invite=' + raw,expires_in_hours:72,email:user.email,permissions:permissions};
  },

  async subadmin_invite_info(req, res, b) {
    const invite = await getInvite(b.token);
    return {ok:true,email:invite.email,expires_at:invite.expires_at,verified:!!invite.verified_at};
  },

  async subadmin_send_otp(req, res, b) {
    const invite = await getInvite(b.token);
    if (invite.verified_at) return {ok:true,verified:true,message:'This email has already been verified.'};
    if (Number(invite.otp_attempts || 0) >= 5) throw new HttpError(429,'Too many incorrect verification attempts. Ask the main administrator for a new invitation.');
    const brevoKey = String(setting('BREVO_API_KEY',''));
    if (!brevoKey) throw new HttpError(503,'Email verification is not configured. Ask the main administrator to check the Brevo email service.');
    if (invite.otp_sent_at && Date.now() - Date.parse(invite.otp_sent_at) < 60000) throw new HttpError(429,'Please wait one minute before requesting another code.');
    const code = String(crypto.randomInt(100000,1000000));
    const otpHash = crypto.createHmac('sha256',adminSecret()).update(invite.id + '|' + code).digest('hex');
    const sentAt = new Date().toISOString();
    await sb('/rest/v1/admin_subadmin_invites?id=eq.' + enc(invite.id),{method:'PATCH',body:{otp_hash:otpHash,otp_expires_at:new Date(Date.now()+10*60000).toISOString(),otp_sent_at:sentAt}});
    const response = await fetch('https://api.brevo.com/v3/smtp/email',{
      method:'POST',
      headers:{'api-key':brevoKey,'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({
        sender:{name:'PRIME CBT',email:'primeofficial62@gmail.com'},
        to:[{email:invite.email}],
        subject:'Your PRIME CBT sub-admin verification code',
        htmlContent:'<!doctype html><html><body style="margin:0;background:#070d1c;font-family:Arial,sans-serif;color:#f1f5f9"><div style="max-width:520px;margin:28px auto;padding:28px;background:#10192b;border:1px solid #26364b;border-radius:16px"><div style="color:#31d3a2;font-weight:700;letter-spacing:2px">PRIME CBT</div><h2 style="margin:18px 0 8px">Confirm your email</h2><p style="color:#aab8cc;line-height:1.6">Use this one-time code to accept your PRIME CBT admin invitation and create your personal PIN.</p><div style="margin:22px 0;padding:18px;text-align:center;border-radius:12px;background:#07111f;color:#31d3a2;font-size:32px;font-weight:800;letter-spacing:8px">'+code+'</div><p style="color:#aab8cc">This code expires in 10 minutes. If you did not expect this invitation, you can ignore this email.</p></div></body></html>'
      })
    });
    if (!response.ok) {
      await sb('/rest/v1/admin_subadmin_invites?id=eq.' + enc(invite.id),{method:'PATCH',body:{otp_hash:null,otp_expires_at:null}});
      const detail = (await response.text()).slice(0,300);
      console.error('Brevo sub-admin OTP delivery failed:',response.status,detail);
      throw new HttpError(502,'We could not send the verification email. Please try again later.');
    }
    return {ok:true,message:'A six-digit verification code has been sent to the invited email address.'};
  },

  async subadmin_verify_otp(req, res, b) {
    const invite = await getInvite(b.token);
    if (invite.verified_at) return {ok:true,verified:true};
    const code = String(b.code || '').replace(/\s/g,'');
    if (!/^\d{6}$/.test(code)) throw new HttpError(400,'Enter the six-digit code sent to your email.');
    if (!invite.otp_hash || !invite.otp_expires_at || Date.parse(invite.otp_expires_at) < Date.now()) throw new HttpError(410,'Your verification code has expired. Request a new one.');
    if (Number(invite.otp_attempts || 0) >= 5) throw new HttpError(429,'Too many incorrect codes. Request a new verification code.');
    const expected = crypto.createHmac('sha256',adminSecret()).update(invite.id + '|' + code).digest('hex');
    const a = Buffer.from(expected,'hex'), z = Buffer.from(String(invite.otp_hash),'hex');
    if (a.length !== z.length || !crypto.timingSafeEqual(a,z)) {
      const attempts = Number(invite.otp_attempts || 0) + 1;
      await sb('/rest/v1/admin_subadmin_invites?id=eq.' + enc(invite.id),{method:'PATCH',body:{otp_attempts:attempts}});
      throw new HttpError(attempts >= 5 ? 429 : 401,attempts >= 5 ? 'Too many incorrect codes. Request a new verification code.' : 'That verification code is incorrect.');
    }
    await sb('/rest/v1/admin_subadmin_invites?id=eq.' + enc(invite.id),{method:'PATCH',body:{verified_at:new Date().toISOString(),otp_hash:null,otp_expires_at:null}});
    return {ok:true,verified:true};
  },

  async subadmin_set_pin(req, res, b) {
    const invite = await getInvite(b.token);
    if (!invite.verified_at) throw new HttpError(403,'Verify your email before creating your PIN.');
    const pin = String(b.pin || ''), confirm = String(b.confirm_pin || '');
    if (!/^\d{6}$/.test(pin) || pin !== confirm) throw new HttpError(400,'Your PIN and confirmation must match and contain six digits.');
    const prior = ((await sb('/rest/v1/admin_subadmins?user_id=eq.' + enc(invite.user_id) + '&select=session_version&limit=1')).data || [])[0];
    const row = {
      user_id:invite.user_id,email:invite.email,permissions:invite.permissions,pin_hash:hashPin(pin),
      status:'active',failed_attempts:0,locked_until:null,session_version:Number(prior && prior.session_version || 0)+1,email_verified_at:invite.verified_at,
      pin_set_at:new Date().toISOString(),updated_at:new Date().toISOString()
    };
    await sb('/rest/v1/admin_subadmins?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:row});
    await sb('/rest/v1/admin_subadmin_invites?id=eq.' + enc(invite.id),{method:'PATCH',body:{used_at:new Date().toISOString()}});
    const saved = ((await sb('/rest/v1/admin_subadmins?user_id=eq.' + enc(invite.user_id) + '&select=*&limit=1')).data || [])[0];
    if (!saved) throw new HttpError(500,'Your access could not be activated. Please ask the main administrator to resend the invite.');
    setSubCookie(res,makeSubToken(saved),WEEK);
    return {ok:true,permissions:saved.permissions,role:'subadmin'};
  },

  async subadmin_login(req, res, b) {
    const email = String(b.email || '').trim().toLowerCase(), pin = String(b.pin || '');
    const row = ((await sb('/rest/v1/admin_subadmins?email=eq.' + enc(email) + '&select=*&limit=1')).data || [])[0];
    if (!row || row.status !== 'active' || !row.pin_hash) throw new HttpError(401,'This account does not have active sub-admin access.');
    if (row.locked_until && new Date(row.locked_until) > new Date()) throw new HttpError(429,'Too many wrong attempts. Wait 15 minutes.');
    if (!/^\d{6}$/.test(pin) || !checkPin(pin,row.pin_hash)) {
      const fails = Number(row.failed_attempts || 0) + 1;
      await sb('/rest/v1/admin_subadmins?id=eq.' + enc(row.id),{method:'PATCH',body:fails >= 5 ? {failed_attempts:0,locked_until:new Date(Date.now()+15*60000).toISOString()} : {failed_attempts:fails}});
      throw new HttpError(401,'Email or PIN is incorrect.');
    }
    await sb('/rest/v1/admin_subadmins?id=eq.' + enc(row.id),{method:'PATCH',body:{failed_attempts:0,locked_until:null}});
    setSubCookie(res,makeSubToken(row),WEEK);
    return {ok:true,role:'subadmin',permissions:row.permissions,email:row.email};
  },

  async subadmin_list(req, res) {
    const actor = await requireAuth(req); requireMain(actor);
    const active = (await sb('/rest/v1/admin_subadmins?select=id,user_id,email,permissions,status,created_at,pin_set_at,session_version&order=created_at.desc')).data || [];
    const invites = (await sb('/rest/v1/admin_subadmin_invites?select=id,user_id,email,permissions,created_at,expires_at,used_at&order=created_at.desc')).data || [];
    const ids = [...new Set(active.concat(invites).map(x=>x.user_id).filter(Boolean))];
    let profiles = [];
    if(ids.length) profiles = await listD1StudentProfilesByIds(ids);
    const byId = Object.fromEntries(profiles.map(p=>[p.id,p]));
    const rows = active.map(x=>{const p=byId[x.user_id]||{};return Object.assign({},x,{name:p.full_name||'',student_id:p.student_id||'',staff_id:p.staff_id||'',record_type:'account'});});
    invites.forEach(x=>{
      const p=byId[x.user_id]||{};
      const expired = !x.used_at && new Date(x.expires_at).getTime() < Date.now();
      rows.push(Object.assign({},x,{name:p.full_name||'',student_id:p.student_id||'',staff_id:p.staff_id||'',status:x.used_at?'accepted':expired?'expired':'invited',record_type:'invite'}));
    });
    rows.sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
    return {rows:rows};
  },

  async subadmin_activity_list(req, res, b) {
    const actor=await requireAuth(req); requireMain(actor);
    const limit=Math.min(500,Math.max(1,Number(b.limit)||250));
    const rows=(await sb('/rest/v1/admin_subadmin_activity?select=id,actor_user_id,actor_email,action,resource,resource_id,details,created_at&order=created_at.desc&limit='+limit)).data||[];
    return {rows:rows};
  },

  async subadmin_activity_mine(req, res) {
    const actor=await requireAuth(req);
    if(actor.role!=='subadmin') throw new HttpError(403,'This activity view is for sub-admin accounts.');
    const rows=(await sb('/rest/v1/admin_subadmin_activity?actor_user_id=eq.'+enc(actor.user_id)+'&select=id,actor_email,action,resource,resource_id,created_at&order=created_at.desc&limit=100')).data||[];
    return {rows:rows};
  },

  async subadmin_update(req, res, b) {
    const actor = await requireAuth(req); requireMain(actor);
    const id = String(b.id || ''), permissions = validPermissions(b.permissions);
    const row = ((await sb('/rest/v1/admin_subadmins?id=eq.' + enc(id) + '&select=id,session_version&limit=1')).data || [])[0];
    if (row) {
      await sb('/rest/v1/admin_subadmins?id=eq.' + enc(id),{method:'PATCH',body:{permissions:permissions,session_version:Number(row.session_version||1)+1,updated_at:new Date().toISOString()}});
      return {ok:true,record_type:'account'};
    }
    const invite = ((await sb('/rest/v1/admin_subadmin_invites?id=eq.' + enc(id) + '&select=id,used_at,expires_at&limit=1')).data || [])[0];
    if (!invite || invite.used_at || new Date(invite.expires_at).getTime()<Date.now()) throw new HttpError(404,'Pending invitation not found or expired.');
    await sb('/rest/v1/admin_subadmin_invites?id=eq.' + enc(id),{method:'PATCH',body:{permissions:permissions}});
    return {ok:true,record_type:'invite'};
  },

  async subadmin_suspend(req, res, b) {
    const actor = await requireAuth(req); requireMain(actor);
    const id = String(b.id || '');
    const row = ((await sb('/rest/v1/admin_subadmins?id=eq.' + enc(id) + '&select=id,session_version,status&limit=1')).data || [])[0];
    if (!row) throw new HttpError(404,'Sub-admin not found.');
    const status = b.status === 'active' ? 'active' : 'suspended';
    await sb('/rest/v1/admin_subadmins?id=eq.' + enc(id),{method:'PATCH',body:{status:status,session_version:Number(row.session_version||1)+1,updated_at:new Date().toISOString()}});
    return {ok:true,status:status};
  },

  async subadmin_remove(req, res, b) {
    const actor = await requireAuth(req); requireMain(actor);
    const id=String(b.id||'');
    const row=((await sb('/rest/v1/admin_subadmins?id=eq.'+enc(id)+'&select=id,user_id&limit=1')).data||[])[0];
    if(row){
      await sb('/rest/v1/admin_subadmins?id=eq.'+enc(id),{method:'DELETE'});
      await sb('/rest/v1/admin_subadmin_invites?user_id=eq.'+enc(row.user_id),{method:'DELETE'});
      return {ok:true,record_type:'account'};
    }
    const invite=((await sb('/rest/v1/admin_subadmin_invites?id=eq.'+enc(id)+'&select=id&limit=1')).data||[])[0];
    if(!invite)throw new HttpError(404,'Sub-admin or invitation not found.');
    await sb('/rest/v1/admin_subadmin_invites?id=eq.'+enc(id),{method:'DELETE'});
    return {ok:true,record_type:'invite'};
  },

  async status(req) {
    const cfg = await getConfig();
    const tok = readToken(req);
    if (cfg && tok && tok.v === cfg.pin_version) return { setup:true, authed:true, role:'main', permissions:ADMIN_PERMISSION_OPTIONS, pin_length:Number(cfg.pin_length||4), pin_upgrade_required:Number(cfg.pin_length||4)<6 };
    const sub = await getSubadminFromToken(req);
    if (sub) return { setup:!!cfg, authed:true, role:'subadmin', permissions:sub.permissions, email:sub.email };
    return { setup:!!cfg, authed:false, role:'guest', permissions:[], pin_length:cfg?Number(cfg.pin_length||4):6 };
  },

  async setup(req, res, b) {
    // Main-admin self-service PIN creation is permanently disabled.
    // The administrator must already have a provisioned credential to sign in.
    throw new HttpError(403, 'Main administrator PIN setup is disabled. Contact the system owner.');
  },

  async login(req, res, b) {
    const cfg = await getConfig();
    if (!cfg) throw new HttpError(409, 'No PIN yet.');
    if (cfg.locked_until && new Date(cfg.locked_until) > new Date()) throw new HttpError(429, 'Too many wrong tries. Wait 15 minutes.');
    const pinLength = Number(cfg.pin_length || 4);
    if (String(b.pin).length !== pinLength || !/^\d+$/.test(String(b.pin)) || !checkPin(String(b.pin), cfg.pin_hash)) {
      const fails = (cfg.failed_attempts || 0) + 1;
      const patch = fails >= 5 ? { failed_attempts: 0, locked_until: new Date(Date.now() + 15 * 60000).toISOString() } : { failed_attempts: fails };
      await sb('/rest/v1/admin_config?id=eq.1', { method: 'PATCH', body: patch });
      throw new HttpError(401, 'Wrong PIN.');
    }
    await sb('/rest/v1/admin_config?id=eq.1', { method: 'PATCH', body: { failed_attempts: 0, locked_until: null } });
    setCookie(res, makeToken(cfg.pin_version), WEEK);
    return { ok: true };
  },

  async upgrade_pin(req, res, b) {
    const actor = await requireAuth(req);
    requireMain(actor);
    const cfg = await getConfig();
    if (!cfg) throw new HttpError(409, 'Admin PIN setup is missing.');
    if (Number(cfg.pin_length || 4) >= 6) throw new HttpError(409, 'Your six-digit admin PIN is already active.');
    if (!/^\d{6}$/.test(String(b.pin))) throw new HttpError(400, 'Choose exactly 6 digits.');
    const v = Number(cfg.pin_version || 1) + 1;
    await sb('/rest/v1/admin_config?id=eq.1', { method: 'PATCH', body: { pin_hash: hashPin(String(b.pin)), pin_length: 6, pin_version: v, failed_attempts: 0, locked_until: null } });
    setCookie(res, makeToken(v), WEEK);
    return { ok:true, pin_length:6 };
  },

  async logout(req, res) {
    res.setHeader('Set-Cookie', [
      COOKIE + '=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0',
      SUBADMIN_COOKIE + '=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0'
    ]);
    return { ok:true };
  },

  async change_pin(req, res, b) {
    const cfg = await requireAuth(req);
    if (!checkPin(String(b.current), cfg.pin_hash)) throw new HttpError(400, 'Current PIN is wrong.');
    if (!/^\d{6}$/.test(String(b.pin))) throw new HttpError(400, 'PIN must be exactly 6 digits.');
    const v = cfg.pin_version + 1;
    await sb('/rest/v1/admin_config?id=eq.1', { method: 'PATCH', body: { pin_hash: hashPin(String(b.pin)), pin_version: v, pin_length: 6 } });
    setCookie(res, makeToken(v), WEEK);
    return { ok: true };
  },

  async stats(req) {
    await requireAuth(req);
    // Registered-account totals come from Supabase Auth; all application metrics remain in D1.
    const since = Date.now() - 5 * 60000;
    const authUsers = await listRegisteredAuthUsers();
    const recentlySignedIn = authUsers.filter(function (u) {
      const stamp = u.last_sign_in_at ? Date.parse(u.last_sign_in_at) : 0;
      return Number.isFinite(stamp) && stamp >= since;
    }).length;
    const r = await Promise.all([
      Promise.resolve(recentlySignedIn), Promise.resolve(authUsers.length),
      safeCount('test_results'), safeCount('questions'), safeCount('courses'), safeCount('materials'),
      safeCount('discussion_posts'), safeCount('support_tickets'), safeCount('reviews', '&status=eq.new'),
      distinctCountBy('student_department_courses', 'user_id').catch(function () { return 0; }),
      safeCount('student_department_courses'),
      quizDashboardAnalytics().catch(function (e) {
        console.error('Dashboard quiz analytics unavailable:', e && e.message);
        return null;
      })
    ]);
    return { online: r[0], students: r[1], tests: r[2], questions: r[3], courses: r[4], materials: r[5], posts: r[6], tickets: r[7], reviews: r[8],
      course_students: r[9], course_selections: r[10], quiz_analytics: r[11] };
  },

  async storage_usage(req) {
    await requireAuth(req);
    return await collectStorageUsage();
  },

  async storage_usage_snapshot(req) {
    if (!req.internalCron) await requireAuth(req);
    const result = await collectStorageUsage();
    return { ok: true, sampled_at: result.sampled_at };
  },

  async storage_quota_update(req, res, b) {
    await requireAuth(req);
    const db = Number(b.database_quota_mb);
    const storage = Number(b.storage_quota_mb);
    const label = String(b.plan_label || 'Custom plan').trim().slice(0, 80);
    if (!Number.isFinite(db) || db < 1 || db > 1048576 || !Number.isFinite(storage) || storage < 1 || storage > 1048576) {
      throw new HttpError(400, 'Enter valid database and file-storage limits in MB.');
    }
    const value = {
      plan_label: label || 'Custom plan',
      database_quota_bytes: Math.round(db * 1048576),
      storage_quota_bytes: Math.round(storage * 1048576)
    };
    const workerEnv = configCtx.getStore() || {};
    if (!workerEnv.DB || typeof workerEnv.DB.prepare !== 'function') throw new HttpError(503, 'Cloudflare D1 is not available for storage quota settings.');
    await workerEnv.DB.prepare("INSERT INTO admin_settings (key,value,updated_at) VALUES (?1,?2,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at")
      .bind('storage_quota_config', JSON.stringify(value)).run();
    return { ok: true, quota: value };
  },

  async students(req) {
    await requireAuth(req);
    const authUsers = await listRegisteredAuthUsers();
    const profiles = await listD1StudentProfiles();
    const profileById = new Map(profiles.map(function (p) { return [String(p.auth_user_id), p]; }));
    const out = authUsers.map(function (u) {
      const p = profileById.get(String(u.id)) || {};
      let meta = {};
      try { meta = p.metadata_json ? JSON.parse(p.metadata_json) : {}; } catch (e) { meta = {}; }
      return {
        id: u.id,
        student_id: p.matriculation_number || '',
        name: p.display_name || meta.full_name || meta.name || '',
        email: u.email || '',
        phone: p.phone_number || '',
        institution: p.institution || '',
        department: p.department || '',
        level: p.level || '',
        programme: p.programme || '',
        verification_status: p.verification_status || 'profile_incomplete',
        profile_status: p.profile_status || 'profile_incomplete',
        plan: p.plan || 'basic',
        xp: Number(meta.xp || 0),
        streak: Number(meta.streak || 0),
        exam_date: meta.exam_date || '',
        provider: (u.app_metadata && u.app_metadata.provider) || '',
        joined: u.created_at || p.created_at || null,
        last_seen: u.last_sign_in_at || null
      };
    });
    out.sort(function (a, b) { return String(b.last_seen || '').localeCompare(String(a.last_seen || '')); });
    return { students: out, total: authUsers.length };
  },

  async announcement_intelligence_metrics(req) {
    await requireAuth(req);
    const now = new Date();
    const iso = now.toISOString();
    const today = iso.slice(0,10);
    const inThreeDays = new Date(now.getTime() + 3 * 86400000).toISOString().slice(0,10);
    const categories = ['Scholarships & Grants','Grant','Job Vacancies','Tech','Competitions','Events & Programmes','Deals & Bonanzas','Education News'];
    const [
      totalSources, activeSources, pausedSources, verifiedSources, activeErrors,
      pendingPosts, approvedPosts, rejectedPosts, pendingRejected,
      publishedExternal, verifiedPublished, unverifiedPublished, missingImages,
      expiredJobs, expiredOffers, closingSoon, runs
    ] = await Promise.all([
      safeCount('community_opportunity_sources'),
      safeCount('community_opportunity_sources','&is_active=eq.true'),
      safeCount('community_opportunity_sources','&is_active=eq.false'),
      safeCount('community_opportunity_sources','&verification_status=eq.verified'),
      safeCount('community_opportunity_sources','&is_active=eq.true&last_error=not.is.null'),
      safeCount('connect_campus_posts','&moderation_status=eq.pending'),
      safeCount('connect_campus_posts','&moderation_status=eq.approved'),
      safeCount('connect_campus_posts','&moderation_status=eq.rejected'),
      safeCount('community_rejected_items','&status=eq.pending'),
      safeCount('connect_campus_posts','&is_published=eq.true&source_url=not.is.null'),
      safeCount('connect_campus_posts','&is_published=eq.true&source_url=not.is.null&source_verified=eq.true'),
      safeCount('connect_campus_posts','&is_published=eq.true&source_url=not.is.null&source_verified=eq.false'),
      safeCount('connect_campus_posts','&is_published=eq.true&source_url=not.is.null&or=(image_url.is.null,image_url.eq.)'),
      safeCount('connect_campus_posts','&is_published=eq.true&source_url=not.is.null&application_deadline=lt.'+encodeURIComponent(today)+'&or=(opportunity_status.neq.expired,opportunity_status.is.null)'),
      safeCount('connect_campus_posts','&is_published=eq.true&source_url=not.is.null&offer_valid_until=lt.'+encodeURIComponent(today)+'&or=(offer_status.neq.expired,offer_status.is.null)'),
      safeCount('connect_campus_posts','&is_published=eq.true&source_url=not.is.null&application_deadline=gte.'+encodeURIComponent(today)+'&application_deadline=lte.'+encodeURIComponent(inThreeDays)),
      sb('/rest/v1/community_news_sync_runs?select=id,started_at,finished_at,status,sources_checked,collected,inserted,skipped,failed_sources,error_message&order=started_at.desc&limit=10').then(function(r){return r.data||[];}).catch(function(){return [];})
    ]);
    const categoryCounts = await Promise.all(categories.map(async function(category){
      return {category:category,count:await safeCount('connect_campus_posts','&is_published=eq.true&category=eq.'+encodeURIComponent(category))};
    }));
    const latestRun = runs[0] || null;
    const runAgeMinutes = latestRun && latestRun.started_at ? Math.max(0,Math.round((now.getTime()-new Date(latestRun.started_at).getTime())/60000)) : null;
    const staleRun = !!(latestRun && latestRun.status === 'running' && runAgeMinutes > 20);
    return {
      generated_at: iso,
      sources: {total:totalSources,active:activeSources,paused:pausedSources,verified:verifiedSources,active_errors:activeErrors},
      moderation: {pending_posts:pendingPosts,approved_posts:approvedPosts,rejected_posts:rejectedPosts,rejected_queue:pendingRejected},
      published: {external_total:publishedExternal,verified:verifiedPublished,unverified:unverifiedPublished,missing_images:missingImages},
      lifecycle: {expired_jobs_not_closed:expiredJobs,expired_offers_not_closed:expiredOffers,deadlines_within_three_days:closingSoon},
      collection: {latest:latestRun,run_age_minutes:runAgeMinutes,stale_run:staleRun,recent_runs:runs},
      categories: categoryCounts
    };
  },

  async community_source_probe(req, res, b) {
    await requireAuth(req);
    const id = String(b.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Choose a valid source.');
    const row = ((await sb('/rest/v1/community_opportunity_sources?id=eq.' + enc(id) + '&select=*&limit=1')).data || [])[0];
    if (!row) throw new HttpError(404, 'Source not found.');
    let url;
    try { url = new URL(String(row.feed_url || '')); } catch (_) { throw new HttpError(400, 'Add a valid RSS or Atom feed URL first.'); }
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new HttpError(400, 'Source feeds must use a public HTTPS URL.');
    let status = 0, count = 0, error = null;
    try {
      const response = await fetch(url.href, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml', 'User-Agent': 'PRIME-CBT-Source-Health/1.0 (+https://prime-cbt.name.ng)' }, signal: AbortSignal.timeout(12000) });
      status = response.status;
      const body = (await response.text()).slice(0, 1500000);
      count = countSafeFeedEntries(body);
      if (!response.ok) error = 'Feed returned HTTP ' + response.status + '.';
      else if (!/<(?:rss|feed|rdf:RDF)\b/i.test(body) || !count) error = 'The feed responded but contained no entries with a title and a safe HTTPS article link.';
    } catch (e) { error = String(e && e.message || e).slice(0, 400); }
    const checkedAt = new Date().toISOString();
    await sb('/rest/v1/community_opportunity_sources?id=eq.' + enc(id), { method: 'PATCH', body: { last_checked_at: checkedAt, last_run_at: checkedAt, last_http_status: status || null, last_items_found: count, last_error: error, last_error_at: error ? checkedAt : null, last_success_at: !error ? checkedAt : row.last_success_at } });
    return { ok: !error, status: status, items_found: count, error: error, source_id: id };
  },

  async community_source_verify(req, res, b) {
    await requireAuth(req);
    const id = String(b.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Choose a valid source.');
    const row = ((await sb('/rest/v1/community_opportunity_sources?id=eq.' + enc(id) + '&select=*&limit=1')).data || [])[0];
    if (!row) throw new HttpError(404, 'Source not found.');
    if (!(Number(row.last_http_status) >= 200 && Number(row.last_http_status) < 300 && Number(row.last_items_found) > 0 && !row.last_error)) throw new HttpError(409, 'Test this feed successfully before marking the source verified.');
    const now = new Date().toISOString();
    await sb('/rest/v1/community_opportunity_sources?id=eq.' + enc(id), { method: 'PATCH', body: { verification_status: 'verified', verified_at: now, last_error: null, updated_at: now } });
    return { ok: true, verification_status: 'verified', source_id: id };
  },

  async community_sources_probe_batch(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/community_opportunity_sources?select=id,name,feed_url,last_checked_at,last_http_status,last_success_at&is_active=eq.true&order=last_checked_at.asc.nullsfirst&limit=100')).data || [];
    const now = Date.now();
    const due = rows.filter(function(row){ return !row.last_checked_at || now - new Date(row.last_checked_at).getTime() >= communityProbeCooldown(row.last_http_status, row.name); });
    const eligible = due.slice(0,12);
    const cooldownSkipped = rows.length - due.length;
    const deferred = Math.max(0, due.length - eligible.length);
    let cursor = 0;
    const results = [];
    const workers = Array.from({ length: 4 }, async function () {
      while (cursor < eligible.length) {
        const row = eligible[cursor++];
        let status = 0, count = 0, error = null;
        try {
          const url = new URL(String(row.feed_url || ''));
          if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Feed URL must be a public HTTPS address.');
          const response = await fetch(url.href, {
            headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml', 'User-Agent': 'PRIME-CBT-Source-Health/1.0 (+https://prime-cbt.name.ng)' },
            signal: AbortSignal.timeout(9000)
          });
          status = response.status;
          const xml = (await response.text()).slice(0, 1500000);
          count = countSafeFeedEntries(xml);
          if (!response.ok) error = 'Feed returned HTTP ' + response.status + '.';
          else if (!/<(?:rss|feed|rdf:RDF)\b/i.test(xml) || !count) error = 'The feed responded but contained no entries with a title and a safe HTTPS article link.';
        } catch (e) { error = String(e && e.message || e).slice(0, 400); }
        const checkedAt = new Date().toISOString();
        await sb('/rest/v1/community_opportunity_sources?id=eq.' + enc(row.id), {
          method: 'PATCH',
          body: { last_checked_at: checkedAt, last_run_at: checkedAt, last_http_status: status || null, last_items_found: count, last_error: error, last_error_at: error ? checkedAt : null, last_success_at: !error ? checkedAt : row.last_success_at }
        });
        results.push({ id: row.id, name: row.name, ok: !error, status: status, items_found: count, error: error });
      }
    });
    await Promise.all(workers);
    return { checked: results.length, skipped: cooldownSkipped, deferred: deferred, healthy: results.filter(function (x) { return x.ok; }).length, failed: results.filter(function (x) { return !x.ok; }).length, results: results };
  },

  async community_rejected_restore(req, res, b) {
    await requireAuth(req);
    const id = String(b.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Choose a valid rejected item.');
    const row = ((await sb('/rest/v1/community_rejected_items?id=eq.' + enc(id) + '&select=*&limit=1')).data || [])[0];
    if (!row) throw new HttpError(404, 'Rejected item not found.');
    if (row.status !== 'pending') throw new HttpError(409, 'This rejected item has already been reviewed.');
    const category = String(b.category || row.review_category || 'Education News').slice(0, 80);
    const post = {
      title: String(row.title || '').slice(0, 240),
      body: String(row.description || '').slice(0, 6000),
      category: category,
      created_by: 'PRIME CBT • Restored for review',
      audience_scope: 'global',
      source_tag: row.source_name || 'Community source',
      source_url: row.source_url || null,
      is_published: false,
      source_verified: false,
      moderation_status: 'pending',
      content_tags: ['restored-from-rejected-queue']
    };
    const saved = await sb('/rest/v1/connect_campus_posts', { method: 'POST', body: post, headers: { Prefer: 'return=representation' } });
    const postId = saved.data && saved.data[0] && saved.data[0].id;
    await sb('/rest/v1/community_rejected_items?id=eq.' + enc(id), { method: 'PATCH', body: { status: 'restored', review_note: 'Restored to the pending moderation queue.', reviewed_at: new Date().toISOString() } });
    return { ok: true, post_id: postId };
  },

  async list(req, res, b) {
    await requireAuth(req);
    const t = tableOf(b.table);
    const limit = Math.min(Math.max(parseInt(b.limit, 10) || 30, 1), 500);
    const offset = Math.max(parseInt(b.offset, 10) || 0, 0);
    let qs = '?select=*&limit=' + limit + '&offset=' + offset + '&order=' + t.order + '.' + (t.asc ? 'asc' : 'desc');
    const groups = [];
    const q = clean(b.q);
    if (q) groups.push(t.search.map(function (c) { return c + '.ilike.*' + enc(q) + '*'; }).join(','));
    // A filter value may be plain text (e.g. "WMA 201"), so spaces are fine. Quotes, slashes and control characters are not.
    const okVal = function (s) { return typeof s === 'string' && s.length > 0 && s.length <= 120 && !/[\u0000-\u001f"\\]/.test(s); };
    const okOr = function (s) { return okVal(s) && !/[,()*%]/.test(s); };
    Object.keys(b.filters || {}).forEach(function (k) {
      if (!/^[a-z_]+$/.test(k)) return;
      const v = b.filters[k];
      if (Array.isArray(v)) {
        // several accepted spellings (e.g. course code OR course title), case-insensitive
        const vals = v.map(String).filter(okOr).slice(0, 6);
        if (vals.length === 1) qs += '&' + k + '=ilike.' + enc(vals[0]);
        else if (vals.length > 1) groups.push(vals.map(function (x) { return k + '.ilike.' + enc(x); }).join(','));
      } else if (okVal(String(v))) {
        qs += '&' + k + '=eq.' + enc(String(v));
      }
    });
    if (groups.length === 1) qs += '&or=(' + groups[0] + ')';
    else if (groups.length > 1) qs += '&and=(' + groups.map(function (g) { return 'or(' + g + ')'; }).join(',') + ')';
    const r = await sb('/rest/v1/' + b.table + qs, { headers: { Prefer: 'count=exact' } });
    const total = parseInt((r.res.headers.get('content-range') || '').split('/')[1], 10) || 0;
    const rows = r.data || [];
    if (b.table === 'materials') rows.forEach(function (row) {
      if (!row.file_url && row.storage_key) {
        const readSig = crypto.createHmac('sha256', adminSecret()).update('read|' + String(row.storage_key)).digest('hex');
        const origin = String(req.headers.origin || 'https://prime-cbt.name.ng').replace(/\/$/, '');
        row.file_url = origin + '/api/material-pdf/' + encodeURIComponent(row.storage_key) + '?s=' + readSig;
      }
      if (!Array.isArray(row.duplicate_candidates)) row.duplicate_candidates = [];
    });
    if (b.table === 'api_keys') rows.forEach(function (row) { row.key = '••••••••' + String(row.key || '').slice(-4); });
    return { rows: rows, total: total };
  },

  async save(req, res, b) {
    await requireAuth(req);
    const t = tableOf(b.table);
    const explicitMaterialCourseId = b.table === 'materials' && b.data ? String(b.data.course_id || '') : '';
    const data = pick(b.data, t.cols);
    if (b.table === 'community_opportunity_sources') {
      ['website_url','feed_url'].forEach(function (field) {
        if (data[field] == null) return;
        let u; try { u = new URL(String(data[field])); } catch (_) { throw new HttpError(400, 'Enter a valid HTTPS URL for ' + field.replace('_',' ') + '.'); }
        if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) throw new HttpError(400, 'Source URLs must use public HTTPS addresses.');
        data[field] = u.href;
      });
      if (data.check_interval_minutes != null) {
        data.check_interval_minutes = Math.max(15, Math.min(1440, Number(data.check_interval_minutes) || 15));
      }
      if (data.name != null) data.name = String(data.name).trim().slice(0,120);
      if (data.source_type != null && !['official','publisher','job-platform','platform','retail','telecom','freelance-platform'].includes(data.source_type)) throw new HttpError(400, 'Choose a valid source type.');
      if (b.id && (data.feed_url != null || data.website_url != null || data.source_type != null)) {
        const current = ((await sb('/rest/v1/community_opportunity_sources?id=eq.' + enc(b.id) + '&select=feed_url,website_url,source_type&limit=1')).data || [])[0];
        if (current && ((data.feed_url != null && data.feed_url !== current.feed_url) || (data.website_url != null && data.website_url !== current.website_url) || (data.source_type != null && data.source_type !== current.source_type))) {
          data.verification_status = 'pending';
          data.verified_at = null;
          data.last_checked_at = null;
          data.last_http_status = null;
          data.last_items_found = 0;
          data.last_success_at = null;
          data.last_error = null;
        }
      }
    }
    if (!Object.keys(data).length) throw new HttpError(400, 'Nothing to save.');
    // Package pricing and metadata are validated on the server; package codes are immutable.
    if (b.table === 'pro_packages') {
      if (data.name != null) {
        data.name = String(data.name).trim();
        if (data.name.length < 2 || data.name.length > 50) throw new HttpError(400, 'Package name must be between 2 and 50 characters.');
      }
      if (data.price_kobo != null) {
        data.price_kobo = Number(data.price_kobo);
        if (!Number.isSafeInteger(data.price_kobo) || data.price_kobo < 10000 || data.price_kobo > 100000000) throw new HttpError(400, 'Package price must be between ₦100 and ₦1,000,000.');
      }
      if (data.original_price_kobo != null) {
        data.original_price_kobo = Number(data.original_price_kobo);
        if (!Number.isSafeInteger(data.original_price_kobo) || data.original_price_kobo < 10000 || data.original_price_kobo > 100000000) throw new HttpError(400, 'Regular price must be between ₦100 and ₦1,000,000.');
      }
      if (data.months != null) {
        data.months = Number(data.months);
        if (!Number.isInteger(data.months) || data.months < 1 || data.months > 36) throw new HttpError(400, 'Package duration must be between 1 and 36 whole months.');
      }
      if (data.sort_order != null) {
        data.sort_order = Number(data.sort_order);
        if (!Number.isInteger(data.sort_order) || data.sort_order < 0 || data.sort_order > 999) throw new HttpError(400, 'Display order must be between 0 and 999.');
      }
      if (data.original_price_kobo != null && data.price_kobo != null && data.original_price_kobo <= data.price_kobo) throw new HttpError(400, 'Regular price must be higher than the selling price.');
      if (data.benefits != null) {
        if (!Array.isArray(data.benefits) || data.benefits.length > 8 || data.benefits.some(function (x) { return typeof x !== 'string' || !x.trim() || x.trim().length > 120; })) throw new HttpError(400, 'Add up to 8 non-empty benefits, each no longer than 120 characters.');
        data.benefits = data.benefits.map(function (x) { return x.trim(); });
      }
      if (data.code != null) {
        data.code = String(data.code).trim();
        if (!/^[a-z0-9][a-z0-9_]{1,63}$/.test(data.code)) throw new HttpError(400, 'Package code must use lowercase letters, numbers and underscores.');
      }
      if (b.id) {
        const existing = ((await sb('/rest/v1/pro_packages?select=code,months&id=eq.' + enc(b.id) + '&limit=1')).data || [])[0];
        if (!existing) throw new HttpError(404, 'Package not found.');
        if (data.code != null && data.code !== existing.code) throw new HttpError(400, 'A package code cannot be changed after creation.');
        if (['pro_1m','premium_3m'].includes(existing.code) && data.months != null && data.months !== Number(existing.months)) throw new HttpError(400, 'The existing Pro and Elite package durations are protected to preserve subscription expiry rules.');
      } else if (!data.code || data.months == null || data.price_kobo == null || !data.name) {
        throw new HttpError(400, 'New packages require a unique code, name, price and duration.');
      }
    }
    // API keys: allow metadata edits without requiring or revealing the saved secret.
    if (b.table === 'api_keys') {
      const supportedAiProviders = ['gemini','nvidia','xkiro','groq','openai','openrouter','sambanova','cohere','cloudflare'];
      if ('provider' in data || !b.id) {
        data.provider = String(data.provider || 'gemini').toLowerCase();
        if (!supportedAiProviders.includes(data.provider)) throw new HttpError(400, 'Choose one of the supported AI providers.');
      }
      if ('key' in data) {
        data.key = String(data.key || '').trim();
        if (!data.key) {
          if (!b.id) throw new HttpError(400, 'Paste the API key.');
          delete data.key;
        }
      } else if (!b.id) {
        throw new HttpError(400, 'Paste the API key.');
      }
      if (!data.label && !b.id) {
        const providerLabels = { gemini: 'Gemini', nvidia: 'NVIDIA NIM', xkiro: 'xKiro', groq: 'Groq', openai: 'OpenAI', openrouter: 'OpenRouter', sambanova: 'SambaNova', cohere: 'Cohere', cloudflare: 'Cloudflare Workers AI' };
        const n = (await count('api_keys', '&provider=eq.' + enc(data.provider))) + 1;
        data.label = (providerLabels[data.provider] || data.provider) + ' Key ' + n;
      }
      if ('priority' in data) data.priority = Number(data.priority) === 0 ? 0 : 100;
      // Any key metadata change can affect provider selection, so refresh the runtime cache.
      keyCache = { at: 0, list: null };
    }
    // Never publish a Community announcement/event without a real HTTPS thumbnail.
    if (['connect_campus_posts','connect_campus_events'].includes(b.table)) {
      const publishing = !b.id || data.is_published === true;
      if (publishing) {
        const image = String(data.image_url || '').trim();
        let parsedImage = null;
        try { parsedImage = new URL(image); } catch (_) {}
        if (!parsedImage || parsedImage.protocol !== 'https:' || !parsedImage.hostname) {
          throw new HttpError(400, 'Add a valid HTTPS thumbnail image before publishing this announcement.');
        }
      }
    }
    // The student site reads "category", so keep it in step with the material type.
    if (b.table === 'materials' && data.material_type && !data.category) data.category = data.material_type;
    // Questions: only keep a diagram that is a plain https image link or a clean SVG.
    if (b.table === 'questions') {
      if ('svg' in data) data.svg = cleanSvg(data.svg);
      if ('image_url' in data) data.image_url = /^https:\/\//i.test(String(data.image_url || '')) ? String(data.image_url).trim() : null;
    }
    async function write(body) {
      if (b.id) {
        if (!isId(String(b.id))) throw new HttpError(400, 'Bad id.');
        await sb('/rest/v1/' + b.table + '?id=eq.' + enc(b.id), { method: 'PATCH', body: body });
        return b.id;
      }
      const r = await sb('/rest/v1/' + b.table, { method: 'POST', body: body, headers: { Prefer: 'return=representation' } });
      return r.data && r.data[0] ? r.data[0].id : null;
    }
    let savedId = null;
    try {
      savedId = await write(data);
    } catch (e) {
      const message = String(e && e.message || '');
      // A missing optional material column is a schema compatibility issue, not a duplicate PDF.
      // Some Supabase projects may not yet have every newer metadata migration applied.
      if (b.table === 'materials' && /schema cache|column .* does not exist|could not find .* column/i.test(message)) {
        const rest = Object.assign({}, data);
        const optional = ['category','material_type','content_fingerprint','drive_file_id','source_url','file_type','duplicate_flag','duplicate_candidates','page_count','size_bytes','file_hash'];
        let retryError = e, saved = false;
        // Retry one missing optional metadata field at a time, in case several migrations are pending.
        for (let attempt = 0; attempt < optional.length; attempt++) {
          const detail = String(retryError && retryError.message || '');
          const match = detail.match(/(?:column|field) ["']?([a-z_][a-z0-9_]*)["']?/i) ||
            detail.match(/["']([a-z_][a-z0-9_]*)["']\s+column/i);
          const missing = match && match[1];
          if (!missing || optional.indexOf(missing) < 0 || !Object.prototype.hasOwnProperty.call(rest, missing)) break;
          delete rest[missing];
          try {
            savedId = await write(rest);
            saved = true;
            break;
          } catch (nextError) {
            retryError = nextError;
            if (!/schema cache|column .* does not exist|could not find .* column/i.test(String(nextError && nextError.message || ''))) break;
          }
        }
        if (!saved) {
          const finalMessage = String(retryError && retryError.message || '');
          if (/23505|duplicate key value|unique constraint/i.test(finalMessage)) {
            throw new HttpError(409, 'This exact document already exists on PRIME CBT. No second material or question-generation job was created.');
          }
          throw retryError;
        }
      } else if (b.table === 'materials' && (/23505|duplicate key value|unique constraint/i.test(message))) {
        throw new HttpError(409, 'This exact document already exists on PRIME CBT. No second material or question-generation job was created.');
      } else if (b.table === 'questions' && ('svg' in data || 'image_url' in data) && /svg|image_url|schema cache/i.test(message)) {
        // The image_url / svg columns have not been added in some database versions: save without them.
        const rest = Object.assign({}, data); delete rest.svg; delete rest.image_url;
        savedId = await write(rest);
      } else if (b.table === 'api_keys' && /duplicate|unique/i.test(message)) {
        throw new HttpError(400, 'This API key is already saved.');
      } else if (b.table === 'pro_packages' && /duplicate|unique/i.test(message)) {
        throw new HttpError(400, 'A package with this name and length already exists.');
      } else throw e;
    }
    // Every new uploaded material is processed in the background. An explicit course
    // selection is honoured; otherwise course inference uses the document content.
    if (b.table === 'materials' && !b.id && savedId && isPdfUrl(String(data.file_url || ''))) {
      try {
        await enqueueMaterialProcessingJob(savedId,false,explicitMaterialCourseId);
      } catch (queueError) {
        console.error('Durable material queue unavailable; using immediate fallback:', queueError && queueError.message || String(queueError));
        background(processUploadedMaterial(savedId, explicitMaterialCourseId));
      }
    }
    return { ok: true, id: savedId };
  },

  async remove(req, res, b) {
    await requireAuth(req);
    const t = tableOf(b.table);
    if (!t.del) throw new HttpError(400, 'This cannot be deleted here.');
    if (!isId(String(b.id))) throw new HttpError(400, 'Bad id.');
    if (b.table === 'pro_packages') {
      const row = ((await sb('/rest/v1/pro_packages?select=id,code&id=eq.' + enc(b.id) + '&limit=1')).data || [])[0];
      if (!row) throw new HttpError(404, 'Package not found.');
      if (['pro_1m','premium_3m'].includes(row.code)) throw new HttpError(409, 'Core Pro and Elite packages cannot be deleted. Hide the package to pause new sales.');
      const [payments, subscribers] = await Promise.all([
        count('pro_payments', '&plan_code=eq.' + enc(row.code)),
        count('profiles', '&plan_code=eq.' + enc(row.code))
      ]);
      if (payments > 0 || subscribers > 0) throw new HttpError(409, 'This package has payment or subscriber history. Hide it instead; historical records must remain intact.');
    }
    await sb('/rest/v1/' + b.table + '?id=eq.' + enc(b.id), { method: 'DELETE' });
    if (b.table === 'api_keys') keyCache = { at: 0, list: null };
    return { ok: true };
  },

  // Question count for every course in ONE request (used by the Questions list and Generate questions).
  // Uses the SQL function question_counts(). If it is missing, it pages through the question list instead.
  async question_counts(req) {
    await requireAuth(req);
    const db = (configCtx.getStore() || {}).DB;
    if (!db) throw new HttpError(503, 'Cloudflare D1 is unavailable.');
    const result = await db.prepare('SELECT course_id, COUNT(*) AS n FROM question_bank GROUP BY course_id').all();
    const counts = {};
    (result.results || []).forEach(function (row) { counts[String(row.course_id)] = Number(row.n) || 0; });
    return { counts: counts };
  },

  // Main-admin-only payment ledger. Never return Paystack access codes or raw gateway payloads.
  async pro_payments_list(req, res, b) {
    await requireAuth(req);
    const limit = Math.min(200, Math.max(1, parseInt(b.limit, 10) || 100));
    const requestedStatus = String(b.status || '').trim().toLowerCase();
    const allowedStatuses = ['success','pending','initiated','failed','abandoned','expired','refunded'];
    if (requestedStatus && allowedStatuses.indexOf(requestedStatus) < 0) throw new HttpError(400, 'Choose a valid payment status.');
    const filter = requestedStatus ? '&status=eq.' + enc(requestedStatus) : '';
    const [paymentRows, refundRows, webhookRows] = await Promise.all([
      sb('/rest/v1/pro_payments?select=id,user_id,reference,plan_code,months,amount_kobo,status,paid_at,created_at,receipt_no,package_name,email_sent_at,channel,currency,verified_at,expires_at,refunded_kobo,updated_at&order=created_at.desc&limit=' + limit + filter),
      sb('/rest/v1/payment_refunds?select=id,payment_id,paystack_refund_id,amount_kobo,status,created_at&order=created_at.desc&limit=100'),
      sb('/rest/v1/payment_webhook_events?select=id,event,reference,error,received_at,processed_at&order=received_at.desc&limit=100')
    ]);
    const statuses = ['success','pending','initiated','failed','abandoned','expired','refunded'];
    const counts = await Promise.all(statuses.map(async function(status) {
      return [status, await safeCount('pro_payments', '&status=eq.' + status)];
    }));
    const byStatus = {};
    counts.forEach(function(entry) { byStatus[entry[0]] = entry[1]; });
    return {
      payments: paymentRows.data || [],
      refunds: refundRows.data || [],
      webhook_events: webhookRows.data || [],
      stats: { total: await safeCount('pro_payments', ''), by_status: byStatus }
    };
  },

  // Prime Pro: the switch, test emails, waitlist and paid counts for the Prime Pro page.
  async pro_get(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/admin_settings?select=key,value&key=in.(premium_launch_mode,pro_mode,elite_semester,premium_preview_emails)')).data || [];
    const set = {};
    rows.forEach(function (r) { set[r.key] = r.value; });
    const unifiedMode = set.premium_launch_mode || set.pro_mode;
    const mode = ['off','test','live'].includes(unifiedMode) ? unifiedMode : 'off';
    const c = await Promise.all([
      countBy('pro_waitlist', 'user_id'),
      countBy('pro_waitlist', 'user_id', '&notified_at=is.null'),
      countBy('pro_payments', 'id', '&status=eq.success')
    ]);
    return {
      mode: mode,
      test_emails: Array.isArray(set.premium_preview_emails) ? set.premium_preview_emails : [],
      waitlist: c[0],
      waitlist_pending: c[1],
      paid: c[2],
      semester: set.elite_semester && typeof set.elite_semester === 'object'
        ? set.elite_semester : { id: null, name: null, active: false, started_at: null, ended_at: null }
    };
  },

  async pro_set_semester(req, res, b) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/admin_settings?select=key,value&key=eq.elite_semester')).data || [];
    const current = rows[0] && rows[0].value && typeof rows[0].value === 'object'
      ? rows[0].value : { id: null, name: null, active: false };
    const now = new Date().toISOString();
    let next;
    if (b.active === true) {
      if (current.active) throw new HttpError(409, 'The current Elite semester is already active. End it before starting another semester.');
      const name = String(b.name || '').trim().slice(0, 100);
      if (!name) throw new HttpError(400, 'Enter a name for the new semester.');
      next = { id: crypto.randomUUID(), name: name, active: true, started_at: now, ended_at: null };
    } else if (b.active === false) {
      if (!current.active || !current.id) throw new HttpError(409, 'There is no active Elite semester to end.');
      const pending = await count('pro_payments',
        '&plan_code=eq.premium_3m&semester_id=eq.' + enc(current.id) +
        '&status=in.(initiated,pending)&expires_at=gt.' + enc(now));
      if (pending > 0) throw new HttpError(409, 'There is an Elite checkout still pending. Wait for the 30-minute payment window to expire, then end the semester.');
      next = Object.assign({}, current, { active: false, ended_at: now });
    } else {
      throw new HttpError(400, 'Choose whether to start or end the Elite semester.');
    }
    await sb('/rest/v1/admin_settings?on_conflict=key', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
      body: { key: 'elite_semester', value: next, updated_at: now }
    });
    return { ok: true, semester: next };
  },

  async pro_extend_subscription(req, res, b) {
    await requireAuth(req);
    const userId = String(b.user_id || '').trim();
    const days = Number(b.days);
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new HttpError(400, 'Enter a valid student User ID.');
    if (!Number.isInteger(days) || days < 1 || days > 3650) throw new HttpError(400, 'Enter an extension between 1 and 3650 days.');
    const rows = (await sb('/rest/v1/subscriptions?select=id,plan_code,ends_at,status,created_at,metadata_json&auth_user_id=eq.' + enc(userId) + '&plan_code=in.(pro,elite)&order=created_at.desc&limit=10')).data || [];
    const subscription = rows[0];
    if (!subscription || !['pro','elite'].includes(subscription.plan_code)) throw new HttpError(404, 'No Pro or Elite subscription was found for that User ID.');
    const base = subscription.ends_at && new Date(subscription.ends_at).getTime() > Date.now() ? new Date(subscription.ends_at) : new Date();
    const expiry = new Date(base.getTime() + days * 86400000).toISOString();
    await sb('/rest/v1/subscriptions?id=eq.' + enc(subscription.id), { method: 'PATCH', body: { ends_at: expiry, status: 'active', updated_at: new Date().toISOString() } });
    return { ok: true, plan_code: (subscription.metadata_json && subscription.metadata_json.package_code) || (subscription.plan_code === 'elite' ? 'premium_3m' : 'pro_1m'), expires_at: expiry, added_days: days };
  },
  async pro_set_mode(req, res, b) {
    await requireAuth(req);
    const mode = b.mode === 'coming_soon' ? 'off' : String(b.mode || '').toLowerCase();
    if (!['off', 'test', 'live'].includes(mode)) throw new HttpError(400, 'Choose OFF, TEST or LIVE for the unified Premium mode.');
    const now = new Date().toISOString();
    for (const key of ['premium_launch_mode', 'pro_mode']) {
      await sb('/rest/v1/admin_settings?on_conflict=key', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
        body: { key: key, value: mode, updated_at: now }
      });
    }
    return { ok: true, mode: mode };
  },

  // PRIME Premium: private preview and public launch are independent of paid entitlements.
  async referral_admin_get(req) {
    await requireAuth(req);
    const [referralResult,codeResult,clickResult,rewardResult,configResult] = await Promise.all([
      sb('/rest/v1/referrals?select=id,referral_code_id,referrer_auth_user_id,referred_auth_user_id,status,registered_at,converted_at,created_at&order=created_at.desc&limit=5000'),
      sb('/rest/v1/referral_codes?select=id,owner_auth_user_id,code,created_at&limit=5000'),
      sb('/rest/v1/referral_clicks?select=referral_code_id,click_count&limit=20000'),
      sb('/rest/v1/referral_rewards?select=id,referral_id,status,reward_points,approved_at,delivered_at,metadata_json&limit=5000'),
      sb('/rest/v1/admin_settings?select=key,value&limit=50')
    ]);
    const rows=referralResult.data||[],codes=codeResult.data||[],clicks=clickResult.data||[],rewards=rewardResult.data||[];
    const codeById=new Map(codes.map(function(row){return[row.id,row];}));
    const rewardByReferral=new Map(rewards.map(function(row){return[row.referral_id,row];}));
    const profiles=[];
    for(let offset=0;offset<5000;offset+=500){
      const page=(await sb('/rest/v1/student_profiles?select=auth_user_id,display_name,email,matriculation_number,department_id,academic_level_id&order=auth_user_id.asc&limit=500&offset='+offset)).data||[];
      profiles.push.apply(profiles,page);
      if(page.length<500)break;
    }
    const profileMap=new Map(profiles.map(function(profile){return[profile.auth_user_id,profile];}));
    const emailMap=new Map(profiles.map(function(profile){return[profile.auth_user_id,profile.email||''];}));
    const clickCounts={};
    clicks.forEach(function(row){const code=codeById.get(row.referral_code_id);if(code)clickCounts[code.code]=(clickCounts[code.code]||0)+(Number(row.click_count)||0);});
    const volumeByReferrerDay={},volumeByReferrer30d={};
    const cutoff30=new Date(Date.now()-30*86400000).toISOString();
    rows.forEach(function(row){
      const date=String(row.registered_at||row.created_at||'');
      const day=date.slice(0,10),key=row.referrer_auth_user_id+'|'+day;
      volumeByReferrerDay[key]=(volumeByReferrerDay[key]||0)+1;
      if(date>=cutoff30)volumeByReferrer30d[row.referrer_auth_user_id]=(volumeByReferrer30d[row.referrer_auth_user_id]||0)+1;
    });
    const settings=Object.fromEntries((configResult.data||[]).map(function(row){return[row.key,row.value];}));
    const totalClicks=clicks.reduce(function(sum,row){return sum+(Number(row.click_count)||0);},0);
    const totalRegistrations=rows.filter(function(row){return !!row.referred_auth_user_id;}).length;
    const totalVerified=rows.filter(function(row){return row.status==='converted';}).length;
    const totalConversions=totalVerified;
    const pendingRewards=rewards.filter(function(row){return row.status==='pending';}).length;
    const deliveredRewards=rewards.filter(function(row){return row.status==='delivered';}).length;
    return {
      stats:{clicks:totalClicks,registrations:totalRegistrations,verified:totalVerified,conversions:totalConversions,conversion_rate:totalRegistrations?Math.round(totalConversions/totalRegistrations*1000)/10:0,pending_rewards:pendingRewards,delivered_rewards:deliveredRewards},
      reward_config:settings.referral_reward_config||{enabled:true,type:'pro_days',value:7,description:'7 days of PRIME CBT Pro'},
      referrals:rows.map(function(row){
        const code=codeById.get(row.referral_code_id)||{},ref=profileMap.get(row.referrer_auth_user_id)||{},user=profileMap.get(row.referred_auth_user_id)||{},reward=rewardByReferral.get(row.id)||{},meta=reward.metadata_json&&typeof reward.metadata_json==='object'?reward.metadata_json:{};
        const date=String(row.registered_at||row.created_at||'');
        return Object.assign({},row,{
          referrer_user_id:row.referrer_auth_user_id,referred_user_id:row.referred_auth_user_id,
          referral_code:code.code||'',verified_at:row.status==='converted'?row.converted_at:null,
          converted_at:row.converted_at,first_payment_id:meta.first_payment_id||null,
          reward_status:reward.status||'not_eligible',reward_type:meta.reward_type||((settings.referral_reward_config||{}).type)||'points',
          reward_value:meta.reward_value||reward.reward_points||0,reward_notes:meta.notes||'',
          reward_approved_at:reward.approved_at||null,reward_delivered_at:reward.delivered_at||null,
          referrer_name:ref.display_name||'Student',referrer_student_id:ref.matriculation_number||'',
          referrer_email:emailMap.get(row.referrer_auth_user_id)||'',
          referred_name:user.display_name||'Student',referred_student_id:user.matriculation_number||'',
          referred_email:emailMap.get(row.referred_auth_user_id)||'',
          clicks:clickCounts[code.code]||0,
          risk_flag:((volumeByReferrerDay[row.referrer_auth_user_id+'|'+date.slice(0,10)]||0)>=5||(volumeByReferrer30d[row.referrer_auth_user_id]||0)>=20)?'high_referral_volume':null
        });
      }),
      codes:codes.map(function(row){const profile=profileMap.get(row.owner_auth_user_id)||{};return{user_id:row.owner_auth_user_id,code:row.code,name:profile.display_name||'Student',student_id:profile.matriculation_number||'',email:emailMap.get(row.owner_auth_user_id)||'',clicks:clickCounts[row.code]||0};})
    };
  },

  async referral_admin_config_set(req,res,b) {
    const actor=await requireAuth(req);
    const type=String(b.type||'pro_days');
    if(!['pro_days','points','benefit'].includes(type))throw new HttpError(400,'Choose a valid referral reward type.');
    const value=Number(b.value);
    if(!Number.isFinite(value)||value<1||value>10000)throw new HttpError(400,'Reward value must be between 1 and 10,000.');
    const config={enabled:b.enabled===true,type:type,value:value,description:String(b.description||'').trim().slice(0,180)};
    const before=((await sb('/rest/v1/admin_settings?select=value&key=eq.referral_reward_config&limit=1')).data||[])[0]?.value||{};
    await sb('/rest/v1/admin_settings?on_conflict=key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:{key:'referral_reward_config',value:config,updated_at:new Date().toISOString()}});
    await sb('/rest/v1/growth_admin_audit',{method:'POST',body:{id:crypto.randomUUID(),actor_email:String(actor.email||'').slice(0,254),actor_role:String(actor.role||'admin'),action:'referral_reward_config_updated',target_type:'referral_config',target_id:'global',previous_state:before,new_state:config}});
    return {ok:true,config:config};
  },

  async referral_admin_reward_update(req,res,b) {
    const actor=await requireAuth(req);
    const referralId=String(b.id||'');
    if(!isId(referralId))throw new HttpError(400,'Choose a valid referral record.');
    const operation=String(b.operation||'');
    const before=((await sb('/rest/v1/referral_rewards?select=id,referral_id,referrer_auth_user_id,reward_points,status,approved_by_auth_user_id,approved_at,delivered_at,metadata_json&referral_id=eq.'+enc(referralId)+'&limit=1')).data||[])[0];
    if(!before)throw new HttpError(404,'No reward record exists for this referral.');
    const meta=before.metadata_json&&typeof before.metadata_json==='object'?before.metadata_json:{};
    const transitions={
      approve:{from:['pending'],to:'approved'},
      reject:{from:['pending','approved'],to:'rejected'},
      deliver:{from:['approved'],to:'delivered'},
      reverse:{from:['pending','approved','delivered'],to:'rejected'}
    };
    const transition=transitions[operation];
    if(!transition)throw new HttpError(400,'Choose approve, reject, deliver or reverse.');
    if(!transition.from.includes(before.status))throw new HttpError(409,'This reward cannot be moved from its current status.');
    const now=new Date().toISOString();
    const notes=String(b.notes||meta.notes||'').trim().slice(0,500);
    const nextMeta=Object.assign({},meta,{notes:notes});
    if(operation==='reverse'){nextMeta.reversed=true;nextMeta.reversed_at=now;}
    const update={status:transition.to,metadata_json:nextMeta};
    if(operation==='approve'){update.approved_by_auth_user_id=actor.id||actor.user_id||null;update.approved_at=now;}
    if(operation==='deliver')update.delivered_at=now;
    await sb('/rest/v1/referral_rewards?id=eq.'+enc(before.id),{method:'PATCH',body:update});
    if(operation==='reject'||operation==='reverse'){
      await sb('/rest/v1/referrals?id=eq.'+enc(referralId),{method:'PATCH',body:{status:'rejected'}});
    }
    const after=Object.assign({},before,update);
    await sb('/rest/v1/growth_admin_audit',{method:'POST',body:{id:crypto.randomUUID(),actor_email:String(actor.email||'').slice(0,254),actor_role:String(actor.role||'admin'),action:'referral_reward_'+operation,target_type:'referral',target_id:referralId,previous_state:before,new_state:after}});
    return {ok:true,reward_status:after.status,delivery_type:meta.reward_type||'points'};
  },

  async checkin_admin_get(req,res,b) {
    await requireAuth(req);
    const rawPeriod=String(b.period||new Date().toISOString().slice(0,7));
    const periodMatch=rawPeriod.match(/^(\d{4}-\d{2})(?:-\d{2})?(?:T.*)?$/);
    if(!periodMatch)throw new HttpError(400,'Choose a valid month.');
    const period=periodMatch[1]+'-01';
    const periodStart=new Date(period+'T00:00:00.000Z');
    if(!Number.isFinite(periodStart.getTime())||periodStart.toISOString().slice(0,10)!==period)throw new HttpError(400,'Choose a valid month.');
    const periodEnd=new Date(Date.UTC(periodStart.getUTCFullYear(),periodStart.getUTCMonth()+1,1)).toISOString().slice(0,10);
    const last30=new Date(new Date(periodEnd+'T00:00:00.000Z').getTime()-30*86400000).toISOString().slice(0,10);
    const queryStart=period<last30?period:last30;
    const workerEnv=configCtx.getStore()||{};
    if(!workerEnv.DB)throw new HttpError(503,'D1 is not available for check-in analytics.');
    const statsRow=await workerEnv.DB.prepare(`
      SELECT
        SUM(CASE WHEN checkin_date >= ? AND checkin_date < ? THEN 1 ELSE 0 END) AS total_checkins,
        COALESCE(SUM(CASE WHEN checkin_date >= ? AND checkin_date < ? THEN points_awarded ELSE 0 END),0) AS total_points,
        COUNT(DISTINCT CASE WHEN checkin_date >= ? AND checkin_date < ? THEN auth_user_id END) AS active_users,
        SUM(CASE WHEN checkin_date >= ? AND checkin_date < ? THEN 1 ELSE 0 END) AS checkins_30_days,
        COUNT(DISTINCT CASE WHEN checkin_date >= ? AND checkin_date < ? THEN auth_user_id END) AS active_users_30_days
      FROM daily_checkins
      WHERE checkin_date >= ? AND checkin_date < ?
    `).bind(period,periodEnd,period,periodEnd,period,periodEnd,last30,periodEnd,last30,periodEnd,queryStart,periodEnd).first();
    const leaderboardResult=await workerEnv.DB.prepare(`
      WITH user_dates AS (
        SELECT DISTINCT auth_user_id, checkin_date FROM daily_checkins
      ),
      streak_islands AS (
        SELECT auth_user_id, checkin_date,
               julianday(checkin_date) - ROW_NUMBER() OVER (PARTITION BY auth_user_id ORDER BY checkin_date) AS streak_group
        FROM user_dates
      ),
      streaks AS (
        SELECT auth_user_id, COUNT(*) AS streak_length
        FROM streak_islands
        GROUP BY auth_user_id, streak_group
      ),
      best_streaks AS (
        SELECT auth_user_id, MAX(streak_length) AS longest_streak
        FROM streaks
        GROUP BY auth_user_id
      )
      SELECT d.auth_user_id AS user_id, COUNT(*) AS checkins,
             COALESCE(SUM(d.points_awarded),0) AS points, MAX(d.checkin_date) AS last_checkin,
             COALESCE(MAX(best.longest_streak),0) AS longest_streak
      FROM daily_checkins d
      LEFT JOIN best_streaks best ON best.auth_user_id=d.auth_user_id
      WHERE d.checkin_date >= ? AND d.checkin_date < ?
      GROUP BY d.auth_user_id
      ORDER BY checkins DESC, points DESC
      LIMIT 100
    `).bind(period,periodEnd).all();
    const leaderboard=leaderboardResult.results||[];
    const [awardResult,configResult]=await Promise.all([
      sb('/rest/v1/daily_checkin_reward_awards?select=id,user_id,reward_period,reward_title,notes,status,created_by,created_at,delivered_at&reward_period=eq.'+enc(period)+'&order=created_at.desc&limit=500'),
      sb('/rest/v1/admin_settings?select=value&key=eq.daily_checkin_config&limit=1')
    ]);
    const profiles=[];
    for(let offset=0;offset<5000;offset+=500){
      const page=(await sb('/rest/v1/student_profiles?select=auth_user_id,display_name,email,matriculation_number,department_id,academic_level_id&order=auth_user_id.asc&limit=500&offset='+offset)).data||[];
      profiles.push.apply(profiles,page);
      if(page.length<500)break;
    }
    const profileMap=new Map(profiles.map(function(row){return[row.auth_user_id,row];}));
    const rows=leaderboard.map(function(entry){
      const profile=profileMap.get(entry.user_id)||{};
      return Object.assign({},entry,{name:profile.display_name||'Student',student_id:profile.matriculation_number||'',department:profile.department_id||'',level:profile.academic_level_id||'',email:profile.email||''});
    });
    const configRow=(configResult.data||[])[0]||{};
    return {
      config:configRow.value||{enabled:true,points_per_checkin:10,monthly_rewards_enabled:false,monthly_reward_description:'Monthly consistency reward'},
      stats:{total_checkins:Number(statsRow&&statsRow.total_checkins)||0,total_points:Number(statsRow&&statsRow.total_points)||0,active_users:Number(statsRow&&statsRow.active_users)||0,checkins_30_days:Number(statsRow&&statsRow.checkins_30_days)||0,active_users_30_days:Number(statsRow&&statsRow.active_users_30_days)||0},
      leaderboard:rows,
      awards:awardResult.data||[]
    };
  },

  async checkin_admin_config_set(req,res,b) {
    const actor=await requireAuth(req);
    const points=Math.max(1,Math.min(10000,Math.floor(Number(b.points_per_day)||0)));
    if(!points)throw new HttpError(400,'Daily points must be between 1 and 10,000.');
    const config={points_per_day:points,monthly_rewards_enabled:b.monthly_rewards_enabled===true,monthly_reward_description:String(b.monthly_reward_description||'').trim().slice(0,180)};
    const before=((await sb('/rest/v1/admin_settings?select=value&key=eq.daily_checkin_config&limit=1')).data||[])[0]?.value||{};
    await sb('/rest/v1/admin_settings?on_conflict=key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:{key:'daily_checkin_config',value:config,updated_at:new Date().toISOString()}});
    await sb('/rest/v1/growth_admin_audit',{method:'POST',body:{id:crypto.randomUUID(),actor_email:String(actor.email||'').slice(0,254),actor_role:String(actor.role||'admin'),action:'daily_checkin_config_updated',target_type:'checkin_config',target_id:'global',previous_state:before,new_state:config}});
    return {ok:true,config:config};
  },

  async checkin_admin_award(req,res,b) {
    const actor=await requireAuth(req);
    const userId=String(b.user_id||''), period=String(b.reward_period||''), title=String(b.reward_title||'').trim();
    if(!isId(userId))throw new HttpError(400,'Choose a valid student.');
    if(!/^\d{4}-\d{2}-01$/.test(period))throw new HttpError(400,'Reward period must be the first day of a month.');
    if(title.length<3||title.length>120)throw new HttpError(400,'Enter a reward title between 3 and 120 characters.');
    const profile=((await sb('/rest/v1/student_profiles?select=auth_user_id&auth_user_id=eq.'+enc(userId)+'&limit=1')).data||[])[0];
    if(!profile)throw new HttpError(404,'Student profile not found.');
    const created=(await sb('/rest/v1/daily_checkin_reward_awards',{method:'POST',headers:{Prefer:'return=representation'},body:{id:crypto.randomUUID(),user_id:userId,reward_period:period,reward_title:title,notes:String(b.notes||'').trim().slice(0,300),created_by:String(actor.email||'admin').slice(0,254)}})).data||[];
    const row=created[0]||null;
    await sb('/rest/v1/growth_admin_audit',{method:'POST',body:{id:crypto.randomUUID(),actor_email:String(actor.email||'').slice(0,254),actor_role:String(actor.role||'admin'),action:'daily_checkin_reward_awarded',target_type:'checkin_award',target_id:String(row?.id||''),previous_state:{},new_state:row||{user_id:userId,reward_period:period,reward_title:title}}});
    return {ok:true,award:row};
  },

  async checkin_admin_award_delivered(req,res,b) {
    const actor=await requireAuth(req),id=String(b.id||'');
    if(!isId(id))throw new HttpError(400,'Choose a valid reward award.');
    const before=((await sb('/rest/v1/daily_checkin_reward_awards?select=*&id=eq.'+enc(id)+'&limit=1')).data||[])[0];
    if(!before)throw new HttpError(404,'Reward award not found.');
    if(before.status==='delivered')return {ok:true,already:true};
    const after={status:'delivered',delivered_at:new Date().toISOString()};
    await sb('/rest/v1/daily_checkin_reward_awards?id=eq.'+enc(id),{method:'PATCH',body:after});
    await sb('/rest/v1/growth_admin_audit',{method:'POST',body:{id:crypto.randomUUID(),actor_email:String(actor.email||'').slice(0,254),actor_role:String(actor.role||'admin'),action:'daily_checkin_reward_delivered',target_type:'checkin_award',target_id:id,previous_state:before,new_state:after}});
    return {ok:true};
  },

  async premium_get(req) {
    await requireAuth(req);
    const keys = 'premium_launch_mode,pro_mode,premium_preview_emails,premium_feature_flags,premium_plan_features,premium_popup_enabled,premium_usage_limits';
    const rows = (await sb('/rest/v1/admin_settings?select=key,value&key=in.(' + keys + ')')).data || [];
    const values = {};
    rows.forEach(function (r) { values[r.key] = r.value; });
    const launchMode = values.premium_launch_mode === 'private' ? 'test' : (values.premium_launch_mode || 'off');
    const previewEmails = Array.isArray(values.premium_preview_emails) ? values.premium_preview_emails : [];
    return {
      launch_mode: launchMode,
      payment_mode: values.pro_mode === 'test' ? 'test' : values.pro_mode === 'live' ? 'live' : 'off',
      preview_emails: Array.from(new Set(previewEmails.map(function (email) { return String(email || '').trim().toLowerCase(); }).filter(Boolean))),
      feature_flags: values.premium_feature_flags && typeof values.premium_feature_flags === 'object' ? values.premium_feature_flags : {},
      plan_features: values.premium_plan_features && typeof values.premium_plan_features === 'object' ? values.premium_plan_features : defaultPremiumPlanFeatures(),
      popup_enabled: values.premium_popup_enabled === true,
      usage_limits: values.premium_usage_limits && typeof values.premium_usage_limits === 'object' ? values.premium_usage_limits : {},
      recent_usage: ((await sb('/rest/v1/ai_usage_events?select=id,auth_user_id,feature_key,outcome,created_at,metadata_json&order=created_at.desc&limit=150')).data || []).map(function (event) { const meta = event.metadata_json && typeof event.metadata_json === 'object' ? event.metadata_json : {}; return { id:event.id, user_id:event.auth_user_id, feature_key:event.feature_key, plan_tier:meta.plan_tier || 'basic', outcome:event.outcome, created_at:event.created_at }; })
    };
  },

  // Phase 6: administrator-only Premium performance analytics. Revenue includes verified successful payments only.
  async premium_analytics(req) {
    await requireAuth(req);
    const now = Date.now();
    const since30 = new Date(now - 30 * 86400000).toISOString();
    const monthStart = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() - 11, 1)).toISOString();
    const [pendingPayments, initiatedPayments, failedPayments, refundedPayments, usageCount] = await Promise.all([
      safeCount('pro_payments', '&status=eq.pending'),
      safeCount('pro_payments', '&status=eq.initiated'),
      safeCount('pro_payments', '&status=eq.failed'),
      safeCount('pro_payments', '&status=eq.refunded'),
      safeCount('ai_usage_events', '&created_at=gte.' + enc(since30))
    ]);

    const profiles = [];
    for (let offset = 0; offset < 5000; offset += 500) {
      const page = (await sb('/rest/v1/subscriptions?select=auth_user_id,plan_code,ends_at,status,created_at,metadata_json&plan_code=in.(pro,elite)&order=created_at.desc&limit=500&offset=' + offset)).data || [];
      profiles.push.apply(profiles, page.map(function (row) { return { id:row.auth_user_id, plan:'pro', plan_code:(row.metadata_json && row.metadata_json.package_code) || (row.plan_code === 'elite' ? 'premium_3m' : 'pro_1m'), plan_expires_at:row.ends_at, status:row.status }; }));
      if (page.length < 500) break;
    }
    const latestProfiles = new Map();
    profiles.forEach(function (profile) { if (profile.id && !latestProfiles.has(profile.id)) latestProfiles.set(profile.id, profile); });
    profiles.length = 0;
    profiles.push.apply(profiles, Array.from(latestProfiles.values()));
    let activeSubscribers = 0, expiredSubscribers = 0;
    profiles.forEach(function (profile) {
      const expiry = profile.plan_expires_at ? Date.parse(profile.plan_expires_at) : 0;
      if (!expiry || expiry > now) activeSubscribers++;
      else expiredSubscribers++;
    });

    const monthly = {};
    const packages = {};
    let grossRevenueKobo = 0, successfulPayments = 0, paymentOffset = 0, revenueComplete = true;
    while (paymentOffset < 20000) {
      const page = (await sb('/rest/v1/pro_payments?select=amount_kobo,plan_code,package_name,paid_at,verified_at,created_at&status=eq.success&order=created_at.asc&limit=1000&offset=' + paymentOffset)).data || [];
      page.forEach(function (payment) {
        const amount = Math.max(0, Number(payment.amount_kobo) || 0);
        grossRevenueKobo += amount;
        successfulPayments++;
        const paidDate = payment.paid_at || payment.verified_at || payment.created_at;
        if (paidDate) {
          const d = new Date(paidDate);
          if (!Number.isNaN(d.getTime()) && d.toISOString() >= monthStart) {
            const key = d.toISOString().slice(0, 7);
            monthly[key] = (monthly[key] || 0) + amount;
          }
        }
        const packageName = String(payment.package_name || payment.plan_code || 'Unspecified package').slice(0, 80);
        packages[packageName] = (packages[packageName] || 0) + amount;
      });
      paymentOffset += page.length;
      if (page.length < 1000) break;
    }
    if (paymentOffset >= 20000) revenueComplete = false;

    const usage = [];
    for (let offset = 0; offset < 5000; offset += 500) {
      const page = (await sb('/rest/v1/ai_usage_events?select=auth_user_id,feature_key,created_at,metadata_json&created_at=gte.' + enc(since30) + '&order=created_at.desc&limit=500&offset=' + offset)).data || [];
      usage.push.apply(usage, page.map(function (event) { const meta = event.metadata_json && typeof event.metadata_json === 'object' ? event.metadata_json : {}; return { user_id:event.auth_user_id, feature_key:event.feature_key, plan_tier:meta.plan_tier || 'basic', created_at:event.created_at }; }));
      if (page.length < 500) break;
    }
    const featureUsage = {}, planUsage = {}, usageUsers = new Set();
    usage.forEach(function (event) {
      const feature = String(event.feature_key || 'unknown');
      const plan = String(event.plan_tier || 'basic');
      featureUsage[feature] = (featureUsage[feature] || 0) + 1;
      planUsage[plan] = (planUsage[plan] || 0) + 1;
      if (event.user_id) usageUsers.add(event.user_id);
    });
    const audit = (await sb('/rest/v1/premium_subscription_audit?select=id,actor_email,actor_role,action,target_user_id,previous_state,new_state,created_at&order=created_at.desc&limit=100')).data || [];
    const statusCounts = {
      pending: pendingPayments,
      initiated: initiatedPayments,
      failed: failedPayments,
      refunded: refundedPayments
    };
    return {
      subscribers: { active: activeSubscribers, expired: expiredSubscribers, scanned: profiles.length, complete: profiles.length < 5000 },
      payments: { pending: pendingPayments + initiatedPayments, failed: failedPayments, refunded: refundedPayments, successful: successfulPayments, gross_revenue_kobo: grossRevenueKobo, revenue_complete: revenueComplete, by_status: statusCounts },
      monthly_revenue: Object.keys(monthly).sort().map(function (key) { return { month: key, amount_kobo: monthly[key] }; }),
      revenue_by_package: Object.keys(packages).map(function (key) { return { package: key, amount_kobo: packages[key] }; }).sort(function (a,b) { return b.amount_kobo - a.amount_kobo; }),
      usage: { events_30d: usageCount, sampled_events: usage.length, complete: usage.length < 5000, unique_users: usageUsers.size, by_feature: Object.keys(featureUsage).map(function (key) { return { feature: key, count: featureUsage[key] }; }).sort(function (a,b) { return b.count - a.count; }), by_plan: planUsage },
      audit: audit
    };
  },

  async premium_admin_audit_list(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/premium_subscription_audit?select=id,actor_email,actor_role,action,target_user_id,target_email,previous_state,new_state,created_at&order=created_at.desc&limit=250')).data || [];
    return { audit: rows.map(function (row) { return Object.assign({}, row, { category:'subscription', target_type:'user', target_id:row.target_user_id || '' }); }) };
  },

  async premium_subscribers_list(req) {
    await requireAuth(req);
    const [paymentRows, auditRows] = await Promise.all([
      sb('/rest/v1/pro_payments?select=id,user_id,reference,plan_code,package_name,amount_kobo,status,paid_at,created_at,expires_at,receipt_no&order=created_at.desc&limit=1000'),
      sb('/rest/v1/premium_subscription_audit?select=id,actor_email,actor_role,action,target_user_id,previous_state,new_state,created_at&order=created_at.desc&limit=200')
    ]);
    const payments = paymentRows.data || [];
    const paymentUserIds = new Set(payments.map(function (payment) { return payment.user_id; }).filter(Boolean));
    const profiles = [];
    for (let offset = 0; offset < 5000; offset += 500) {
      const page = (await sb('/rest/v1/student_profiles?select=auth_user_id,display_name,matriculation_number,department_id,institution_id,created_at,metadata_json&order=auth_user_id.asc&limit=500&offset=' + offset)).data || [];
      profiles.push.apply(profiles, page);
      if (page.length < 500) break;
    }
    const subscriptions = [];
    for (let offset = 0; offset < 5000; offset += 500) {
      const page = (await sb('/rest/v1/subscriptions?select=auth_user_id,plan_code,ends_at,status,created_at,metadata_json&plan_code=in.(pro,elite)&order=created_at.desc&limit=500&offset=' + offset)).data || [];
      subscriptions.push.apply(subscriptions, page);
      if (page.length < 500) break;
    }
    const latestSubscription = new Map();
    subscriptions.forEach(function (row) { if (row.auth_user_id && !latestSubscription.has(row.auth_user_id)) latestSubscription.set(row.auth_user_id,row); });
    const candidates = profiles.map(function (profile) {
      const subscription = latestSubscription.get(profile.auth_user_id);
      return {
        id:profile.auth_user_id, full_name:profile.display_name || '', plan:subscription ? 'pro' : 'basic',
        plan_code:subscription ? ((subscription.metadata_json && subscription.metadata_json.package_code) || (subscription.plan_code === 'elite' ? 'premium_3m' : 'pro_1m')) : '', plan_expires_at:subscription ? subscription.ends_at : null,
        student_id:profile.matriculation_number || '', department:profile.department_id || '',
        institution:profile.institution_id || '', created_at:profile.created_at || null
      };
    }).filter(function (profile) { return profile.plan === 'pro' || paymentUserIds.has(profile.id); });
    const latestAuditByUser = {};
    (auditRows.data || []).forEach(function (entry) {
      if (entry.target_user_id && !latestAuditByUser[entry.target_user_id]) latestAuditByUser[entry.target_user_id] = entry;
    });
    const usersById = {};
    for (let page = 1; page <= 10; page++) {
      const usersResult = await sb('/auth/v1/admin/users?per_page=1000&page=' + page);
      const users = usersResult.data && usersResult.data.users || [];
      users.forEach(function (user) { usersById[user.id] = user; });
      if (users.length < 1000) break;
    }
    const subscribers = candidates.map(function (profile) {
      const user = usersById[profile.id] || {};
      const meta = user.user_metadata || {};
      const expiry = profile.plan_expires_at ? new Date(profile.plan_expires_at).getTime() : 0;
      const matchingPayments = payments.filter(function (payment) { return payment.user_id === profile.id; });
      return {
        user_id: profile.id, name: profile.full_name || meta.full_name || meta.name || '',
        email: user.email || '', student_id: profile.student_id || '',
        department: profile.department || '', institution: profile.institution || '',
        plan: profile.plan || 'basic', plan_code: profile.plan_code || '',
        expires_at: profile.plan_expires_at || null, created_at: profile.created_at || user.created_at || null,
        status: profile.plan === 'pro' && (!expiry || expiry > Date.now()) ? 'active'
          : profile.plan === 'pro' ? 'expired'
          : matchingPayments[0] && ['pending','initiated'].includes(matchingPayments[0].status) ? 'pending'
          : latestAuditByUser[profile.id] && latestAuditByUser[profile.id].action === 'revoke' ? 'cancelled'
          : matchingPayments[0] && ['refunded','abandoned','expired','failed'].includes(matchingPayments[0].status) ? 'cancelled'
          : 'inactive',
        payment_count: matchingPayments.length, latest_payment: matchingPayments[0] || null
      };
    });
    return { subscribers: subscribers, payments: payments, audit: auditRows.data || [] };
  },
  async premium_subscription_update(req, res, b) {
    const actor = await requireAuth(req);
    let userId = String(b.user_id || '').trim();
    let action = String(b.operation || '').trim();
    if (action === 'assign_by_email') {
      const target = await findAuthUserByEmail(String(b.email || '').trim().toLowerCase());
      if (!target) throw new HttpError(404, 'No registered PRIME CBT account was found with that email.');
      userId = target.id;
      action = 'assign';
    }
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new HttpError(400, 'Choose a valid subscriber account.');
    if (!['assign','extend','revoke'].includes(action)) throw new HttpError(400, 'Choose assign, extend or revoke.');
    const profile = (await listD1StudentProfilesByIds([userId]))[0];
    if (!profile) throw new HttpError(404, 'Student profile not found.');
    const rows = (await sb('/rest/v1/subscriptions?select=id,auth_user_id,plan_code,status,starts_at,ends_at,source,metadata_json,created_at&auth_user_id=eq.' + enc(userId) + '&plan_code=in.(pro,elite)&order=created_at.desc&limit=20')).data || [];
    const current = rows.find(function (row) { return ['active','expired','past_due'].includes(row.status); }) || rows[0] || null;
    const now = new Date();
    const nowIso = now.toISOString();
    const currentMeta = current && current.metadata_json && typeof current.metadata_json === 'object' ? current.metadata_json : {};
    const previousState = current ? {
      plan: current.plan_code, plan_code: currentMeta.package_code || (current.plan_code === 'elite' ? 'premium_3m' : 'pro_1m'),
      status: current.status, plan_expires_at: current.ends_at || null
    } : { plan:'basic', plan_code:null, status:'inactive', plan_expires_at:null };
    let nextState;
    if (action === 'assign') {
      const packageCode = String(b.plan_code || '');
      const months = packageCode === 'pro_1m' ? 1 : packageCode === 'premium_3m' ? 3 : 0;
      if (!months) throw new HttpError(400, 'Choose the existing Pro (1 month) or Elite (3 months) package.');
      const planCode = packageCode === 'pro_1m' ? 'pro' : 'elite';
      const expiry = new Date(now.getTime() + months * 30 * 86400000).toISOString();
      if (current && current.status === 'active') {
        await sb('/rest/v1/subscriptions?id=eq.' + enc(current.id), { method:'PATCH', body:{ status:'cancelled', ends_at:nowIso, updated_at:nowIso } });
      }
      const metadata = { package_code:packageCode, assigned_by:String(actor.email || actor.name || 'administrator').slice(0,254), assigned_at:nowIso, assignment_source:'admin' };
      await sb('/rest/v1/subscriptions', { method:'POST', body:{
        id:crypto.randomUUID(), auth_user_id:userId, plan_code:planCode, status:'active',
        starts_at:nowIso, ends_at:expiry, source:'admin', external_reference:null,
        created_at:nowIso, updated_at:nowIso, metadata_json:metadata
      }});
      nextState = { plan:planCode, plan_code:packageCode, status:'active', plan_expires_at:expiry };
    } else if (action === 'extend') {
      const days = Number(b.days);
      if (!current || !['pro','elite'].includes(current.plan_code)) throw new HttpError(409, 'Only an existing Pro or Elite subscription can be extended. Assign a package to reactivate access.');
      if (!Number.isInteger(days) || days < 1 || days > 3650) throw new HttpError(400, 'Enter an extension between 1 and 3650 days.');
      const base = current.ends_at && new Date(current.ends_at).getTime() > now.getTime() ? new Date(current.ends_at) : now;
      const expiry = new Date(base.getTime() + days * 86400000).toISOString();
      await sb('/rest/v1/subscriptions?id=eq.' + enc(current.id), { method:'PATCH', body:{ status:'active', ends_at:expiry, updated_at:nowIso } });
      nextState = { plan:current.plan_code, plan_code:currentMeta.package_code || (current.plan_code === 'elite' ? 'premium_3m' : 'pro_1m'), status:'active', plan_expires_at:expiry };
    } else {
      if (!current || !['pro','elite'].includes(current.plan_code)) throw new HttpError(409, 'This account does not have a Pro or Elite subscription to revoke.');
      await sb('/rest/v1/subscriptions?id=eq.' + enc(current.id), { method:'PATCH', body:{ status:'revoked', ends_at:nowIso, updated_at:nowIso } });
      nextState = { plan:'basic', plan_code:null, status:'revoked', plan_expires_at:null };
    }
    const authUsers = await sb('/auth/v1/admin/users?per_page=1000&page=1');
    const target = (authUsers.data && authUsers.data.users || []).find(function (user) { return user.id === userId; });
    await sb('/rest/v1/premium_subscription_audit', {
      method:'POST', body:{
        actor_email:String(actor.email || actor.name || (actor.role === 'main' ? 'Main administrator' : 'Sub-admin')).slice(0,254),
        actor_role:String(actor.role || 'admin').slice(0,40), action:action,
        target_user_id:userId, target_email:String(target && target.email || '').slice(0,254),
        previous_state:previousState, new_state:nextState, created_at:nowIso
      }
    });
    return { ok:true, operation:action, user_id:userId, subscription:nextState };
  },
  async premium_unlimited_list(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/premium_unlimited_users?select=user_id,email,granted_at&order=granted_at.desc&limit=500')).data || [];
    return { users: rows };
  },

  async premium_unlimited_grant(req, res, b) {
    await requireAuth(req);
    const email = String(b.email || '').trim().toLowerCase();
    const user = await findAuthUserByEmail(email);
    if (!user) throw new HttpError(404, 'No registered PRIME CBT account was found with that email.');
    const profile = (await listD1StudentProfilesByIds([user.id]))[0];
    if (!profile) throw new HttpError(404, 'This account is not registered as a PRIME CBT student.');
    const grantedAt = new Date().toISOString();
    const saved = (await sb('/rest/v1/premium_unlimited_users?on_conflict=user_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: { user_id: user.id, email: email, granted_at: grantedAt }
    })).data || [];
    return { ok: true, user_id: user.id, email: email, granted_at: saved[0] && saved[0].granted_at || grantedAt };
  },

  async premium_unlimited_revoke(req, res, b) {
    await requireAuth(req);
    const userId = String(b.user_id || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new HttpError(400, 'Choose a valid unlimited-access user.');
    await sb('/rest/v1/premium_unlimited_users?user_id=eq.' + enc(userId), { method: 'DELETE' });
    return { ok: true, user_id: userId };
  },

  async premium_test_account_add(req, res, b) {
    await requireAuth(req);
    const email = String(b.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid student email address.');
    // Accept every registered Supabase Auth account, including Google OAuth users.
    // Use the shared paginated Auth lookup; sb() wraps the response in { data, res }.
    // Fail closed: if the Auth lookup fails, do not write either allowlist.
    const registeredUser = await findAuthUserByEmail(email);
    if (!registeredUser) throw new HttpError(404, 'This email is not registered on PRIME CBT. Ask the student to create an account before adding it as a test account.');
    const keys = 'premium_preview_emails';
    const rows = (await sb('/rest/v1/admin_settings?select=key,value&key=in.(' + keys + ')')).data || [];
    const values = {};
    rows.forEach(function (row) { values[row.key] = Array.isArray(row.value) ? row.value : []; });
    const current = Array.from(new Set((values.premium_preview_emails || [])
      .map(function (value) { return String(value || '').trim().toLowerCase(); }).filter(Boolean)));
    const alreadyApproved = current.includes(email);
    if (!alreadyApproved && current.length >= 500) throw new HttpError(400, 'The test-account list has reached its 500-account limit.');
    const updated = alreadyApproved ? current : current.concat(email);
    const now = new Date().toISOString();
    for (const key of ['premium_preview_emails']) {
      await sb('/rest/v1/admin_settings?on_conflict=key', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
        body: { key: key, value: updated, updated_at: now }
      });
    }
    return { ok: true, email: email, added: !alreadyApproved, test_emails: updated };
  },

  async premium_test_account_remove(req, res, b) {
    await requireAuth(req);
    const email = String(b.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Choose a valid test-account email.');
    const keys = 'premium_preview_emails';
    const rows = (await sb('/rest/v1/admin_settings?select=key,value&key=in.(' + keys + ')')).data || [];
    const values = {};
    rows.forEach(function (row) { values[row.key] = Array.isArray(row.value) ? row.value : []; });
    const updated = Array.from(new Set((values.premium_preview_emails || [])
      .map(function (value) { return String(value || '').trim().toLowerCase(); }).filter(function (value) { return value && value !== email; })));
    const now = new Date().toISOString();
    for (const key of ['premium_preview_emails']) {
      await sb('/rest/v1/admin_settings?on_conflict=key', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
        body: { key: key, value: updated, updated_at: now }
      });
    }
    return { ok: true, email: email, test_emails: updated };
  },

  async premium_set(req, res, b) {
    await requireAuth(req);
    // OFF locks every Premium feature and disables checkout. TEST is limited to approved testers.
    // LIVE opens Premium to all students; payment routing remains independently configured.
    const requestedMode = b.launch_mode === 'private' ? 'test' : String(b.launch_mode || 'off').toLowerCase();
    if (!['off', 'test', 'live'].includes(requestedMode)) throw new HttpError(400, 'Premium access can only be OFF, TEST or LIVE.');
    const launchMode = requestedMode;
    // The tester allowlist is independent of the public Premium launch. Only
    // TEST mode edits/validates it; LIVE and OFF must never require a tester email.
    const currentPreviewRows = (await sb('/rest/v1/admin_settings?select=value&key=eq.premium_preview_emails&limit=1')).data || [];
    const currentPreviewEmails = Array.isArray(currentPreviewRows[0] && currentPreviewRows[0].value)
      ? currentPreviewRows[0].value.map(function (email) { return String(email || '').trim().toLowerCase(); }).filter(Boolean)
      : [];
    let cleanEmails = currentPreviewEmails;
    if (launchMode === 'test') {
      const emails = Array.isArray(b.preview_emails) ? b.preview_emails : [];
      if (emails.length > 500) throw new HttpError(400, 'You can allow up to 500 approved test accounts.');
      cleanEmails = Array.from(new Set(emails.map(function (email) { return String(email || '').trim().toLowerCase(); }).filter(Boolean)));
      if (cleanEmails.some(function (email) { return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); })) {
        throw new HttpError(400, 'Enter valid email addresses for approved test accounts.');
      }
    }
    const inputFlags = b.feature_flags && typeof b.feature_flags === 'object' ? b.feature_flags : {};
    const flags = {};
    PREMIUM_FEATURE_KEYS.forEach(function (key) { flags[key] = inputFlags[key] === true; });
    ['unlimited_practice', 'full_mock_exams', 'advanced_practice_modes'].forEach(function (key) { flags[key] = true; });

    const defaults = defaultPremiumPlanFeatures();
    const inputPlans = b.plan_features && typeof b.plan_features === 'object' ? b.plan_features : defaults;
    const planFeatures = {};
    ['basic', 'pro', 'elite'].forEach(function (plan) {
      planFeatures[plan] = {};
      PREMIUM_FEATURE_KEYS.forEach(function (key) {
        planFeatures[plan][key] = ['unlimited_practice', 'full_mock_exams', 'advanced_practice_modes'].includes(key)
          ? true : !!(inputPlans[plan] && inputPlans[plan][key] === true);
      });
    });
    const popupEnabled = b.popup_enabled === true;
    const inputUsageLimits = b.usage_limits && typeof b.usage_limits === 'object' ? b.usage_limits : {};
    const usageLimits = {};
    ['basic','pro','elite'].forEach(function (plan) {
      const planInput = inputUsageLimits[plan] && typeof inputUsageLimits[plan] === 'object' ? inputUsageLimits[plan] : {};
      usageLimits[plan] = {};
      PREMIUM_METERED_FEATURE_KEYS.forEach(function (feature) {
        const rule = planInput[feature];
        if (feature === 'ai' && (!rule || typeof rule !== 'object' || rule.limit === '' || rule.limit === undefined)) {
          usageLimits[plan][feature] = { limit: null, period: 'day' };
          return;
        }
        if (!rule || typeof rule !== 'object' || rule.limit === '' || rule.limit === undefined) return;
        if (feature === 'ai' && rule.limit === null) {
          usageLimits[plan][feature] = { limit: null, period: 'day' };
          return;
        }
        const limit = Number(rule.limit);
        if (!Number.isInteger(limit) || limit < 0 || limit > 10000) throw new HttpError(400, 'Usage limits must be whole numbers between 0 and 10,000.');
        const period = feature === 'ai' ? 'day' : (rule.period === 'month' ? 'month' : 'day');
        usageLimits[plan][feature] = { limit: limit, period: period };
      });
    });
    const now = new Date().toISOString();
    const rowsToSave = [
      { key: 'premium_feature_flags', value: flags },
      { key: 'premium_plan_features', value: planFeatures },
      { key: 'premium_popup_enabled', value: popupEnabled },
      { key: 'premium_usage_limits', value: usageLimits },
      { key: 'premium_launch_mode', value: launchMode }
    ];
    // Keep Paystack's global TEST/LIVE environment independent from Premium
    // visibility. Account-level routing still decides which users use LIVE keys.
    if (launchMode === 'test') rowsToSave.unshift({ key: 'premium_preview_emails', value: cleanEmails });
    for (const row of rowsToSave) {
      await sb('/rest/v1/admin_settings?on_conflict=key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: { key: row.key, value: row.value, updated_at: now }
      });
    }
    return { ok: true, launch_mode: launchMode, preview_emails: cleanEmails, feature_flags: flags, plan_features: planFeatures, popup_enabled: popupEnabled, usage_limits: usageLimits };
  },

  // Theme rollout is independent of the theme styling itself. It starts in private test mode.
  async theme_rollout_get(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/admin_settings?select=value,updated_at&key=eq.theme_rollout_mode&limit=1')).data || [];
    const row = rows[0] || {};
    return { mode: ['off', 'test', 'live'].includes(row.value) ? row.value : 'test', preview_email: 'imodumicheal519@gmail.com', updated_at: row.updated_at || null };
  },

  async theme_rollout_set(req, res, b) {
    await requireAuth(req);
    const mode = String(b.mode || '').toLowerCase();
    if (!['off', 'test', 'live'].includes(mode)) throw new HttpError(400, 'Choose OFF, TEST or LIVE for the theme rollout.');
    const now = new Date().toISOString();
    await sb('/rest/v1/admin_settings?on_conflict=key', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
      body: { key: 'theme_rollout_mode', value: mode, updated_at: now }
    });
    return { ok: true, mode: mode, preview_email: 'imodumicheal519@gmail.com', updated_at: now };
  },

  // Private preview rollout for the new staff-role system and PRIME CONNECT.
  async build_rollout_get(req) {
    await requireAuth(req);
    const keys = 'role_system_visibility_mode,role_system_test_emails,connect_visibility_mode,connect_preview_emails';
    const rows = (await sb('/rest/v1/admin_settings?select=key,value,updated_at&key=in.(' + keys + ')')).data || [];
    const values = {};
    rows.forEach(function (r) { values[r.key] = r.value; });
    return {
      role_system_mode: values.role_system_visibility_mode || 'test',
      role_system_test_emails: Array.isArray(values.role_system_test_emails) ? values.role_system_test_emails : ['imodumicheal519@gmail.com'],
      connect_mode: values.connect_visibility_mode || 'test',
      connect_preview_emails: Array.isArray(values.connect_preview_emails) ? values.connect_preview_emails : ['imodumicheal519@gmail.com'],
      updated_at: rows.reduce(function (latest, r) { return !latest || (r.updated_at && r.updated_at > latest) ? r.updated_at : latest; }, null)
    };
  },

  async build_rollout_set(req, res, b) {
    await requireAuth(req);
    const roleMode = String(b.role_system_mode || '').toLowerCase();
    const connectMode = String(b.connect_mode || '').toLowerCase();
    if (!['test','live'].includes(roleMode) || !['test','live'].includes(connectMode)) {
      throw new HttpError(400, 'Choose Test or Live for both rollout controls.');
    }
    const now = new Date().toISOString();
    for (const row of [
      { key: 'role_system_visibility_mode', value: roleMode },
      { key: 'connect_visibility_mode', value: connectMode }
    ]) {
      await sb('/rest/v1/admin_settings?on_conflict=key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: { key: row.key, value: row.value, updated_at: now }
      });
    }
    return { ok: true, role_system_mode: roleMode, connect_mode: connectMode, updated_at: now };
  },

  async staff_pending_summary(req) {
    const actor = await requireAuth(req);
    requireMain(actor);
    const roles = ['lecturer','hoc','ahoc'];
    const counts = await Promise.all(roles.map(function (role) {
      return count('staff_role_applications', '&status=eq.pending&requested_role=eq.' + role);
    }));
    return { total: counts.reduce(function (sum, value) { return sum + value; }, 0), lecturer: counts[0], hoc: counts[1], ahoc: counts[2], by_role: { lecturer: counts[0], hoc: counts[1], ahoc: counts[2] } };
  },

  async staff_applications_list(req) {
    await requireAuth(req);
    const applications = (await sb('/rest/v1/staff_role_applications?select=*&order=created_at.desc&limit=100')).data || [];
    const ids = Array.from(new Set(applications.map(function (x) { return x.user_id; }).filter(Boolean)));
    const courseIds = Array.from(new Set(applications.flatMap(function (x) {
      const list = Array.isArray(x.requested_course_ids) ? x.requested_course_ids : (Array.isArray(x.requested_course_ids_json) ? x.requested_course_ids_json : []);
      return list;
    })));
    const requests = await Promise.all([
      ids.length ? sb('/rest/v1/student_profiles?select=auth_user_id,display_name,matriculation_number,phone_number,metadata_json,department_id,faculty_id,institution_id&auth_user_id=in.(' + ids.map(enc).join(',') + ')') : Promise.resolve({data:[]}),
      courseIds.length ? sb('/rest/v1/department_courses?select=id,course_code,course_title,level,semester&id=in.(' + courseIds.map(enc).join(',') + ')') : Promise.resolve({data:[]}),
      sb('/rest/v1/faculties?select=id,name,institution_id&order=name.asc'),
      sb('/rest/v1/departments?select=id,name,faculty_id,institution_id&order=name.asc'),
      Promise.all(['lecturer','hoc','ahoc'].map(function (role) { return count('staff_role_applications', '&status=eq.pending&requested_role=eq.' + role); }))
    ]);
    const profiles = requests[0].data || [], courses = requests[1].data || [];
    const allColleges = (requests[2].data || []).map(function (row) { return Object.assign({}, row, { school_id: row.institution_id }); });
    const allDepartments = (requests[3].data || []).map(function (row) { return Object.assign({}, row, { college_id: row.faculty_id, school_id: row.institution_id }); });
    const roleCounts = requests[4];
    const byId = {}, collegeById = {}, courseById = {};
    profiles.forEach(function (p) {
      let meta = {};
      try { meta = p.metadata_json && typeof p.metadata_json === 'object' ? p.metadata_json : JSON.parse(p.metadata_json || '{}'); } catch (_) { meta = {}; }
      byId[String(p.auth_user_id)] = {
        id: p.auth_user_id, full_name: p.display_name || meta.full_name || meta.name || '',
        student_id: p.matriculation_number || meta.student_id || '',
        staff_id: meta.staff_id || '', institution: p.institution_id || '',
        department: p.department_id || meta.department || '', school_id: p.institution_id || '',
        college: meta.college || '', phone: p.phone_number || '', whatsapp: meta.whatsapp || ''
      };
    });
    allColleges.forEach(function (row) { collegeById[String(row.id)] = row; });
    courses.forEach(function (row) { courseById[String(row.id)] = row; });
    return {
      applications: applications.map(function (application) {
        const requestedIds = Array.isArray(application.requested_course_ids) ? application.requested_course_ids :
          (Array.isArray(application.requested_course_ids_json) ? application.requested_course_ids_json : []);
        const requestedNames = Array.isArray(application.requested_course_names) ? application.requested_course_names :
          (Array.isArray(application.requested_course_names_json) ? application.requested_course_names_json : []);
        const collegeId = application.college_id || application.school_id || null;
        return Object.assign({}, application, {
          requested_course_ids: requestedIds,
          requested_course_names: requestedNames,
          college_id: collegeId,
          profile: byId[String(application.user_id)] || {},
          college: collegeById[String(collegeId)] || null,
          requested_courses: requestedIds.map(function (id) { return courseById[String(id)] || { id:id }; })
        });
      }),
      pending_counts: { total: roleCounts.reduce(function (sum, value) { return sum + value; }, 0), lecturer: roleCounts[0], hoc: roleCounts[1], ahoc: roleCounts[2] },
      colleges: allColleges,
      departments: allDepartments
    };
  },

  async staff_application_bulk_approve(req, res, b) {
    const actor = await requireAuth(req);
    requireMain(actor);
    const role = String(b.role || '').toLowerCase();
    if (!['lecturer','hoc','ahoc'].includes(role)) throw new HttpError(400, 'Choose Lecturer, HOC or AHOC.');
    const expected = Number(b.expected_count);
    if (!Number.isInteger(expected) || expected < 1) throw new HttpError(400, 'There are no pending applications for the selected role.');
    const actual = await count('staff_role_applications', '&status=eq.pending&requested_role=eq.' + role);
    if (actual !== expected) throw new HttpError(409, 'The pending queue changed. Refresh the applications and confirm the current count.');
    if (actual > 1000) throw new HttpError(409, 'This role has more than 1,000 pending applications. Process a smaller reviewed batch first.');
    const applications = (await sb('/rest/v1/staff_role_applications?select=*&status=eq.pending&requested_role=eq.' + role + '&order=created_at.asc&limit=1000')).data || [];
    const approved = [], skipped = [];
    for (const application of applications) {
      const requested = Array.isArray(application.requested_course_ids) ? application.requested_course_ids : [];
      const courseIds = Array.from(new Set(requested.map(String).filter(Boolean)));
      if (!courseIds.length || (role !== 'lecturer' && courseIds.length !== 1)) {
        skipped.push({ application_id:application.id, reason:role === 'lecturer' ? 'No catalogue course assignment was submitted.' : 'HOC/AHOC must have exactly one catalogue course.' });
        continue;
      }
      try {
        await actions.staff_application_review(req, res, {
          application_id:application.id, decision:'approve', assigned_course_ids:courseIds,
          review_note:'Bulk approved by main administrator for role ' + role.toUpperCase()
        });
        approved.push({ application_id:application.id });
      } catch (error) {
        skipped.push({ application_id:application.id, reason:String(error?.message || 'Approval validation failed.').slice(0,240) });
      }
    }
    return { ok:true, role:role, matched:applications.length, approved:approved.length, skipped:skipped.length, approved_applications:approved, skipped_applications:skipped };
  },

  async staff_application_review(req, res, b) {
    const actor = await requireAuth(req);
    requireMain(actor);
    const id = String(b.application_id || '');
    const decision = String(b.decision || '').toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new HttpError(400, 'Application ID is invalid.');
    if (!['approve','reject'].includes(decision)) throw new HttpError(400, 'Choose Approve or Reject.');
    const application = ((await sb('/rest/v1/staff_role_applications?id=eq.' + enc(id) + '&select=*&limit=1')).data || [])[0];
    if (!application) throw new HttpError(404, 'Staff application not found.');
    if (application.status !== 'pending') throw new HttpError(409, 'This application has already been reviewed.');
    const now = new Date().toISOString();
    const reviewNote = String(b.review_note || '').slice(0,1000) || null;
    const actorId = String(actor.user_id || '');
    const actorLabel = actorId || actor.email || 'admin';
    const db = setting('DB', null);
    if (!db || typeof db.batch !== 'function') throw new HttpError(503, 'D1 transactional writes are unavailable.');
    const gate = "EXISTS (SELECT 1 FROM staff_role_applications WHERE id=? AND status=? AND reviewed_at=? AND reviewed_by=?)";
    const gateValues = [id, decision === 'approve' ? 'approved' : 'rejected', now, actorLabel];
    const audit = (action, details, extraGate = "", extraValues = []) => db.prepare(
      "INSERT INTO audit_logs (id,actor_auth_user_id,action,resource_type,resource_id,outcome,request_id,details_json,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE " + gate + extraGate
    ).bind(crypto.randomUUID(), actorId || null, action, 'staff_role_application', id, 'success',
      req.headers?.get('cf-ray') || crypto.randomUUID(), JSON.stringify(details), now, ...gateValues, ...extraValues);
    if (decision === 'reject') {
      await db.batch([
        db.prepare("UPDATE staff_role_applications SET status='rejected',review_note=?,reviewed_by=?,reviewed_at=?,updated_at=? WHERE id=? AND status='pending'")
          .bind(reviewNote, actorLabel, now, now, id),
        audit('staff_role_rejected', { requested_role:application.requested_role, review_note:reviewNote })
      ]);
      const verified = await db.prepare("SELECT status,reviewed_at,reviewed_by FROM staff_role_applications WHERE id=? LIMIT 1").bind(id).first();
      if (verified?.status !== 'rejected' || verified.reviewed_at !== now || verified.reviewed_by !== actorLabel) throw new HttpError(409, 'The application was reviewed by another administrator. Refresh the queue.');
      return {ok:true,decision:'rejected'};
    }
    const allowedRoles = ['lecturer','hoc','ahoc'];
    if (!allowedRoles.includes(String(application.requested_role))) throw new HttpError(409, 'The requested staff role is not supported.');
    const requestedIds = Array.isArray(application.requested_course_ids) ? application.requested_course_ids.map(String) : [];
    const assignedIds = Array.isArray(b.assigned_course_ids) ? Array.from(new Set(b.assigned_course_ids.map(String))) : requestedIds;
    if (assignedIds.some(function (courseId) { return !requestedIds.includes(courseId); })) throw new HttpError(400, 'Only courses requested by this applicant can be assigned.');
    if (application.requested_role === 'lecturer' && !assignedIds.length) throw new HttpError(400, 'Assign at least one verified course to the lecturer.');
    if (application.requested_role !== 'lecturer' && assignedIds.length !== 1) throw new HttpError(400, 'HOC and AHOC applications must be assigned to exactly one course.');
    if (assignedIds.length) {
      const courses = (await sb('/rest/v1/department_courses?select=id&id=in.(' + assignedIds.map(enc).join(',') + ')&limit=500')).data || [];
      const available = new Set(courses.map(function (course) { return String(course.id); }));
      if (assignedIds.some(function (courseId) { return !available.has(courseId); })) throw new HttpError(409, 'One or more requested courses are no longer available.');
    }
    const isLecturer = application.requested_role === 'lecturer';
    const sequenceToken = isLecturer ? crypto.randomUUID() : null;
    const sequence = isLecturer ? await db.prepare("SELECT next_value FROM prime_staff_id_sequence WHERE id=1 LIMIT 1").first() : null;
    if (isLecturer && (!sequence || !Number.isInteger(Number(sequence.next_value)))) throw new HttpError(503, 'The D1 Staff ID sequence is not configured.');
    const staffId = isLecturer ? 'PRIME-STF-' + String(Number(sequence.next_value)).padStart(6,'0') : (application.staff_id || null);
    const extraGate = isLecturer ? " AND EXISTS (SELECT 1 FROM prime_staff_id_sequence WHERE id=1 AND last_claim_token=?)" : "";
    const extraValues = isLecturer ? [sequenceToken] : [];
    const statements = [];
    if (isLecturer) {
      statements.push(db.prepare("UPDATE prime_staff_id_sequence SET next_value=next_value+1,last_claim_token=? WHERE id=1 AND next_value=?")
        .bind(sequenceToken, Number(sequence.next_value)));
    }
    statements.push(db.prepare(
      "UPDATE staff_role_applications SET status='approved',staff_id=?,review_note=?,reviewed_by=?,reviewed_at=?,notification_sent_at=?,updated_at=? WHERE id=? AND status='pending'" +
      (isLecturer ? " AND EXISTS (SELECT 1 FROM prime_staff_id_sequence WHERE id=1 AND last_claim_token=?)" : "")
    ).bind(staffId, reviewNote, actorLabel, now, now, now, id, ...(isLecturer ? [sequenceToken] : [])));
    statements.push(db.prepare("INSERT INTO user_primary_roles (user_id,primary_role,approved_by,approved_at,updated_at) SELECT ?,?,?,?,? WHERE " + gate + extraGate + " ON CONFLICT(user_id) DO UPDATE SET primary_role=excluded.primary_role,approved_by=excluded.approved_by,approved_at=excluded.approved_at,updated_at=excluded.updated_at")
      .bind(application.user_id, application.requested_role, actorLabel, now, now, ...gateValues, ...extraValues));
    for (const courseId of assignedIds) {
      statements.push(db.prepare("INSERT INTO staff_course_assignments (user_id,department_course_id,role,assigned_by,created_at) SELECT ?,?,?,?,? WHERE " + gate + extraGate + " ON CONFLICT(user_id,department_course_id) DO UPDATE SET role=excluded.role,assigned_by=excluded.assigned_by")
        .bind(application.user_id, courseId, application.requested_role, actorLabel, now, ...gateValues, ...extraValues));
    }
    if (isLecturer) {
      statements.push(db.prepare("UPDATE student_profiles SET metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.staff_id',?),updated_at=? WHERE auth_user_id=? AND EXISTS (SELECT 1 FROM staff_role_applications WHERE id=? AND status='approved' AND staff_id=? AND reviewed_at=? AND reviewed_by=?)")
        .bind(staffId, now, application.user_id, id, staffId, now, actorLabel));
    }
    statements.push(audit('staff_role_approved', { requested_role:application.requested_role, assigned_course_ids:assignedIds, staff_id:staffId, review_note:reviewNote }, extraGate, extraValues));
    statements.push(db.prepare("INSERT INTO notifications (id,recipient_auth_user_id,notification_type,title,body,read_at,created_at,metadata_json) SELECT ?,?,'staff_application','Staff access approved','Your PRIME CBT staff application has been approved.',NULL,?,? WHERE " + gate + extraGate + " ON CONFLICT(id) DO NOTHING")
      .bind(crypto.randomUUID(), application.user_id, now, JSON.stringify({application_id:id,role:application.requested_role,staff_id:staffId}), ...gateValues, ...extraValues));
    await db.batch(statements);
    const verified = await db.prepare("SELECT status,reviewed_at,reviewed_by,staff_id FROM staff_role_applications WHERE id=? LIMIT 1").bind(id).first();
    if (verified?.status !== 'approved' || verified.reviewed_at !== now || verified.reviewed_by !== actorLabel || (isLecturer && verified.staff_id !== staffId)) throw new HttpError(409, 'The application was reviewed by another administrator. Refresh the queue.');
    return {ok:true,decision:'approved',assigned_courses:assignedIds.length,staff_id:staffId};
  },

  // Tells everyone on the waitlist that Pro is live. Each person gets one notification (the database function marks them as told).
  async pro_notify_waitlist(req) {
    await requireAuth(req);
    const waiting = (await sb('/rest/v1/pro_waitlist?select=user_id&notified_at=is.null&limit=1000')).data || [];
    const userIds = [...new Set(waiting.map(function (row) { return String(row.user_id || ''); }).filter(Boolean))];
    if (!userIds.length) return { sent: 0 };
    const rows = userIds.map(function (userId) {
      const id = 'pro-live-' + crypto.createHash('sha256').update(userId).digest('hex').slice(0, 40);
      return {
        id:id, recipient_auth_user_id:userId, notification_type:'premium',
        title:'PRIME Pro is now available',
        body:'PRIME Pro is live. Open your plan page to explore the available premium features.',
        metadata_json:{source:'pro_waitlist',event:'pro_live'}
      };
    });
    const saved = await sb('/rest/v1/notifications', { method:'POST', body:rows });
    const now = new Date().toISOString();
    await sb('/rest/v1/pro_waitlist?user_id=in.(' + userIds.map(enc).join(',') + ')', {
      method:'PATCH', body:{notified_at:now}
    });
    return { sent: Number(saved.sent) || (saved.data || []).length || 0 };
  },

  // Scan an uploaded material and return editable per-course topic groups without saving them.
  async scan_material_topics(req, res, b) {
    await requireAuth(req);
    const fileUrl = String(b.file_url || '').trim();
    const courseId = String(b.course_id || '').trim();
    const courseValue = String(b.course || '').trim();
    if (!fileUrl || !/\/api\/material-pdf\//.test(fileUrl)) throw new HttpError(400, 'Upload a PDF before scanning it.');
    // Prefer text extracted from the local PDF in the admin screen. This avoids
    // a second R2 download in the preview request; background processing still
    // reads and caches the original R2 object after the material is saved.
    const suppliedText = String(b.source_text || '').replace(/\u0000/g, '').slice(0, MAX_TEXT);
    const text = suppliedText.replace(/\s/g, '').length >= 200
      ? suppliedText
      : await loadMaterialText({ file_url: fileUrl });
    const courses = (await sb('/rest/v1/courses?select=id,title,code&limit=3000')).data || [];
    let explicitCourse = null;
    if (courseId || courseValue) {
      const matches = courseId
        ? courses.filter(function (course) { return String(course.id) === courseId; })
        : courses.filter(function (course) { return normText(course.code || course.title) === normText(courseValue); });
      if (!matches.length) throw new HttpError(404, 'The selected course could not be found. Refresh the course list and try again.');
      if (matches.length > 1) throw new HttpError(409, 'More than one course matches this selection. Select the exact course record and try again.');
      explicitCourse = matches[0];
    }
    const requestedCategory = String(b.category || '').trim();
    const category = detectMaterialCategory({ title: String(b.title || ''), category: requestedCategory, material_type: requestedCategory || 'PDF' }, text);
    if (category === 'Past questions') return { category: category, groups: [], topics: [], unmatched_course_headings: [], source_text: '', extracted_characters: text.length, preview: text.slice(0, 1200) };
    const knownCourseCodes = new Set(courses.map(function(course){return String(course.code||'').toUpperCase().replace(/[^A-Z0-9]/g,'');}).filter(Boolean));
    const unmatchedCourseHeadings = Array.from(new Set(text.split('\n').reduce(function(found,line){
      const matches=String(line).match(/\b[A-Z]{2,5}\s?-?\s?\d{2,4}[A-Z]?\b/g)||[];
      matches.forEach(function(code){if(!knownCourseCodes.has(code.toUpperCase().replace(/[^A-Z0-9]/g,'')))found.push(code.trim());});
      return found;
    },[])));
    let sections = splitMaterialTextByCourse(text, courses);
    const selectedCourses = detectMaterialCourses(text, courses, explicitCourse);
    if (explicitCourse && !selectedCourses.some(function(course){return String(course.id)===String(explicitCourse.id);})) selectedCourses.unshift(explicitCourse);
    if (!sections.length && explicitCourse) sections = [{ course: explicitCourse, text: text }];
    if (!sections.length && selectedCourses.length === 1) sections = [{ course: selectedCourses[0], text: text }];
    if (!sections.length) return { category: category, groups: [], topics: [], unmatched_course_headings: unmatchedCourseHeadings, source_text: text.slice(0, 100000), extracted_characters: text.length, preview: text.slice(0, 1200), needs_course: true };
    const groups = [];
    for (const section of sections) {
      const topics = await extractMaterialTopicCandidates(section.text);
      groups.push({ course: section.course, topics: topics });
    }
    const total = groups.reduce(function(sum, group){return sum + group.topics.length;}, 0);
    if (!total) throw new HttpError(422, 'The PDF was readable, but no reliable academic topics could be identified. Check that it contains course content and try again.');
    return { category: category, groups: groups, course: groups.length === 1 ? groups[0].course : null, topics: groups.length === 1 ? groups[0].topics : [], unmatched_course_headings: unmatchedCourseHeadings, source_text: '', extracted_characters: text.length, preview: text.slice(0, 1200) };
  },

  // Gives the admin page a one-time link to upload a file straight to Supabase Storage,
  // and the public link to save in the "File link" box.
  async upload_url(req, res, b) {
    await requireAuth(req);
    const original = String(b.name || 'upload.bin');
    const ext = (original.split('.').pop() || '').toLowerCase();
    const purpose = String(b.purpose || 'material').toLowerCase();
    const community = purpose === 'community';
    const communityDocument = purpose === 'community-document';
    const mimeByExt = community
      ? { jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif' }
      : { pdf:'application/pdf', ppt:'application/vnd.ms-powerpoint', pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation', doc:'application/msword', docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt:'text/plain' };
    if (!mimeByExt[ext] || (b.type && String(b.type).split(';')[0].toLowerCase() !== mimeByExt[ext])) throw new HttpError(400, community ? 'Supported image formats: JPG, PNG, WEBP and GIF.' : 'Supported formats: PDF, PPT, PPTX, DOC, DOCX and TXT.');
    const fileHash = String(b.file_hash || '').toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(fileHash)) throw new HttpError(400, 'The file fingerprint could not be verified. Select the file again.');
    if (!community && !communityDocument) {
      const duplicate = (await sb('/rest/v1/materials?select=id,title,course,file_url&file_hash=eq.' + enc(fileHash) + '&limit=1')).data || [];
      if (duplicate.length) throw new HttpError(409, 'This exact document already exists on PRIME CBT as "' + (duplicate[0].title || 'an existing material') + '". No upload or generation job was created.');
    }
    const bucket = setting('PDF_BUCKET', null);
    if (!bucket || typeof bucket.put !== 'function') throw new HttpError(503, 'Cloudflare R2 is not connected. Check the PDF_BUCKET binding on the primecbt Worker.');
    const base = original.replace(/\.[^.]+$/i, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 70) || (community ? 'community-image' : 'course-material');
    const key = (community ? 'community-media/' : communityDocument ? 'community-documents/' : 'course-materials/') + Date.now() + '-' + crypto.randomBytes(12).toString('hex') + '-' + base + '.' + ext;
    const expires = Math.floor(Date.now() / 1000) + 600;
    const uploadSig = crypto.createHmac('sha256', adminSecret()).update('put|' + key + '|' + expires + '|' + fileHash).digest('hex');
    const readSig = crypto.createHmac('sha256', adminSecret()).update('read|' + key).digest('hex');
    const origin = String(req.headers.origin || 'https://prime-cbt.name.ng').replace(/\/$/, '');
    return { uploadUrl: origin + '/api/r2-upload/' + encodeURIComponent(key) + '?e=' + expires + '&h=' + fileHash + '&s=' + uploadSig, publicUrl: origin + '/api/material-pdf/' + encodeURIComponent(key) + '?s=' + readSig, key: key, file_hash: fileHash };
  },

  async convert_legacy_doc(req,res,b){
    await requireAuth(req);
    const apiKey=String(setting('CLOUDCONVERT_API_KEY','')||'');
    if(!apiKey)throw new HttpError(503,'Legacy .DOC conversion needs the CLOUDCONVERT_API_KEY Worker secret. DOCX, PPT, PPTX, PDF and TXT do not need this service.');
    const raw=String(b.file_url||''),url=new URL(raw);
    if(!url.pathname.startsWith('/api/material-pdf/'))throw new HttpError(400,'Upload the DOC file to PRIME CBT first.');
    const key=decodeURIComponent(url.pathname.slice('/api/material-pdf/'.length)),signature=url.searchParams.get('s')||'';
    const officeExt=(key.match(/\.(doc|ppt)$/i)||[])[1];if(!officeExt)throw new HttpError(400,'Only legacy DOC or PPT files can use this conversion step.');
    const expected=crypto.createHmac('sha256',adminSecret()).update('read|'+key).digest('hex');
    if(signature!==expected)throw new HttpError(403,'The uploaded document link is invalid.');
    const bucket=setting('PDF_BUCKET',null),object=await bucket.get(key);
    if(!object)throw new HttpError(404,'Uploaded DOC file not found.');
    const source=Buffer.from(await object.arrayBuffer());
    const sourceHash=crypto.createHash('sha256').update(source).digest('hex');
    if(b.file_hash&&String(b.file_hash)!==sourceHash)throw new HttpError(422,'The uploaded DOC fingerprint did not match.');
    const jobResponse=await fetch('https://api.cloudconvert.com/v2/jobs',{method:'POST',headers:{authorization:'Bearer '+apiKey,'content-type':'application/json'},body:JSON.stringify({tasks:{
      'import-doc':{operation:'import/upload'},
      'convert-doc':{operation:'convert',input:'import-doc',input_format:officeExt.toLowerCase(),output_format:'pdf',engine:'libreoffice'},
      'export-pdf':{operation:'export/url',input:'convert-doc'}
    }}),signal:AbortSignal.timeout(20000)});
    const jobData=await jobResponse.json().catch(function(){return {};});
    if(!jobResponse.ok||!jobData.data)throw new HttpError(502,'CloudConvert could not start the DOC conversion.');
    const job=jobData.data,importTask=(job.tasks||[]).find(function(t){return t.name==='import-doc';});
    if(!importTask||!importTask.result||!importTask.result.form)throw new HttpError(502,'CloudConvert did not provide an upload destination.');
    const form=new FormData();
    Object.keys(importTask.result.form.parameters||{}).forEach(function(k){form.append(k,importTask.result.form.parameters[k]);});
    form.append('file',new Blob([source],{type:'application/msword'}),key.split('/').pop());
    const upload=await fetch(importTask.result.form.url,{method:'POST',body:form,signal:AbortSignal.timeout(60000)});
    if(!upload.ok)throw new HttpError(502,'CloudConvert could not receive the DOC file.');
    let completed=null;
    for(let attempt=0;attempt<35;attempt++){
      await sleep(2000);
      const poll=await fetch('https://api.cloudconvert.com/v2/jobs/'+encodeURIComponent(job.id),{headers:{authorization:'Bearer '+apiKey},signal:AbortSignal.timeout(12000)});
      const polled=await poll.json().catch(function(){return {};});
      if(!poll.ok)throw new HttpError(502,'Could not check the DOC conversion status.');
      completed=polled.data;
      if(completed.status==='finished')break;
      if(completed.status==='error')throw new HttpError(502,'CloudConvert could not convert this DOC file.');
    }
    if(!completed||completed.status!=='finished')throw new HttpError(504,'DOC conversion is taking longer than expected. Retry the conversion.');
    const exported=(completed.tasks||[]).find(function(t){return t.name==='export-pdf';});
    const outputUrl=exported&&exported.result&&exported.result.files&&exported.result.files[0]&&exported.result.files[0].url;
    if(!outputUrl)throw new HttpError(502,'CloudConvert finished without returning a PDF.');
    const pdfResponse=await fetch(outputUrl,{signal:AbortSignal.timeout(45000)});
    if(!pdfResponse.ok)throw new HttpError(502,'Could not download the converted PDF.');
    const pdf=Buffer.from(await pdfResponse.arrayBuffer());
    if(pdf.slice(0,5).toString()!=='%PDF-')throw new HttpError(502,'CloudConvert returned an invalid PDF.');
    const pdfHash=crypto.createHash('sha256').update(pdf).digest('hex');
    const base=key.split('/').pop().replace(/\.(doc|ppt)$/i,'');
    const pdfKey='course-materials/'+Date.now()+'-'+crypto.randomBytes(12).toString('hex')+'-'+base+'.pdf';
    await bucket.put(pdfKey,pdf,{httpMetadata:{contentType:'application/pdf',contentDisposition:'inline'},customMetadata:{sha256:pdfHash,convertedFrom:sourceHash}});
    await bucket.delete(key);
    const readSig=crypto.createHmac('sha256',adminSecret()).update('read|'+pdfKey).digest('hex');
    return {pdf_url:'https://prime-cbt.name.ng/api/material-pdf/'+encodeURIComponent(pdfKey)+'?s='+readSig,size:pdf.length,file_hash:sourceHash,pdf_hash:pdfHash};
  },

  async drive_browse(req, res, b) {
    await requireAuth(req);
    const access = await driveAccess(req.workerEnv), folderId = driveFolderId(b.folder_url || b.folder_id);
    const params = new URLSearchParams({q:"'"+folderId+"' in parents and trashed=false",fields:'files(id,name,mimeType,size,webViewLink,parents),nextPageToken',pageSize:'1000',orderBy:'folder,name'});
    let files=[], nextPageToken=null, pages=0;
    do {
      if(nextPageToken)params.set('pageToken',nextPageToken);
      const response=await driveApi('files?'+params.toString(),access);
      const data=await response.json().catch(function(){return {};});
      if(!response.ok)throw new HttpError(502,'Google Drive could not list this folder. Make sure it is shared with the connected Google account or "Anyone with the link".');
      files=files.concat(data.files||[]);nextPageToken=data.nextPageToken||null;pages++;
    } while(nextPageToken&&pages<10);
    const folderMetaResponse=await driveApi('files/'+encodeURIComponent(folderId)+'?fields=id,name',access);
    const folderMeta=folderMetaResponse.ok?await folderMetaResponse.json().catch(function(){return {};}):{};
    return {folder_id:folderId,folder_name:folderMeta.name||'',folders:files.filter(function(f){return f.mimeType==='application/vnd.google-apps.folder';}).map(function(f){return {id:f.id,name:f.name};}),pdfs:files.filter(function(f){return f.mimeType==='application/pdf';}).map(function(f){return {id:f.id,name:f.name,size:Number(f.size||0),url:f.webViewLink||''};}),nextPageToken:nextPageToken};
  },

  async drive_import(req, res, b) {
    await requireAuth(req);
    const access=await driveAccess(req.workerEnv), folderId=driveFolderId(b.folder_id);
    const ids=Array.isArray(b.file_ids)?b.file_ids.map(String).filter(function(x){return /^[A-Za-z0-9_-]{10,}$/.test(x);}).slice(0,5):[];
    if(!ids.length)throw new HttpError(400,'Select at least one PDF. Imports run in batches of five.');
    const folderPath=String(b.folder_path||'').slice(0,1500);
    const courses=(await sb('/rest/v1/courses?select=id,title,code&limit=3000')).data||[];
    const results=[];
    for(const id of ids){
      try{
        const verify=await driveApi('files/'+encodeURIComponent(id)+'?fields=id,name,mimeType,size,webViewLink,parents,trashed',access);
        const meta=await verify.json().catch(function(){return {};});
        if(!verify.ok||meta.trashed||meta.mimeType!=='application/pdf'||!(meta.parents||[]).includes(folderId)){results.push({failed:true,name:meta.name||id,error:'This file is not a PDF directly inside the selected folder.'});continue;}
        // Match using the containing folder path first, then the PDF filename.
        // pickCourse returns ambiguous candidates rather than guessing between courses.
        let picked=pickCourse({course:folderPath,title:meta.name||''},courses);
        if(!picked.course&&!picked.ambiguous){
          picked=pickCourse({course:'',title:meta.name||''},courses);
        }
        if(!picked.course){
          const candidates=(picked.ambiguous||[]).map(function(c){return{code:c.code,title:c.title};});
          results.push({needs_review:true,name:meta.name,reason:picked.ambiguous?'More than one course matches the folder or document name.':'No confident PRIME CBT course match was found.',candidates:candidates,folder_path:folderPath});
          continue;
        }
        const course=picked.course;
        const download=await driveApi('files/'+encodeURIComponent(id)+'?alt=media',access,45000);
        if(!download.ok){results.push({failed:true,name:meta.name,error:'Drive download failed ('+download.status+').'});continue;}
        const bytes=Buffer.from(await download.arrayBuffer());
        if(!bytes.length||bytes.length>95*1024*1024||bytes.slice(0,5).toString()!=='%PDF-'){results.push({failed:true,name:meta.name,error:'PDF is empty, invalid or over 95 MB.'});continue;}
        const fileHash=crypto.createHash('sha256').update(bytes).digest('hex');
        const exact=(await sb('/rest/v1/materials?select=id,title&file_hash=eq.'+enc(fileHash)+'&limit=1')).data||[];
        const driveExisting=(await sb('/rest/v1/materials?select=id,title&drive_file_id=eq.'+enc(id)+'&limit=1')).data||[];
        if(exact.length||driveExisting.length){results.push({skipped:true,name:meta.name,reason:exact.length?'Exact duplicate':'Already imported',existing:(exact[0]||driveExisting[0]).title,course:course.code});continue;}
        let extracted='';try{extracted=String((await extractText(bytes)).text||'');}catch(e){}
        const fingerprint=extracted.replace(/\s+/g,' ').trim().length>200?simHash64(extracted):null;
        let similar=[];
        if(fingerprint){
          const oldRows=(await sb('/rest/v1/materials?select=id,title,course,content_fingerprint&content_fingerprint=not.is.null&limit=3000')).data||[];
          similar=oldRows.map(function(row){const distance=simHashDistance(fingerprint,row.content_fingerprint);return{id:row.id,title:row.title,course:row.course,distance:distance,similarity:Math.round((64-distance)/64*100)};}).filter(function(row){return row.distance<=7;}).sort(function(x,y){return x.distance-y.distance;}).slice(0,5);
        }
        if(similar.length&&!b.allow_similar){results.push({needs_review:true,name:meta.name,reason:'Possible duplicate or revised document.',similar:similar,course:course.code});continue;}
        const safeName=String(meta.name||'drive-material').replace(/\.pdf$/i,'').replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,70)||'drive-material';
        const key='course-materials/'+Date.now()+'-'+crypto.randomBytes(12).toString('hex')+'-'+safeName+'.pdf';
        const bucket=setting('PDF_BUCKET',null);
        await bucket.put(key,bytes,{httpMetadata:{contentType:'application/pdf',contentDisposition:'inline'},customMetadata:{sha256:fileHash,driveFileId:id}});
        const readSig=crypto.createHmac('sha256',adminSecret()).update('read|'+key).digest('hex');
        const fileUrl='https://prime-cbt.name.ng/api/material-pdf/'+encodeURIComponent(key)+'?s='+readSig;
        let inserted=[];
        try{inserted=(await sb('/rest/v1/materials?select=id',{method:'POST',headers:{Prefer:'return=representation'},body:{title:String(meta.name||'Drive PDF').replace(/\.pdf$/i,''),course:course.code,material_type:'PDF',category:'PDF',file_url:fileUrl,file_hash:fileHash,content_fingerprint:fingerprint,drive_file_id:id,source_url:meta.webViewLink||('https://drive.google.com/file/d/'+id+'/view'),size_bytes:bytes.length,file_type:'pdf',duplicate_flag:similar.length>0,duplicate_candidates:similar}})).data||[];}
        catch(e){await bucket.delete(key);throw e;}
        if(!inserted[0]){await bucket.delete(key);throw new HttpError(500,'Downloaded the PDF but could not register it in PRIME CBT.');}
        const materialId=inserted[0].id;
        if(!fingerprint)await sb('/rest/v1/material_index_jobs',{method:'POST',body:{material_id:materialId}}).catch(function(){});
        await sb('/rest/v1/question_jobs',{method:'POST',body:{course_id:course.id,course_title:course.title,target:500,saved:0,status:'pending',job_kind:'pdf',material_ids:[String(materialId)],total_before:0}});
        results.push({imported:true,id:materialId,name:meta.name,course:course.code,target:500});
      }catch(error){results.push({failed:true,id:id,error:error.message||String(error)});}
    }
    const importedCount=results.filter(function(x){return x.imported;}).length;
    if(importedCount)background(processJobs({cronOk:true}));
    return {results:results,imported:importedCount};
  },

  // Add reviewed PDF-extracted topics to the selected course's published syllabus.
  async import_scanned_material_topics(req,res,b){
    await requireAuth(req);
    const courseId=String(b.course_id||'');
    if(!isId(courseId))throw new HttpError(400,'Select a valid course.');
    const course=((await sb('/rest/v1/courses?id=eq.'+enc(courseId)+'&select=id,code,title&limit=1')).data||[])[0];
    if(!course)throw new HttpError(404,'The selected course was not found.');
    if(!Array.isArray(b.topics)||!b.topics.length)throw new HttpError(400,'There are no reviewed topics to add.');
    if(b.topics.length>100)throw new HttpError(400,'A single scan can add up to 100 topics.');
    const input=[],inputSeen=new Set(),inputDuplicates=[];
    b.topics.forEach(function(item){
      const title=String(item&&item.title||'').replace(/\s+/g,' ').trim().slice(0,180);
      const description=String(item&&item.description||'').replace(/\s+/g,' ').trim().slice(0,500);
      if(title.length<4)return;
      const key=normQ(title);
      if(!key)return;
      if(inputSeen.has(key)){inputDuplicates.push(title);return;}
      inputSeen.add(key);
      input.push({title:title,description:description,key:key});
    });
    if(!input.length)throw new HttpError(400,'No valid topic titles were supplied.');
    const existing=(await sb('/rest/v1/course_syllabus_topics?course_id=eq.'+enc(courseId)+'&select=id,title,description,sort_order,status&limit=10000')).data||[];
    const known=new Set(existing.map(function(row){return normQ(row.title);}));
    const skippedTitles=[],rows=[];
    let skipped=inputDuplicates.length;
    inputDuplicates.forEach(function(title){skippedTitles.push(title);});
    let order=existing.reduce(function(max,row){return Math.max(max,Number(row.sort_order)||0);},0)+1;
    input.forEach(function(item){
      if(known.has(item.key)){
        skipped++;
        const found=existing.find(function(row){return normQ(row.title)===item.key;});
        skippedTitles.push(found?found.title:item.title);
        return;
      }
      rows.push({course_id:courseId,title:item.title,description:item.description,sort_order:order++,status:'published'});
      known.add(item.key);
    });
    let savedRows=[];
    for(let i=0;i<rows.length;i+=100){
      const result=await sb('/rest/v1/course_syllabus_topics',{method:'POST',headers:{Prefer:'return=representation'},body:rows.slice(i,i+100)});
      savedRows=savedRows.concat(result.data||[]);
    }
    let materialTopicsAdded=0;
    const materialId=String(b.material_id||'');
    if(materialId){
      if(!isId(materialId))throw new HttpError(400,'The saved material reference is invalid.');
      const material=((await sb('/rest/v1/materials?id=eq.'+enc(materialId)+'&select=id,course&limit=1')).data||[])[0];
      if(!material)throw new HttpError(404,'Save the PDF before linking its reviewed topics to the material.');
      const materialCourse=normQ(material.course||'');
      if(materialCourse && materialCourse!==normQ(course.code||course.title||''))throw new HttpError(409,'The selected topic course does not match the saved material.');
      const linked=(await sb('/rest/v1/material_topics?material_id=eq.'+enc(materialId)+'&select=topic_key&limit=1000')).data||[];
      const linkedKeys=new Set(linked.map(function(row){return String(row.topic_key||'');}));
      const materialRows=input.filter(function(item){return !linkedKeys.has(item.key);}).map(function(item){
        return {material_id:materialId,course:String(course.code||course.title),course_key:String(course.code||course.title).toLowerCase().replace(/[^a-z0-9]/g,''),topic:item.title,topic_key:item.key};
      });
      for(let i=0;i<materialRows.length;i+=100){
        const result=await sb('/rest/v1/material_topics',{method:'POST',headers:{Prefer:'return=representation'},body:materialRows.slice(i,i+100)});
        materialTopicsAdded+=(result.data||[]).length;
      }
    }
    const topics=(await sb('/rest/v1/course_syllabus_topics?course_id=eq.'+enc(courseId)+'&select=id,title,description,sort_order,status&order=sort_order.asc&limit=5000')).data||[];
    return {course:course,saved:savedRows.length,skipped:skipped,skippedTitles:skippedTitles,added:savedRows.map(function(row){return row.title;}),material_topics_added:materialTopicsAdded,topics:topics};
  },

  async bulk_topic_course_topics(req, res, b) {
    await requireAuth(req);
    const courseId = String(b.course_id || '');
    if (!isId(courseId)) throw new HttpError(400, 'Select a valid course.');
    const db = (configCtx.getStore() || {}).DB;
    if (!db) throw new HttpError(503, 'Cloudflare D1 is unavailable.');
    const course = await db.prepare('SELECT id, course_code AS code, title FROM courses WHERE id = ? LIMIT 1').bind(courseId).first();
    if (!course) throw new HttpError(404, 'The selected course was not found.');
    const result = await db.prepare('SELECT id, title, description, sort_order, status FROM course_syllabus_topics WHERE course_id = ? ORDER BY sort_order ASC, title ASC LIMIT 5000').bind(courseId).all();
    return { course: course, topics: result.results || [] };
  },

  async bulk_topic_import_selected(req,res,b){
    await requireAuth(req);
    const db=(configCtx.getStore()||{}).DB;
    if(!db)throw new HttpError(503,'Cloudflare D1 is unavailable.');
    const selectedId=String(b.course_id||'').trim();
    if(!selectedId)throw new HttpError(400,'Select a course before adding topics.');
    let course=await db.prepare('SELECT id,course_code AS code,title FROM courses WHERE id = ? LIMIT 1').bind(selectedId).first();
    if(!course){
      const matches=(await db.prepare('SELECT id,course_code AS code,title FROM courses ORDER BY course_code ASC LIMIT 3000').all()).results||[];
      const exact=matches.filter(row=>normText(row.code||row.title)===normText(selectedId));
      if(exact.length>1)throw new HttpError(409,'More than one course uses this code. Refresh the form and select the exact course.');
      course=exact[0]||null;
    }
    if(!course)throw new HttpError(404,'The selected course was not found. Refresh the course list and select it again.');
    const source=String(b.text||'').slice(0,100000);
    if(!source.trim())throw new HttpError(400,'Enter or extract at least one topic.');
    const clean=[],seenInput=new Set(),inputDuplicates=[];
    source.split(/\r?\n/).forEach(function(raw){
      let title=raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/,'').trim();
      title=title.replace(/^["'“”]+|["'“”]+$/g,'').trim();
      if(title.length>2&&title.length<=180){const key=normQ(title);if(!seenInput.has(key)){seenInput.add(key);clean.push(title);}else inputDuplicates.push(title);}
    });
    if(!clean.length)throw new HttpError(400,'No usable topic titles were found. Put each topic on a separate line.');
    const existing=(await db.prepare('SELECT title,sort_order FROM course_syllabus_topics WHERE course_id = ? LIMIT 10000').bind(course.id).all()).results||[];
    const known=new Set(existing.map(row=>normQ(row.title)));
    const skippedTitles=existing.filter(row=>clean.some(title=>normQ(title)===normQ(row.title))).map(row=>row.title);
    let order=existing.reduce((max,row)=>Math.max(max,Number(row.sort_order)||0),-1)+1,skipped=inputDuplicates.length;
    const rows=[];
    for(const title of clean){const key=normQ(title);if(known.has(key)){if(!skippedTitles.some(x=>normQ(x)===key))skippedTitles.push(title);skipped++;continue;}known.add(key);rows.push({id:crypto.randomUUID(),course_id:course.id,title,description:'',sort_order:order++,status:'published'});}
    const now=new Date().toISOString();
    for(let i=0;i<rows.length;i+=100){const batch=rows.slice(i,i+100).map(row=>db.prepare('INSERT INTO course_syllabus_topics (id,course_id,title,description,sort_order,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').bind(row.id,row.course_id,row.title,row.description,row.sort_order,row.status,now,now));await db.batch(batch);}
    const updated=(await db.prepare('SELECT id,title,description,sort_order,status FROM course_syllabus_topics WHERE course_id = ? ORDER BY sort_order ASC LIMIT 5000').bind(course.id).all()).results||[];
    const departmentCourses=(await db.prepare('SELECT id FROM department_courses WHERE course_id = ? LIMIT 1000').bind(course.id).all()).results||[];
    let adminTopicsAdded=0;
    for(const dc of departmentCourses){
      const current=(await db.prepare('SELECT title,sort_order FROM learning_topics WHERE department_course_id = ? LIMIT 10000').bind(dc.id).all()).results||[];
      const knownAdmin=new Set(current.map(row=>normQ(row.title)));
      let nextOrder=current.reduce((max,row)=>Math.max(max,Number(row.sort_order)||0),-1)+1;
      const mirror=[];
      for(const title of clean){const key=normQ(title);if(!key||knownAdmin.has(key))continue;knownAdmin.add(key);mirror.push({id:crypto.randomUUID(),department_course_id:dc.id,title,description:'',sort_order:nextOrder++,status:'published',published_at:now});}
      for(let i=0;i<mirror.length;i+=100){const batch=mirror.slice(i,i+100).map(row=>db.prepare('INSERT INTO learning_topics (id,department_course_id,title,description,sort_order,status,published_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(row.id,row.department_course_id,row.title,row.description,row.sort_order,row.status,row.published_at,now,now));await db.batch(batch);adminTopicsAdded+=mirror.slice(i,i+100).length;}
    }
    return {course:course,saved:rows.length,admin_topics_added:adminTopicsAdded,department_courses_synced:departmentCourses.length,skipped:skipped,skippedTitles:skippedTitles,topics:updated};
  },
  async bulk_topic_preview(req,res,b){
    await requireAuth(req);
    const source=String(b.text||'').slice(0,100000);
    if(!source.trim())throw new HttpError(400,'Paste course topics first.');
    const db=(configCtx.getStore()||{}).DB;
    if(!db)throw new HttpError(503,'Cloudflare D1 is unavailable.');
    const courseResult=await db.prepare('SELECT id,title,course_code AS code FROM courses ORDER BY course_code ASC LIMIT 3000').all();
    const courses=courseResult.results||[];
    const byCode={},byTitle={},codeMatchers=[];
    function courseKey(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');}
    function addIndex(index,key,course){if(!key)return;(index[key]||(index[key]=[])).push(course);}
    courses.forEach(function(course){addIndex(byCode,courseKey(course.code),course);addIndex(byTitle,normText(course.title),course);const parts=String(course.code||'').trim().split(/[^A-Za-z0-9]+/).filter(Boolean);if(parts.length){const pattern=parts.join('[\\s._/-]*');codeMatchers.push({course:course,regex:new RegExp('(^|[^A-Za-z0-9])('+pattern+')(?![A-Za-z0-9])','i')});}});
    const groups=[],unmatched=[];let current=null;
    function startGroup(course,code){current={code:String(code||course&&course.code||'').trim()||'Unlabelled course',topics:[],course:course||null};groups.push(current);}
    for(const raw of source.split(/\\r?\\n/)){
      let line=raw.replace(/^\\s*(?:[-*•]|\\d+[.)])\\s*/,'').replace(/\\s+/g,' ').trim();
      if(!line||/^page\\s+\\d+(?:\\s+of\\s+\\d+)?$/i.test(line)||/^course\\s*title\\s*:/i.test(line))continue;
      const explicit=line.match(/^(?:course(?:\\s*code)?|subject)\\s*[:#-]\\s*/i);const candidate=explicit?line.slice(explicit[0].length).trim():line;
      const exactTitle=byTitle[normText(candidate)]||byTitle[normText(line)]||[];if(exactTitle.length){if(exactTitle.length===1)startGroup(exactTitle[0],exactTitle[0].code||exactTitle[0].title);else{current={code:candidate,topics:[],course:null,titleMatches:exactTitle};groups.push(current);}continue;}
      let found=null;for(const item of codeMatchers){const match=item.regex.exec(candidate);if(match&&(explicit||match.index===0||candidate.slice(0,match.index).trim().length===0)){found={course:item.course,match:match};break;}}
      if(found){startGroup(found.course,found.course.code||found.match[2]);
        // Course code and course title may share a PDF line. The remainder is metadata, not a topic.
        continue;}
      const generic=candidate.match(/^([A-Za-z][A-Za-z0-9&/._ -]{0,24}?\\s*\\d{2,4}[A-Za-z]?)\\b(?:\\s*[:|—–-].*)?$/);if(generic&&/\\d/.test(generic[1])){startGroup(null,generic[1].trim().replace(/\\s+/g,' '));continue;}
      if(current)current.topics.push(line);else unmatched.push(line);
    }
    const output=[];
    for(const group of groups){const matches=group.titleMatches||byCode[courseKey(group.code)]||[];const matchedCourse=group.course||(matches.length===1?matches[0]:null);const seen={},titles=[];
      group.topics.forEach(function(topic){const title=String(topic||'').replace(/^\\s*(?:[-*•]|\\d+[.)])\\s*/,'').trim(),key=normQ(title);if(title.length>2&&title.length<=180&&!seen[key]){seen[key]=1;titles.push(title);}});
      const existing=matchedCourse?await db.prepare('SELECT title FROM course_syllabus_topics WHERE course_id = ? LIMIT 5000').bind(matchedCourse.id).all():{results:[]};const known=new Set((existing.results||[]).map(function(topic){return normQ(topic.title);}));
      output.push({code:group.code,course:matchedCourse?{id:matchedCourse.id,title:matchedCourse.title,code:matchedCourse.code}:null,ambiguous:matches.length>1?matches.map(function(course){return{id:course.id,title:course.title,code:course.code};}):[],unknown:matches.length===0,topics:titles.map(function(title){return{title:title,duplicate:known.has(normQ(title))};})});}
    return {groups:output,unmatched:unmatched,total_topics:output.reduce(function(total,group){return total+group.topics.length;},0)};
  },
  async bulk_topic_import(req,res,b){
    await requireAuth(req);
    const preview=await actions.bulk_topic_preview(req,res,b),db=(configCtx.getStore()||{}).DB;
    if(!db)throw new HttpError(503,'Cloudflare D1 is unavailable.');
    const skipped=[],syllabusRows=[];
    for(const group of preview.groups){
      if(!group.course||group.unknown||group.ambiguous.length){
        skipped.push({code:group.code,reason:group.ambiguous.length?'More than one course has this code.':'Course code was not found in the Courses list.'});
        continue;
      }
      const fresh=(await db.prepare('SELECT title,sort_order FROM course_syllabus_topics WHERE course_id = ? LIMIT 10000').bind(group.course.id).all()).results||[];
      const known=new Set(fresh.map(row=>normQ(row.title)));
      let order=fresh.reduce((max,row)=>Math.max(max,Number(row.sort_order)||0),-1)+1;
      for(const topic of group.topics){
        const key=normQ(topic.title);if(!key||known.has(key))continue;
        known.add(key);syllabusRows.push({id:crypto.randomUUID(),course_id:group.course.id,title:topic.title,description:'',sort_order:order++,status:'published'});
      }
    }
    const now=new Date().toISOString();
    for(let i=0;i<syllabusRows.length;i+=100){
      const batch=syllabusRows.slice(i,i+100).map(row=>db.prepare('INSERT INTO course_syllabus_topics (id,course_id,title,description,sort_order,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').bind(row.id,row.course_id,row.title,row.description,row.sort_order,row.status,now,now));
      await db.batch(batch);
    }
    let adminTopicsAdded=0,departmentCoursesSynced=0;
    for(const group of preview.groups){
      if(!group.course||group.unknown||group.ambiguous.length)continue;
      const departmentCourses=(await db.prepare('SELECT id FROM department_courses WHERE course_id = ? LIMIT 1000').bind(group.course.id).all()).results||[];
      departmentCoursesSynced+=departmentCourses.length;
      for(const dc of departmentCourses){
        const current=(await db.prepare('SELECT title,sort_order FROM learning_topics WHERE department_course_id = ? LIMIT 10000').bind(dc.id).all()).results||[];
        const known=new Set(current.map(row=>normQ(row.title)));
        let order=current.reduce((max,row)=>Math.max(max,Number(row.sort_order)||0),-1)+1;
        const mirror=[];
        for(const topic of group.topics){const key=normQ(topic.title);if(!key||known.has(key))continue;known.add(key);mirror.push({id:crypto.randomUUID(),department_course_id:dc.id,title:topic.title,description:'',sort_order:order++,status:'published',published_at:now});}
        for(let i=0;i<mirror.length;i+=100){
          const batch=mirror.slice(i,i+100).map(row=>db.prepare('INSERT INTO learning_topics (id,department_course_id,title,description,sort_order,status,published_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(row.id,row.department_course_id,row.title,row.description,row.sort_order,row.status,row.published_at,now,now));
          await db.batch(batch);adminTopicsAdded+=mirror.slice(i,i+100).length;
        }
      }
    }
    return {saved:syllabusRows.length,admin_topics_added:adminTopicsAdded,department_courses_synced:departmentCoursesSynced,skipped:skipped,preview:preview};
  },
  async sync_course_topics(req,res,b){
    await requireAuth(req);
    const departmentCourseId=String(b.department_course_id||'');
    if(!isId(departmentCourseId))throw new HttpError(400,'Choose a valid department course.');
    const departmentCourse=((await sb('/rest/v1/department_courses?id=eq.'+enc(departmentCourseId)+'&select=id,course_id,course_code,course_title&limit=1')).data||[])[0];
    if(!departmentCourse)throw new HttpError(404,'Department course not found.');
    const courseCode=String(departmentCourse.course_code||'').trim();
    const codeKey=courseCode.toLowerCase().replace(/[^a-z0-9]/g,'');
    if(!codeKey)throw new HttpError(400,'This department course has no course code.');
    let bankCourseId=String(departmentCourse.course_id||'');
    if(!bankCourseId){
      const bankCourses=(await sb('/rest/v1/courses?select=id,code,title&limit=3000')).data||[];
      const matches=bankCourses.filter(function(c){return String(c.code||'').toLowerCase().replace(/[^a-z0-9]/g,'')===codeKey;});
      if(matches.length===1)bankCourseId=String(matches[0].id);
      else if(matches.length>1)throw new HttpError(409,'More than one question-bank course matches '+courseCode+'. Resolve the course mapping first.');
    }
    const [syllabusRows,lessonRows,materialRows,courseMaterials]=await Promise.all([
      bankCourseId?sb('/rest/v1/course_syllabus_topics?course_id=eq.'+enc(bankCourseId)+'&select=id,title,description,sort_order,status&limit=10000'):Promise.resolve({data:[]}),
      sb('/rest/v1/learning_topics?department_course_id=eq.'+enc(departmentCourseId)+'&select=id,title,description,sort_order,status&limit=10000'),
      sb('/rest/v1/material_topics?course_key=eq.'+enc(codeKey)+'&select=topic,topic_key,material_id&limit=10000'),
      sb('/rest/v1/materials?course=eq.'+enc(courseCode)+'&select=id,title,category&limit=1000')
    ]);
    const syllabus=syllabusRows.data||[],lessons=lessonRows.data||[];
    const courseWords=normText(departmentCourse.course_title).split(' ').filter(function(w){return w.length>3&&['introductory','introduction','course'].indexOf(w)<0;});
    const eligibleMaterialIds=new Set((courseMaterials.data||[]).filter(function(m){
      if(isPastQuestionCategory(m.category))return false;
      const title=String(m.title||''),codes=title.match(/[A-Za-z]{2,5}\s*\d{2,4}[A-Za-z]?/g)||[];
      if(codes.length)return codes.some(function(code){return code.toLowerCase().replace(/[^a-z0-9]/g,'')===codeKey;});
      const titleWords=normText(title).split(' ');
      return courseWords.some(function(word){return titleWords.indexOf(word)>=0;})||/lecture[\s_-]*note|lecture[\s_-]*material|course[\s_-]*material|course[\s_-]*notes|past[\s_-]*questions/i.test(title);
    }).map(function(m){return String(m.id);}));
    const materialTopics=(materialRows.data||[]).filter(function(t){return eligibleMaterialIds.has(String(t.material_id));});
    const topics=[],seen=new Set();
    function collect(title,description){
      const clean=String(title||'').replace(/\s+/g,' ').trim().slice(0,180),key=normQ(clean);
      if(clean.length<4||!key||seen.has(key))return;
      seen.add(key);topics.push({title:clean,description:String(description||'').trim().slice(0,500)});
    }
    syllabus.forEach(function(t){collect(t.title,t.description);});
    lessons.forEach(function(t){collect(t.title,t.description);});
    materialTopics.forEach(function(t){collect(t.topic,'');});
    let syllabusAdded=0,lessonTopicsAdded=0;
    if(bankCourseId){
      const known=new Set(syllabus.map(function(t){return normQ(t.title);}));
      let order=syllabus.reduce(function(n,t){return Math.max(n,Number(t.sort_order)||0);},-1)+1;
      const rows=[];
      topics.forEach(function(t){const key=normQ(t.title);if(known.has(key))return;known.add(key);rows.push({course_id:bankCourseId,title:t.title,description:t.description,sort_order:order++,status:'published'});});
      for(let i=0;i<rows.length;i+=100){const saved=(await sb('/rest/v1/course_syllabus_topics',{method:'POST',headers:{Prefer:'return=representation'},body:rows.slice(i,i+100)})).data||[];syllabusAdded+=saved.length;}
    }
    const knownLessons=new Set(lessons.map(function(t){return normQ(t.title);}));
    let lessonOrder=lessons.reduce(function(n,t){return Math.max(n,Number(t.sort_order)||0);},-1)+1;
    const lessonInserts=[];
    topics.forEach(function(t){const key=normQ(t.title);if(knownLessons.has(key))return;knownLessons.add(key);lessonInserts.push({department_course_id:departmentCourseId,title:t.title,description:t.description,sort_order:lessonOrder++,status:'published',published_at:new Date().toISOString()});});
    for(let i=0;i<lessonInserts.length;i+=100){const saved=(await sb('/rest/v1/learning_topics',{method:'POST',headers:{Prefer:'return=representation'},body:lessonInserts.slice(i,i+100)})).data||[];lessonTopicsAdded+=saved.length;}
    return {course_code:courseCode,total_unique_topics:topics.length,syllabus_sources:syllabus.length,lesson_sources:lessons.length,material_sources:materialTopics.length,syllabus_added:syllabusAdded,lesson_topics_added:lessonTopicsAdded,department_course_id:departmentCourseId,course_id:bankCourseId||null};
  },

  async document_similarity_check(req,res,b){
    await requireAuth(req);
    const fileUrl=String(b.file_url||'');if(!fileUrl||!/\/api\/material-pdf\//.test(fileUrl))throw new HttpError(400,'Upload the document before checking for similar materials.');
    const text=await loadMaterialText({id:'preflight-'+Date.now(),file_url:fileUrl}),fingerprint=simHash64(text);
    const missing=(await sb('/rest/v1/materials?select=id&content_fingerprint=is.null&file_url=not.is.null&limit=3000')).data||[];
    if(missing.length){
      const queued=(await sb('/rest/v1/material_index_jobs?select=material_id&limit=3000')).data||[];
      const queuedIds=new Set(queued.map(function(x){return String(x.material_id);}));
      const rowsToQueue=missing.filter(function(x){return !queuedIds.has(String(x.id));}).map(function(x){return {material_id:x.id};});
      for(let i=0;i<rowsToQueue.length;i+=100)await sb('/rest/v1/material_index_jobs',{method:'POST',body:rowsToQueue.slice(i,i+100)}).catch(function(){});
      background(processMaterialIndexJobs());
    }
    const indexedRows=(await sb('/rest/v1/materials?select=id,title,course,content_fingerprint&content_fingerprint=not.is.null&limit=3000')).data||[];
    const similar=indexedRows.map(function(row){const distance=simHashDistance(fingerprint,row.content_fingerprint);return{id:row.id,title:row.title,course:row.course,distance:distance,similarity:Math.round((64-distance)/64*100)};}).filter(function(row){return row.distance<=7;}).sort(function(x,y){return x.distance-y.distance;}).slice(0,5);
    const remaining=await safeCount('materials','&content_fingerprint=is.null&file_url=not.is.null');
    const pendingIndex=await safeCount('material_index_jobs','&status=in.(pending,running)');
    return {fingerprint:fingerprint,similar:similar,remaining_unindexed:remaining,pending_index_jobs:pendingIndex,index_complete:remaining===0};
  },

  async retry_material_index_jobs(req,res,b){
    await requireAuth(req);
    const now=new Date().toISOString();
    // Keep index recovery independent from question-generation tables. A failure in an
    // optional question-job query must never prevent the failed similarity indexes retrying.
    let failedRows=[];
    try {
      failedRows=(await sb('/rest/v1/material_index_jobs?select=id,material_id,attempts&status=eq.failed&order=created_at.asc&limit=5000')).data||[];
    } catch(error) {
      console.error('Retry index lookup failed:',error&&error.message||error);
      throw new HttpError(502,'Could not load failed material indexes. Please try again.');
    }
    let indexesRetried=0;
    for(let i=0;i<failedRows.length;i+=100){
      const batch=failedRows.slice(i,i+100),ids=batch.map(function(row){return String(row.id);});
      try {
        await sb('/rest/v1/material_index_jobs?id=in.('+ids.map(enc).join(',')+')&status=eq.failed',{
          method:'PATCH',headers:{Prefer:'return=minimal'},
          body:{status:'pending',attempts:0,retry_at:null,locked_until:null,error:null,updated_at:now}
        });
        indexesRetried+=batch.length;
      } catch(error) {
        console.error('Retry index reset failed:',error&&error.message||error);
        throw new HttpError(502,'The server could not reset failed indexes for retry. Please try again.');
      }
    }
    // Question recovery is best-effort and must not block index recovery.
    let failedQuestionJobs=[];
    try {
      failedQuestionJobs=(await sb('/rest/v1/question_jobs?select=id,material_ids&status=eq.failed&job_kind=eq.pdf&order=created_at.asc&limit=2000')).data||[];
    } catch(error) { console.warn('Could not list failed PDF question jobs during index retry:',error&&error.message||error); }
    let questionJobsRetried=0;
    let questionJobsSkippedSource=0;
    for(const job of failedQuestionJobs){
      try {
        const ids=Array.from(new Set((Array.isArray(job.material_ids)?job.material_ids:[]).map(String).filter(Boolean)));
        if(!ids.length){questionJobsSkippedSource++;continue;}
        const sourceRows=(await sb('/rest/v1/materials?select=id,file_url&id=in.('+ids.map(enc).join(',')+')')).data||[];
        if(sourceRows.length!==ids.length||!sourceRows.every(function(m){return isPdfUrl(m.file_url)&&isR2MaterialUrl(m.file_url);})){questionJobsSkippedSource++;continue;}
        const updated=await sb('/rest/v1/question_jobs?id=eq.'+enc(job.id)+'&status=eq.failed',{
          method:'PATCH',headers:{Prefer:'return=representation'},
          body:{status:'pending',error:null,retry_at:null,locked_until:null,updated_at:now}
        });
        if(updated.data&&updated.data.length)questionJobsRetried++;
      } catch(error) { console.warn('Could not reset PDF question job '+job.id+':',error&&error.message||error); }
    }
    let failedPdfBankJobs=[];
    try { failedPdfBankJobs=(await sb('/rest/v1/pdf_question_bank_jobs?select=id,bank_id&status=eq.failed&order=created_at.asc&limit=5000')).data||[]; }
    catch(error) { console.warn('Could not list failed PDF practice-bank jobs:',error&&error.message||String(error)); }
    let pdfBankJobsRetried=0,pdfBankJobsSkippedSource=0;
    for(const job of failedPdfBankJobs){
      try {
        const bank=((await sb('/rest/v1/pdf_question_banks?id=eq.'+enc(job.bank_id)+'&select=id,status,material_id,source_signature')).data||[])[0];
        if(!bank||!bank.material_id){pdfBankJobsSkippedSource++;continue;}
        const material=((await sb('/rest/v1/materials?id=eq.'+enc(bank.material_id)+'&select=id,file_url,file_hash')).data||[])[0];
        if(!material||!isPdfUrl(material.file_url)||!isR2MaterialUrl(material.file_url)){pdfBankJobsSkippedSource++;continue;}
        const currentSignature=String(material.file_hash||material.file_url||'');
        if(String(bank.source_signature||'')!==currentSignature){pdfBankJobsSkippedSource++;continue;}
        const actual=Math.min(100,Math.max(0,Number(await safeCount('pdf_questions','&bank_id=eq.'+enc(job.bank_id)))||0));
        const ready=actual===100, updatedAt=new Date().toISOString();
        await sb('/rest/v1/pdf_question_banks?id=eq.'+enc(job.bank_id),{method:'PATCH',body:{
          status:ready?'ready':'pending',generated_count:actual,last_error:null,ready_at:ready?updatedAt:null,updated_at:updatedAt
        }});
        await sb('/rest/v1/pdf_question_bank_jobs?id=eq.'+enc(job.id)+'&status=eq.failed',{
          method:'PATCH',headers:{Prefer:'return=minimal'},
          body:{status:ready?'done':'pending',attempts:0,locked_until:null,retry_at:null,error:null,updated_at:updatedAt}
        });
        pdfBankJobsRetried++;
      } catch(error) { console.warn('Could not retry PDF practice bank '+job.bank_id+':',error&&error.message||String(error)); }
    }
    let failedProcessingJobs=[];
    try { failedProcessingJobs=(await sb('/rest/v1/material_processing_jobs?select=id,material_id&status=eq.failed&order=created_at.asc&limit=2000')).data||[]; }
    catch(error) { console.warn('Could not list failed material processing jobs:',error&&error.message||String(error)); }
    let processingJobsRetried=0,processingJobsSkippedSource=0;
    for(const job of failedProcessingJobs){
      try {
        const material=((await sb('/rest/v1/materials?select=id,file_url&id=eq.'+enc(job.material_id))).data||[])[0];
        if(!material||!isPdfUrl(material.file_url)||!isR2MaterialUrl(material.file_url)){processingJobsSkippedSource++;continue;}
        const updated=await sb('/rest/v1/material_processing_jobs?id=eq.'+enc(job.id)+'&status=eq.failed',{method:'PATCH',headers:{Prefer:'return=representation'},body:{status:'pending',attempts:0,retry_at:null,locked_until:null,error:null,updated_at:now}});
        if(updated.data&&updated.data.length)processingJobsRetried++;
      } catch(error) { console.warn('Could not reset material processing job '+job.id+':',error&&error.message||String(error)); }
    }
    const materialIds=new Set();
    failedRows.forEach(function(row){if(row.material_id)materialIds.add(String(row.material_id));});
    failedQuestionJobs.forEach(function(job){(Array.isArray(job.material_ids)?job.material_ids:[]).forEach(function(id){materialIds.add(String(id));});});
    let failedMaterials=[];
    try {
      failedMaterials=(await sb('/rest/v1/materials?select=id,file_url,qgen_status&qgen_status=eq.failed&file_url=not.is.null&order=created_at.asc&limit=2000')).data||[];
    } catch(error) { console.warn('Could not list failed materials during retry:',error&&error.message||error); }
    failedMaterials.forEach(function(row){if(row.id&&isPdfUrl(row.file_url))materialIds.add(String(row.id));});
    let activeJobs=[];
    try {
      activeJobs=(await sb('/rest/v1/question_jobs?select=id,material_ids&status=in.(pending,running)&job_kind=eq.pdf&limit=3000')).data||[];
    } catch(error) { console.warn('Could not check active PDF jobs during retry:',error&&error.message||error); }
    const activeMaterialIds=new Set();
    activeJobs.forEach(function(job){(Array.isArray(job.material_ids)?job.material_ids:[]).forEach(function(id){activeMaterialIds.add(String(id));});});
    const activeProcessingRows=(await sb('/rest/v1/material_processing_jobs?select=material_id&status=in.(pending,running)&limit=3000')).data||[];
    const activeProcessingIds=new Set(activeProcessingRows.map(function(row){return String(row.material_id);}));
    let reprocessed=0,complete=0;
    for(const materialId of materialIds){
      try {
        const material=((await sb('/rest/v1/materials?id=eq.'+enc(materialId)+'&select=*')).data||[])[0];
        if(!material||!isPdfUrl(material.file_url)||!isR2MaterialUrl(material.file_url))continue;
        const existingCount=await safeCount('questions','&source_material_id=eq.'+enc(materialId));
        if(existingCount>=100){complete++;await setStatus(materialId,{qgen_status:'done',qgen_count:existingCount,qgen_error:null});continue;}
        if(!activeMaterialIds.has(materialId)&&!activeProcessingIds.has(materialId)){await enqueueMaterialProcessingJob(materialId,true);reprocessed++;}
      } catch(error) { console.warn('Could not restart material '+materialId+':',error&&error.message||error); }
    }
    // The scheduled Worker consumes these durable queues; this request only requeues work.
    return{indexes_retried:indexesRetried,question_jobs_retried:questionJobsRetried,question_jobs_skipped_source:questionJobsSkippedSource,pdf_bank_jobs_retried:pdfBankJobsRetried,pdf_bank_jobs_skipped_source:pdfBankJobsSkippedSource,processing_jobs_retried:processingJobsRetried,processing_jobs_skipped_source:processingJobsSkippedSource,materials_reprocessed:reprocessed,questions_already_complete:complete};
  },

  async retry_material_job(req,res,b){
    await requireAuth(req);
    const id=String(b.job_id||'');
    if(!isId(id))throw new HttpError(400,'Choose a valid processing job.');
    const rows=(await sb('/rest/v1/question_jobs?id=eq.'+enc(id)+'&select=id,status,job_kind,material_ids')).data||[];
    const job=rows[0];
    if(!job)throw new HttpError(404,'Processing job not found.');
    if(job.status!=='failed')throw new HttpError(409,'Only failed question jobs can be retried. Refresh the queue to see the latest status.');
    if(job.job_kind!=='pdf'||!Array.isArray(job.material_ids)||!job.material_ids.length)throw new HttpError(409,'This is not a recoverable PDF question job.');
    const materialIds=Array.from(new Set(job.material_ids.map(String).filter(Boolean)));
    const materials=(await sb('/rest/v1/materials?select=id,file_url&id=in.('+materialIds.map(enc).join(',')+')')).data||[];
    if(materials.length!==materialIds.length||!materials.every(function(m){return isPdfUrl(m.file_url)&&isR2MaterialUrl(m.file_url);})){
      throw new HttpError(409,'This job references a missing or non-R2 source file. Restore or re-upload the PDF to Cloudflare R2 before retrying.');
    }
    const updated=await sb('/rest/v1/question_jobs?id=eq.'+enc(id)+'&status=eq.failed',{method:'PATCH',headers:{Prefer:'return=representation'},body:{status:'pending',error:null,retry_at:null,locked_until:null,updated_at:new Date().toISOString()}});
    if(!updated.data||!updated.data.length)throw new HttpError(409,'The job changed while you were retrying it. Refresh the queue.');
    background(processJobs({cronOk:true}));
    return{ok:true,job_id:id};
  },

  // The "Make questions" button. Questions are normally written automatically when a file is saved,
  // so if a run is already in progress this answers "busy" (not an error) instead of starting a second one.
  async generate_questions(req, res, b) {
    await requireAuth(req);
    // Gemini Flash-Lite is primary for text generation; Groq is the bounded fallback and Gemini handles scanned-PDF vision.
    if (!isId(String(b.course_id)) || !isId(String(b.material_id))) throw new HttpError(400, 'Missing course or material.');
    const mat = ((await sb('/rest/v1/materials?id=eq.' + enc(b.material_id) + '&select=*')).data || [])[0];
    if (!mat) throw new HttpError(400, 'Material not found.');
    const key = String(mat.id);
    // The server decides the course, so questions always go to the course the file really belongs to.
    const picked = await courseForMaterial(mat);
    let courseId = b.course_id;
    if (picked.course) courseId = picked.course.id;
    else if (picked.ambiguous) {
      // Several courses share this code. Only an explicit choice (the "Questions from PDFs" button) decides.
      const chosen = b.chosen ? picked.ambiguous.filter(function (c) { return String(c.id) === String(b.course_id); })[0] : null;
      if (!chosen) throw new HttpError(409, 'Several courses share the code "' + (mat.course || '') + '" (' + picked.ambiguous.map(function (c) { return c.title; }).join(', ') + '). Open Questions and use "Questions from PDFs" on the exact course.');
      courseId = chosen.id;
    }
    const busy = { saved: 0, rejected: 0, duplicates: 0, total: 0, busy: true };
    if (recentlyProcessing(mat)) return busy;
    if (!tryLock(key)) return busy;
    try {
      const requested = Math.min(Math.max(parseInt(b.count, 10) || 100, 1), 100);
      const out = await generateForMaterial(mat, courseId, { text: String(b.text || '').slice(0, MAX_TEXT), target: requested });
      return { saved: out.saved, rejected: out.rejected, duplicates: out.duplicates, total: out.total, already: !!out.already, course_title: out.course_title };
    } finally { unlock(key); }
  },
  // Topic-first question generation. Existing course topics are required; lesson content is optional supporting material.
  async generation_sources(req, res, b) {
    await requireAuth(req);
    if (!isId(String(b.course_id))) throw new HttpError(400, 'Choose a course.');
    const course = b.preloaded_course && String(b.preloaded_course.id) === String(b.course_id)
      ? b.preloaded_course
      : ((await sb('/rest/v1/courses?id=eq.' + enc(b.course_id) + '&select=id,title,code,description')).data || [])[0];
    if (!course) throw new HttpError(404, 'Course not found.');
    // Match Practice's exact topic-source priority: global syllabus, published
    // department lesson topics, then legacy question-bank topic tags.
    const practice = await getPracticeCourseTopics(course);
    const topics = practice.topics;
    const topicSource = practice.source;
    // A course may combine syllabus topics and department lesson topics. Include lesson
    // records whenever the merged source contains them, not only when lessons are the
    // sole source. Topic loading must also survive an unavailable lesson table/count query.
    const topicIds = String(topicSource || '').split('+').indexOf('lessons') >= 0
      ? topics.map(function (t) { return String(t.id); }).filter(isId)
      : [];
    let lessons = [];
    if (topicIds.length) {
      try {
        lessons = (await sb('/rest/v1/learning_lessons?topic_id=in.(' + topicIds.map(enc).join(',') + ')&status=eq.published&select=id,topic_id,title,summary,content,status,sort_order&order=sort_order.asc&limit=2000')).data || [];
      } catch (lessonError) {
        console.warn('Question generator could not load optional lesson support:', lessonError && lessonError.message || String(lessonError));
      }
    }
    const byTopic = {};
    lessons.forEach(function (l) {
      const k = String(l.topic_id);
      if (!byTopic[k]) byTopic[k] = [];
      byTopic[k].push(l);
    });
    // Question totals are supplementary UI metadata. A count failure must never
    // prevent the actual course topics from being returned to the generator.
    const existingQuestionCount = await safeCount('questions', '&course_id=eq.' + enc(course.id));
    return {
      course: course,
      existing_question_count: existingQuestionCount,
      lesson_count: lessons.filter(function (l) { return String(l.content || l.summary || '').trim().length > 80; }).length,
      topics: topics.map(function (t) {
        const items = byTopic[String(t.id)] || [];
        return {
          id: t.id,
          title: t.title,
          description: t.description || '',
          lesson_count: items.length,
          has_material: items.some(function (l) { return String(l.content || l.summary || '').trim().length > 80; }),
          question_count: Number(t.question_count || 0),
          focused_count: Number(t.focused_count || 0)
        };
      }),
      topic_source: topicSource
    };
  },

  // Writes one small batch from the complete course syllabus. Brief lesson notes do not block generation; the admin UI repeats calls until the selected course total is reached.
  async generate_course_questions(req, res, b) {
    const internalJob = !!(b && b[INTERNAL_JOB_GENERATION] === true);
    let shardStage = 'starting';
    const shardStartedAt = Date.now();
    const recordShardStage = function (stage, extra) {
      if (!internalJob) return;
      const row = Object.assign({
        job_id: b.job_id,
        batch_no: Math.max(0, Number(b.job_batch_no) || 0),
        shard_no: Math.max(0, Number(b.shard_no) || 0),
        requested: Math.max(0, Number(b.count) || 0),
        stage: stage,
        elapsed_ms: Date.now() - shardStartedAt
      }, extra || {});
      recordQuestionGenerationShardMetric(row);
    };
    const execute = async function () {
      shardStage = 'source';
      recordShardStage('source_start');
      const sourceStartedAt = Date.now();
    if (!isId(String(b.course_id))) throw new HttpError(400, 'Choose a course.');
    let want = Math.min(Math.max(parseInt(b.count, 10) || 10, 1), 50);
    const batchNo = Math.max(parseInt(b.batch_no, 10) || 0, 0);
    shardStage = 'course_lookup';
    recordShardStage('course_lookup_start');
    const course = b.preloaded_course && String(b.preloaded_course.id) === String(b.course_id)
      ? b.preloaded_course
      : ((await sb('/rest/v1/courses?id=eq.' + enc(b.course_id) + '&select=id,title,code,description')).data || [])[0];
    recordShardStage('course_lookup_success');
    if (!course) throw new HttpError(404, 'Course not found.');
    const totalTarget = Math.max(0, parseInt(b.total_target, 10) || 0);
    shardStage = 'course_count';
    recordShardStage('course_count_start');
    const currentCourseCount = Number.isFinite(Number(b.preloaded_course_count))
      ? Number(b.preloaded_course_count)
      : await count('questions', '&course_id=eq.' + enc(course.id));
    recordShardStage('course_count_success');
    if (totalTarget > 0) want = Math.min(want, Math.max(0, totalTarget - currentCourseCount));
    if (want <= 0) return { saved: 0, already_at_target: true, existing_question_count: currentCourseCount, target: totalTarget, course_title: course.title };

    // Use the same topic list and source priority displayed by the student Practice page.
    shardStage = 'topic_lookup';
    recordShardStage('topic_lookup_start');
    const practice = b.preloaded_practice && Array.isArray(b.preloaded_practice.topics)
      ? b.preloaded_practice
      : await withStageTimeout(getPracticeCourseTopics(course), 20000, 'course practice topic lookup');
    const allTopics = practice.topics;
    const topicSource = String(b.preloaded_topic_source || practice.source || '');
    recordShardStage('topic_lookup_success', { valid_rows: allTopics.length, provider: topicSource || 'none' });
    if (!allTopics.length) throw new HttpError(409, 'Practice has no topics for this course yet. Check the topics shown on the Practice page.');

    shardStage = 'topic_filter';
    recordShardStage('topic_filter_start', { provider: 'requested_ids=' + (Array.isArray(b.topic_ids) ? b.topic_ids.length : 0) });
    const requestedIds = Array.isArray(b.topic_ids) ? b.topic_ids.map(String).filter(function (x) { return !!x.trim(); }) : [];
    const topics = Array.isArray(b.preloaded_topics)
      ? b.preloaded_topics
      : (requestedIds.length ? allTopics.filter(function (t) { return requestedIds.indexOf(String(t.id)) >= 0; }) : allTopics);
    recordShardStage('topic_filter_success', { valid_rows: topics.length });
    if (!topics.length) throw new HttpError(400, 'Select at least one existing course topic.');
    // Use every selected topic and all published lesson content as the course-wide syllabus.
    // A short topic description is not a reason to stop generation: the model may use
    // established subject knowledge within the listed course/topic boundaries.
    const topic = topics[0]; // Display label only; every batch uses the complete syllabus below.
    const topicIds = Array.isArray(b.preloaded_topic_ids)
      ? b.preloaded_topic_ids
      : (topicSource.split('+').indexOf('lessons') >= 0 ? topics.map(function (t) { return String(t.id); }).filter(isId) : []);
    recordShardStage('lesson_ids_resolved', { valid_rows: topicIds.length, provider: topicSource || 'none' });
    shardStage = 'lesson_lookup';
    recordShardStage('lesson_lookup_start');
    const lessons = Array.isArray(b.preloaded_lessons)
      ? b.preloaded_lessons
      : (topicIds.length
        ? ((await sb('/rest/v1/learning_lessons?topic_id=in.(' + topicIds.map(enc).join(',') + ')&status=eq.published&select=topic_id,title,summary,content,status,sort_order&order=sort_order.asc&limit=2000')).data || [])
        : []);
    recordShardStage('lesson_lookup_success', { valid_rows: lessons.length });
    const lessonParts = lessons.map(function (l) {
      const owner = topics.find(function (t) { return String(t.id) === String(l.topic_id); });
      return [(owner ? owner.title + ' — ' : '') + (l.title || 'Lesson'), l.summary, l.content].filter(Boolean).join('\n');
    }).filter(Boolean);
    const syllabus = topics.map(function (t) {
      return '- ' + String(t.title || 'Untitled topic') + (t.description ? ': ' + String(t.description) : '');
    }).join('\n');
    shardStage = 'pdf_list';
    recordShardStage('pdf_list_start');
    const preloadedPdfParts = Array.isArray(b.preloaded_pdf_parts) ? b.preloaded_pdf_parts : null;
    const pdfRows = preloadedPdfParts ? [] : (course.code ? ((await sb('/rest/v1/materials?course=eq.' + enc(String(course.code).trim()) + '&select=id,title,category,file_url,material_type&limit=100')).data || []).filter(function (m) { return isPdfUrl(m.file_url) && !isPastQuestionCategory(m.category); }) : []);
    recordShardStage('pdf_list_success', { valid_rows: preloadedPdfParts ? preloadedPdfParts.length : pdfRows.length });
    const pdfParts = preloadedPdfParts ? preloadedPdfParts.slice(0) : [];
    let pdfCharacters = pdfParts.reduce(function (sum, part) { return sum + String(part || '').length; }, 0);
    shardStage = 'pdf_text';
    recordShardStage('pdf_text_start', { valid_rows: pdfRows.length });
    // Read course PDFs in small parallel groups. The old serial loop could spend
    // one full download timeout per file before a shard even reached the AI provider.
    // materialTextInFlight deduplicates the same source across sibling shards.
    const pdfGroupSize = Math.max(1, Math.min(4, generationConcurrency()));
    if (!preloadedPdfParts) {
      for (let pdfOffset = 0; pdfOffset < pdfRows.length && pdfCharacters < 16000; pdfOffset += pdfGroupSize) {
        const pdfGroup = pdfRows.slice(pdfOffset, pdfOffset + pdfGroupSize);
        const pdfResults = await Promise.all(pdfGroup.map(async function (material) {
          try {
            const pdfText = await loadMaterialText(material);
            return pdfText ? { material: material, text: String(pdfText) } : null;
          } catch (e) {
            console.error('Could not read course PDF for topic generation:', material.id, e.message);
            return null;
          }
        }));
        for (const result of pdfResults) {
          if (!result || pdfCharacters >= 16000) continue;
          const part = 'PDF: ' + (result.material.title || 'Course PDF') + '\n' + result.text.slice(0, Math.max(0, 16000 - pdfCharacters));
          pdfParts.push(part);
          pdfCharacters += part.length;
        }
      }
    }
    recordShardStage('pdf_text_success', { valid_rows: pdfParts.length });
    const source = [
      'Course: ' + (course.code ? course.code + ' — ' : '') + course.title,
      course.description ? 'Course description: ' + course.description : '',
      'Complete published syllabus topics:\n' + syllabus,
      lessonParts.length ? 'Published lesson materials:\n' + lessonParts.join('\n\n') : 'No detailed lesson text is published yet. Use the course title and complete topic list as the syllabus outline.',
      pdfParts.length ? 'Uploaded course PDF content:\n' + pdfParts.join('\n\n') : ''
    ].filter(Boolean).join('\n\n').slice(0, 40000);

    const sourceElapsedMs = Date.now() - sourceStartedAt;
    shardStage = 'provider';
    recordShardStage('source_ready', { elapsed_ms: Date.now() - shardStartedAt });
    // The full course count is queried separately above. Keep a recent dedupe window
    // rather than downloading thousands of full question stems on every batch.
    shardStage = 'existing_questions';
    recordShardStage('existing_questions_start');
    const existingRows = Array.isArray(b.preloaded_existing_questions)
      ? b.preloaded_existing_questions
      : ((await sb('/rest/v1/questions?course_id=eq.' + enc(course.id) + '&select=question&order=created_at.desc&limit=1000')).data || []);
    const existing = b.preloaded_existing_keys && typeof b.preloaded_existing_keys === 'object'
      ? b.preloaded_existing_keys
      : {};
    const stems = Array.isArray(b.preloaded_existing_stems) ? b.preloaded_existing_stems.slice(0, 18) : [];
    if (!b.preloaded_existing_keys) {
      existingRows.forEach(function (q) {
        const key = normQ(q.question);
        if (key) existing[key] = 1;
        if (stems.length < 18) stems.push(String(q.question || '').slice(0, 100));
      });
    }
    recordShardStage('existing_questions_success', { valid_rows: existingRows.length });
    const avoid = stems.map(function (s) { return '- ' + s; }).join('\n');
    const suppliedHard = Number.isInteger(Number(b.hard_count)) ? Number(b.hard_count) : null;
    const suppliedMedium = Number.isInteger(Number(b.medium_count)) ? Number(b.medium_count) : null;
    const useSuppliedMix = suppliedHard !== null && suppliedMedium !== null && suppliedHard >= 0 && suppliedMedium >= 0 && suppliedHard + suppliedMedium === want;
    const hardTarget = want;
    const mediumTarget = 0;
    // Keep the complete course source at the start of the user message. Groq prompt
    // caching uses exact prefixes, so the stable syllabus can be reused across batches;
    // changing batch counts and duplicate exclusions are deliberately placed at the end.
    const prompt =
      '<COURSE_SOURCE>\n' + source + '\n</COURSE_SOURCE>\n\n' +
      'SYLLABUS SCOPE: Use the complete collated list of every published topic and all available published lesson content as one unified course syllabus. Balance coverage across all topics; do not restrict this batch to one topic.\n' +
      'Generate exactly ' + want + ' original university examination MCQs. Where lesson text is brief, use reliable established university-level knowledge directly relevant to the listed syllabus. Never invent course-specific policies, local statistics or unsupported claims.\n' +
      'DIFFICULTY STANDARD — ALL ' + want + ' QUESTIONS MUST BE HARD. No medium, easy, definition-only, or direct-recall items. Every question must require at least two linked reasoning steps: interpret a realistic dataset or research scenario, select the appropriate statistical method, perform a non-trivial calculation, diagnose an assumption or error, or interpret the result in context. Use multi-stage calculations across grouped and ungrouped data, probability distributions, sampling and estimation, confidence intervals, hypothesis tests (paired/independent and one-/two-tailed), chi-square, ANOVA, non-parametric tests, correlation/regression, index numbers, time-series decomposition and experimental design. Build realistic agricultural, biological and field-research scenarios. Include all values and assumptions needed; ensure calculations are independently checkable. Distractors must be numerically or conceptually plausible and target common reasoning errors; no giveaway options.\n' +
      'Each question must have four distinct plausible options and exactly one defensibly correct answer. Avoid "all of the above" and "none of the above". Give a worked explanation with the method/formula, substitution or reasoning, result and interpretation (at least 35 words). Ensure academic accuracy.\n' +
      'Return compact JSON only, with no markdown or commentary. Each item: question, options, correct_index (0–3), explanation, difficulty ("hard" or "medium").\n' +
      (avoid ? 'BATCH-SPECIFIC DUPLICATE EXCLUSIONS — do not repeat or rephrase these questions:\n' + avoid + '\n' : '') +
      (Number.isInteger(Number(b.shard_no)) ? 'PARALLEL SHARD ' + (Number(b.shard_no) + 1) + ': Produce a distinct set of question angles and examples from sibling shards while still balancing coverage across the complete syllabus. Do not reuse stems or merely change names/numbers.\n' : '') +
      'BATCH REQUEST: Generate exactly ' + want + ' questions now. Apply the exact difficulty counts above.';
    const schema = {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          correct_index: { type: 'INTEGER' },
          explanation: { type: 'STRING' },
          difficulty: { type: 'STRING', enum: ['medium', 'hard'] }
        },
        required: ['question', 'options', 'correct_index', 'explanation', 'difficulty']
      }
    };
    // Use this generator's own compact schema; do not require source_quote from the PDF workflow.
    const providerStartedAt = Date.now();
    recordShardStage('provider_start', { provider: internalJob ? 'fast-batch' : 'interactive' });
    const raw = await askQuestionBankWriter(prompt, {
      systemInstruction: { parts: [{ text: 'You create academically accurate university examination MCQs. Follow the supplied course and complete syllabus scope. Where lesson text is brief, use established subject knowledge that directly fits the listed syllabus. Return only a JSON array matching the requested schema.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.25, maxOutputTokens: Math.min(14000, Math.max(2600, want * 260)), responseMimeType: 'application/json', responseSchema: schema }
    }, {
      fastQuestionBatch: internalJob || !!b.job_id,
      job_id: b.job_id,
      job_batch_no: b.job_batch_no,
      shard_no: b.shard_no,
      requested: want
    });
    const providerElapsedMs = Date.now() - providerStartedAt;
    shardStage = 'validation';
    recordShardStage('provider_success', { provider: 'provider-chain', elapsed_ms: providerElapsedMs, response_chars: String(raw || '').length });
    const validationStartedAt = Date.now();
    const items = parseJsonArray(raw) || [];
    let rejected = 0, duplicates = 0, hardSaved = 0, mediumSaved = 0;
    const rows = [];
    items.forEach(function (it) {
      if (rows.length >= want) return;
      const options = it && Array.isArray(it.options) ? it.options.map(function (o) { return String(o == null ? '' : o).trim(); }) : [];
      const difficulty = String(it && it.difficulty || '').toLowerCase();
      const explanation = String(it && it.explanation || '').trim();
      const ok = it && typeof it.question === 'string' && it.question.trim().length > 15 &&
        options.length === 4 && options.every(Boolean) && new Set(options.map(normQ)).size === 4 &&
        Number.isInteger(it.correct_index) && it.correct_index >= 0 && it.correct_index < 4 &&
        explanation.length >= 40 && ['hard', 'medium'].indexOf(difficulty) >= 0;
      if (!ok) { rejected++; return; }
      if (difficulty === 'hard' && hardSaved >= hardTarget) { rejected++; return; }
      if (difficulty === 'medium' && mediumSaved >= mediumTarget) { rejected++; return; }
      const key = normQ(it.question);
      if (existing[key]) { duplicates++; return; }
      existing[key] = 1;
      const mixed = shuffleOptions(options, it.correct_index);
      rows.push({
        course_id: course.id,
        question: it.question.trim(),
        options: mixed.options,
        correct_index: mixed.correct_index,
        explanation: explanation,
        difficulty: difficulty,
        ai_generated: true
      });
      if (difficulty === 'hard') hardSaved++; else mediumSaved++;
    });
    const validationElapsedMs = Date.now() - validationStartedAt;
    shardStage = 'validated';
    recordShardStage('validated', { valid_rows: rows.length, elapsed_ms: validationElapsedMs });
    if (rows.length && b.defer_insert !== true) await insertQuestions(rows);
    return {
      saved: b.defer_insert === true ? 0 : rows.length,
      candidate_rows: b.defer_insert === true ? rows : undefined,
      source_elapsed_ms: sourceElapsedMs,
      provider_elapsed_ms: providerElapsedMs,
      validation_elapsed_ms: validationElapsedMs,
      rejected: rejected,
      duplicates: duplicates,
      course_title: course.title,
      topic_title: topic.title,
      topic_index: batchNo % topics.length,
      topic_count: topics.length,
      source_characters: source.length,
      requested: want,
      hard_saved: hardSaved,
      medium_saved: mediumSaved,
      shortfall: Math.max(0, want - rows.length)
    };
    };
    const requestedBudget = Number(b && b.budget_ms) || RUN_BUDGET_MS;
    const budgetMs = Math.min(RUN_BUDGET_MS, Math.max(15000, requestedBudget));
    // Internal course shards must receive the same real deadline as interactive runs.
    // Previously this branch bypassed runCtx entirely, so timeLeft() returned Infinity:
    // provider fallbacks and network timeouts could outlive the shard budget and hold
    // the scheduler/job lease without producing a batch checkpoint or metric.
    const runExecute = async function () {
      try {
        const result = await execute();
        recordShardStage('candidate_ready', { valid_rows: Number(result && result.candidate_rows && result.candidate_rows.length || result && result.saved || 0) });
        return result;
      } catch (error) {
        recordShardStage('failed', { provider: shardStage, error: String(error && error.message || error).slice(0, 700) });
        throw error;
      }
    };
    if (internalJob) {
      const inheritedContext = runCtx.getStore();
      if (!inheritedContext || !inheritedContext.fastQuestionBatch) {
        recordShardStage('context_missing', { error: 'Internal shard did not inherit the shared batch deadline context.' });
        throw new Error('Internal question shard is missing its shared generation deadline context.');
      }
      return runExecute();
    }
    return runCtx.run({ deadline: Date.now() + budgetMs }, async function () {
      await requireAuth(req);
      return execute();
    });
  },

  // Queue course-wide question generation. The durable worker writes in bounded batches
  // and resumes on the next scheduled run if a Worker time budget is reached.
  async queue_generation(req, res, b) {
    await requireAuth(req);
    const target = Math.min(Math.max(parseInt(b.target, 10) || 100, 1), 500);
    const topicIds = Array.isArray(b.topic_ids) ? b.topic_ids.map(String).filter(function (x) { return !!x.trim(); }).slice(0, 500) : [];
    const totalBefore = Math.max(0, parseInt(b.total_before, 10) || 0);
    let courses;
    if (String(b.course_id) === 'all') {
      courses = (await sb('/rest/v1/courses?select=id,title&limit=1000')).data || [];
    } else {
      if (!isId(String(b.course_id || ''))) throw new HttpError(400, 'Choose a valid course.');
      courses = (await sb('/rest/v1/courses?id=eq.' + enc(b.course_id) + '&select=id,title')).data || [];
    }
    if (!courses.length) throw new HttpError(404, 'Course not found.');
    const activeRows = (await sb('/rest/v1/question_jobs?select=id,course_id,course_title,target,saved,total_before,status,job_kind,created_at,updated_at&status=in.(pending,running)&order=created_at.desc&limit=100')).data || [];
    const active = activeRows.map(function (j) { return String(j.course_id); });
    const fresh = courses.filter(function (c) { return active.indexOf(String(c.id)) < 0; });
    for (let i = 0; i < fresh.length; i += 100) {
      const rows = fresh.slice(i, i + 100).map(function (c) {
        return { course_id: c.id, course_title: c.title, target: target, total_before: totalBefore, topic_ids: topicIds, saved: 0, status: 'pending', job_kind: 'course' };
      });
      await sb('/rest/v1/question_jobs', { method: 'POST', body: rows });
    }
    if (fresh.length) background(processJobs({ cronOk: true }));
    return { queued: fresh.length, skipped: courses.length - fresh.length, target: target, jobs: activeRows.filter(function (j) { return courses.some(function (c) { return String(c.id) === String(j.course_id); }); }) };
  },

  // Queue 500 source-checked questions for one supported uploaded document.
  async queue_pdf_generation(req, res, b) {
    await requireAuth(req);
    const materialId = String(b.material_id || '');
    const courseId = String(b.course_id || '');
    if (!isId(materialId) || !isId(courseId)) throw new HttpError(400, 'Choose a course and uploaded PDF.');
    const mat = ((await sb('/rest/v1/materials?id=eq.' + enc(materialId) + '&select=id,title,course,category,file_url')).data || [])[0];
    const selectedCourse = ((await sb('/rest/v1/courses?id=eq.' + enc(courseId) + '&select=id,title,code')).data || [])[0];
    if (!mat || !selectedCourse || !isPdfUrl(String(mat.file_url || ''))) throw new HttpError(404, 'Supported material or course not found.');
    if (isPastQuestionMaterial(mat)) {
      const pickedPast = await courseForMaterial(mat);
      let pastCourse = pickedPast.course || null;
      if (pickedPast.ambiguous) pastCourse = pickedPast.ambiguous.find(function(course){return String(course.id)===courseId;}) || null;
      if (!pastCourse || String(pastCourse.id)!==courseId) throw new HttpError(409,'The selected course does not match this past-question source PDF.');
      const importJob = await enqueuePastQuestionImportJob(mat,pastCourse);
      await setStatus(materialId,{qgen_status:importJob.already_done?'done':'pending',qgen_count:importJob.inserted_count||0,qgen_target:importJob.extracted_count||0,qgen_error:null});
      background(processPastQuestionImportJobs(1));
      return {queued:!importJob.already_done,already_done:!!importJob.already_done,job_id:importJob.job_id,mode:'past_question_cbt_import'};
    }
    // Never trust the course id sent by the admin page on its own. Resolve the
    // material's own course code/title first, then allow an explicit choice only
    // when multiple courses genuinely share that code.
    const picked = await courseForMaterial(mat);
    let course = picked.course || null;
    if (picked.ambiguous) {
      course = picked.ambiguous.filter(function (c) { return String(c.id) === courseId; })[0] || null;
      if (!course) throw new HttpError(409, 'This material matches several courses. Select the exact matching course before generating questions.');
    }
    if (!course) throw new HttpError(409, 'The uploaded material course (' + String(mat.course || mat.title || 'unknown') + ') does not match a course in the catalogue. Correct the material course before generating questions.');
    if (String(course.id) !== courseId) throw new HttpError(409, 'Selected course does not match this material. The material belongs to ' + String(course.code || course.title) + '.');
    const target = 100;
    const existing = ((await sb('/rest/v1/question_jobs?select=id&status=in.(pending,running)&job_kind=eq.pdf&material_ids=cs.' + enc(JSON.stringify([materialId])))).data || []);
    if (existing.length) return { queued: false, already_queued: true, job_id: existing[0].id, target: target };
    const already = await safeCount('questions', '&source_material_id=eq.' + enc(materialId));
    if (already >= target) return { queued: false, already: true, existing: already, target: target };
    const job = (await sb('/rest/v1/question_jobs?select=id&limit=1', { method: 'POST', headers: { Prefer: 'return=representation' }, body: {
      course_id: courseId, course_title: course.title, target: target, saved: already, status: 'pending', job_kind: 'pdf', material_ids: [materialId], total_before: 0
    }})).data || [];
    if (!job[0]) throw new HttpError(500, 'Could not queue PDF question generation.');
    background(processJobs({ cronOk: true }));
    return { queued: true, job_id: job[0].id, target: target, existing: already };
  },

  // Progress of the background jobs, for the admin page to show.
  async job_status(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/question_jobs?select=id,course_id,course_title,target,total_before,saved,batch_no,status,error,job_kind,material_ids,created_at,updated_at,retry_at&order=created_at.desc&limit=300')).data || [];
    const metricJobIds = rows.slice(0, 80).map(function (job) { return String(job.id); }).filter(Boolean);
    const metricFilter = metricJobIds.length ? '&job_id=in.(' + metricJobIds.map(enc).join(',') + ')' : '';
    const [batch_metrics, shard_metrics] = metricJobIds.length ? await Promise.all([
      sb('/rest/v1/question_generation_batch_metrics?select=id,job_id,course_id,course_title,job_kind,batch_no,requested,shard_count,shard_failures,saved,shortfall,source_max_ms,source_avg_ms,provider_max_ms,provider_avg_ms,validation_max_ms,validation_avg_ms,insert_ms,elapsed_ms,error_summary,created_at' + metricFilter + '&order=created_at.desc&limit=240'),
      sb('/rest/v1/question_generation_shard_metrics?select=id,job_id,batch_no,shard_no,requested,stage,provider,elapsed_ms,response_chars,valid_rows,error,key_count,http_status,model,provider_trace,created_at' + metricFilter + '&order=created_at.desc&limit=800')
    ]) : [{ data: [] }, { data: [] }];
    const batchMetricRows = batch_metrics.data || [];
    const shardMetricRows = shard_metrics.data || [];
    // Page through the linked question IDs because PostgREST may cap a single
    // response below 10,000 rows. An incomplete count must never be shown as verified.
    const linkedQuestionCounts = {};
    let questionOffset = 0;
    if (metricJobIds.length) {
      while (questionOffset < 10000) {
        const linkedPage = (await sb('/rest/v1/questions?select=generation_job_id&generation_job_id=in.(' + metricJobIds.map(enc).join(',') + ')&order=generation_job_id.asc&limit=1000&offset=' + questionOffset)).data || [];
        linkedPage.forEach(function (question) {
          const id = String(question.generation_job_id || '');
          if (id) linkedQuestionCounts[id] = (linkedQuestionCounts[id] || 0) + 1;
        });
        questionOffset += linkedPage.length;
        if (linkedPage.length < 1000) break;
      }
    }
    // Monitoring payload: reconcile committed questions, preserve legacy uncertainty, and expose provider/shard telemetry.
    // Keep the persisted counter intact for audit, but expose a verified count and
    // explicit mismatch so the admin UI never has to treat an unverified counter as fact.
    rows.forEach(function (job) {
      const id = String(job.id);
      const included = metricJobIds.indexOf(id) >= 0;
      const verified = linkedQuestionCounts[id] || 0;
      job.saved_reported = Number(job.saved) || 0;
      const verifiable = included && (verified > 0 || job.saved_reported === 0);
      job.saved_verified = verifiable ? verified : null;
      job.progress_delta = verifiable ? job.saved_reported - verified : null;
      job.progress_mismatch = verifiable && job.saved_reported !== verified;
      job.progress_verification = !included ? 'not_checked' : verifiable ? 'generation_job_id' : 'legacy_unlinked';
    });
    const summaryStatuses = ['pending','running','done','failed','cancelled'];
    const summaryCounts = await Promise.all(summaryStatuses.map(function(status){
      return safeCount('question_jobs','&job_kind=eq.pdf&status=eq.'+status);
    }));
    const summary = {};
    summaryStatuses.forEach(function(status,index){summary[status]=summaryCounts[index]||0;});
    const indexing = { pending: await safeCount('material_index_jobs', '&status=eq.pending'), running: await safeCount('material_index_jobs', '&status=eq.running'), failed: await safeCount('material_index_jobs', '&status=eq.failed') };
    const material_processing = { pending: await safeCount('material_processing_jobs', '&status=eq.pending'), running: await safeCount('material_processing_jobs', '&status=eq.running'), failed: await safeCount('material_processing_jobs', '&status=eq.failed') };
    const materials = (await sb('/rest/v1/materials?select=id,title,course,category,qgen_status,qgen_count,qgen_target,qgen_error,created_at,file_url,file_hash,content_fingerprint&order=created_at.desc&limit=50')).data || [];
    const material_summary = {
      total: await safeCount('materials',''),
      failed: await safeCount('materials','&qgen_status=eq.failed'),
      active: await safeCount('materials','&qgen_status=in.(pending,processing,running)'),
      completed: await safeCount('materials','&qgen_status=eq.done'),
      skipped: await safeCount('materials','&qgen_status=eq.skipped'),
      failed_indexes: indexing.failed,
      pending_indexes: indexing.pending,
      running_indexes: indexing.running
    };
    const ids = materials.map(function(m){return String(m.id);});
    const materialIdFilter = ids.length ? 'in.(' + ids.map(enc).join(',') + ')' : '';
    const pastImportJobs = ids.length ? ((await sb('/rest/v1/past_question_import_jobs?select=id,material_id,status,next_chunk,total_chunks,extracted_count,inserted_count,duplicate_count,error,updated_at&material_id='+materialIdFilter+'&order=updated_at.desc&limit=2000')).data||[]) : [];
    const pastImportByMaterial = {};
    pastImportJobs.forEach(function(job){const key=String(job.material_id);if(!pastImportByMaterial[key])pastImportByMaterial[key]=job;});

    const pdfBanks = ids.length ? ((await sb('/rest/v1/pdf_question_banks?select=id,material_id,status,generated_count,target_count,source_signature,last_error,updated_at&material_id=' + materialIdFilter + '&order=updated_at.desc&limit=2000')).data || []) : [];
    const matchingPdfBanks = pdfBanks.filter(function(bank){
      const material=materials.find(function(item){return String(item.id)===String(bank.material_id);});
      return material && String(bank.source_signature||'')===String(material.file_hash||material.file_url||'');
    });
    const pdfBankIds = matchingPdfBanks.map(function(bank){return String(bank.id);});
    const pdfBankFilter = pdfBankIds.length ? 'in.(' + pdfBankIds.map(enc).join(',') + ')' : '';
    const [pdfQuestionRows,pdfBankJobs] = pdfBankIds.length ? await Promise.all([
      sb('/rest/v1/pdf_questions?select=bank_id&bank_id=' + pdfBankFilter + '&limit=10000'),
      sb('/rest/v1/pdf_question_bank_jobs?select=bank_id,status,attempts,error,updated_at&bank_id=' + pdfBankFilter + '&limit=2000')
    ]) : [{data:[]},{data:[]}];
    const pdfQuestionCounts = {}, latestPdfJob = {};
    (pdfQuestionRows.data||[]).forEach(function(row){const key=String(row.bank_id);pdfQuestionCounts[key]=(pdfQuestionCounts[key]||0)+1;});
    (pdfBankJobs.data||[]).forEach(function(row){latestPdfJob[String(row.bank_id)]=row;});
    const pdfBankSummaryStatuses=['pending','processing','ready','failed'];
    const pdf_bank_summary={};
    for(const status of pdfBankSummaryStatuses) pdf_bank_summary[status]=await safeCount('pdf_question_banks','&status=eq.'+status);
    const pdf_bank_job_summary={};
    for(const status of ['pending','running','done','failed']) pdf_bank_job_summary[status]=await safeCount('pdf_question_bank_jobs','&status=eq.'+status);

    let topicRows = [], questionRows = [], indexRows = [];
    if (ids.length) {
      const idList = 'in.(' + ids.map(enc).join(',') + ')';
      const results = await Promise.all([
        sb('/rest/v1/material_topics?select=material_id,topic&material_id=' + idList + '&limit=10000'),
        sb('/rest/v1/questions?select=source_material_id&source_material_id=' + idList + '&limit=10000'),
        sb('/rest/v1/material_index_jobs?select=material_id,status,error,attempts&material_id=' + idList + '&order=created_at.desc&limit=10000')
      ]);
      topicRows = results[0].data || [];
      questionRows = results[1].data || [];
      indexRows = results[2].data || [];
    }
    const topicCounts = {}, questionCounts = {}, latestIndex = {};
    topicRows.forEach(function(r){const k=String(r.material_id);topicCounts[k]=(topicCounts[k]||0)+1;});
    questionRows.forEach(function(r){const k=String(r.source_material_id);questionCounts[k]=(questionCounts[k]||0)+1;});
    indexRows.forEach(function(r){const k=String(r.material_id);if(!latestIndex[k])latestIndex[k]=r;});
    const jobByMaterial = {};
    rows.filter(function(j){return j.job_kind==='pdf'&&Array.isArray(j.material_ids);}).forEach(function(j){
      j.material_ids.forEach(function(id){if(!jobByMaterial[String(id)])jobByMaterial[String(id)]=j;});
    });
    const material_progress = materials.map(function(m){
      const id=String(m.id), job=jobByMaterial[id]||null, questions=questionCounts[id]||0;
      const topics=topicCounts[id]||0, index=latestIndex[id]||null, pastImport=pastImportByMaterial[id]||null;
      return {
        id:id,title:m.title||'Untitled material',course:m.course||'Course not assigned',category:m.category||'',
        qgen_status:m.qgen_status||'pending',qgen_count:Number(m.qgen_count)||0,qgen_error:m.qgen_error||null,
        questions:questions,target:m.qgen_target==null?100:Number(m.qgen_target),topics:topics,
        index_status:index?index.status:(m.content_fingerprint?'done':'pending'),
        index_error:index&&index.error||null,index_attempts:index?Number(index.attempts)||0:0,
        job_status:job?job.status:null,updated_at:job&&job.updated_at||m.created_at||null,
        question_job_id:job&&job.id||null,
        past_import_status:pastImport&&pastImport.status||null,
        past_import_extracted:Number(pastImport&&pastImport.extracted_count)||0,
        past_import_inserted:Number(pastImport&&pastImport.inserted_count)||0,
        past_import_duplicates:Number(pastImport&&pastImport.duplicate_count)||0,
        past_import_error:pastImport&&pastImport.error||null,
        past_import_next_chunk:Number(pastImport&&pastImport.next_chunk)||0,
        past_import_total_chunks:Number(pastImport&&pastImport.total_chunks)||0,
        pdf_bank_status:(matchingPdfBanks.find(function(bank){return String(bank.material_id)===id;})||{}).status||null,
        pdf_questions:pdfQuestionCounts[String((matchingPdfBanks.find(function(bank){return String(bank.material_id)===id;})||{}).id||'')]||0,
        pdf_target:100,
        pdf_bank_error:(function(){const bank=matchingPdfBanks.find(function(item){return String(item.material_id)===id;});const pdfJob=bank&&latestPdfJob[String(bank.id)];return bank&&bank.last_error||pdfJob&&pdfJob.error||null;})(),
        pdf_job_status:(function(){const bank=matchingPdfBanks.find(function(item){return String(item.material_id)===id;});const pdfJob=bank&&latestPdfJob[String(bank.id)];return pdfJob&&pdfJob.status||null;})()
      };
    });
    const provider_summary = {};
    shardMetricRows.forEach(function (metric) {
      if (!/^provider_attempt_(success|failed|empty)$/.test(String(metric.stage || ''))) return;
      const provider = String(metric.provider || 'unknown');
      const item = provider_summary[provider] || (provider_summary[provider] = { attempts: 0, successes: 0, failures: 0, empty: 0, total_ms: 0, max_ms: 0 });
      item.attempts++;
      if (metric.stage === 'provider_attempt_success') item.successes++;
      else if (metric.stage === 'provider_attempt_failed') item.failures++;
      else item.empty++;
      const elapsed = Math.max(0, Number(metric.elapsed_ms) || 0);
      item.total_ms += elapsed;
      item.max_ms = Math.max(item.max_ms, elapsed);
    });
    Object.keys(provider_summary).forEach(function (provider) {
      const item = provider_summary[provider];
      item.avg_ms = item.attempts ? Math.round(item.total_ms / item.attempts) : 0;
      delete item.total_ms;
    });
    return {
      jobs: rows, summary: summary, indexing: indexing, material_processing: material_processing, material_summary: material_summary, material_progress: material_progress,
      batch_metrics: batchMetricRows, shard_metrics: shardMetricRows, provider_summary: provider_summary, pdf_bank_summary:pdf_bank_summary, pdf_bank_job_summary:pdf_bank_job_summary
    };
  },

  // Stops every job that is waiting or running.
  async cancel_jobs(req) {
    await requireAuth(req);
    await sb('/rest/v1/question_jobs?status=in.(pending,running)', { method: 'PATCH', body: { status: 'cancelled', locked_until: null, updated_at: new Date().toISOString() } });
    return { ok: true };
  },

  // Scheduled durable material + question workers. Upload extraction is resumed from
  // its own queue if the original admin request/background task is interrupted.
  async run_pdf_question_banks(req) {
    if (!req.cronOk) await requireAuth(req);
    return await processPdfQuestionBankJobs(1);
  },

  // Separate one-at-a-time worker for source past-question imports. This keeps
  // extraction resumable and prevents it from competing with course generation.
  async run_past_question_imports(req) {
    if (!req.cronOk) await requireAuth(req);
    return await processPastQuestionImportJobs(1);
  },

  // Explicit admin fallback for the scheduled PDF practice-bank worker.
  // Processes at most one due bank and returns its verified outcome to the queue UI.
  async process_pdf_question_banks_now(req) {
    await requireAuth(req);
    const now=new Date().toISOString();
    const due=(await sb('/rest/v1/pdf_question_bank_jobs?select=id,bank_id&status=in.(pending,running)&attempts=lt.'+PDF_BANK_MAX_FAILURES+'&and=(or(locked_until.is.null,locked_until.lt.'+enc(now)+'),or(retry_at.is.null,retry_at.lte.'+enc(now)+'))&order=created_at.asc&limit=1')).data||[];
    if(!due.length)return{processed:0,started:false,reason:'no_due_job'};
    background(processPdfQuestionBankJobs(1));
    return{processed:1,started:true,bank_id:due[0].bank_id};
  },

  async run_jobs(req) {
    if (!req.cronOk) await requireAuth(req);
    let material_processing = { completed:0, failed:0, retried:0 };
    let material_processing_requeued = 0;
    let material_indexes_enqueued = 0;
    try { material_processing_requeued = await enqueueStalledR2MaterialJobs(); }
    catch (error) { console.warn('Stalled R2 material sweep failed:', error && error.message || String(error)); }
    try { material_indexes_enqueued = await enqueueMissingR2MaterialIndexes(); }
    catch (error) { console.warn('Missing R2 material index sweep failed:', error && error.message || String(error)); }
    const result = await processJobs({ cronOk: true });
    // Question jobs take priority. Material extraction can use the same AI provider
    // pool, so only process an upload when the question queue has no due or running work.
    if (!result.skipped && Number(result.worked || 0) === 0 && Number(result.queued || 0) === 0 && Number(result.running || 0) === 0) {
      try { material_processing = await processMaterialUploadJobs(1); }
      catch (error) { console.error('Durable material processing pass failed:', error && error.message || String(error)); }
      // Similarity indexing is lower priority than question generation and material extraction.
      background(processMaterialIndexJobs());
    }
    return Object.assign({}, result, { material_processing:material_processing, material_processing_requeued:material_processing_requeued, material_indexes_enqueued:material_indexes_enqueued });
  },

  // Legacy question quality review: creates AI-suggested drafts only. Live questions are never changed here.
  async quality_review_status(req) {
    await requireAuth(req);
    const statuses = ['pending','source_missing','processing','draft_ready','approved','rejected','failed'];
    const counts = {};
    for (const status of statuses) counts[status] = await count('question_quality_reviews', '&status=eq.' + status);
    return { counts: counts, total: Object.values(counts).reduce(function (a,b) { return a+b; }, 0) };
  },

  async quality_review_process(req, res, b) {
    await requireAuth(req);
    if (!(await hasKeys())) throw new HttpError(500, 'No Gemini API key found. Add one in Admin > API Keys.');
    const limit = Math.min(Math.max(parseInt(b.limit, 10) || 2, 1), 3);
    const picked = (await sb('/rest/v1/question_quality_reviews?status=eq.pending&select=id,question_id,course_id,source_material_id,original_question&order=created_at.asc&limit=' + limit)).data || [];
    const results = [];
    for (const item of picked) {
      const claimed = (await sb('/rest/v1/question_quality_reviews?id=eq.' + enc(item.id) + '&status=eq.pending', {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: { status: 'processing', attempts: 1, updated_at: new Date().toISOString(), last_error: null }
      })).data || [];
      if (!claimed.length) continue;
      try {
        if (!item.source_material_id) throw new HttpError(422, 'No linked course material; this question cannot be verified against a PDF.');
        const mat = ((await sb('/rest/v1/materials?id=eq.' + enc(item.source_material_id) + '&select=*')).data || [])[0];
        if (!mat) throw new HttpError(422, 'The linked course material no longer exists.');
        const course = ((await sb('/rest/v1/courses?id=eq.' + enc(item.course_id) + '&select=id,title,code')).data || [])[0];
        if (!course) throw new HttpError(422, 'The linked course record no longer exists.');
        const materialText = await loadMaterialText(mat);
        const old = item.original_question || {};
        const prompt =
          'Audit and, only where needed, improve this existing multiple-choice question for a FUNAAB university course.\n' +
          'COURSE: ' + (course.code || '') + ' ' + course.title + '\nMATERIAL: ' + (mat.title || '') + '\n' +
          'Use ONLY the material below. Do not rely on outside facts. Preserve the learning objective, but raise shallow recall to fair university-level application, interpretation, analysis or multi-step reasoning when the source supports it. Never make it difficult through ambiguity or trick wording.\n' +
          'Return exactly one JSON array item with: decision ("keep", "rewrite", or "reject"), question, four options, correct_index (0-3), explanation (at least 40 characters), difficulty ("medium" or "hard"), source_quote (an exact 15-200 character excerpt from the material), notes.\n' +
          'If the existing item is sound, decision may be "keep". If it cannot be answered confidently from the source, use "reject". Exactly one option must be correct. Keep the source quote plain text.\n' +
          'EXISTING ITEM:\n' + JSON.stringify(old) + '\n\n<MATERIAL>\n' + materialText.slice(0, 180000) + '\n</MATERIAL>';
        const schema = {
          type: 'ARRAY', items: { type: 'OBJECT',
            properties: {
              decision: { type: 'STRING', enum: ['keep','rewrite','reject'] },
              question: { type: 'STRING' },
              options: { type: 'ARRAY', items: { type: 'STRING' } },
              correct_index: { type: 'INTEGER' },
              explanation: { type: 'STRING' },
              difficulty: { type: 'STRING', enum: ['medium','hard'] },
              source_quote: { type: 'STRING' },
              notes: { type: 'STRING' }
            },
            required: ['decision','question','options','correct_index','explanation','difficulty','source_quote','notes']
          }
        };
        const raw = await askGemini('', {
          systemInstruction: { parts: [{ text: 'You are a rigorous university assessment reviewer. Verify every answer against the supplied course source. Return JSON only.' }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.15, maxOutputTokens: 5000, responseMimeType: 'application/json', responseSchema: schema }
        });
        const arr = parseJsonArray(raw), draft = arr && arr[0];
        const options = draft && Array.isArray(draft.options) ? draft.options.map(function (v) { return String(v || '').trim(); }) : [];
        const quote = draft && typeof draft.source_quote === 'string' ? draft.source_quote.trim() : '';
        const valid = draft && ['keep','rewrite','reject'].includes(draft.decision) &&
          typeof draft.question === 'string' && draft.question.trim().length > 10 &&
          options.length === 4 && options.every(Boolean) && new Set(options.map(normQ)).size === 4 &&
          Number.isInteger(draft.correct_index) && draft.correct_index >= 0 && draft.correct_index < 4 &&
          typeof draft.explanation === 'string' && draft.explanation.trim().length >= 40 &&
          ['medium','hard'].includes(draft.difficulty) && normText(quote).length >= 15 &&
          normText(materialText).includes(normText(quote));
        if (!valid) throw new Error('The review draft failed source or answer validation.');
        const proposed = {
          decision: draft.decision, question: draft.question.trim(), options: options,
          correct_index: draft.correct_index, explanation: draft.explanation.trim(),
          difficulty: draft.difficulty, source_quote: quote.slice(0,400)
        };
        await sb('/rest/v1/question_quality_reviews?id=eq.' + enc(item.id), {
          method: 'PATCH',
          body: { status: 'draft_ready', proposed_question: proposed, review_notes: String(draft.notes || '').slice(0,2000), updated_at: new Date().toISOString(), last_error: null }
        });
        results.push({ question_id: item.question_id, status: 'draft_ready', decision: draft.decision });
      } catch (e) {
        const message = String((e && e.message) || 'Review failed.').slice(0,1000);
        const status = /No linked|no longer exists|cannot be verified/i.test(message) ? 'source_missing' : 'failed';
        await sb('/rest/v1/question_quality_reviews?id=eq.' + enc(item.id), {
          method: 'PATCH', body: { status: status, last_error: message, updated_at: new Date().toISOString() }
        });
        results.push({ question_id: item.question_id, status: status, error: message });
      }
    }
    return { processed: results.length, results: results };
  },

  // Rewrites OLD questions that show maths as plain text (x^2, sqrt(3), H2SO4 ...) in LaTeX, a few at a time.
  // The admin page calls this again and again with the returned "next_after" until "done" is true.
  // Options keep their order, so the correct answer stays correct. Nothing is changed unless the ordinary words survive.
  async fix_math(req, res, b) {
    await requireAuth(req);
    if (!(await hasKeys())) throw new HttpError(500, 'No Gemini API key found. Open the API Keys section in this panel and add one.');
    const ids = Array.isArray(b.course_ids) ? b.course_ids.map(String).filter(isId).slice(0, 200) : [];
    const limit = Math.min(Math.max(parseInt(b.limit, 10) || 12, 1), 20);
    let cursor = b.after ? String(b.after) : '';
    if (cursor && !isId(cursor)) throw new HttpError(400, 'Bad position.');
    const filter = ids.length ? '&course_id=in.(' + ids.map(enc).join(',') + ')' : '';

    // collect up to `limit` questions that still show maths as plain text
    const batch = [];
    let scanned = 0, done = false, filled = false;
    for (let guard = 0; guard < 10 && !filled && !done; guard++) {
      const rows = (await sb('/rest/v1/questions?select=id,question,options,explanation&order=id.asc&limit=100' + (cursor ? '&id=gt.' + enc(cursor) : '') + filter)).data || [];
      if (!rows.length) { done = true; break; }
      for (const r of rows) {
        cursor = String(r.id); scanned++;
        if (needsMathFix(r)) { batch.push(r); if (batch.length >= limit) { filled = true; break; } }
      }
      if (!filled && rows.length < 100) done = true;
    }
    if (!batch.length) return { scanned: scanned, changed: 0, rejected: 0, next_after: cursor, done: done };

    const payload = batch.map(function (r) { return { id: String(r.id), question: r.question, options: r.options, explanation: r.explanation || '' }; });
    const prompt =
      'Below are exam questions as a JSON array. Some write mathematics, formulas or chemical equations as plain text (for example x^2, sqrt(3), 1/2, H2SO4).\n' +
      'Rewrite ONLY those mathematical parts in LaTeX: inline \\( ... \\), on its own line \\[ ... \\], chemistry \\(\\ce{H2SO4}\\). Never use a single dollar sign.\n' +
      'Rules: keep every ordinary word, the meaning, the number of options and their ORDER exactly the same. Do not solve, correct, shorten or reword anything. ' +
      'If an item needs no LaTeX, return it unchanged. Return ALL the items with the same "id". Inside the JSON every backslash must be doubled.\n\n' +
      JSON.stringify(payload);
    const body = {
      systemInstruction: { parts: [{ text: 'You are a careful LaTeX typesetter for university exam questions. Reply with a JSON array only, no other text.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 16000,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: { id: { type: 'STRING' }, question: { type: 'STRING' }, options: { type: 'ARRAY', items: { type: 'STRING' } }, explanation: { type: 'STRING' } },
            required: ['id', 'question', 'options', 'explanation']
          }
        }
      }
    };
    const out = parseJsonArray(await askGemini('', body));
    if (!out) throw new HttpError(502, 'The maths fixer returned an unreadable answer. Try again.');
    const byId = {};
    out.forEach(function (it) { if (it && it.id != null) byId[String(it.id)] = it; });

    let changed = 0, rejected = 0;
    for (const r of batch) {
      const it = byId[String(r.id)];
      const okShape = it && typeof it.question === 'string' && it.question.trim() &&
        Array.isArray(it.options) && it.options.length === r.options.length &&
        it.options.every(function (o) { return typeof o === 'string' && o.trim(); });
      if (!okShape) { rejected++; continue; }
      const expl = String(it.explanation || '').trim();
      const same = it.question.trim() === String(r.question).trim() &&
        it.options.every(function (o, i) { return o.trim() === String(r.options[i]).trim(); }) &&
        (!expl || expl === String(r.explanation || '').trim());
      if (same) continue;
      const kept = wordsKept(r.question, it.question) &&
        r.options.every(function (o, i) { return wordsKept(o, it.options[i]); }) &&
        (!r.explanation || !expl || wordsKept(r.explanation, expl));
      if (!kept) { rejected++; continue; }
      const patch = { question: it.question.trim(), options: it.options.map(function (o) { return o.trim(); }) };
      if (expl && r.explanation) patch.explanation = expl;
      await sb('/rest/v1/questions?id=eq.' + enc(String(r.id)), { method: 'PATCH', body: patch });
      changed++;
    }
    return { scanned: scanned, changed: changed, rejected: rejected, next_after: cursor, done: done };
  },

  // Moves questions that were filed under the wrong course (e.g. another course with the same code) to the right one.
  async refile_questions(req) {
    await requireAuth(req);
    const courses = (await sb('/rest/v1/courses?select=id,title,code&limit=1000')).data || [];
    const mats = (await sb('/rest/v1/materials?select=id,title,course,topic&limit=1000')).data || [];
    let moved = 0, unclear = 0;
    for (const m of mats) {
      const r = pickCourse(m, courses);
      if (!r.course) { if (r.ambiguous) unclear++; continue; }
      const f = '&source_material_id=eq.' + enc(String(m.id)) + '&course_id=neq.' + enc(r.course.id);
      const wrong = await safeCount('questions', f);
      if (!wrong) continue;
      await sb('/rest/v1/questions?select=id' + f, { method: 'PATCH', body: { course_id: r.course.id } });
      moved += wrong;
    }
    return { moved: moved, unclear: unclear };
  },

  // Shows, for every file that has written questions, which course those questions are filed under.
  async question_sources(req) {
    await requireAuth(req);
    const courses = (await sb('/rest/v1/courses?select=id,title,code&limit=1000')).data || [];
    const mats = (await sb('/rest/v1/materials?select=id,title&limit=1000')).data || [];
    const byMat = {};
    for (let off = 0; off < 50000; off += 1000) {
      const rows = (await sb('/rest/v1/questions?select=source_material_id,course_id&source_material_id=not.is.null&order=id.asc&limit=1000&offset=' + off)).data || [];
      rows.forEach(function (r) { const k = String(r.source_material_id); byMat[k] = byMat[k] || {}; byMat[k][r.course_id] = (byMat[k][r.course_id] || 0) + 1; });
      if (rows.length < 1000) break;
    }
    const label = {}; courses.forEach(function (c) { label[c.id] = (c.code ? c.code + ' - ' : '') + c.title; });
    return {
      materials: mats.filter(function (m) { return byMat[String(m.id)]; }).map(function (m) {
        return { id: m.id, title: m.title, where: Object.keys(byMat[String(m.id)]).map(function (cid) { return { course_id: cid, title: label[cid] || 'A course that no longer exists', count: byMat[String(m.id)][cid] }; }) };
      }),
      courses: courses.map(function (c) { return { id: c.id, label: label[c.id] }; })
    };
  },

  async move_material_questions(req, res, b) {
    await requireAuth(req);
    if (!isId(String(b.material_id)) || !isId(String(b.course_id))) throw new HttpError(400, 'Choose a file and a course.');
    const f = '&source_material_id=eq.' + enc(String(b.material_id)) + '&course_id=neq.' + enc(String(b.course_id));
    const n = await safeCount('questions', f);
    if (n) await sb('/rest/v1/questions?select=id' + f, { method: 'PATCH', body: { course_id: b.course_id } });
    return { moved: n };
  },

  // Courses that share one code (e.g. several CHM 101 topics) with how many questions each has.
  async duplicate_courses(req) {
    await requireAuth(req);
    const courses = (await sb('/rest/v1/courses?select=id,title,code&limit=1000')).data || [];
    const groups = {};
    courses.forEach(function (c) { const k = normText(c.code); if (!k) return; (groups[k] = groups[k] || []).push(c); });
    const out = [];
    for (const k of Object.keys(groups)) {
      if (groups[k].length < 2) continue;
      const list = [];
      for (const c of groups[k]) list.push({ id: c.id, title: c.title, questions: await safeCount('questions', '&course_id=eq.' + enc(String(c.id))) });
      list.sort(function (a, b) { return b.questions - a.questions; });
      out.push({ code: String(groups[k][0].code).trim(), courses: list });
    }
    return { groups: out };
  },

  // Merges courses that share a code into one: every question moves to the course being kept, the others are removed.
  async merge_courses(req, res, b) {
    await requireAuth(req);
    const ids = Array.isArray(b.ids) ? b.ids.map(String) : [];
    if (ids.length < 2 || !ids.every(isId) || !isId(String(b.keep)) || ids.indexOf(String(b.keep)) < 0) throw new HttpError(400, 'Choose the courses to merge.');
    const rows = (await sb('/rest/v1/courses?select=id,code&id=in.(' + ids.map(enc).join(',') + ')')).data || [];
    const codes = {}; rows.forEach(function (r) { codes[normText(r.code)] = 1; });
    if (rows.length !== ids.length || Object.keys(codes).length !== 1 || !Object.keys(codes)[0]) throw new HttpError(400, 'Only courses with the same code can be merged.');
    const keep = String(b.keep), title = String(b.title || '').trim().slice(0, 150);
    let moved = 0, removed = 0, notRemoved = 0;
    for (const id of ids.filter(function (x) { return x !== keep; })) {
      const n = await safeCount('questions', '&course_id=eq.' + enc(id));
      if (n) await sb('/rest/v1/questions?course_id=eq.' + enc(id), { method: 'PATCH', body: { course_id: b.keep } });
      moved += n;
      try { await sb('/rest/v1/courses?id=eq.' + enc(id), { method: 'DELETE' }); removed++; }
      catch (e) { notRemoved++; }   // something else still points at it: the questions are already moved, so it is just left empty
    }
    if (title) await sb('/rest/v1/courses?id=eq.' + enc(keep), { method: 'PATCH', body: { title: title } });
    return { moved: moved, removed: removed, notRemoved: notRemoved };
  },

  // Materials are filed by course code only: a material saved under a course title is switched to that course's code.
  async normalize_material_courses(req) {
    await requireAuth(req);
    const courses = (await sb('/rest/v1/courses?select=title,code&limit=1000')).data || [];
    const mats = (await sb('/rest/v1/materials?select=id,course&limit=2000')).data || [];
    const byTitle = {};
    courses.forEach(function (c) { if (c.code && c.title) byTitle[normText(c.title)] = String(c.code).trim(); });
    let changed = 0;
    for (const m of mats) {
      const t = normText(m.course), code = byTitle[t];
      if (code && normText(code) !== t) {
        await sb('/rest/v1/materials?id=eq.' + enc(String(m.id)), { method: 'PATCH', body: { course: code } });
        changed++;
      }
    }
    return { changed: changed };
  },

  async notify(req, res, b) {
    await requireAuth(req);
    const db = (configCtx.getStore() || {}).DB;
    if (!db) throw new HttpError(503, 'Cloudflare D1 is unavailable.');
    const title = String(b.title || '').trim().slice(0, 120);
    if (!title) throw new HttpError(400, 'Add a title.');
    const type = ['info', 'exam', 'study', 'community', 'welcome', 'announcement'].indexOf(b.type) > -1 ? b.type : 'info';
    let ids;
    if (b.to === 'all') {
      const result = await db.prepare('SELECT auth_user_id FROM student_profiles WHERE profile_status = ?').bind('active').all();
      ids = (result.results || []).map(function (x) { return x.auth_user_id; });
    } else if (isId(String(b.to))) {
      const exists = await db.prepare('SELECT auth_user_id FROM student_profiles WHERE auth_user_id = ? AND profile_status = ? LIMIT 1').bind(String(b.to), 'active').first();
      if (!exists) throw new HttpError(404, 'Student account was not found.');
      ids = [exists.auth_user_id];
    } else throw new HttpError(400, 'Choose who to send to.');
    const body = String(b.body || '').slice(0, 600);
    for (let i = 0; i < ids.length; i += 100) {
      const statements = ids.slice(i, i + 100).map(function (id) {
        return db.prepare('INSERT INTO notifications (id, recipient_auth_user_id, notification_type, title, body, metadata_json) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), id, type, title, body, JSON.stringify({ source: 'admin_broadcast', type: type }));
      });
      if (statements.length) await db.batch(statements);
    }
    return { sent: ids.length };
  },

  async notif_history(req) {
    await requireAuth(req);
    const db = (configCtx.getStore() || {}).DB;
    if (!db) throw new HttpError(503, 'Cloudflare D1 is unavailable.');
    const result = await db.prepare("SELECT title, body, notification_type AS type, COUNT(*) AS count, MAX(created_at) AS last_at FROM notifications WHERE json_extract(metadata_json, '$.source') = 'admin_broadcast' GROUP BY title, body, notification_type ORDER BY last_at DESC LIMIT 30").all();
    return { items: result.results || [] };
  },

  async del_notifs(req, res, b) {
    await requireAuth(req);
    const db = (configCtx.getStore() || {}).DB;
    if (!db) throw new HttpError(503, 'Cloudflare D1 is unavailable.');
    if (!b.title) throw new HttpError(400, 'Missing title.');
    if (b.body) {
      await db.prepare("DELETE FROM notifications WHERE title = ? AND body = ? AND json_extract(metadata_json, '$.source') = 'admin_broadcast'").bind(String(b.title), String(b.body)).run();
    } else {
      await db.prepare("DELETE FROM notifications WHERE title = ? AND (body IS NULL OR body = '') AND json_extract(metadata_json, '$.source') = 'admin_broadcast'").bind(String(b.title)).run();
    }
    return { ok: true };
  },

  async import_questions(req, res, b) {
    await requireAuth(req);
    if (!isId(String(b.course_id))) throw new HttpError(400, 'Choose a course.');
    const items = b.items;
    if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'No questions found.');
    if (items.length > 300) throw new HttpError(400, 'Import up to 300 questions at a time.');
    const db = (configCtx.getStore() || {}).DB;
    if (!db) throw new HttpError(503, 'Cloudflare D1 is unavailable.');
    const course = await db.prepare('SELECT id FROM courses WHERE id = ? LIMIT 1').bind(String(b.course_id)).first();
    if (!course) throw new HttpError(404, 'Course not found.');
    const rows = items.map(function (it, i) {
      const n = 'Question ' + (i + 1) + ': ';
      if (!it || typeof it.question !== 'string' || !it.question.trim()) throw new HttpError(400, n + 'missing "question".');
      if (!Array.isArray(it.options) || it.options.length < 2 || it.options.length > 8 || !it.options.every(function (o) { return typeof o === 'string' && o.trim(); })) throw new HttpError(400, n + '"options" needs 2 to 8 non-empty texts.');
      if (!Number.isInteger(it.correct_index) || it.correct_index < 0 || it.correct_index >= it.options.length) throw new HttpError(400, n + '"correct_index" must point at one of the options (first is 0).');
      const metadata = {};
      if (it.difficulty) metadata.difficulty = String(it.difficulty).slice(0, 30);
      const img = /^https:\/\//i.test(String(it.image_url || '')) ? String(it.image_url).trim() : null;
      const svg = cleanSvg(it.svg);
      if (img) metadata.image_url = img;
      if (svg) metadata.svg = svg;
      return {
        id: crypto.randomUUID(),
        course_id: String(b.course_id),
        question_text: it.question.trim(),
        question_type: 'multiple_choice',
        options_json: JSON.stringify(it.options.map(function (o) { return o.trim(); })),
        answer_key: String(it.correct_index),
        explanation: it.explanation == null ? null : String(it.explanation),
        status: 'published',
        source_type: 'admin_import',
        metadata_json: JSON.stringify(metadata)
      };
    });
    const statement = 'INSERT INTO question_bank (id,course_id,question_text,question_type,options_json,answer_key,explanation,status,source_type,metadata_json) VALUES (?,?,?,?,?,?,?,?,?,?)';
    const batch = rows.map(function (row) {
      return db.prepare(statement).bind(row.id,row.course_id,row.question_text,row.question_type,row.options_json,row.answer_key,row.explanation,row.status,row.source_type,row.metadata_json);
    });
    await db.batch(batch);
    return { added: rows.length };
  },
  
  // PRIME COMMAND V2 — fast deterministic admin operations plus approval-gated writes.
  async pc_task_history(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/prime_command_tasks?select=id,task_type,title,instruction,status,result,created_at&order=created_at.desc&limit=40')).data || [];
    return { tasks: rows };
  },

  async pc_approvals(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/prime_command_approvals?select=id,action_type,title,description,payload,status,created_at,reviewed_at,executed_at,error&order=created_at.desc&limit=40')).data || [];
    return { approvals: rows };
  },

  async pc_audit_history(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/prime_command_audit?select=id,approval_id,action_type,title,outcome,details,created_at&order=created_at.desc&limit=30')).data || [];
    return { audit: rows };
  },

  async pc_questions(req, res, b) {
    await requireAuth(req);
    const limit = Math.min(Math.max(parseInt(b.limit, 10) || 12, 1), 30);
    const q = clean(b.q || '');
    let path = '/rest/v1/questions?select=id,course_id,question,options,correct_index,explanation,difficulty,created_at&order=created_at.desc&limit=' + limit;
    if (q) path += '&question=ilike.*' + enc(q) + '*';
    if (b.course_id && isId(String(b.course_id))) path += '&course_id=eq.' + enc(b.course_id);
    const rows = (await sb(path)).data || [];
    const courses = (await sb('/rest/v1/courses?select=id,title,code&limit=1000')).data || [];
    const byId = {};
    courses.forEach(function(c) { byId[String(c.id)] = c; });
    return { questions: rows.map(function(x) { const c=byId[String(x.course_id)]||{}; return Object.assign({},x,{course_title:c.title||c.code||'Unknown course'}); }) };
  },

  async pc_create_approval(req, res, b) {
    await requireAuth(req);
    const type = String(b.action_type || '');
    const payload = b.payload || {};
    let title = '', description = '';
    if (type === 'queue_generation') {
      const courseId = String(payload.course_id || '');
      const target = Math.min(Math.max(parseInt(payload.target, 10) || 25, 5), 500);
      if (courseId !== 'all' && !isId(courseId)) throw new HttpError(400, 'Choose a valid course.');
      if (courseId !== 'all') {
        const c = ((await sb('/rest/v1/courses?id=eq.' + enc(courseId) + '&select=id,title')).data || [])[0];
        if (!c) throw new HttpError(400, 'Course not found.');
        title = 'Generate questions: ' + c.title;
        description = 'Queue up to ' + target + ' new questions for ' + c.title + '.';
      } else {
        title = 'Generate questions for all courses';
        description = 'Queue up to ' + target + ' new questions for every course.';
      }
      payload.target = target;
      payload.course_id = courseId;
    } else if (type === 'create_question' || type === 'update_question') {
      const data = payload.data || {};
      if (!isId(String(data.course_id || ''))) throw new HttpError(400, 'Choose a valid course.');
      const course = ((await sb('/rest/v1/courses?id=eq.' + enc(data.course_id) + '&select=id,title')).data || [])[0];
      if (!course) throw new HttpError(400, 'Course not found.');
      const options = Array.isArray(data.options) ? data.options.map(function(x){return String(x||'').trim();}) : [];
      if (String(data.question||'').trim().length < 10 || options.length !== 4 || options.some(function(x){return !x;}) || new Set(options).size !== 4 || !Number.isInteger(Number(data.correct_index)) || Number(data.correct_index)<0 || Number(data.correct_index)>3) {
        throw new HttpError(400, 'A question needs a prompt, four different options and a correct option index from 0 to 3.');
      }
      if (type === 'update_question' && !isId(String(payload.id || ''))) throw new HttpError(400, 'Question id is invalid.');
      payload.data = { course_id:data.course_id, question:String(data.question).trim(), options:options, correct_index:Number(data.correct_index), explanation:String(data.explanation||'').trim(), difficulty:['easy','medium','hard'].indexOf(data.difficulty)>-1?data.difficulty:'medium' };
      title = (type === 'create_question' ? 'Add question to ' : 'Update question in ') + course.title;
      description = payload.data.question.slice(0,180);
    } else {
      throw new HttpError(400, 'This action is not available for approval.');
    }
    const row = { action_type:type, title:title, description:description, payload:payload, status:'pending' };
    const saved = (await sb('/rest/v1/prime_command_approvals', { method:'POST', headers:{Prefer:'return=representation'}, body:row })).data || [];
    const approval = saved[0];
    if (!approval) throw new HttpError(500, 'Could not create the approval request.');
    background(sb('/rest/v1/prime_command_tasks', { method:'POST', body:{ task_type:'approval', title:title, instruction:description, status:'awaiting_approval', result:{ approval_id:approval.id } } }));
    return { ok:true, approval:approval };
  },

  async pc_decide_approval(req, res, b) {
    await requireAuth(req);
    if (!isId(String(b.id || ''))) throw new HttpError(400, 'Approval id is invalid.');
    const decision = String(b.decision || '');
    if (decision !== 'approve' && decision !== 'reject') throw new HttpError(400, 'Choose approve or reject.');
    const changed = (await sb('/rest/v1/prime_command_approvals?id=eq.' + enc(b.id) + '&status=eq.pending', {
      method:'PATCH', headers:{Prefer:'return=representation'},
      body:{ status:decision === 'approve' ? 'approved' : 'rejected', reviewed_at:new Date().toISOString() }
    })).data || [];
    if (!changed.length) throw new HttpError(409, 'This approval has already been handled.');
    const approval = changed[0];
    if (decision === 'reject') {
      background(sb('/rest/v1/prime_command_audit', {method:'POST',body:{approval_id:approval.id,action_type:approval.action_type,title:approval.title,outcome:'rejected',details:{}}}));
      return { ok:true, status:'rejected' };
    }
    try {
      const p = approval.payload || {};
      let result;
      if (approval.action_type === 'queue_generation') result = await actions.queue_generation(req, res, p);
      else if (approval.action_type === 'create_question') result = await actions.save(req, res, {table:'questions',data:p.data});
      else if (approval.action_type === 'update_question') result = await actions.save(req, res, {table:'questions',id:p.id,data:p.data});
      else throw new HttpError(403, 'Approved action is not on the allowlist.');
      await sb('/rest/v1/prime_command_approvals?id=eq.' + enc(b.id), {method:'PATCH',body:{status:'completed',executed_at:new Date().toISOString(),result:result}});
      background(sb('/rest/v1/prime_command_audit', {method:'POST',body:{approval_id:approval.id,action_type:approval.action_type,title:approval.title,outcome:'completed',details:result||{}}}));
      background(sb('/rest/v1/prime_command_tasks', {method:'POST',body:{task_type:approval.action_type,title:approval.title,instruction:approval.description,status:'completed',result:result||{}}}));
      return { ok:true, status:'completed', result:result };
    } catch(e) {
      await sb('/rest/v1/prime_command_approvals?id=eq.' + enc(b.id), {method:'PATCH',body:{status:'failed',executed_at:new Date().toISOString(),error:(e.message||'Execution failed.').slice(0,500)}});
      background(sb('/rest/v1/prime_command_audit', {method:'POST',body:{approval_id:approval.id,action_type:approval.action_type,title:approval.title,outcome:'failed',details:{error:(e.message||'Execution failed.').slice(0,500)}}}));
      throw e;
    }
  },

  // Common commands are handled directly against Supabase. Gemini is reserved for open-ended explanations.
  async prime_command(req, res, b) {
    await requireAuth(req);
    const message = String(b.message || '').trim();
    if (!message || message.length > 4000) throw new HttpError(400, 'Enter a message under 4,000 characters.');
    const low = message.toLowerCase();
    const logTask = function(type,title,status,result) {
      background(sb('/rest/v1/prime_command_tasks', {method:'POST',body:{task_type:type,title:title,instruction:message.slice(0,500),status:status,result:result||{}}}));
    };
    let reply = '', result = {};
    if (/\b(approval|approvals|pending approval)\b/.test(low)) {
      const data = await actions.pc_approvals(req);
      const pending = (data.approvals||[]).filter(function(x){return x.status==='pending';});
      reply = pending.length ? 'There are ' + pending.length + ' pending approval(s):\\n' + pending.map(function(x){return '• '+x.title+' — '+x.description;}).join('\\n') + '\\nOpen the Approvals panel to approve or reject each request.' : 'There are no pending approvals.';
      result = {pending_approvals:pending.length};
    } else if (/\b(task history|recent tasks|tasks)\b/.test(low)) {
      const data = await actions.pc_task_history(req);
      reply = (data.tasks||[]).length ? 'Recent PRIME COMMAND activity:\\n' + data.tasks.slice(0,10).map(function(x){return '• '+x.title+' — '+x.status+' ('+new Date(x.created_at).toLocaleString()+')';}).join('\\n') : 'No task history yet.';
      result = {tasks:(data.tasks||[]).length};
    } else if (/\b(question bank|recent questions|review questions|show questions|list questions)\b/.test(low)) {
      const data = await actions.pc_questions(req,res,{limit:12});
      reply = data.questions.length ? 'Latest questions in the question bank:\\n' + data.questions.map(function(x,i){return (i+1)+'. ['+x.course_title+'] '+x.question+'\\n   Difficulty: '+(x.difficulty||'not set')+' · '+(Array.isArray(x.options)?x.options.length:0)+' options';}).join('\\n') : 'No questions were found in the question bank.';
      result = {questions:data.questions.length};
    } else if (/\b(generate|write|create|add)\b.*\bquestions?\b/.test(low)) {
      const match = message.match(/\b(?:for|in)\s+(.+?)(?:\s+(?:course|please|now))?\s*$/i);
      const term = match ? clean(match[1]) : '';
      if (!term) {
        const courses = (await sb('/rest/v1/courses?select=id,title,code&order=title.asc&limit=100')).data || [];
        reply = 'Which course should receive new questions?\\n' + courses.slice(0,20).map(function(c){return '• '+c.title+(c.code?' ('+c.code+')':'');}).join('\\n') + '\\nYou can also use the Question Bank workflow to choose a course and request generation.';
        result = {courses:courses.length};
      } else {
        const courses = (await sb('/rest/v1/courses?select=id,title,code&or=(title.ilike.*'+enc(term)+'*,code.ilike.*'+enc(term)+'*)&limit=10')).data || [];
        if (courses.length === 1) {
          const created = await actions.pc_create_approval(req,res,{action_type:'queue_generation',payload:{course_id:courses[0].id,target:25}});
          reply = 'Approval requested: generate up to 25 new questions for '+courses[0].title+'. Nothing has been generated yet. Review it in the Approvals panel.';
          result = {approval_id:created.approval.id};
        } else {
          reply = courses.length ? 'I found more than one matching course. Choose the exact course in the Question Bank workflow:\\n' + courses.map(function(c){return '• '+c.title+(c.code?' ('+c.code+')':'');}).join('\\n') : 'I could not find a course matching "'+term+'". Check the course name or choose it in the Question Bank workflow.';
          result = {matches:courses.length};
        }
      }
    } else if (/\b(exam|examination|test)\b/.test(low) && /\b(stat|average|attempt|performance|analytics|score|result)\b/.test(low)) {
      const total = await safeCount('test_results');
      const rows = (await sb('/rest/v1/test_results?select=score,total_questions,course_title,course_code,created_at&order=created_at.desc&limit=500')).data || [];
      let earned=0, possible=0; const courses={};
      rows.forEach(function(r){const s=Number(r.score),m=Number(r.total_questions);if(Number.isFinite(s)&&Number.isFinite(m)&&m>0){earned+=s;possible+=m;}const k=String(r.course_title||r.course_code||'Unlabelled course');courses[k]=(courses[k]||0)+1;});
      const avg=possible?Math.round(earned/possible*1000)/10:null;
      reply='Examination activity\\n• Total attempts: '+total+'\\n• Attempts analysed: '+rows.length+'\\n• Weighted average score: '+(avg===null?'Unavailable':avg+'%')+'\\n• Most active courses: '+(Object.keys(courses).sort(function(a,b){return courses[b]-courses[a];}).slice(0,5).map(function(k){return k+' ('+courses[k]+')';}).join(', ')||'No course breakdown available')+(rows.length<total?'\\nNote: course and score breakdown uses the latest 500 attempts.':'');
      result={total_attempts:total,attempts_analysed:rows.length,average_score_percent:avg};
    } else if (/\b(recent|new|latest)\b/.test(low) && /\b(student|students|signups?|joined)\b/.test(low)) {
      const rows=(await sb('/rest/v1/student_profiles?select=auth_user_id,display_name,matriculation_number,department_id,academic_level_id,created_at&order=created_at.desc&limit=8')).data||[];
      const departmentIds=[...new Set(rows.map(function(x){return x.department_id;}).filter(Boolean))];
      const levelIds=[...new Set(rows.map(function(x){return x.academic_level_id;}).filter(Boolean))];
      const [departments,levels]=await Promise.all([
        departmentIds.length?sb('/rest/v1/departments?select=id,name&id=in.('+departmentIds.map(enc).join(',')+')'):{data:[]},
        levelIds.length?sb('/rest/v1/academic_levels?select=id,name&id=in.('+levelIds.map(enc).join(',')+')'):{data:[]}
      ]);
      const departmentById=Object.fromEntries((departments.data||[]).map(function(x){return [String(x.id),x.name];}));
      const levelById=Object.fromEntries((levels.data||[]).map(function(x){return [String(x.id),x.name];}));
      reply=rows.length?'Recently registered students:\\n'+rows.map(function(x){return '• '+(x.display_name||'Student')+' — '+(x.matriculation_number||'No matric number')+' · '+(departmentById[String(x.department_id)]||'Department unavailable')+' · '+(levelById[String(x.academic_level_id)]||'Level unavailable')+' · '+(x.created_at?new Date(x.created_at).toLocaleDateString():'Date unavailable');}).join('\\n'):'No student profiles were found.';
      result={recent_students:rows.length};
    } else if (/\b(student|students|learner|learners)\b/.test(low) && /\b(find|search|who|look up|named|called)\b/.test(low)) {
      const m=message.match(/\b(?:find|search|look up|who is|who are|named|called)\s+(?:student\s+)?(.+?)\s*$/i);
      const term=clean(m?m[1]:message.replace(/students?/ig,''));
      if(term.length<2) reply='Please include a student name, email, department or level to search.';
      else {
        const pattern=enc(term);
        const [profileRows,departmentRows,levelRows]=await Promise.all([
          sb('/rest/v1/student_profiles?select=auth_user_id,display_name,matriculation_number,department_id,academic_level_id&or=(display_name.ilike.*'+pattern+'*,matriculation_number.ilike.*'+pattern+'*)&limit=8'),
          sb('/rest/v1/departments?select=id,name&name=ilike.*'+pattern+'&limit=100'),
          sb('/rest/v1/academic_levels?select=id,name&name=ilike.*'+pattern+'&limit=100')
        ]);
        const matchedDepartmentIds=(departmentRows.data||[]).map(function(x){return String(x.id);});
        const matchedLevelIds=(levelRows.data||[]).map(function(x){return String(x.id);});
        const extraProfiles=[];
        if(matchedDepartmentIds.length)extraProfiles.push(...((await sb('/rest/v1/student_profiles?select=auth_user_id,display_name,matriculation_number,department_id,academic_level_id&department_id=in.('+matchedDepartmentIds.map(enc).join(',')+')&limit=8')).data||[]));
        if(matchedLevelIds.length)extraProfiles.push(...((await sb('/rest/v1/student_profiles?select=auth_user_id,display_name,matriculation_number,department_id,academic_level_id&academic_level_id=in.('+matchedLevelIds.map(enc).join(',')+')&limit=8')).data||[]));
        const rows=Array.from(new Map([...(profileRows.data||[]),...extraProfiles].map(function(x){return [String(x.auth_user_id),x];})).values()).slice(0,8);
        const allDepartmentIds=[...new Set(rows.map(function(x){return x.department_id;}).filter(Boolean))];
        const allLevelIds=[...new Set(rows.map(function(x){return x.academic_level_id;}).filter(Boolean))];
        const [departments,levels]=await Promise.all([
          allDepartmentIds.length?sb('/rest/v1/departments?select=id,name&id=in.('+allDepartmentIds.map(enc).join(',')+')'):{data:[]},
          allLevelIds.length?sb('/rest/v1/academic_levels?select=id,name&id=in.('+allLevelIds.map(enc).join(',')+')'):{data:[]}
        ]);
        const departmentById=Object.fromEntries((departments.data||[]).map(function(x){return [String(x.id),x.name];}));
        const levelById=Object.fromEntries((levels.data||[]).map(function(x){return [String(x.id),x.name];}));
        reply=rows.length?'Found '+rows.length+' matching student profile(s):\\n'+rows.map(function(x){return '• '+(x.display_name||'Student')+' — '+(x.matriculation_number||'No matric number')+' · '+(departmentById[String(x.department_id)]||'Department unavailable')+' · '+(levelById[String(x.academic_level_id)]||'Level unavailable');}).join('\\n'):'No matching student profiles found.';
        result={matches:rows.length};
      }
    } else if (/\b(overview|platform|dashboard|how many|total students|registered students|student count)\b/.test(low)) {
      const s=await actions.stats(req);
      reply='PRIME CBT live overview\\n• Registered students: '+s.students+'\\n• Online in last 5 minutes: '+s.online+'\\n• Examination attempts: '+s.tests+'\\n• Questions: '+s.questions+'\\n• Courses: '+s.courses+'\\n• Learning materials: '+s.materials+'\\n• Discussion posts: '+s.posts+'\\n• Open support tickets: '+s.tickets+'\\n• New reviews: '+s.reviews;
      result=s;
    } else if (/\b(help|capabilities|what can you do|how can you help)\b/.test(low)) {
      reply='I can give you a live PRIME CBT overview, report exam attempts and average scores, find recently registered students, search student profiles, review and edit questions, prepare question generation, create question drafts and manage approvals. Changes to the question bank or generation queue always wait for your approval.';
      result={mode:'help'};
    } else {
      const history=(Array.isArray(b.history)?b.history:[]).slice(-4).filter(function(x){return x&&(x.role==='user'||x.role==='model')&&typeof x.text==='string';}).map(function(x){return {role:x.role,parts:[{text:x.text.slice(0,1200)}]};});
      const aiReply = await primeCommandAiReply(history, message);
      reply = aiReply || 'I can quickly handle platform statistics, student searches, exam analytics, question-bank review and approval workflows. Ask me to perform one of those admin tasks.';
      result = { mode: aiReply ? 'assistant' : 'quick_fallback' };
    }
    logTask('command',message.slice(0,100), 'completed', result);
    return {ok:true,reply:reply,mode:result.mode||'direct',data:result};
  },
  

  // Official Quiz Challenges — admin-session protected. Questions are selected only from the existing bank.
  async quiz_challenge_visibility_get(req) {
    await requireAuth(req);
    // All PRIME CBT test-account controls share the Premium-approved allowlist.
    // Keep the legacy Quiz Challenges key in sync, but never fall back to a hard-coded email.
    const keys = 'premium_preview_emails,quiz_challenge_visibility_mode';
    const rows = (await sb('/rest/v1/admin_settings?select=key,value&key=in.(' + keys + ')')).data || [];
    const values = {}; rows.forEach(function (row) { values[row.key] = row.value; });
    const mode = values.quiz_challenge_visibility_mode === 'live' ? 'live' : 'test';
    const test_emails = Array.from(new Set([].concat(
      values.premium_preview_emails || []
    ).map(function (email) { return String(email || '').trim().toLowerCase(); }).filter(function (email) {
      return email && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    })));
    return { mode: mode, test_emails: test_emails, test_email: test_emails[0] || '' };
  },

  async quiz_challenge_visibility_set(req, res, b) {
    await requireAuth(req);
    const mode = String(b.mode || '').toLowerCase();
    if (!['test', 'live'].includes(mode)) throw new HttpError(400, 'Choose Test or Live.');
    await sb('/rest/v1/admin_settings?on_conflict=key', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
      body: { key: 'quiz_challenge_visibility_mode', value: mode, updated_at: new Date().toISOString() }
    });
    const previewRows = (await sb('/rest/v1/admin_settings?select=value&key=eq.premium_preview_emails&limit=1')).data || [];
    const previewEmails = Array.isArray(previewRows[0]?.value) ? previewRows[0].value : [];
    return { ok: true, mode: mode, test_email: String(previewEmails[0] || '') };
  },

  async quiz_challenges_list(req) {
    await requireAuth(req);
    const rows = (await sb('/rest/v1/quiz_challenges?select=*&order=created_at.desc&limit=100')).data || [];
    const courseIds = [...new Set(rows.map(function(x){return x.course_id;}).filter(Boolean))];
    const courses = courseIds.length ? ((await sb('/rest/v1/courses?select=id,title,code&id=in.(' + courseIds.map(enc).join(',') + ')')).data || []) : [];
    const byId = {};
    courses.forEach(function(c){byId[String(c.id)] = c;});
    const ids = rows.map(function(x){return x.id;});
    const counts = {};
    if (ids.length) {
      const links = (await sb('/rest/v1/quiz_challenge_questions?select=challenge_id&id=not.is.null&challenge_id=in.(' + ids.map(enc).join(',') + ')&limit=10000')).data || [];
      links.forEach(function(x){counts[String(x.challenge_id)] = (counts[String(x.challenge_id)] || 0) + 1;});
    }
    return { challenges: rows.map(function(x){const c=byId[String(x.course_id)]||{};return Object.assign({},x,{course_title:c.title||c.code||'Course',course_code:c.code||'',assigned_questions:counts[String(x.id)]||0});}) };
  },

  async quiz_challenge_control_room(req, res, b) {
    await requireAuth(req);
    const id = String(b.id || '');
    if (!isId(id)) throw new HttpError(400, 'Challenge id is invalid.');
    const challenge = ((await sb('/rest/v1/quiz_challenges?id=eq.' + enc(id) + '&select=id,title,status,starts_at,duration_minutes,question_count&limit=1')).data || [])[0];
    if (!challenge) throw new HttpError(404, 'Challenge not found.');
    const deadline = Date.parse(challenge.starts_at) + Number(challenge.duration_minutes) * 60000;
    if (challenge.status === 'published' && Number.isFinite(deadline) && deadline <= Date.now()) {
      const now = new Date().toISOString();
      const activeAttempts = (await sb('/rest/v1/quiz_challenge_attempts?select=id,question_order,answers,total_questions&challenge_id=eq.' + enc(id) + '&status=eq.started&limit=5000')).data || [];
      for (const attempt of activeAttempts) {
        const questionIds = Array.isArray(attempt.question_order) ? attempt.question_order : [];
        const questionRows = questionIds.length
          ? ((await sb('/rest/v1/questions?select=id,correct_index&id=in.(' + questionIds.map(enc).join(',') + ')')).data || [])
          : [];
        const correctById = new Map(questionRows.map(function (question) { return [String(question.id), Number(question.correct_index)]; }));
        let score = 0;
        Object.entries(attempt.answers || {}).forEach(function (entry) {
          if (correctById.get(String(entry[0])) === Number(entry[1])) score++;
        });
        await sb('/rest/v1/quiz_challenge_attempts?id=eq.' + enc(attempt.id) + '&status=eq.started', {
          method:'PATCH', body:{status:'expired',score:score,submitted_at:now,updated_at:now}
        });
      }
      await sb('/rest/v1/quiz_challenges?id=eq.' + enc(id) + '&status=eq.published', {
        method:'PATCH', body:{status:'completed',updated_at:now}
      });
      challenge.status = 'completed';
    }
    const [participants, attempts, announcements] = await Promise.all([
      sb('/rest/v1/quiz_challenge_participants?select=user_id,status,joined_at,last_seen_at&challenge_id=eq.' + enc(id) + '&order=joined_at.asc&limit=5000'),
      sb('/rest/v1/quiz_challenge_attempts?select=user_id,status,score,total_questions,started_at,submitted_at&challenge_id=eq.' + enc(id) + '&limit=5000'),
      sb('/rest/v1/quiz_challenge_announcements?select=id,message,created_at&challenge_id=eq.' + enc(id) + '&order=created_at.desc&limit=20')
    ]);
    const people = participants.data || [], tries = attempts.data || [];
    const userIds = [...new Set(people.map(x => x.user_id).filter(Boolean))];
    const profileRows = userIds.length ? ((await sb('/rest/v1/student_profiles?select=auth_user_id,display_name,avatar_url,department_id,academic_level_id&auth_user_id=in.(' + userIds.map(enc).join(',') + ')&limit=5000')).data || []) : [];
    const departmentIds = [...new Set(profileRows.map(x => x.department_id).filter(Boolean).map(String))];
    const levelIds = [...new Set(profileRows.map(x => x.academic_level_id).filter(Boolean).map(String))];
    const [departmentRows, levelRows] = await Promise.all([
      departmentIds.length ? sb('/rest/v1/departments?select=id,name&id=in.(' + departmentIds.map(enc).join(',') + ')') : {data:[]},
      levelIds.length ? sb('/rest/v1/academic_levels?select=id,name&id=in.(' + levelIds.map(enc).join(',') + ')') : {data:[]}
    ]);
    const departmentById = Object.fromEntries((departmentRows.data || []).map(x => [String(x.id), x.name]));
    const levelById = Object.fromEntries((levelRows.data || []).map(x => [String(x.id), x.name]));
    const profileById = {};
    profileRows.forEach(x => { profileById[String(x.auth_user_id)] = {
      full_name:x.display_name, avatar_url:x.avatar_url,
      department:departmentById[String(x.department_id)] || null,
      study_level:levelById[String(x.academic_level_id)] || null
    }; });
    const attemptById = {};
    tries.forEach(x => { attemptById[String(x.user_id)] = x; });
    const activeAfter = Date.now() - 75000;
    const completed = challenge.status === 'completed';
    const roster = people.map(person => {
      const attempt = attemptById[String(person.user_id)] || null;
      const profile = profileById[String(person.user_id)] || {};
      const online = Date.parse(person.last_seen_at || 0) >= activeAfter;
      return {
        name: profile.full_name || 'PRIME Student',
        avatar_url: profile.avatar_url || null,
        department: profile.department || null,
        level: profile.study_level || profile.level || null,
        online,
        joined_at: person.joined_at,
        attempt_status: attempt ? attempt.status : 'not_started',
        score: completed && attempt ? Number(attempt.score || 0) : null,
        total_questions: completed && attempt ? Number(attempt.total_questions || challenge.question_count) : null,
        submitted_at: completed && attempt ? attempt.submitted_at : null
      };
    });
    const counts = {
      registered: roster.length,
      online: roster.filter(x => x.online).length,
      not_started: roster.filter(x => x.attempt_status === 'not_started').length,
      in_progress: roster.filter(x => x.attempt_status === 'started').length,
      submitted: roster.filter(x => x.attempt_status === 'submitted' || x.attempt_status === 'expired').length
    };
    const scored = completed ? roster.filter(x => x.score !== null) : [];
    const average = scored.length ? Math.round(scored.reduce((sum, x) => sum + x.score, 0) / scored.length * 10) / 10 : null;
    if (completed) scored.sort((a,b) => b.score - a.score || Date.parse(a.submitted_at || 0) - Date.parse(b.submitted_at || 0));
    return {
      challenge,
      counts,
      average_score: average,
      leaderboard: completed ? scored.slice(0, 10) : [],
      participants: roster,
      announcements: announcements.data || []
    };
  },

  async quiz_challenge_announce(req, res, b) {
    await requireAuth(req);
    const id = String(b.id || '');
    const message = String(b.message || '').trim();
    if (!isId(id)) throw new HttpError(400, 'Challenge id is invalid.');
    if (!message || message.length > 500) throw new HttpError(400, 'Write an announcement between 1 and 500 characters.');
    const challenge = ((await sb('/rest/v1/quiz_challenges?id=eq.' + enc(id) + '&select=id,status&limit=1')).data || [])[0];
    if (!challenge) throw new HttpError(404, 'Challenge not found.');
    if (challenge.status !== 'published') throw new HttpError(409, 'Announcements are available only while a challenge is published.');
    const rows = (await sb('/rest/v1/quiz_challenge_announcements', {
      method:'POST',
      headers:{Prefer:'return=representation'},
      body:{challenge_id:id,message:message}
    })).data || [];
    if (!rows.length) throw new HttpError(502, 'The announcement could not be saved. Please try again.');
    const participantRows = (await sb('/rest/v1/quiz_challenge_participants?select=user_id&challenge_id=eq.' + enc(id) + '&status=eq.registered&limit=20000')).data || [];
    const notified = await createChallengeNotifications(
      id, 'announcement:' + rows[0].id,
      participantRows.map(function (person) { return person.user_id; }),
      'New Quiz Challenge announcement',
      message
    );
    return {ok:true,announcement:rows[0],notified:notified};
  },

  async quiz_challenge_courses(req) {
    await requireAuth(req);

    // Read the complete live course catalogue in pages. The challenge selector must
    // use the same canonical courses table as Practice and must never create copies.
    const byId = new Map();
    const pageSize = 500;
    for (let offset = 0; offset < 10000; offset += pageSize) {
      const page = (await sb(
        '/rest/v1/courses?select=id,title,code&order=code.asc.nullslast,title.asc&limit=' + pageSize + '&offset=' + offset
      )).data || [];
      page.forEach(function (course) {
        if (course && course.id && !byId.has(String(course.id))) {
          byId.set(String(course.id), {
            id: String(course.id),
            code: String(course.code || '').trim(),
            title: String(course.title || '').trim()
          });
        }
      });
      if (page.length < pageSize) break;
    }

    const courses = Array.from(byId.values()).sort(function (a, b) {
      return (a.code || a.title).localeCompare(b.code || b.title, undefined, { numeric: true, sensitivity: 'base' }) ||
        a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
    });
    return { courses: courses, total: courses.length };
  },

  async quiz_challenge_create(req, res, b) {
    await requireAuth(req);
    const title = String(b.title || '').trim();
    const courseId = String(b.course_id || '');
    const count = Number(b.question_count);
    const duration = Number(b.duration_minutes);
    const startsAt = new Date(b.starts_at);
    if (title.length < 3 || title.length > 120) throw new HttpError(400, 'Challenge title must be 3–120 characters.');
    if (!isId(courseId)) throw new HttpError(400, 'Choose a valid course.');
    if (!Number.isInteger(count) || count < 5 || count > 100) throw new HttpError(400, 'Choose between 5 and 100 questions.');
    if (!Number.isInteger(duration) || duration < 1 || duration > 180) throw new HttpError(400, 'Duration must be 1–180 minutes.');
    if (!Number.isFinite(startsAt.getTime())) throw new HttpError(400, 'Enter a valid start date and time.');
    const course = ((await sb('/rest/v1/courses?id=eq.' + enc(courseId) + '&select=id,title,code&limit=1')).data || [])[0];
    if (!course) throw new HttpError(400, 'Course not found.');

    // Strict challenge pool: hard difficulty only, four distinct options, valid answer,
    // explanation and a non-empty source quote. Easy/medium or incomplete bank items never qualify.
    const bank = (await sb('/rest/v1/questions?select=id,options,correct_index,source_quote,explanation&course_id=eq.' + enc(courseId) + '&source_quote=not.is.null&explanation=not.is.null&limit=5000')).data || [];
    const eligible = bank.filter(function(q){
      const opts = Array.isArray(q.options) ? q.options.map(function(x){return String(x||'').trim();}) : [];
      return String(q.source_quote||'').trim().length >= 12 &&
        String(q.explanation||'').trim().length >= 8 && opts.length === 4 &&
        opts.every(Boolean) && new Set(opts).size === 4 &&
        Number.isInteger(Number(q.correct_index)) && Number(q.correct_index) >= 0 && Number(q.correct_index) <= 3;
    });
    if (eligible.length < count) throw new HttpError(400, 'This course has only ' + eligible.length + ' challenge-ready hard questions. Add or improve hard questions in the Question Bank before creating a ' + count + '-question challenge.');
    for (let i = eligible.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1); const tmp = eligible[i]; eligible[i] = eligible[j]; eligible[j] = tmp;
    }
    const created = (await sb('/rest/v1/quiz_challenges', {
      method:'POST', headers:{Prefer:'return=representation'},
      body:{title:title,course_id:courseId,question_count:count,duration_minutes:duration,starts_at:startsAt.toISOString(),status:'draft',created_by:'admin'}
    })).data || [];
    const challenge = created[0];
    if (!challenge) throw new HttpError(500, 'Challenge could not be created.');
    try {
      await sb('/rest/v1/quiz_challenge_questions', {
        method:'POST',
        body:eligible.slice(0,count).map(function(q,i){return {challenge_id:challenge.id,question_id:q.id,position:i+1};})
      });
    } catch(e) {
      try { await sb('/rest/v1/quiz_challenges?id=eq.' + enc(challenge.id), {method:'DELETE'}); } catch(cleanupError) {}
      throw new HttpError(500, 'Challenge questions could not be attached. No incomplete challenge was saved.');
    }
    // Creating a challenge means making it available to students. Publish only after
    // every verified hard question has been attached successfully; this also sends the
    // existing idempotent in-app publication notifications.
    return await actions.quiz_challenge_publish(req, res, {id:challenge.id});
  },

  async quiz_challenge_publish(req, res, b) {
    await requireAuth(req);
    if (!isId(String(b.id||''))) throw new HttpError(400, 'Challenge id is invalid.');
    const row = ((await sb('/rest/v1/quiz_challenges?id=eq.' + enc(b.id) + '&select=*&limit=1')).data || [])[0];
    if (!row) throw new HttpError(404, 'Challenge not found.');
    if (row.status !== 'draft' && row.status !== 'scheduled' && row.status !== 'published') throw new HttpError(409, 'This challenge can no longer be published.');
    const links = (await sb('/rest/v1/quiz_challenge_questions?select=id&challenge_id=eq.' + enc(row.id) + '&limit=101')).data || [];
    if (links.length !== Number(row.question_count)) throw new HttpError(409, 'Question set is incomplete. Recreate the challenge from the hard-question bank.');
    const wasPublished = row.status === 'published';
    const updated = (await sb('/rest/v1/quiz_challenges?id=eq.' + enc(row.id), {
      method:'PATCH', headers:{Prefer:'return=representation'},
      body:{status:'published',published_at:row.published_at||new Date().toISOString(),updated_at:new Date().toISOString()}
    })).data || [];
    let notified = 0;
    if (!wasPublished) {
      const visibilityRows = (await sb('/rest/v1/admin_settings?select=value&key=eq.quiz_challenge_visibility_mode&limit=1')).data || [];
      const testMode = !visibilityRows.length || visibilityRows[0].value !== 'live';
      // Test mode deliberately avoids hard-coded account IDs. Preview users can
      // open the challenge through the current Auth identity allowlist; live mode
      // broadcasts to D1-owned student profiles.
      const profiles = testMode
        ? []
        : ((await sb('/rest/v1/student_profiles?select=auth_user_id&limit=20000')).data || []);
      const course = ((await sb('/rest/v1/courses?select=code,title&id=eq.' + enc(row.course_id) + '&limit=1')).data || [])[0] || {};
      const courseLabel = [course.code, course.title].filter(Boolean).join(' · ');
      notified = await createChallengeNotifications(
        row.id, 'published',
        profiles.map(function (profile) { return profile.auth_user_id; }),
        'A new PRIME Quiz Challenge is available',
        row.title + (courseLabel ? ' (' + courseLabel + ')' : '') + ' is now open for registration. Join from Practice → Quiz Challenge.'
      );
    }
    return {ok:true,challenge:updated[0]||row,notified:notified};
  },

  async quiz_challenge_cancel(req, res, b) {
    await requireAuth(req);
    if (!isId(String(b.id||''))) throw new HttpError(400, 'Challenge id is invalid.');
    const row = ((await sb('/rest/v1/quiz_challenges?id=eq.' + enc(b.id) + '&select=id,status&limit=1')).data || [])[0];
    if (!row) throw new HttpError(404, 'Challenge not found.');
    if (row.status === 'completed') throw new HttpError(409, 'Completed challenges cannot be cancelled.');
    await sb('/rest/v1/quiz_challenges?id=eq.' + enc(row.id), {method:'PATCH',body:{status:'cancelled',updated_at:new Date().toISOString()}});
    return {ok:true};
  },


  async turso_academic_extract_draft_topics(req,res,b) {
    if (!req.cronOk) { const actor=await requireAuth(req); requireMain(actor); }
    const bucket=setting('PDF_BUCKET',null);
    const tursoUrl=String(setting('TURSO_DATABASE_URL',''));
    const tursoToken=String(setting('TURSO_AUTH_TOKEN',''));
    const db=req.workerEnv && req.workerEnv.DB;
    if (!db || typeof db.prepare !== 'function') throw new HttpError(503,'D1 topic-extraction progress store is unavailable.');
    const state=await db.prepare('SELECT * FROM academic_topic_extraction_state WHERE id=1').first();
    if (req.cronOk && state && state.status === 'completed') {
      return {processed:0,created_topics:0,created_subtopics:0,existing_skipped:0,needs_ocr:0,failed:[],done:true,skipped:true,cumulative:state};
    }
    const offset=req.cronOk ? Math.max(0,Number(state && state.next_offset)||0) : Math.max(0,Number(b.offset)||0);
    const limit=Math.max(1,Math.min(Number(b.limit)||3,5));
    const summary=await extractDraftTopics({bucket,tursoUrl,tursoToken,offset,limit});
    if (req.cronOk) {
      const nextOffset=summary.next_offset==null?offset:Number(summary.next_offset);
      const status=summary.done?'completed':'running';
      const now=new Date().toISOString();
      await db.prepare("UPDATE academic_topic_extraction_state SET next_offset=?,processed_materials=processed_materials+?,created_topics=created_topics+?,created_subtopics=created_subtopics+?,existing_skipped=existing_skipped+?,needs_ocr=needs_ocr+?,failed_count=failed_count+?,status=?,last_run_at=?,completed_at=?,last_summary_json=?,updated_at=? WHERE id=1")
        .bind(nextOffset,Number(summary.processed)||0,Number(summary.created_topics)||0,Number(summary.created_subtopics)||0,Number(summary.existing_skipped)||0,Number(summary.needs_ocr)||0,(summary.failed||[]).length,status,now,summary.done?now:null,JSON.stringify(summary),now).run();
      const cumulative=await db.prepare('SELECT * FROM academic_topic_extraction_state WHERE id=1').first();
      return Object.assign({},summary,{offset,next_offset:nextOffset,cumulative});
    }
    return summary;
  },
  async turso_academic_r2_inventory(req,res,b) {
    const actor=await requireAuth(req);requireMain(actor);
    const bucket=setting('PDF_BUCKET',null);
    if(!bucket||typeof bucket.list!=='function')throw new HttpError(503,'Cloudflare R2 PDF inventory is unavailable.');
    const objects=[];let cursor;
    do{
      const page=await bucket.list({prefix:'course-materials/',limit:1000,cursor});
      for(const object of page.objects||[]){
        const key=String(object.key||'');
        if(!/^course-materials\/[A-Za-z0-9_-]+\.pdf$/i.test(key))continue;
        objects.push({storage_key:key,size_bytes:Number(object.size||0),source_etag:String(object.etag||''),content_type:String(object.httpMetadata?.contentType||'application/pdf'),uploaded:object.uploaded||null});
      }
      cursor=page.truncated?page.cursor:undefined;
      if(page.truncated&&!cursor)throw new HttpError(502,'R2 inventory pagination was incomplete.');
    }while(cursor);
    return {ok:true,count:objects.length,objects};
  },
  async turso_academic_records(req, res, b) {
    const actor = await requireAuth(req); requireMain(actor);
    const { createClient } = await import('@libsql/client/web');
    const url=String(setting('TURSO_DATABASE_URL','')),token=String(setting('TURSO_AUTH_TOKEN',''));
    if(!url.startsWith('libsql://')||!token)throw new HttpError(503,'Turso academic database is not configured.');
    const tables={
      institutions:'institutions',faculties:'faculties',departments:'departments',programmes:'programmes',
      academic_levels:'academic_levels',courses:'courses',course_offerings:'course_offerings',
      course_topics:'course_topics',topic_subtopics:'topic_subtopics',question_sets:'question_sets',
      questions:'questions',question_options:'question_options',question_set_items:'question_set_items',
      course_materials:'course_materials'
    };
    const table=tables[String(b.table||'')];if(!table)throw new HttpError(400,'Choose a supported academic record type.');
    const client=createClient({url,authToken:token});
    try{
      const courseId=String(b.course_id||'').trim(),topicId=String(b.topic_id||'').trim(),questionId=String(b.question_id||'').trim(),setId=String(b.question_set_id||'').trim();
      let sql='SELECT * FROM "'+table+'"',args=[];
      if(table==='topic_subtopics'&&topicId){sql+=' WHERE topic_id=?';args=[topicId];}
      else if(table==='topic_subtopics'&&courseId){sql+=' WHERE topic_id IN (SELECT id FROM course_topics WHERE course_id=?)';args=[courseId];}
      else if(table==='question_options'&&questionId){sql+=' WHERE question_id=?';args=[questionId];}
      else if(table==='question_set_items'&&setId){sql+=' WHERE question_set_id=?';args=[setId];}
      else if(['courses','course_offerings','course_topics','question_sets','questions','course_materials'].includes(table)&&courseId){sql+=' WHERE course_id=?';args=[courseId];}
      sql+=' ORDER BY '+(table==='academic_levels'?'sort_order':table==='course_topics'||table==='topic_subtopics'?'sort_order':table==='questions'?'created_at':table==='course_materials'?'created_at':'rowid')+' DESC LIMIT 250';
      const result=await client.execute({sql,args});
      return {ok:true,table,count:result.rows.length,records:result.rows.map(row=>Object.fromEntries(Object.entries(row)))};
    }finally{try{await client.close()}catch(_){}}
  },
  async turso_academic_save(req, res, b) {
    const actor=await requireAuth(req);requireMain(actor);
    const {createClient}=await import('@libsql/client/web');
    const url=String(setting('TURSO_DATABASE_URL','')),token=String(setting('TURSO_AUTH_TOKEN',''));
    if(!url.startsWith('libsql://')||!token)throw new HttpError(503,'Turso academic database is not configured.');
    const schemas={
      institutions:['name','slug','country_code','status'],
      faculties:['institution_id','name','slug'],
      departments:['institution_id','faculty_id','name','slug'],
      programmes:['institution_id','department_id','name','award','slug','status'],
      academic_levels:['institution_id','level_code','level_name','sort_order'],
      courses:['institution_id','department_id','course_code','title','description','credit_units','semester','status','metadata_json'],
      course_offerings:['course_id','programme_id','academic_level_id','academic_session','semester','is_required'],
      course_topics:['course_id','title','description','sort_order','status','metadata_json'],
      topic_subtopics:['topic_id','title','description','sort_order','status'],
      question_sets:['course_id','topic_id','set_type','title','description','question_count','duration_minutes','academic_level_id','academic_session','status','metadata_json'],
      questions:['course_id','topic_id','subtopic_id','category_id','source_id','question_type','question_text','correct_answer','explanation','marks','status','metadata_json'],
      question_options:['question_id','option_key','option_text','sort_order'],
      question_set_items:['question_set_id','question_id','sort_order','marks'],
      course_materials:['course_id','title','storage_key','content_type','file_size_bytes','source_etag','course_code_candidates_json','status','duplicate_of_id','source_system']
    };
    const table=String(b.table||''),allowed=schemas[table];if(!allowed)throw new HttpError(400,'This academic record type cannot be edited here.');
    const data=b.record&&typeof b.record==='object'&&!Array.isArray(b.record)?b.record:{};
    const values={};for(const key of allowed)if(Object.prototype.hasOwnProperty.call(data,key))values[key]=data[key];
    if(!b.id&&!data.id){
      if(table==='courses'&&!('status'in values))values.status='inactive';
      if(table==='course_topics'&&!('status'in values))values.status='draft';
      if(table==='topic_subtopics'&&!('status'in values))values.status='draft';
      if(table==='question_sets'&&!('status'in values))values.status='draft';
      if(table==='questions'&&!('status'in values))values.status='draft';
    }
    if((table==='question_sets'||table==='questions')&&values.status==='published')throw new HttpError(409,'Publish question sets through the validated Publish action so answer keys and options are checked first.');

    if(!Object.keys(values).length)throw new HttpError(400,'Enter at least one supported field.');
    for(const key of ['name','slug','course_code','title','level_code','level_name','question_text','option_text','storage_key'])if(key in values&&typeof values[key]==='string'&&!values[key].trim())throw new HttpError(400,key.replace(/_/g,' ')+' cannot be blank.');
    if('status'in values&&!['active','inactive','archived','draft','published','review','pending_review','mapped','duplicate','excluded'].includes(String(values.status)))throw new HttpError(400,'The selected status is invalid.');
    if('metadata_json'in values){try{JSON.parse(String(values.metadata_json||'{}'));}catch(_){throw new HttpError(400,'Metadata must be valid JSON.');}}
    if('course_code_candidates_json'in values){try{const v=JSON.parse(String(values.course_code_candidates_json||'[]'));if(!Array.isArray(v))throw 0;}catch(_){throw new HttpError(400,'Course-code candidates must be a JSON array.');}}
    if(table==='course_materials'&&values.status==='mapped'){
      const key=String(values.storage_key||'');
      if(!key||!/^course-materials\/[A-Za-z0-9_-]+\.pdf$/i.test(key))throw new HttpError(400,'Only a valid course-materials PDF object can be mapped.');
      if(!values.course_id)throw new HttpError(400,'Choose a course before mapping a PDF.');
      if(values.duplicate_of_id)throw new HttpError(409,'Duplicate R2 files cannot be published; keep them marked as duplicates.');
      const bucket=setting('PDF_BUCKET',null);
      if(!bucket||typeof bucket.head!=='function')throw new HttpError(503,'The Cloudflare R2 PDF bucket is unavailable.');
      const object=await bucket.head(key);
      if(!object)throw new HttpError(404,'The PDF object was not found in Cloudflare R2; it cannot be published to students.');
      if(values.source_etag&&object.etag&&String(values.source_etag).replace(/^"+|"+$/g,'').toLowerCase()!==String(object.etag).replace(/^"+|"+$/g,'').toLowerCase())throw new HttpError(409,'The R2 PDF changed since it was registered. Refresh the material record before approving it.');
    }
    if(table==='course_materials'&&values.status==='duplicate'&&!values.duplicate_of_id)throw new HttpError(400,'Choose the original material before marking this object as a duplicate.');
    if(table==='academic_levels'&&!['100','200','300','400','500','600'].includes(String(values.level_code||'')))throw new HttpError(400,'Choose one of the six supported academic levels.');
    if(table==='questions'&&values.subtopic_id){const topic=String(values.topic_id||'');if(!topic)throw new HttpError(400,'Choose the parent topic before assigning a subtopic.');}
    const client=createClient({url,authToken:token}),id=String(b.id||data.id||crypto.randomUUID()).trim();
    try{
      const tx=await client.transaction('write');
      try{
        const isJoin=table==='question_set_items';
        const existing=isJoin
          ? await tx.execute({sql:'SELECT question_set_id FROM question_set_items WHERE question_set_id=? AND question_id=? LIMIT 1',args:[String(values.question_set_id||''),String(values.question_id||'')]})
          : await tx.execute({sql:'SELECT id FROM "'+table+'" WHERE id=? LIMIT 1',args:[id]});
        if(existing.rows.length){
          const fields=Object.keys(values).filter(k=>!isJoin||!['question_set_id','question_id'].includes(k));
          if(fields.length){
            const where=isJoin?'question_set_id=? AND question_id=?':'id=?';
            const whereArgs=isJoin?[String(values.question_set_id),String(values.question_id)]:[id];
            const result=await tx.execute({sql:'UPDATE "'+table+'" SET '+fields.map(k=>'"'+k+'"=?').join(',')+' WHERE '+where,args:[...fields.map(k=>values[k]),...whereArgs]});
            if(Number(result.rowsAffected||0)!==1)throw new HttpError(409,'The academic record changed. Refresh and try again.');
          }
        }else{
          const fields=(isJoin?[]:['id']).concat(Object.keys(values));
          await tx.execute({sql:'INSERT INTO "'+table+'" ('+fields.map(k=>'"'+k+'"').join(',')+') VALUES ('+fields.map(()=>'?').join(',')+')',args:[...(isJoin?[]:[id]),...Object.values(values)]});
        }
        const auditId=isJoin?String(values.question_set_id)+'|'+String(values.question_id):id;
        await tx.execute({sql:'INSERT INTO academic_admin_audit(id,actor_email,record_type,record_id,operation,changes_json,created_at) VALUES(?,?,?,?,?,?,datetime(\'now\'))',args:[crypto.randomUUID(),String(actor.email||'').slice(0,254),table,auditId,existing.rows.length?'update':'create',JSON.stringify(values)]});
        if(table==='institutions'&&!existing.rows.length){
          for(const level of ['100','200','300','400','500','600']){
            await tx.execute({sql:"INSERT OR IGNORE INTO academic_levels(id,institution_id,level_code,level_name,sort_order) VALUES(?,?,?,?,?)",args:[crypto.randomUUID(),id,level,level+' Level',Number(level)]});
          }
        }
        await tx.commit();
      }catch(error){try{await tx.rollback()}catch(_){}throw error;}
      const directoryMirror={
        institutions:{select:'id,name,slug,status',sql:"INSERT INTO institutions(id,name,slug,status) VALUES(?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET name=excluded.name,slug=excluded.slug,status=excluded.status"},
        faculties:{select:'id,institution_id,name,slug',sql:"INSERT INTO faculties(id,institution_id,name,slug) VALUES(?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET institution_id=excluded.institution_id,name=excluded.name,slug=excluded.slug"},
        departments:{select:'id,institution_id,faculty_id,name,slug',sql:"INSERT INTO departments(id,institution_id,faculty_id,name,slug) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(id) DO UPDATE SET institution_id=excluded.institution_id,faculty_id=excluded.faculty_id,name=excluded.name,slug=excluded.slug"},
        programmes:{select:'id,institution_id,department_id,name,award,slug,status',sql:"INSERT INTO programmes(id,institution_id,department_id,name,award,slug,status) VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(id) DO UPDATE SET institution_id=excluded.institution_id,department_id=excluded.department_id,name=excluded.name,award=excluded.award,slug=excluded.slug,status=excluded.status"},
        academic_levels:{select:'id,institution_id,level_name,sort_order',sql:"INSERT INTO academic_levels(id,institution_id,name,sort_order) VALUES(?1,?2,?3,?4) ON CONFLICT(institution_id,name) DO UPDATE SET sort_order=excluded.sort_order"},
        courses:{select:'id,institution_id,department_id,course_code,title,description,credit_units,status,metadata_json',sql:"INSERT INTO courses(id,institution_id,department_id,course_code,title,description,credit_units,status,metadata_json) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9) ON CONFLICT(id) DO UPDATE SET institution_id=excluded.institution_id,department_id=excluded.department_id,course_code=excluded.course_code,title=excluded.title,description=excluded.description,credit_units=excluded.credit_units,status=excluded.status,metadata_json=excluded.metadata_json"}
      };
      if(directoryMirror[table]){
        const d1=req.workerEnv&&req.workerEnv.DB;
        if(!d1||typeof d1.prepare!=='function')throw new HttpError(503,'Turso was saved, but the D1 academic-directory mirror is unavailable. Retry this same save to complete synchronization.');
        const mirror=directoryMirror[table],rowResult=await client.execute({sql:'SELECT '+mirror.select+' FROM "'+table+'" WHERE id=? LIMIT 1',args:[id]});
        if(!rowResult.rows.length)throw new HttpError(500,'The saved academic record could not be reloaded for D1 synchronization.');
        const row=rowResult.rows[0],vals=table==='institutions'?[row.id,row.name,row.slug,row.status]:
          table==='faculties'?[row.id,row.institution_id,row.name,row.slug]:
          table==='departments'?[row.id,row.institution_id,row.faculty_id,row.name,row.slug]:
          table==='programmes'?[row.id,row.institution_id,row.department_id,row.name,row.award,row.slug,row.status]:
          table==='academic_levels'?[row.id,row.institution_id,row.level_name,row.sort_order]:
          [row.id,row.institution_id,row.department_id,row.course_code,row.title,row.description,row.credit_units,row.status,row.metadata_json];
        try{
          await d1.prepare(mirror.sql).bind(...vals).run();
          if(table==='institutions'){
            const levels=await client.execute({sql:'SELECT id,institution_id,level_name,sort_order FROM academic_levels WHERE institution_id=? ORDER BY sort_order',args:[id]});
            for(const level of levels.rows)await d1.prepare(directoryMirror.academic_levels.sql).bind(level.id,level.institution_id,level.level_name,level.sort_order).run();
          }
        }catch(error){throw new HttpError(409,'Turso saved this record, but D1 could not synchronize it. Retry the same save; no duplicate record will be created. '+String(error&&error.message||error).slice(0,180));}
      }
      return {ok:true,id,operation:'saved'};
    }finally{try{await client.close()}catch(_){}}
  },
  async turso_academic_publish_set(req,res,b) {
    const actor=await requireAuth(req);requireMain(actor);
    const setId=String(b.question_set_id||'').trim();if(!setId)throw new HttpError(400,'Choose a question set.');
    const {createClient}=await import('@libsql/client/web');
    const url=String(setting('TURSO_DATABASE_URL','')),token=String(setting('TURSO_AUTH_TOKEN',''));
    if(!url.startsWith('libsql://')||!token)throw new HttpError(503,'Turso academic database is not configured.');
    const client=createClient({url,authToken:token});
    try{
      const set=await client.execute({sql:'SELECT id,course_id,topic_id,status FROM question_sets WHERE id=? LIMIT 1',args:[setId]});
      if(!set.rows.length)throw new HttpError(404,'Question set not found.');
      const courseId=String(set.rows[0].course_id);
      if(set.rows[0].topic_id){
        const topic=await client.execute({sql:"SELECT id FROM course_topics WHERE id=? AND course_id=? AND status='published' LIMIT 1",args:[String(set.rows[0].topic_id),courseId]});
        if(!topic.rows.length)throw new HttpError(409,'The question set topic must be published in the same course before publishing the set.');
      }
      const membershipMismatch=await client.execute({sql:'SELECT COUNT(*) AS n FROM question_set_items i JOIN questions q ON q.id=i.question_id WHERE i.question_set_id=? AND q.course_id<>?',args:[setId,courseId]});
      if(Number(membershipMismatch.rows[0]?.n||0)>0)throw new HttpError(409,'This question set contains questions from another course.');
      const topicMismatch=await client.execute({sql:"SELECT COUNT(*) AS n FROM question_set_items i JOIN questions q ON q.id=i.question_id LEFT JOIN course_topics t ON t.id=q.topic_id WHERE i.question_set_id=? AND q.course_id=? AND q.topic_id IS NOT NULL AND (t.id IS NULL OR t.course_id<>? OR (? IS NOT NULL AND t.id<>?))",args:[setId,courseId,courseId,set.rows[0].topic_id||null,set.rows[0].topic_id||null]});
      if(Number(topicMismatch.rows[0]?.n||0)>0)throw new HttpError(409,'A question in this set is mapped to a different course or topic.');
      const rows=await client.execute({sql:"SELECT q.id,q.question_type,q.correct_answer,q.topic_id,q.subtopic_id,COUNT(o.id) AS option_count,SUM(CASE WHEN o.option_key=q.correct_answer THEN 1 ELSE 0 END) AS matching_answer FROM question_set_items i JOIN questions q ON q.id=i.question_id LEFT JOIN question_options o ON o.question_id=q.id WHERE i.question_set_id=? AND q.course_id=? GROUP BY q.id",args:[setId,courseId]});
      if(!rows.rows.length)throw new HttpError(409,'A question set must contain questions before publishing.');
      for(const q of rows.rows){
        if(!q.correct_answer||!String(q.correct_answer).trim())throw new HttpError(409,'Every question needs a verified correct answer before publishing.');
        if(['multiple_choice','true_false'].includes(String(q.question_type))&&(Number(q.option_count)<2||Number(q.matching_answer)<1))throw new HttpError(409,'Every multiple-choice question needs at least two options and a matching answer key.');
        if(q.subtopic_id){const sub=await client.execute({sql:'SELECT topic_id FROM topic_subtopics WHERE id=? LIMIT 1',args:[String(q.subtopic_id)]});if(!sub.rows.length||String(sub.rows[0].topic_id)!==String(q.topic_id||set.rows[0].topic_id||''))throw new HttpError(409,'A question has a subtopic that does not belong to its assigned topic.');}
      }
      const tx=await client.transaction('write');
      try{
        await tx.execute({sql:"UPDATE questions SET status='published',updated_at=datetime('now') WHERE id IN (SELECT question_id FROM question_set_items WHERE question_set_id=?) AND course_id=?",args:[setId,courseId]});
        await tx.execute({sql:"UPDATE question_sets SET status='published',question_count=?,updated_at=datetime('now') WHERE id=?",args:[rows.rows.length,setId]});
        await tx.execute({sql:'INSERT INTO academic_admin_audit(id,actor_email,record_type,record_id,operation,changes_json,created_at) VALUES(?,?,?,?,?, ?,datetime(\'now\'))',args:[crypto.randomUUID(),String(actor.email||'').slice(0,254),'question_sets',setId,'publish',JSON.stringify({question_count:rows.rows.length})]});
        await tx.commit();
      }catch(error){try{await tx.rollback()}catch(_){}throw error;}
      return {ok:true,question_set_id:setId,published_questions:rows.rows.length};
    }finally{try{await client.close()}catch(_){}}
  },
  async turso_topic_mapping_catalog(req, res, b) {
    const actor = await requireAuth(req);
    requireMain(actor);
    const { createClient } = await import('@libsql/client/web');
    const url = String(setting('TURSO_DATABASE_URL', ''));
    const token = String(setting('TURSO_AUTH_TOKEN', ''));
    if (!url.startsWith('libsql://') || !token) throw new HttpError(503, 'Turso academic database is not configured.');
    const client = createClient({ url, authToken: token });
    try {
      const courseId = String(b.course_id || '').trim();
      if (!courseId) {
        const result = await client.execute({
          sql: "SELECT c.id,c.course_code,c.title,COUNT(DISTINCT qs.id) AS set_count,COUNT(DISTINCT CASE WHEN qs.topic_id IS NULL THEN qs.id END) AS unmapped_set_count FROM courses c LEFT JOIN question_sets qs ON qs.course_id=c.id AND qs.status IN ('published','draft') GROUP BY c.id,c.course_code,c.title ORDER BY c.course_code COLLATE NOCASE,c.title COLLATE NOCASE"
        });
        return { ok: true, courses: result.rows.map(r => ({ id:String(r.id), course_code:String(r.course_code || ''), title:String(r.title || ''), set_count:Number(r.set_count || 0), unmapped_set_count:Number(r.unmapped_set_count || 0) })) };
      }
      const course = await client.execute({ sql:"SELECT id,course_code,title FROM courses WHERE id=? LIMIT 1", args:[courseId] });
      if (!course.rows.length) throw new HttpError(404, 'Course not found in Turso.');
      const [topics, sets] = await Promise.all([
        client.execute({
          sql:"WITH eligible AS (SELECT DISTINCT q.id,q.topic_id,qs.topic_id AS set_topic_id FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.course_id=? AND q.status='published' AND qs.status='published') SELECT t.id,t.title,t.description,t.sort_order,COUNT(DISTINCT CASE WHEN e.topic_id=t.id OR e.set_topic_id=t.id THEN e.id END) AS question_count,COUNT(DISTINCT CASE WHEN e.topic_id=t.id THEN e.id END) AS direct_count,COUNT(DISTINCT CASE WHEN e.set_topic_id=t.id THEN e.id END) AS set_count FROM course_topics t LEFT JOIN eligible e ON e.topic_id=t.id OR e.set_topic_id=t.id WHERE t.course_id=? AND t.status='published' GROUP BY t.id,t.title,t.description,t.sort_order ORDER BY t.sort_order,t.title",
          args:[courseId,courseId]
        }),
        client.execute({
          sql:"SELECT qs.id,qs.title,qs.set_type,qs.status,qs.topic_id,COUNT(DISTINCT qi.question_id) AS question_count,COUNT(DISTINCT CASE WHEN q.topic_id IS NOT NULL THEN q.id END) AS direct_mapped_count FROM question_sets qs LEFT JOIN question_set_items qi ON qi.question_set_id=qs.id LEFT JOIN questions q ON q.id=qi.question_id AND q.course_id=qs.course_id WHERE qs.course_id=? AND qs.status IN ('published','draft') GROUP BY qs.id,qs.title,qs.set_type,qs.status,qs.topic_id ORDER BY qs.created_at,qs.title",
          args:[courseId]
        })
      ]);
      return {
        ok:true,
        course:{id:String(course.rows[0].id),course_code:String(course.rows[0].course_code || ''),title:String(course.rows[0].title || '')},
        topics:topics.rows.map(r=>({id:String(r.id),title:String(r.title || ''),description:String(r.description || ''),question_count:Number(r.question_count || 0),direct_count:Number(r.direct_count || 0),set_count:Number(r.set_count || 0)})),
        question_sets:sets.rows.map(r=>({id:String(r.id),title:String(r.title || ''),set_type:String(r.set_type || ''),status:String(r.status || ''),topic_id:r.topic_id==null?'':String(r.topic_id),question_count:Number(r.question_count || 0),direct_mapped_count:Number(r.direct_mapped_count || 0)}))
      };
    } finally { try { await client.close(); } catch (_) {} }
  },
  async turso_topic_mapping_assign(req, res, b) {
    const actor = await requireAuth(req);
    requireMain(actor);
    const courseId = String(b.course_id || '').trim();
    const setId = String(b.question_set_id || '').trim();
    const topicId = String(b.topic_id || '').trim();
    if (!courseId || !setId || !topicId) throw new HttpError(400, 'Choose a course, question set and published topic.');
    const { createClient } = await import('@libsql/client/web');
    const url = String(setting('TURSO_DATABASE_URL', ''));
    const token = String(setting('TURSO_AUTH_TOKEN', ''));
    if (!url.startsWith('libsql://') || !token) throw new HttpError(503, 'Turso academic database is not configured.');
    const client = createClient({ url, authToken: token });
    try {
      const [setResult, topicResult] = await Promise.all([
        client.execute({sql:"SELECT id,course_id,title,topic_id,status FROM question_sets WHERE id=? AND course_id=? AND status IN ('published','draft') LIMIT 1",args:[setId,courseId]}),
        client.execute({sql:"SELECT id,course_id,title FROM course_topics WHERE id=? AND course_id=? AND status='published' LIMIT 1",args:[topicId,courseId]})
      ]);
      if (!setResult.rows.length) throw new HttpError(404, 'Question set not found in the selected course.');
      if (!topicResult.rows.length) throw new HttpError(404, 'The selected topic is not published in this course.');
      const oldTopicId = setResult.rows[0].topic_id == null ? null : String(setResult.rows[0].topic_id);
      if (oldTopicId === topicId) return {ok:true,unchanged:true,question_set_id:setId,topic_id:topicId};
      const tx = await client.transaction('write');
      try {
        const update = await tx.execute({
          sql:"UPDATE question_sets SET topic_id=?,updated_at=datetime('now') WHERE id=? AND course_id=? AND status IN ('published','draft') AND COALESCE(topic_id,'')=COALESCE(?,'')",
          args:[topicId,setId,courseId,oldTopicId]
        });
        if (Number(update.rowsAffected || 0) !== 1) throw new HttpError(409, 'This question set changed while you were mapping it. Refresh and try again.');
        await tx.execute({
          sql:"INSERT INTO topic_mapping_audit(id,actor_email,course_id,question_set_id,old_topic_id,new_topic_id,created_at) VALUES(?,?,?,?,?,?,datetime('now'))",
          args:[crypto.randomUUID(),String(actor.email || '').slice(0,254),courseId,setId,oldTopicId,topicId]
        });
        await tx.commit();
      } catch (error) { try { await tx.rollback(); } catch (_) {} throw error; }
      return {ok:true,question_set_id:setId,previous_topic_id:oldTopicId,topic_id:topicId,topic_title:String(topicResult.rows[0].title || '')};
    } finally { try { await client.close(); } catch (_) {} }
  },

};

module.exports = async function handler(req, res, cloudflareContext, workerEnv) {
  return configCtx.run(workerEnv || {}, function () {
    return executionCtx.run(cloudflareContext || null, async function () {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed.' }); return; }
    try {
      req.workerEnv = workerEnv || {};
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      b = b || {};
      if (!Object.prototype.hasOwnProperty.call(actions, b.action)) throw new HttpError(400, 'Unknown action.');
      // Main-admin PIN entry/status/logout are D1-only. They must remain available
      // even when the retired Supabase database key is invalid or unavailable.
      const d1PinActions = ['status','setup','login','logout','turso_topic_mapping_catalog','turso_topic_mapping_assign','turso_academic_records','turso_academic_save','turso_academic_publish_set','turso_academic_r2_inventory','turso_academic_extract_draft_topics'];
      if (d1PinActions.includes(b.action)) {
        if (!workerEnv || !workerEnv.DB || typeof workerEnv.DB.prepare !== 'function') {
          throw new HttpError(503, 'Admin PIN service is temporarily unavailable (Cloudflare D1 binding missing).');
        }
        if (b.action !== 'logout' && (!adminSecret() || adminSecret().length < 20)) {
          throw new HttpError(500, 'Admin session signing is not configured on the Cloudflare Worker.');
        }
      } else if (!adminSecret() || adminSecret().length < 20) {
        throw new HttpError(500, 'Admin session signing is not configured on the Cloudflare Worker.');
      }
      // Only the Worker adapter can mark its private scheduled invocation as internal.
      // Public requests still need a valid admin session; optional CRON_SECRET remains
      // supported for a separately configured trusted scheduler.
      if (['run_jobs','run_pdf_question_banks','run_past_question_imports','turso_academic_extract_draft_topics'].includes(b.action) && req.internalCron === true) req.cronOk = true;
      else if (b.action === 'run_jobs' && cronSecret()) {
        const got = Buffer.from(String(req.headers['x-cron-secret'] || '')), want = Buffer.from(cronSecret());
        if (got.length === want.length && crypto.timingSafeEqual(got, want)) req.cronOk = true;
      }
      const publicAdminActions = ['status','setup','login','logout','subadmin_login','subadmin_invite_info','subadmin_send_otp','subadmin_verify_otp','subadmin_set_pin'];
      if (publicAdminActions.indexOf(b.action) < 0 && !(['run_jobs','run_pdf_question_banks','run_past_question_imports','turso_academic_extract_draft_topics'].includes(b.action) && req.cronOk) && !(b.action === 'storage_usage_snapshot' && req.internalCron === true)) {
        const actor = await requireAuth(req);
        await authorizeSubadmin(actor,b);
      }
      let premiumAuditBefore = null;
      let premiumAuditMeta = null;
      const premiumWrite = b.action === 'premium_set' || b.action === 'premium_subscription_update' ||
        b.action === 'premium_unlimited_grant' || b.action === 'premium_unlimited_revoke' ||
        ((b.action === 'save' || b.action === 'remove') && b.table === 'pro_packages');
      if (premiumWrite) {
        try {
          if (b.action === 'premium_set') {
            const keys = 'premium_launch_mode,premium_preview_emails,premium_feature_flags,premium_plan_features,premium_popup_enabled,premium_usage_limits';
            const rows = (await sb('/rest/v1/admin_settings?select=key,value&key=in.(' + keys + ')')).data || [];
            premiumAuditBefore = {}; rows.forEach(function(row){premiumAuditBefore[row.key]=row.value;});
            premiumAuditMeta = {category:'entitlements',target_type:'premium_settings',target_id:'global',action:'premium_controls_updated'};
          } else if (b.table === 'pro_packages') {
            const old = b.id ? (((await sb('/rest/v1/pro_packages?select=id,code,name,price_kobo,original_price_kobo,months,active,sort_order,benefits&id=eq.' + enc(b.id) + '&limit=1')).data || [])[0] || null) : null;
            premiumAuditBefore = old;
            premiumAuditMeta = {category:'package',target_type:'pro_package',target_id:String(b.id || b.data && b.data.code || ''),action:b.action === 'remove' ? 'package_deleted' : (b.id ? 'package_updated' : 'package_created')};
          } else if (b.action === 'premium_subscription_update') {
            let id = String(b.user_id || '');
            if (!id && b.operation === 'assign_by_email') { const u = await findAuthUserByEmail(String(b.email || '').trim().toLowerCase()); id = u && u.id || ''; }
            premiumAuditBefore = id ? (((await sb('/rest/v1/subscriptions?select=id,auth_user_id,plan_code,status,ends_at,metadata_json&auth_user_id=eq.' + enc(id) + '&plan_code=in.(pro,elite)&order=created_at.desc&limit=1')).data || [])[0] || null) : null;
            premiumAuditMeta = {category:'subscription',target_type:'student_profile',target_id:id,action:'subscription_' + String(b.operation || 'updated')};
          } else {
            let id = String(b.user_id || '');
            if (!id && b.action === 'premium_unlimited_grant') { const u = await findAuthUserByEmail(String(b.email || '').trim().toLowerCase()); id = u && u.id || ''; }
            premiumAuditBefore = id ? (((await sb('/rest/v1/premium_unlimited_users?select=user_id,email,granted_at&user_id=eq.' + enc(id) + '&limit=1')).data || [])[0] || null) : null;
            premiumAuditMeta = {category:'unlimited_access',target_type:'premium_unlimited_user',target_id:id,action:b.action};
          }
        } catch (auditReadError) { console.warn('Premium audit pre-state unavailable:', auditReadError.message || auditReadError); }
      }
      const out = await actions[b.action](req, res, b);
      if (premiumWrite && premiumAuditMeta) {
        try {
          let after = null;
          if (premiumAuditMeta.category === 'entitlements') {
            const keys = 'premium_launch_mode,premium_preview_emails,premium_feature_flags,premium_plan_features,premium_popup_enabled,premium_usage_limits';
            const rows = (await sb('/rest/v1/admin_settings?select=key,value&key=in.(' + keys + ')')).data || [];
            after = {}; rows.forEach(function(row){after[row.key]=row.value;});
          } else if (premiumAuditMeta.category === 'package') {
            const id = String(out && out.id || b.id || '');
            if (id && b.action !== 'remove') after = (((await sb('/rest/v1/pro_packages?select=id,code,name,price_kobo,original_price_kobo,months,active,sort_order,benefits&id=eq.' + enc(id) + '&limit=1')).data || [])[0] || null);
            premiumAuditMeta.target_id = id || premiumAuditMeta.target_id;
          } else if (premiumAuditMeta.category === 'subscription') {
            const id = String(out && out.user_id || premiumAuditMeta.target_id || '');
            if (id) after = (((await sb('/rest/v1/subscriptions?select=id,auth_user_id,plan_code,status,ends_at,metadata_json&auth_user_id=eq.' + enc(id) + '&plan_code=in.(pro,elite)&order=created_at.desc&limit=1')).data || [])[0] || null);
            premiumAuditMeta.target_id = id;
          } else {
            const id = String(out && out.user_id || premiumAuditMeta.target_id || '');
            if (id && b.action !== 'premium_unlimited_revoke') after = (((await sb('/rest/v1/premium_unlimited_users?select=user_id,email,granted_at&user_id=eq.' + enc(id) + '&limit=1')).data || [])[0] || null);
            premiumAuditMeta.target_id = id;
          }
          const actor = req.adminActor || {};
          await sb('/rest/v1/premium_admin_audit', {method:'POST', body:{
            id:crypto.randomUUID(),
            actor_email:String(actor.email || actor.name || '').slice(0,254),
            actor_role:String(actor.role || 'admin').slice(0,40),
            action:premiumAuditMeta.action,
            category:premiumAuditMeta.category,
            target_type:premiumAuditMeta.target_type,
            target_id:String(premiumAuditMeta.target_id || '').slice(0,160),
            previous_state:premiumAuditBefore || {},
            new_state:after || {}
          }});
        } catch (auditWriteError) { console.warn('Premium administration audit could not be saved:', auditWriteError.message || auditWriteError); }
      }
      const actor=req.adminActor;
      const writeActions=new Set(['content_quality_queue','quality_review_decide','community_source_probe','community_source_verify','community_sources_probe_batch','community_rejected_restore','save','remove','queue_pdf_generation','pdf_question_bank_start_course','process_pdf_question_banks_now','convert_pdf','convert_legacy_doc','bulk_topic_import','bulk_topic_import_selected','drive_import','retry_material_index_jobs','retry_material_job','generate_questions','generate_course_questions','queue_generation','cancel_jobs','notify','del_notifs','publish_lesson','review_lesson_question','import_course_outlines','remove_learning_topic_duplicates','maintenance_set','premium_set','premium_subscription_update','quiz_challenge_create','quiz_challenge_publish','quiz_challenge_cancel','quiz_challenge_announce','quiz_challenge_visibility_set','storage_quota_update','staff_application_review','build_rollout_set','theme_rollout_set','sync_course_topics','import_scanned_material_topics','quality_review_process','fix_math','refile_questions','move_material_questions','normalize_material_courses','import_questions','pc_create_approval','pc_decide_approval','prime_command','pro_set_semester','pro_extend_subscription','pro_set_mode','pro_notify_waitlist','premium_unlimited_grant','premium_unlimited_revoke','lesson_ai']);
      if(actor&&actor.role==='subadmin'&&writeActions.has(b.action)){
        try{
          const resource=String(b.table||(/material|drive|bulk_topic/.test(b.action)?'materials':b.action.split('_')[0])).slice(0,80);
          const loggedAction=b.action==='save'?(b.table==='materials'?(b.id?'material_edit':'material_upload'):(b.id?'record_edit':'record_create')):b.action==='remove'?'record_delete':b.action;
          await sb('/rest/v1/admin_subadmin_activity',{method:'POST',body:{actor_user_id:actor.user_id,actor_email:actor.email,action:String(loggedAction).slice(0,100),resource:resource,resource_id:String(b.id||out&&out.id||'').slice(0,120),details:{}}});
        }catch(auditError){console.warn('Sub-admin activity audit could not be saved:',auditError.message||auditError);}
      }
      res.status(200).json(out);
    } catch (e) {
      if (e instanceof HttpError) res.status(e.status).json({ error: e.message });
      else { console.error(e); res.status(500).json({ error: 'Something went wrong on the server.' }); }
    }
    });
  });
};
