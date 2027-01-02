import test from "node:test";
import assert from "node:assert/strict";
import { handleDailyNudge } from "../src/handlers/daily-nudge.mjs";
function makeDb({ existing = null, recipients = [] } = {}) {
  const calls = { batches: [], queries: [] };
  const db = {
    prepare(sql) {
      const statement = { sql, values: [], bind(...values) { this.values = values; return this; },
        async first() { calls.queries.push({ sql, values: this.values }); return existing; },
        async all() { calls.queries.push({ sql, values: this.values }); return { results: recipients }; } };
      return statement;
    },
    async batch(statements) { calls.batches.push(statements); return statements.map(() => ({ success: true })); }
  };
  return { db, calls };
}
test("daily nudge rejects requests without the cron bearer secret", async () => {
  const { db } = makeDb();
  const response = await handleDailyNudge(new Request("https://prime-cbt.name.ng/api/daily-nudge"), { CRON_SECRET: "configured-secret", DB: db });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Not allowed." });
});
test("daily nudge fails closed when D1 bindings are missing", async () => {
  const response = await handleDailyNudge(new Request("https://prime-cbt.name.ng/api/daily-nudge", { headers: { authorization: "Bearer configured-secret" } }), { CRON_SECRET: "configured-secret" });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "D1 notification storage is not configured." });
});
test("daily nudge writes notifications to D1 and uses the Lagos calendar day", async () => {
  const { db, calls } = makeDb({ recipients: [{ auth_user_id: "student-1" }, { auth_user_id: "student-2" }] });
  const response = await handleDailyNudge(new Request("https://prime-cbt.name.ng/api/daily-nudge", { headers: { authorization: "Bearer configured-secret" } }), { CRON_SECRET: "configured-secret", DB: db });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.sent, 2);
  assert.match(body.local_date, /^20\\d\\d-\\d\\d-\\d\\d$/);
  assert.equal(calls.batches.flat().length, 2);
  assert.match(calls.queries[0].sql, /json_extract\\(metadata_json,'\\$\\.source'\\)='daily_nudge'/);
  assert.match(calls.queries[1].sql, /FROM student_profiles/);
  assert.match(calls.batches[0][0].sql, /INSERT INTO notifications/);
  assert.equal(calls.batches[0][0].values[1], "student-1");
});
test("daily nudge is idempotent within the Lagos day", async () => {
  const { db, calls } = makeDb({ existing: { id: "already-sent" }, recipients: [{ auth_user_id: "student-1" }] });
  const response = await handleDailyNudge(new Request("https://prime-cbt.name.ng/api/daily-nudge", { headers: { authorization: "Bearer configured-secret" } }), { CRON_SECRET: "configured-secret", DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).skipped, true);
  assert.equal(calls.queries.length, 1);
  assert.equal(calls.batches.length, 0);
});
