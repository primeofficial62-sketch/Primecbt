import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("staff-role review and bulk approval use transactional D1 records instead of retired Supabase RPCs", async () => {
  const admin = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
  const adapter = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  const email = await readFile(new URL("../src/handlers/email.mjs", import.meta.url), "utf8");
  assert.ok(admin.includes("staff_application_review"));
  assert.ok(admin.includes("INSERT INTO user_primary_roles"));
  assert.ok(admin.includes("INSERT INTO staff_course_assignments"));
  assert.ok(admin.includes("INSERT INTO audit_logs"));
  assert.ok(admin.includes("prime_staff_id_sequence"));
  assert.ok(admin.includes("student_profiles"));
  assert.ok(!admin.includes("rpc/approve_staff_role_application"));
  assert.ok(!admin.includes("rpc/reject_staff_role_application"));
  assert.ok(!admin.includes("rpc/notify_pro_waitlist"));
  assert.ok(!admin.includes("/rest/v1/profiles"));
  assert.ok(adapter.includes("staff_role_applications: ["));
  assert.ok(adapter.includes("user_primary_roles: ["));
  assert.ok(adapter.includes("staff_course_assignments: ["));
  assert.ok(email.includes("function d1Fetch"));
  assert.ok(!email.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(!email.includes("/rest/v1/staff_role_applications"));
  assert.ok(!email.includes("/rest/v1/email_prefs"));
});
