import test from "node:test";
import assert from "node:assert/strict";
import { PrimeCBT } from "../src/durable-objects/prime-cbt.mjs";

// Small SQLite-compatible adapter for the exact SQL statements used by PrimeCBT.
// This executes the real Durable Object class logic deterministically in Node;
// production SQLite/Cloudflare runtime checks remain a separate live acceptance gate and must pass before sign-off.
class MemorySql {
  constructor(shared = { sessions: new Map() }) { this.shared = shared; }
  exec(sql, ...args) {
    const q = sql.replace(/\\s+/g, " ").trim();
    if (/^(CREATE TABLE|CREATE INDEX)/i.test(q)) return [];
    if (q === "SELECT 1 AS connection_ok") return [{ connection_ok: 1 }];
    if (q.startsWith("SELECT attempt_id FROM exam_session WHERE attempt_id=?")) {
      return this.shared.sessions.has(args[0]) ? [{ attempt_id: args[0] }] : [];
    }
    if (q.startsWith("SELECT * FROM exam_session WHERE attempt_id=? AND owner_id=?")) {
      const row = this.shared.sessions.get(args[0]);
      return row && row.owner_id === args[1] ? [{ ...row }] : [];
    }
    if (q.startsWith("INSERT INTO exam_session")) {
      const [attempt_id, owner_id, started_at, ends_at, duration_seconds, question_count, updated_at] = args;
      if (this.shared.sessions.has(attempt_id)) throw new Error("UNIQUE constraint failed");
      this.shared.sessions.set(attempt_id, {
        attempt_id, owner_id, status: "active", started_at, ends_at,
        submitted_at: null, duration_seconds, question_count, current_position: 0,
        answers_json: "{}", navigation_json: "{}", submission_key: null,
        result_persisted: 0, version: 1, updated_at
      });
      return [];
    }
    const attemptKey = q.startsWith("UPDATE exam_session SET status='submitted'") ? args[2] : args[args.length - 2];
    const row = this.shared.sessions.get(attemptKey);
    if (!row) return [];
    if (q.startsWith("UPDATE exam_session SET answers_json=")) {
      const [answers_json, updated_at, attempt_id, owner_id] = args;
      if (row.owner_id === owner_id && ["active", "submitting"].includes(row.status)) {
        Object.assign(row, { answers_json, updated_at, version: row.version + 1 });
      }
      return [];
    }
    if (q.startsWith("UPDATE exam_session SET current_position=")) {
      const [current_position, navigation_json, updated_at, attempt_id, owner_id] = args;
      if (row.owner_id === owner_id && row.status === "active") {
        Object.assign(row, { current_position, navigation_json, updated_at, version: row.version + 1 });
      }
      return [];
    }
    if (q.startsWith("UPDATE exam_session SET status='submitting'")) {
      const [submission_key, updated_at, attempt_id, owner_id] = args;
      if (row.owner_id === owner_id && row.status === "active") {
        Object.assign(row, { status: "submitting", submission_key, updated_at, version: row.version + 1 });
      }
      return [];
    }
    if (q.startsWith("UPDATE exam_session SET status='submitted'")) {
      const [submitted_at, updated_at, attempt_id, owner_id, submission_key] = args;
      if (row.owner_id === owner_id && row.status === "submitting" && row.submission_key === submission_key) {
        Object.assign(row, { status: "submitted", submitted_at, result_persisted: 1, updated_at, version: row.version + 1 });
      }
      return [];
    }
    throw new Error("Unexpected test SQL: " + q);
  }
}
function makeDO(shared) {
  const sql = new MemorySql(shared);
  const ctx = { storage: { sql: { exec: (...args) => sql.exec(...args) } }, blockConcurrencyWhile: fn => fn() };
  return new PrimeCBT(ctx, {});
}
async function call(instance, path, body, method = "POST") {
  const response = await instance.fetch(new Request("https://do.internal" + path, {
    method, headers: { "content-type": "application/json" }, body: method === "POST" ? JSON.stringify(body) : undefined
  }));
  return { status: response.status, body: await response.json() };
}
const base = (extra = {}) => ({ owner_id: "student-1", attempt_id: "attempt-1", ...extra });
const start = (extra = {}) => base({ duration_seconds: 3600, question_count: 3, ...extra });

test("live session starts with immutable timestamps and countdown deadline", async () => {
  const do1 = makeDO();
  const started = "2027-01-01T10:00:00.000Z";
  const ends = "2027-01-01T11:00:00.000Z";
  const result = await call(do1, "/session/start", start({ started_at: started, ends_at: ends }));
  assert.equal(result.status, 201);
  assert.equal(result.body.session.started_at, started);
  assert.equal(result.body.session.ends_at, ends);
  assert.equal(result.body.session.duration_seconds, 3600);
  const resumed = await call(do1, "/session/start", start());
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.resumed, true);
  assert.equal(resumed.body.session.ends_at, ends);
});

test("answers and question position survive refresh/re-instantiation and remain owner-scoped", async () => {
  const shared = { sessions: new Map() };
  const first = makeDO(shared);
  await call(first, "/session/start", start());
  assert.equal((await call(first, "/session/answer", base({ question_index: 1, answer: 2 }))).body.saved, true);
  assert.equal((await call(first, "/session/navigate", base({ current_position: 2 }))).body.current_position, 2);
  const refreshed = makeDO(shared);
  const restored = await call(refreshed, "/session/get", base());
  assert.equal(restored.body.session.answers["1"], 2);
  assert.equal(restored.body.session.current_position, 2);
  assert.equal((await call(refreshed, "/session/get", base({ owner_id: "other-student" }))).status, 404);
});

test("multiple-tab writes converge on one authoritative session snapshot", async () => {
  const shared = { sessions: new Map() };
  const tabA = makeDO(shared), tabB = makeDO(shared);
  await call(tabA, "/session/start", start());
  await call(tabA, "/session/answer", base({ question_index: 0, answer: "A" }));
  await call(tabB, "/session/answer", base({ question_index: 1, answer: "B" }));
  await call(tabA, "/session/navigate", base({ current_position: 1 }));
  const snapshot = (await call(tabB, "/session/get", base())).body.session;
  assert.deepEqual(snapshot.answers, { "0": "A", "1": "B" });
  assert.equal(snapshot.current_position, 1);
});

test("submission is idempotent, rejects competing keys, and requires D1 persistence before finalise", async () => {
  const instance = makeDO();
  await call(instance, "/session/start", start());
  await call(instance, "/session/answer", base({ question_index: 0, answer: 1 }));
  const locked = await call(instance, "/session/lock-submission", base({ submission_key: "submission-A" }));
  assert.equal(locked.status, 200);
  assert.equal(locked.body.session.status, "submitting");
  assert.equal((await call(instance, "/session/lock-submission", base({ submission_key: "submission-A" }))).body.duplicate, true);
  assert.equal((await call(instance, "/session/lock-submission", base({ submission_key: "submission-B" }))).status, 409);
  assert.equal((await call(instance, "/session/answer", base({ question_index: 1, answer: 2 }))).status, 409);
  assert.equal((await call(instance, "/session/finalise", base({ submission_key: "submission-A", result_persisted: false }))).status, 409);
  const finalised = await call(instance, "/session/finalise", base({ submission_key: "submission-A", result_persisted: true }));
  assert.equal(finalised.status, 200);
  assert.equal(finalised.body.session.status, "submitted");
  assert.equal(finalised.body.session.result_persisted, true);
  assert.equal((await call(instance, "/session/finalise", base({ submission_key: "submission-A", result_persisted: true }))).body.duplicate, true);
});

test("expired sessions reject new answers and navigation but allow final answer sync", async () => {
  const instance = makeDO();
  const started = new Date(Date.now() - 120000).toISOString();
  const ends = new Date(Date.now() - 60000).toISOString();
  await call(instance, "/session/start", start({ duration_seconds: 60, started_at: started, ends_at: ends }));
  assert.equal((await call(instance, "/session/get", base())).body.time_expired, true);
  assert.equal((await call(instance, "/session/answer", base({ question_index: 0, answer: 1 }))).status, 409);
  assert.equal((await call(instance, "/session/navigate", base({ current_position: 1 }))).status, 409);
  assert.equal((await call(instance, "/session/answer", base({ question_index: 0, answer: 1, final_submission: true }))).body.saved, true);
});

test("invalid timing and invalid question positions fail closed", async () => {
  const instance = makeDO();
  const invalid = await call(instance, "/session/start", start({ started_at: "2027-01-01T10:00:00.000Z", ends_at: "2027-01-01T10:10:00.000Z" }));
  assert.equal(invalid.status, 400);
  await call(instance, "/session/start", start());
  assert.equal((await call(instance, "/session/answer", base({ question_index: 3, answer: 0 }))).status, 400);
  assert.equal((await call(instance, "/session/navigate", base({ current_position: 3 }))).status, 400);
});
