import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Admin D1 adapter exposes the core operational tables already defined in D1", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const tables = [
    "student_profiles","student_course_selections","student_enrollments","course_registrations",
    "subscriptions","payment_transactions","payment_verifications","premium_entitlements",
    "admin_accounts","admin_roles","admin_permissions","admin_account_roles","admin_role_permissions",
    "referral_codes","referrals","referral_clicks","referral_rewards",
    "community_posts","community_comments","community_connections","notifications",
    "study_plans","study_plan_items","app_settings","audit_logs",
    "exam_attempts","exam_answers","ai_usage_reservations","ai_usage_events",
    "permanent_exam_attempts","permanent_exam_attempt_answers","practice_attempt_sessions"
  ];
  for (const table of tables) assert.match(source, new RegExp("^  " + table + ": \\\\[", "m"), table);
  assert.match(source, /student_profiles: \['metadata_json'\]/);
  assert.match(source, /payment_verifications: \['provider_payload_json'\]/);
  assert.match(source, /notifications: \['metadata_json'\]/);
  assert.match(source, /practice_attempt_sessions: \['snapshot_json','answers_json'\]/);
});

test("D1 notifications support read/update through the typed adapter while preserving safe batch inserts", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.match(source, /url\.pathname === '\\/rest\\/v1\\/notifications' && String\(\(opts && opts\.method\) \|\| 'GET'\)\.toUpperCase\(\) === 'POST'/);
  assert.match(source, /notifications: \['id','recipient_auth_user_id','notification_type','title','body','read_at','created_at','metadata_json'\]/);
  assert.match(source, /function createD1Notifications/);
  assert.match(source, /send_email: false/);
});

test("academic question and PDF records are not moved into the operational D1 admin adapter", async () => {
  const source = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^  questions: \[/m);
  assert.doesNotMatch(source, /^  question_bank: \[/m);
  assert.doesNotMatch(source, /^  materials: \[/m);
});
