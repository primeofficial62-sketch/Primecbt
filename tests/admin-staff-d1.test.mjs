import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("staff-role review and bulk approval use D1 records instead of retired Supabase RPCs", async () => {
  const admin = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
  const adapter = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const email = await readFile(new URL("../src/handlers/email.mjs", import.meta.url), "utf8");
  assert.match(admin, /staff_application_review/);
  assert.match(admin, /\/rest\/v1\/user_primary_roles\?on_conflict=user_id/);
  assert.match(admin, /\/rest\/v1\/staff_course_assignments\?on_conflict=user_id,department_course_id/);
  assert.match(admin, /\/rest\/v1\/student_profiles\?select=auth_user_id/);
  assert.doesNotMatch(admin, /rpc\/approve_staff_role_application|rpc\/reject_staff_role_application|rpc\/notify_pro_waitlist|\/rest\/v1\/profiles/);
  assert.match(adapter, /staff_role_applications: \[/);
  assert.match(adapter, /user_primary_roles: \[/);
  assert.match(adapter, /staff_course_assignments: \[/);
  assert.match(email, /function d1Fetch/);
  assert.doesNotMatch(email, /SUPABASE_SERVICE_ROLE_KEY|\/rest\/v1\/staff_role_applications|\/rest\/v1\/email_prefs/);
});
