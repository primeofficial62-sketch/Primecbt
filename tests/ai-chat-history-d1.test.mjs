import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleAIChatHistory } from "../src/handlers/ai-chat-history.mjs";

const USER = "11111111-1111-4111-8111-111111111111";
const CONVERSATION = "22222222-2222-4222-8222-222222222222";
const MESSAGE = "33333333-3333-4333-8333-333333333333";
const ATTACHMENT = "44444444-4444-4444-8444-444444444444";

function fixture({ conversation = { id: CONVERSATION, title: "Saved chat", is_archived: 0, metadata_json: '{"pinned":true}', created_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:00Z", last_message_at: "2027-01-01T00:00:00Z" }, messages = [{ id: MESSAGE, role: "user", content: "hello", created_at: "2027-01-01T00:00:00Z" }], attachments = [{ id: ATTACHMENT, message_id: MESSAGE, file_name: "notes.pdf", mime_type: "application/pdf", size_bytes: 10 }] } = {}) {
  const calls = [];
  const db = { prepare(sql) {
    const statement = { sql, values: [], bind(...values) { this.values = values; return this; },
      async first() {
        calls.push({ kind: "first", sql, values: this.values });
        if (sql.includes("FROM ai_conversations")) return conversation;
        return null;
      },
      async all() {
        calls.push({ kind: "all", sql, values: this.values });
        if (sql.includes("FROM ai_messages")) return { results: messages };
        if (sql.includes("FROM ai_message_attachments")) return { results: attachments };
        if (sql.includes("FROM ai_conversations")) return { results: conversation ? [conversation] : [] };
        return { results: [] };
      },
      async run() { calls.push({ kind: "run", sql, values: this.values }); return { success: true, meta: { changes: 1 } }; }
    };
    return statement;
  }};
  return { env: { DB: db, SUPABASE_URL: "https://auth.example.test", SUPABASE_PUBLISHABLE_KEY: "public-key" }, calls };
}
function withAuth(t) {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    if (String(url) === "https://auth.example.test/auth/v1/user") return new Response(JSON.stringify({ id: USER }), { status: 200 });
    throw new Error("Unexpected request: " + url);
  };
  t.after(() => { globalThis.fetch = original; });
  return requests;
}
async function call(env, action, payload = {}) {
  return handleAIChatHistory(new Request("https://prime-cbt.name.ng/api/ai-chat-history", {
    method: "POST", headers: { authorization: "Bearer valid-session", "content-type": "application/json" },
    body: JSON.stringify({ action, ...payload })
  }), env);
}

test("AI Tutor history create and save_message write owner-scoped D1 rows", async t => {
  withAuth(t);
  const { env, calls } = fixture();
  const created = await call(env, "create", { title: "New chat", metadata: { course_context: { course_code: "AGR 101" } } });
  assert.equal(created.status, 200);
  const createdBody = await created.json();
  assert.ok(createdBody.id);
  assert.ok(calls.some(x => x.sql.includes("INSERT INTO ai_conversations") && x.values[1] === USER));
  const saved = await call(env, "save_message", { conversation_id: CONVERSATION, role: "user", content: "hello" });
  assert.equal(saved.status, 200);
  assert.ok(calls.some(x => x.sql.includes("INSERT INTO ai_messages") && x.values[1] === USER));
  assert.ok(calls.some(x => x.sql.includes("UPDATE ai_conversations SET updated_at")));
});

test("AI Tutor history list parses metadata and archived state from D1", async t => {
  withAuth(t);
  const { env } = fixture();
  const response = await call(env, "list", { archived: false });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.conversations[0].metadata.pinned, true);
  assert.equal(body.conversations[0].is_archived, false);
});

test("AI Tutor history load returns only owner-scoped messages and attachment metadata", async t => {
  withAuth(t);
  const { env, calls } = fixture();
  const response = await call(env, "load", { id: CONVERSATION });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.conversation.id, CONVERSATION);
  assert.equal(body.messages[0].id, MESSAGE);
  assert.equal(body.attachments[0].id, ATTACHMENT);
  assert.ok(calls.some(x => x.sql.includes("WHERE id=? AND user_id=?")));
});

test("AI Tutor history denies access to a conversation not owned by the signed-in user", async t => {
  withAuth(t);
  const { env } = fixture({ conversation: null });
  const response = await call(env, "load", { id: CONVERSATION });
  assert.equal(response.status, 404);
});

test("AI Tutor history supports pin, rename, archive, restore, message edit and deletion in D1", async t => {
  withAuth(t);
  const { env, calls } = fixture();
  for (const [action, payload] of [
    ["pin", { id: CONVERSATION, pinned: true }],
    ["rename", { id: CONVERSATION, title: "Updated title" }],
    ["archive", { id: CONVERSATION }],
    ["restore", { id: CONVERSATION }],
    ["edit_message", { id: MESSAGE, content: "edited" }],
    ["delete_message", { id: MESSAGE }],
    ["delete", { id: CONVERSATION }]
  ]) assert.equal((await call(env, action, payload)).status, 200, action);
  assert.ok(calls.some(x => x.sql.includes("UPDATE ai_conversations SET metadata_json")));
  assert.ok(calls.some(x => x.sql.includes("UPDATE ai_messages SET content")));
  assert.ok(calls.some(x => x.sql.includes("DELETE FROM ai_messages")));
  assert.ok(calls.some(x => x.sql.includes("DELETE FROM ai_conversations")));
});

test("AI Tutor frontend uses the D1 history API rather than Supabase database tables", async () => {
  const source = await readFile(new URL("../ai-assistant-chat.js", import.meta.url), "utf8");
  assert.match(source, /fetch\('\/api\/ai-chat-history'/);
  assert.doesNotMatch(source, /\.from\(['"]ai_(?:messages|conversations|message_attachments)['"]\)/);
});
