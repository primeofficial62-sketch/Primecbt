import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261223110000_prime_premium_payment_rpc_lockdown.sql", import.meta.url), "utf8");

test("payment mutation RPCs are service-role only", () => {
  for (const signature of [
    "finalize_pro_payment(text, integer, text, text, text, jsonb)",
    "mark_pro_payment(text, text, text)",
    "expire_stale_pro_payments()",
    "record_pro_refund(text, text, integer, jsonb)"
  ]) {
    assert.match(migration, new RegExp("revoke all on function public\\." + signature.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&") + "\\s+from public, anon, authenticated", "i"));
    assert.match(migration, new RegExp("grant execute on function public\\." + signature.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&") + "\\s+to service_role", "i"));
  }
});

test("legacy direct activation and arbitrary-user plan lookup are not exposed to API roles", () => {
  assert.match(migration, /revoke all on function public\\.activate_pro_package\\(uuid, text, text, integer, jsonb\\)\\s+from public, anon, authenticated, service_role/i);
  assert.match(migration, /revoke all on function public\\.is_pro\\(uuid\\)\\s+from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\\.is_pro\\(uuid\\) to service_role/i);
});

test("self-service Premium status and test flows remain authenticated-only", () => {
  for (const signature of ["pro_test_purchase(text)", "join_pro_waitlist()", "prime_pro_popup_status()"]) {
    assert.match(migration, new RegExp("revoke all on function public\\." + signature.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&") + "\\s+from public, anon", "i"));
    assert.match(migration, new RegExp("grant execute on function public\\." + signature.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&") + "\\s+to authenticated", "i"));
  }
  assert.match(migration, /revoke all on function public\\.notify_pro_waitlist\\(\\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\\.notify_pro_waitlist\\(\\) to service_role/i);
});
