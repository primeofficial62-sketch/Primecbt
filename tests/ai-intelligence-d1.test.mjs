import test from "node:test";
import assert from "node:assert/strict";
import { handleAIIntelligence } from "../src/handlers/ai-intelligence.mjs";

const userId = "00000000-0000-4000-8000-000000000001";
const taskId = "00000000-0000-4000-8000-000000000002";
function mockEnv(row = null) {
  const calls = [];
  return {
    calls,
    DB: { prepare(sql) { return {
      bind(...args) { return {
        async all() { calls.push({sql,args}); return {results: row ? [row] : []}; },
        async first() { calls.push({sql,args}); return row; },
        async run() { calls.push({sql,args}); return {success:true}; }
      }; }
    }; } }
  };
}
async function withAuthFetch(fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async input => {
    if (String(input).endsWith("/auth/v1/user")) return new Response(JSON.stringify({id:userId,email:"student@example.com"}),{status:200});
    throw new Error("Unexpected external request: "+String(input));
  };
  try { return await fn(); } finally { globalThis.fetch = original; }
}
test("AI Intelligence task history is read from D1 and scoped to the authenticated owner", async () => {
  const env=mockEnv();
  await withAuthFetch(async()=>{
    const response=await handleAIIntelligence(new Request("https://prime-cbt.name.ng/api/ai-intelligence",{headers:{authorization:"Bearer token"}}),env);
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{tasks:[]});
  });
  assert.match(env.calls[0].sql,/FROM ai_agent_tasks WHERE owner_id = \?/);
  assert.deepEqual(env.calls[0].args,[userId]);
});
test("AI Intelligence task detail is read from D1 and maps JSON columns to the API shape", async () => {
  const env=mockEnv({id:taskId,task_type:"academic_review",title:"Review",status:"completed",plan_json:'[{"step":1}]',result_json:'{"deliverable":"Done"}',error_message:null,created_at:"2027-01-02T00:00:00.000Z",updated_at:"2027-01-02T00:01:00.000Z",completed_at:"2027-01-02T00:01:00.000Z"});
  await withAuthFetch(async()=>{
    const response=await handleAIIntelligence(new Request("https://prime-cbt.name.ng/api/ai-intelligence",{method:"POST",headers:{authorization:"Bearer token","content-type":"application/json"},body:JSON.stringify({action:"get_task",task_id:taskId})}),env);
    assert.equal(response.status,200);
    const payload=await response.json();
    assert.equal(payload.task.id,taskId);
    assert.deepEqual(payload.task.plan,[{step:1}]);
    assert.deepEqual(payload.task.result,{deliverable:"Done"});
  });
  assert.match(env.calls[0].sql,/owner_id = \? AND id = \?/);
  assert.deepEqual(env.calls[0].args,[userId,taskId]);
});

import { readFile } from "node:fs/promises";
test("AI Intelligence semantic knowledge no longer calls Supabase REST or RPC storage", async () => {
  const source=await readFile(new URL("../src/handlers/ai-intelligence.mjs",import.meta.url),"utf8");
  assert.doesNotMatch(source,/\/rest\/v1\/ai_knowledge_chunks|match_ai_knowledge_chunks/);
  assert.match(source,/INSERT INTO ai_knowledge_chunks/);
  assert.match(source,/FROM ai_knowledge_chunks WHERE owner_id/);
  assert.doesNotMatch(source,/ibuqvaqlkpcqqreybiec|N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV/);
});
