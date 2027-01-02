import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Admin operational tables are backed by the existing additive D1 migration", async () => {
  const adapter = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../migrations/0033_admin_section_operational_tables.sql", import.meta.url), "utf8");
  for (const table of [
    "support_tickets","reviews","discussion_posts","discussion_replies","connect_live_classes",
    "connect_campus_posts","connect_campus_events","community_categories","community_opportunity_sources",
    "community_news_sync_runs","community_rejected_items","achievements","staff_role_applications",
    "staff_course_assignments","user_primary_roles","prime_student_year_awards",
    "prime_student_award_visibility","prime_year_review_editions","prime_year_review_snapshots",
    "prime_year_review_admin_audit"
  ]) assert.match(adapter, new RegExp(table + ": \\["));
  for (const table of [
    "support_tickets","reviews","discussion_posts","discussion_replies","connect_live_classes",
    "connect_campus_events","community_categories","community_opportunity_sources",
    "community_rejected_items","achievements","site_settings"
  ]) assert.match(migration, new RegExp("CREATE TABLE IF NOT EXISTS " + table + " \\("));
  assert.match(migration, /ALTER TABLE connect_campus_posts ADD COLUMN application_steps/);
});

test("D1 adapter supports Admin filters, generated IDs and safe upsert keys", async () => {
  const adapter = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.match(adapter, /value\.startsWith\('lte\.'\)/);
  assert.match(adapter, /value\.startsWith\('gte\.'\)/);
  assert.match(adapter, /allowed\.includes\('id'\) && !normalized\.id/);
  assert.match(adapter, /quiz_challenge_participants: \['challenge_id','user_id'\]/);
  assert.match(adapter, /quiz_challenge_attempts: \['challenge_id','user_id'\]/);
  assert.match(adapter, /prime_year_review_snapshots: \['review_year','user_id'\]/);
  assert.match(adapter, /connect_campus_posts: \['application_steps','application_steps_json','content_tags','content_tags_json'\]/);
});

test("maintenance and staff-role review use D1 operational records", async () => {
  const api = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
  const maintenanceStart = api.indexOf("async maintenance_get(req)");
  const maintenanceEnd = api.indexOf("async subadmin_lookup(req, res, b)", maintenanceStart);
  const maintenance = api.slice(maintenanceStart, maintenanceEnd);
  assert.match(maintenance, /\/rest\/v1\/site_settings/);
  assert.doesNotMatch(maintenance, /SUPABASE_URL|site_settings.*supabase/i);
  const staffStart = api.indexOf("async staff_applications_list(req)");
  const staffEnd = api.indexOf("// Tells everyone on the waitlist that Pro is live.", staffStart);
  const staff = api.slice(staffStart, staffEnd);
  assert.match(staff, /student_profiles/);
  assert.match(staff, /staff_role_applications/);
  assert.match(staff, /user_primary_roles/);
  assert.match(staff, /staff_course_assignments/);
  assert.doesNotMatch(staff, /rpc\/(approve|reject)_staff_role_application|\/rest\/v1\/profiles/);
});

test("Quiz Challenge admin uses Turso questions and D1 student profiles", async () => {
  const api = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
  const start = api.indexOf("async quiz_challenge_courses(req)");
  const end = api.indexOf("async turso_academic_extract_draft_topics", start);
  const quiz = api.slice(start, end);
  assert.match(quiz, /@libsql\/client\/web/);
  assert.match(quiz, /FROM questions q/);
  assert.match(quiz, /JOIN question_options/);
  assert.match(quiz, /student_profiles/);
  assert.doesNotMatch(quiz, /\/rest\/v1\/questions|\/rest\/v1\/profiles|69c7e2eb-b628-4986-b29c-ca19a4ce14b3/);
});

test("legacy academic Admin sections route to the Turso/R2 manager", async () => {
  const html = await readFile(new URL("../admin/admin.html", import.meta.url), "utf8");
  assert.match(html, /function renderAcademicContentHub/);
  assert.match(html, /renderCoursesWorkspace\(\) \{ return renderAcademicContentHub\('courses'\)/);
  assert.match(html, /renderMaterialsWorkspace\(\) \{ return renderAcademicContentHub\('materials'\)/);
  assert.match(html, /renderQuestionBankWorkspace\(\) \{ return renderAcademicContentHub\('questions'\)/);
  assert.match(html, /href="\/admin\/academic-content\.html"/);
  assert.doesNotMatch(html, /supabaseusage|supabase\.co\/storage/i);
});
