import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const init = readFileSync(new URL("../supabase/functions/paystack-init/index.ts", import.meta.url), "utf8");

test("Basic accounts can initialize either Pro or Elite checkout", () => {
  assert.match(init, /currentCode === "premium_3m" \? \["pro_1m"\]/);
  assert.match(init, /currentCode === "unlimited" \? \[\] : \["pro_1m", "premium_3m"\]/);
  assert.match(init, /if \(!allowedNextCodes\.includes\(code\)\)/);
});

test("Paid subscribers can switch between Pro and Elite without repurchasing their current plan", () => {
  assert.match(init, /currentCode === "pro_1m" \? \["premium_3m"\]/);
  assert.match(init, /currentCode === "premium_3m" \? \["pro_1m"\]/);
  assert.match(init, /currentCode === "unlimited" \? \[\]/);
});

test("Paystack key selection remains bound to the server-side TEST or LIVE mode", () => {
  assert.match(init, /paymentMode === "test" \? Deno\.env\.get\("PAYSTACK_TEST_SECRET_KEY"\)/);
  assert.match(init, /gateway_environment: paymentMode/);
});
