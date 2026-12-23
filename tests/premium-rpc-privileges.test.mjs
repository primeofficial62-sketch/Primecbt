import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261223110000_prime_premium_payment_rpc_lockdown.sql", import.meta.url), "utf8");
const normalized = migration.toLowerCase().replace(/\\s+/g, " ");
const has = (statement) => normalized.includes(statement.toLowerCase().replace(/\\s+/g, " "));

test("payment mutation RPCs are service-role only", () => {
  for (const signature of [
    "finalize_pro_payment(text, integer, text, text, text, jsonb)",
    "mark_pro_payment(text, text, text)",
    "expire_stale_pro_payments()",
    "record_pro_refund(text, text, integer, jsonb)"
  ]) {
    assert.ok(has(`revoke all on function public.${signature} from public, anon, authenticated`), signature + " must not be callable by clients");
    assert.ok(has(`grant execute on function public.${signature} to service_role`), signature + " must remain available to trusted Edge Functions");
  }
});

test("legacy direct activation and arbitrary-user plan lookup are not exposed to API roles", () => {
  assert.ok(has("revoke all on function public.activate_pro_package(uuid, text, text, integer, jsonb) from public, anon, authenticated, service_role"));
  assert.ok(has("revoke all on function public.is_pro(uuid) from public, anon, authenticated"));
  assert.ok(has("grant execute on function public.is_pro(uuid) to service_role"));
});

test("self-service Premium test and waitlist flows remain authenticated-only", () => {
  for (const signature of ["pro_test_purchase(text)", "join_pro_waitlist()", "prime_pro_popup_status()"]) {
    assert.ok(has(`revoke all on function public.${signature} from public, anon`), signature + " must reject anonymous callers");
    assert.ok(has(`grant execute on function public.${signature} to authenticated`), signature + " must remain available to signed-in users");
  }
  assert.ok(has("revoke all on function public.notify_pro_waitlist() from public, anon, authenticated"));
  assert.ok(has("grant execute on function public.notify_pro_waitlist() to service_role"));
});
