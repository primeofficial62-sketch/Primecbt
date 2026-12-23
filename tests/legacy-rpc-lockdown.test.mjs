import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261223110946_lockdown_legacy_admin_and_user_rpcs.sql", import.meta.url), "utf8");
const normalized = migration.replace(/\\s+/g, " ");

test("legacy admin RPCs are restricted to trusted backend execution", () => {
  for (const signature of [
    "public.admin_broadcast(text, text, text, boolean, text, text, text)",
    "public.admin_broadcast_preview(text, text, text)",
    "public.admin_email_status(text, integer)",
    "public.admin_retry_failed_emails(text)",
    "public.admin_send_review_request(text, text, text)",
    "public.admin_set_school_active(text, uuid, boolean)",
    "public.admin_upsert_college(text, uuid, uuid, text, text, integer, boolean)",
    "public.admin_upsert_department(text, uuid, uuid, text, uuid, uuid, integer, boolean)",
    "public.admin_upsert_faculty(text, uuid, uuid, text, integer)",
    "public.admin_upsert_school(text, uuid, text, text, text, text, text, boolean, integer)",
    "public.flag_on(text)"
  ]) {
    assert.ok(normalized.includes("REVOKE ALL ON FUNCTION " + signature + " FROM PUBLIC, anon, authenticated"));
    assert.ok(normalized.includes("GRANT EXECUTE ON FUNCTION " + signature + " TO service_role"));
  }
});

test("user-bound RPCs cannot be invoked anonymously", () => {
  for (const signature of [
    "public.complete_practice_session(uuid)",
    "public.connect_can_access()",
    "public.get_leaderboard(text, text, integer)",
    "public.get_practice_result(uuid)",
    "public.submit_practice_session(uuid, text, jsonb, integer)"
  ]) assert.ok(normalized.includes("REVOKE ALL ON FUNCTION " + signature + " FROM PUBLIC, anon"));
});

test("trigger and event-trigger helpers cannot be called as public RPCs", () => {
  for (const signature of [
    "public.apply_result_to_profile()",
    "public.connect_notify_post_like()",
    "public.connect_notify_post_reply()",
    "public.enqueue_notification_email()",
    "public.handle_new_user()",
    "public.profiles_set_school_id()",
    "public.rls_auto_enable()"
  ]) assert.ok(normalized.includes("REVOKE ALL ON FUNCTION " + signature + " FROM PUBLIC, anon, authenticated"));
});
