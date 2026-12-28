import test from "node:test";
import assert from "node:assert/strict";
import { handleDailyNudge } from "../src/handlers/daily-nudge.mjs";

test("daily nudge rejects requests without the cron bearer secret", async () => {
  const response = await handleDailyNudge(new Request("https://prime-cbt.name.ng/api/daily-nudge"), {
    CRON_SECRET: "configured-secret",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-key"
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Not allowed." });
});

test("daily nudge fails closed when Supabase bindings are missing", async () => {
  const response = await handleDailyNudge(new Request("https://prime-cbt.name.ng/api/daily-nudge", {
    headers: { authorization: "Bearer configured-secret" }
  }), { CRON_SECRET: "configured-secret" });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Supabase is not set up on the server." });
});
