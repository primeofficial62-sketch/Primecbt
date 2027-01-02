import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("D1 has typed adapters for Admin operational and community sections", async () => {
  const adapter = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../migrations/0033_admin_operational_d1_tables.sql", import.meta.url), "utf8");
  for (const table of [
    "support_tickets","reviews","discussion_posts","discussion_replies","connect_live_classes",
    "connect_campus_posts","connect_campus_events","community_categories","community_opportunity_sources",
    "community_news_sync_runs","community_rejected_items","achievements","staff_role_applications",
    "staff_course_assignments","user_primary_roles","prime_student_year_awards",
    "prime_student_award_visibility","prime_year_review_editions","prime_year_review_snapshots",
    "prime_year_review_admin_audit"
  ]) {
    assert.match(adapter, new RegExp(table + ": \\["));
  }
  for (const table of [
    "support_tickets","reviews","discussion_posts","discussion_replies","connect_live_classes",
    "connect_campus_events","community_categories","community_opportunity_sources",
    "community_rejected_items","achievements"
  ]) {
    assert.match(migration, new RegExp("CREATE TABLE IF NOT EXISTS " + table + " \\\\("));
  }
  assert.match(migration, /ALTER TABLE connect_campus_posts ADD COLUMN moderation_status/);
  assert.match(migration, /ALTER TABLE connect_campus_posts ADD COLUMN attachment_url/);
});

test("maintenance and staff admin actions use D1, not the retired generic database path", async () => {
  const api = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
  const maintenanceStart = api.indexOf("async maintenance_get(req)");
  const maintenanceEnd = api.indexOf("async subadmin_lookup(req, res, b)", maintenanceStart);
  const maintenance = api.slice(maintenanceStart, maintenanceEnd);
  assert.match(maintenance, /FROM admin_settings/);
  assert.match(maintenance, /INSERT INTO admin_settings/);
  assert.doesNotMatch(maintenance, /site_settings/);
  const staffStart = api.indexOf("async staff_applications_list(req)");
  const staffEnd = api.indexOf("async staff_application_review(req, res, b)", staffStart);
  const staff = api.slice(staffStart, staffEnd);
  assert.match(staff, /student_profiles/);
  assert.match(staff, /institutions/);
  assert.match(staff, /faculties/);
  assert.doesNotMatch(staff, /\\/rest\\/v1\\/profiles/);
});

test("Quiz Challenge admin uses Turso questions and D1 student profiles without hard-coded test users", async () => {
  const api = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
  const start = api.indexOf("async quiz_challenge_control_room(req, res, b)");
  const end = api.indexOf("async turso_academic_extract_draft_topics", start);
  const quiz = api.slice(start, end);
  assert.match(quiz, /@libsql\\/client\\/web/);
  assert.match(quiz, /FROM questions q/);
  assert.match(quiz, /JOIN question_options/);
  assert.match(quiz, /student_profiles/);
  assert.doesNotMatch(quiz, /\\/rest\\/v1\\/questions/);
  assert.doesNotMatch(quiz, /\\/rest\\/v1\\/profiles/);
  assert.doesNotMatch(quiz, /69c7e2eb-b628-4986-b29c-ca19a4ce14b3/);
});

test("legacy academic admin screens route to the dedicated Turso and R2 manager", async () => {
  const html = await readFile(new URL("../admin/admin.html", import.meta.url), "utf8");
  assert.match(html, /function renderAcademicContentHub/);
  assert.match(html, /renderCoursesWorkspace\\(\\) \\{ return renderAcademicContentHub\\('courses'\\)/);
  assert.match(html, /renderMaterialsWorkspace\\(\\) \\{ return renderAcademicContentHub\\('materials'\\)/);
  assert.match(html, /renderQuestionBankWorkspace\\(\\) \\{ return renderAcademicContentHub\\('questions'\\)/);
  assert.match(html, /href="\\/admin\\/academic-content\\.html"/);
  assert.doesNotMatch(html, /supabase\\.co\\/storage/);
  assert.doesNotMatch(html, /supabaseusage/);
});
