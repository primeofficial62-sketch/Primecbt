import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

function jsonColumns(source, table) {
  const block = source.match(/const JSON_COLUMNS = Object\.freeze\(\{([\s\S]*?)\}\);/);
  assert.ok(block, "JSON_COLUMNS declaration missing");
  const line = block[1].split("\n").find((entry) => new RegExp("^\\s*" + table + ":").test(entry));
  assert.ok(line, "JSON mapping missing for " + table);
  const list = line.slice(line.indexOf("[") + 1, line.lastIndexOf("]"));
  return [...list.matchAll(/'([^']+)'/g)].map((item) => item[1]);
}

function jsonColumns(source, table) {
  const block = source.match(/const JSON_COLUMNS = Object\\.freeze\\(\\{([\\s\\S]*?)\\}\\);/);
  assert.ok(block, "JSON_COLUMNS declaration missing");
  const line = block[1].split("\\n").find((entry) => new RegExp("^\\\\s*" + table + ":").test(entry));
  assert.ok(line, "JSON mapping missing for " + table);
  const list = line.slice(line.indexOf("[") + 1, line.lastIndexOf("]"));
  return [...list.matchAll(/'([^']+)'/g)].map((item) => item[1]);
}

test("Admin D1 adapter exposes the core operational tables already defined in D1", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const tables = [
    "institutions","faculties","departments","programmes","academic_levels",
    "student_profiles","student_course_selections","student_enrollments","course_registrations",
    "subscriptions","payment_transactions","payment_verifications","premium_entitlements",
    "admin_accounts","admin_roles","admin_permissions","admin_account_roles","admin_role_permissions",
    "referral_codes","referrals","referral_clicks","referral_rewards",
    "community_posts","community_comments","community_connections","notifications",
    "study_plans","study_plan_items","app_settings","audit_logs",
    "exam_attempts","exam_answers","ai_usage_reservations","ai_usage_events",
    "permanent_exam_attempts","permanent_exam_attempt_answers","practice_attempt_sessions"
  ];
  for (const table of tables) assert.ok(source.includes("  " + table + ": ["), table);
  assert.ok(source.includes("student_profiles: ['metadata_json']"));
  assert.ok(source.includes("payment_verifications: ['provider_payload_json']"));
  assert.ok(source.includes("notifications: ['metadata_json']"));
  assert.deepEqual(jsonColumns(source, "practice_attempt_sessions"), ["snapshot_json","answers_json"]);
});

test("D1 notifications support read/update through the typed adapter while preserving safe batch inserts", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.ok(source.includes("if (url.pathname === '/rest/v1/notifications' && String((opts && opts.method) || 'GET').toUpperCase() === 'POST')"));
  assert.ok(source.includes("notifications: ['id','recipient_auth_user_id','notification_type','title','body','read_at','created_at','metadata_json']"));
  assert.match(source, /function createD1Notifications/);
  assert.match(source, /send_email: false/);
});

test("academic questions remain outside D1 while R2 material metadata uses the D1 registry", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^  questions: \[/m);
  assert.doesNotMatch(source, /^  question_bank: \[/m);
  assert.match(source, /table === 'materials' \? 'material_registry'/);
  assert.match(source, /materials: \['id','course_id','title','course','category','material_type','file_url'/);
});


test("academic directory adapter uses canonical institution-scoped D1 columns", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.match(source, /institutions: \['id','name','slug','status','institution_type','ownership','state'/);
  assert.match(source, /faculties: \['id','institution_id','name','slug'/);
  assert.match(source, /departments: \['id','institution_id','faculty_id','name','slug'/);
  assert.match(source, /programmes: \['id','institution_id','department_id','name','award','slug','status'/);
  assert.match(source, /academic_levels: \['id','institution_id','name','sort_order'/);
  assert.doesNotMatch(source, /^  schools: \[/m);
  assert.doesNotMatch(source, /^  colleges: \[/m);
});


test("quiz challenge admin records use the existing operational D1 schema", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const tables = [
    "quiz_challenges",
    "quiz_challenge_questions",
    "quiz_challenge_participants",
    "quiz_challenge_attempts",
    "quiz_challenge_announcements",
    "quiz_challenge_notification_deliveries"
  ];
  for (const table of tables) assert.ok(source.includes("  " + table + ": ["), table);
  assert.deepEqual(jsonColumns(source, "quiz_challenge_attempts"), ["question_order_json","option_orders_json","answers_json"]);
  assert.ok(source.includes("quiz_challenge_notification_deliveries: ['challenge_id','user_id','event_key']"));
});


test("admin adapter exposes existing operational cutover tables without inventing schemas", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const tables = [
    "material_registry","prime_student_year_awards","prime_student_award_visibility",
    "prime_year_review_editions","prime_year_review_snapshots","prime_year_review_admin_audit",
    "user_primary_roles","staff_role_applications","staff_course_assignments","email_prefs",
    "material_reading_progress","lesson_reading_progress","connect_campus_posts","community_news_sync_runs"
  ];
  for (const table of tables) assert.ok(source.includes("  " + table + ": ["), table);
  assert.deepEqual(jsonColumns(source, "staff_role_applications"), ["requested_course_ids_json","requested_course_names_json"]);
  assert.ok(jsonColumns(source, "connect_campus_posts").includes("application_steps_json"));
  assert.ok(jsonColumns(source, "connect_campus_posts").includes("content_tags_json"));
});


test("admin operational sections map to additive D1 tables while Paystack records stay outside this adapter", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  for (const table of [
    "achievements","discussion_posts","discussion_replies","connect_live_classes","connect_campus_events","pro_waitlist","daily_checkins","daily_checkin_reward_awards","growth_admin_audit",
    "community_categories","community_opportunity_sources","community_rejected_items",
    "support_tickets","reviews","pro_packages","site_settings","premium_admin_audit"
  ]) assert.ok(source.includes("  " + table + ": ["), table);
  assert.doesNotMatch(source, /^  pro_payments: \[/m);
});


test("admin Supabase access is restricted to Auth and Paystack ledger tables", async () => {
  const source = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
  assert.ok(source.includes("const authPath = String(path || '').startsWith('/auth/v1/')"));
  assert.ok(source.includes("const paymentPath = /^\\/rest\\/v1\\/(pro_payments|payment_refunds|payment_webhook_events)(?:\\?|$)/"));
  assert.ok(source.includes("if (!authPath && !paymentPath)"));
});
