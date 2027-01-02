import test from "node:test";
import assert from "node:assert/strict";
import { handleAIAttachments } from "../src/handlers/ai-attachments.mjs";

const USER = "11111111-1111-4111-8111-111111111111";
const CONVERSATION = "22222222-2222-4222-8222-222222222222";
const MESSAGE = "33333333-3333-4333-8333-333333333333";
const ATTACHMENT = "44444444-4444-4444-8444-444444444444";

function fixture({ conversation = { id: CONVERSATION }, message = { id: MESSAGE }, record = null } = {}) {
  const calls = [];
  const objects = new Map();
  const db = {
    prepare(sql) {
      const statement = { sql, values: [], bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ kind: "first", sql, values: this.values });
          if (sql.includes("FROM ai_conversations")) return conversation;
          if (sql.includes("FROM ai_messages")) return message;
          if (sql.includes("FROM ai_message_attachments")) return record;
          return null;
        },
        async all() { calls.push({ kind: "all", sql, values: this.values }); return { results: record ? [record] : [] }; },
        async run() { calls.push({ kind: "run", sql, values: this.values }); return { success: true }; }
      };
      return statement;
    }
  };
  const bucket = {
    async put(key, value, options) { objects.set(key, { value, options }); },
    async get(key) { const item = objects.get(key); return item ? { body: new Response(item.value).body, httpMetadata: item.options.httpMetadata } : null; },
    async delete(key) { objects.delete(key); }
  };
  const env = { DB: db, PDF_BUCKET: bucket, SUPABASE_URL: "https://auth.example.test", SUPABASE_PUBLISHABLE_KEY: "public-key" };
  return { env, calls, objects };
}
function authFetch(t) {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    if (String(url) === "https://auth.example.test/auth/v1/user") return new Response(JSON.stringify({ id: USER }), { status: 200 });
    throw new Error("Unexpected non-Auth network request: " + url);
  };
  t.after(() => { globalThis.fetch = original; });
  return requests;
}
function request(path, method = "GET", body) {
  return new Request("https://prime-cbt.name.ng" + path, {
    method, headers: { authorization: "Bearer valid-session", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
}

test("AI attachment upload verifies ownership and writes metadata to D1 while bytes remain in R2", async t => {
  const requests = authFetch(t);
  const { env, calls, objects } = fixture();
  const response = await handleAIAttachments(request("/api/ai-attachments", "POST", {
    conversation_id: CONVERSATION, message_id: MESSAGE, file_name: "notes.txt", data: "data:text/plain;base64,aGVsbG8="
  }), env);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.file_name, "notes.txt");
  assert.equal(body.size_bytes, 5);
  assert.ok(calls.some(x => x.sql.includes("INSERT INTO ai_message_attachments")));
  assert.equal(objects.size, 1);
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.endsWith("/auth/v1/user"));
});

test("AI attachment upload rejects a message not owned by the conversation before writing R2", async t => {
  authFetch(t);
  const { env, calls, objects } = fixture({ message: null });
  const response = await handleAIAttachments(request("/api/ai-attachments", "POST", {
    conversation_id: CONVERSATION, message_id: MESSAGE, file_name: "notes.txt", data: "data:text/plain;base64,aGVsbG8="
  }), env);
  assert.equal(response.status, 404);
  assert.equal(objects.size, 0);
  assert.equal(calls.some(x => x.sql.includes("INSERT INTO ai_message_attachments")), false);
});

test("AI attachment reads are owner-scoped and stream bytes from R2", async t => {
  authFetch(t);
  const record = { id: ATTACHMENT, file_name: "notes.txt", mime_type: "text/plain", size_bytes: 5, storage_path: "ai-attachments/private.txt" };
  const { env, objects } = fixture({ record });
  objects.set(record.storage_path, { value: "hello", options: { httpMetadata: { contentType: "text/plain" } } });
  const response = await handleAIAttachments(request("/api/ai-attachments/" + ATTACHMENT), env);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "hello");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("AI attachment deletion removes only the signed-in user's D1 record and R2 object", async t => {
  authFetch(t);
  const record = { id: ATTACHMENT, storage_path: "ai-attachments/private.txt" };
  const { env, calls, objects } = fixture({ record });
  objects.set(record.storage_path, { value: "hello", options: { httpMetadata: {} } });
  const response = await handleAIAttachments(request("/api/ai-attachments/" + ATTACHMENT, "DELETE"), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.ok(calls.some(x => x.sql.includes("DELETE FROM ai_message_attachments") && x.values[1] === USER));
  assert.equal(objects.size, 0);
});

test("AI attachment handler fails closed without D1 and has no PostgREST fallback", async t => {
  authFetch(t);
  const { env } = fixture();
  delete env.DB;
  const response = await handleAIAttachments(request("/api/ai-attachments/" + ATTACHMENT), env);
  assert.equal(response.status, 503);
});
