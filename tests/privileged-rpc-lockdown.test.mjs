import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261223110744_lockdown_privileged_public_rpcs.sql", import.meta.url), "utf8");

test("privileged secret, scheduler and maintenance RPCs are not callable by public roles", () => {
  for (const signature of [
    "public._admin_key_ok(text)",
    "public._broadcast_audience(text, text)",
    "public.get_email_cron_secret()",
    "public.verify_topics_secret(text)",
    "public.site_settings_get()",
    "public.site_settings_set(boolean, text, text[])",
    "public.send_review_request(text, text, text, text)",
    "public.claim_pdf_conversion_job(text, text, text)",
    "public.claim_qgen_job()",
    "public.claim_topic_job()"
  ]) {
    assert.ok(migration.includes("REVOKE ALL ON FUNCTION " + signature), signature + " must be revoked from PUBLIC, anon and authenticated");
    assert.ok(migration.includes("GRANT EXECUTE ON FUNCTION " + signature + " TO service_role"), signature + " must remain available to trusted server-side callers");
  }
});

test("trigger-only helper functions are not directly exposed as RPCs", () => {
  for (const signature of [
    "public.notify_send_push()",
    "public.notify_support_email()",
    "public.queue_topic_job()",
    "public.tag_new_question()",
    "public.tag_new_topic()"
  ]) assert.ok(migration.includes("REVOKE ALL ON FUNCTION " + signature));
});
