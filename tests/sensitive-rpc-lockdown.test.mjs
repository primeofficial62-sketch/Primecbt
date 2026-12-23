import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261223110852_lockdown_sensitive_admin_and_payment_rpcs.sql", import.meta.url), "utf8");
const normalized = migration.replace(/\\s+/g, " ");

test("payment activation, cross-user study analytics and bulk messaging are server-only", () => {
  for (const signature of [
    "public.email_segments()",
    "public.email_weak_course(uuid)",
    "public.finalize_external_exam_activation(text, integer, text, text, text, jsonb)",
    "public.run_seasonal_greetings()",
    "public.send_seasonal_greeting(text, boolean)"
  ]) {
    assert.ok(normalized.includes("REVOKE ALL ON FUNCTION " + signature), signature + " must be private");
    assert.ok(normalized.includes("GRANT EXECUTE ON FUNCTION " + signature + " TO service_role"), signature + " must remain server-accessible");
  }
});

test("staff directory RPCs require a signed-in caller", () => {
  for (const signature of [
    "public.connect_is_approved_staff()",
    "public.connect_department_hoc_directory()",
    "public.connect_staff_network_directory()",
    "public.connect_user_is_approved_staff(uuid)"
  ]) {
    assert.ok(normalized.includes("REVOKE ALL ON FUNCTION " + signature + " FROM PUBLIC, anon"));
    assert.ok(normalized.includes("GRANT EXECUTE ON FUNCTION " + signature + " TO authenticated, service_role"));
  }
});
