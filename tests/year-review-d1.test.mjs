import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleYearReview } from "../src/handlers/year-review.mjs";

const userId = "00000000-0000-4000-8000-000000000001";
function envMock() {
  const queries = [];
  const DB = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              queries.push({ sql, args });
              if (sql.includes("FROM prime_year_review_editions")) {
                return { review_year: 2026, status: "published", admin_message: "A year of progress", published_at: "2027-01-01T00:00:00Z" };
              }
              if (sql.includes("FROM prime_year_review_snapshots")) {
                return { payload_json: JSON.stringify({ year: 2026, name: "Student", tests_completed: 4 }), viewed_at: null, dismissed_at: null };
              }
              if (sql.includes("FROM prime_student_award_visibility")) return { allow_public_recognition: 0 };
              return null;
            },
            async run() {
              queries.push({ sql, args });
              return { success: true };
            }
          };
        }
      };
    }
  };
  return { queries, SUPABASE_AUTH_PUBLISHABLE_KEY: "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y", DB };
}
async function withAuth(fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    assert.equal(String(url), "https://ndwoatgzmrsvedvgbrpe.supabase.co/auth/v1/user");
    return new Response(JSON.stringify({ id: userId, email: "student@example.com", user_metadata: { name: "Student" } }), { status: 200 });
  };
  try { return await fn(); } finally { globalThis.fetch = original; }
}
test("student Year Review reads published snapshots and preferences from D1", async () => {
  const env = envMock();
  await withAuth(async () => {
    const response = await handleYearReview(new Request("https://prime-cbt.name.ng/api/year-in-review?year=2026", { headers: { authorization: "Bearer session" } }), env);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.published, true);
    assert.equal(data.payload.tests_completed, 4);
    assert.equal(data.edition.message, "A year of progress");
  });
  assert.equal(env.queries.length, 3);
  assert.ok(env.queries.every(query => query.sql.includes("prime_")));
});
test("student Year Review visibility changes are written to D1", async () => {
  const env = envMock();
  await withAuth(async () => {
    const response = await handleYearReview(new Request("https://prime-cbt.name.ng/api/year-in-review?year=2026", {
      method: "POST",
      headers: { authorization: "Bearer session", "content-type": "application/json" },
      body: JSON.stringify({ action: "visibility_set", allow: true })
    }), env);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, allow_public_recognition: true });
  });
  assert.match(env.queries[0].sql, /INSERT INTO prime_student_award_visibility/);
});
test("Year Review handlers contain no retired Supabase data calls", async () => {
  const student = await readFile(new URL("../src/handlers/year-review.mjs", import.meta.url), "utf8");
  const admin = await readFile(new URL("../src/handlers/year-review-admin.mjs", import.meta.url), "utf8");
  for (const source of [student, admin]) {
    assert.doesNotMatch(source, /ibuqvaqlkpcqqreybiec|N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV/);
    assert.doesNotMatch(source, /\/rest\/v1\/rpc\//);
  }
  assert.match(admin, /INSERT INTO prime_year_review_snapshots/);
  assert.match(admin, /FROM permanent_exam_attempts/);
  assert.match(admin, /FROM material_reading_progress/);
  assert.match(admin, /pdfs_opened:openedPdfs\\.size/);
  assert.match(admin, /pdfs_completed:completedPdfs\\.size/);
  // D1 currently stores aggregate reader progress, not historical page events.
  assert.match(admin, /pdf_pages_read:0/);
});
