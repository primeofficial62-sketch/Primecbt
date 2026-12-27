import test from "node:test";
import assert from "node:assert/strict";
import { learningText } from "../src/handlers/learning-intelligence.mjs";

test("Learning Intelligence falls back from unavailable Groq to OpenAI", async () => {
  const original = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url, options = {}) => {
      calls.push(String(url));
      if (String(url).includes("api.openai.com/v1/chat/completions")) {
        return new Response(JSON.stringify({ choices: [{ message: { content: '{"days":[{"day":1}]}' } }] }), { status: 200 });
      }
      throw new Error("Unexpected request: " + url);
    };
    const result = await learningText({ OPENAI_API_KEY: "test-openai-key" }, "https://fallback-openai.example.supabase.co", "Return JSON.", "Create a plan.", { responseFormat: { type: "json_object" } });
    assert.equal(result, '{"days":[{"day":1}]}');
    assert.ok(calls.some(url => url.includes("api.openai.com")));
  } finally {
    globalThis.fetch = original;
  }
});

test("Learning Intelligence falls back to Cloudflare Workers AI when hosted keys are unavailable", async () => {
  const original = globalThis.fetch;
  let workerAiCalls = 0;
  try {
    globalThis.fetch = async () => { throw new Error("No hosted provider configured"); };
    const result = await learningText({ AI: { run: async (model, input) => {
      workerAiCalls++;
      assert.equal(model, "@cf/meta/llama-3.3-70b-instruct");
      assert.ok(input.messages.length >= 2);
      return { response: '{"synthesis":"Reviewed."}' };
    } } }, "https://fallback-workers-ai.example.supabase.co", "Return JSON.", "Review this.", {});
    assert.equal(result, '{"synthesis":"Reviewed."}');
    assert.equal(workerAiCalls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
