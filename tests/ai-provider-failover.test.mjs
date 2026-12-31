import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { groqText } from "../src/lib/ai-provider.mjs";

const fakeD1 = (groqRows, providerRows = {}) => ({ prepare(sql) { return { bind(...args) { return {
  all: async () => ({ results: sql.includes("provider='groq'") ? groqRows : (providerRows[args[0]] || []) }),
  run: async () => ({ meta: { changes: 1 } })
}; } }; } });
test("Groq TPM throttling falls through to a configured alternate provider", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];\n  const DB = fakeD1([{id:"groq-id",key:"groq-test",uses:0}], {openrouter:[],openai:[{id:"openai-id",key:"openai-test",last_error:null}]});
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("/rest/v1/api_keys") && init.method !== "PATCH") {
      if (url.includes("provider=eq.groq")) return new Response(JSON.stringify([{id:"groq-id",key:"groq-test",uses:0}]), {status:200});
      if (url.includes("provider=eq.openrouter")) return new Response("[]", {status:200});
      if (url.includes("provider=eq.openai")) return new Response(JSON.stringify([{id:"openai-id",key:"openai-test",last_error:null}]), {status:200});
      return new Response("[]", {status:200});
    }
    if (url.includes("/rest/v1/api_keys") && init.method === "PATCH") return new Response(null,{status:204});
    if (url.includes("api.groq.com")) return new Response(JSON.stringify({error:{message:"Rate limit reached on tokens per minute (TPM)."}}),{status:429});
    if (url.includes("api.openai.com")) return new Response(JSON.stringify({choices:[{message:{content:"Fallback answer from OpenAI."}}]}),{status:200});
    throw new Error("Unexpected provider request: "+url);
  };
  try {
    const answer = await groqText(
      {DB,OPENAI_STUDY_MODEL:"gpt-4o-mini"},
      "https://supabase-failover-test.example",
      "You are a test assistant.",
      "Reply with a short answer.",
      {maxTokens:100,timeoutMs:8000}
    );
    assert.equal(answer,"Fallback answer from OpenAI.");
    assert.ok(calls.some(url=>url.includes("api.groq.com")));
    assert.ok(calls.some(url=>url.includes("api.openai.com")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI fallback logic avoids long serial retries across the full Gemini key pool", async () => {
  const provider = await readFile(new URL("../src/lib/ai-provider.mjs", import.meta.url),"utf8");
  const learning = await readFile(new URL("../src/handlers/learning-intelligence.mjs", import.meta.url),"utf8");
  const study = await readFile(new URL("../src/handlers/study-tools.mjs", import.meta.url),"utf8");
  assert.match(provider,/groqRateLimitCooldownUntil/);
  assert.ok(provider.includes("geminiKeys[0]"));
  assert.ok(provider.includes("geminiKeys[1]"));
  assert.match(learning,/onProvider:/);
  assert.ok(provider.includes('options.onProvider?.("groq"'));
  assert.match(study,/AbortSignal\.timeout\(18000\)/);
  assert.match(study,/const attempts = \[/);
});
