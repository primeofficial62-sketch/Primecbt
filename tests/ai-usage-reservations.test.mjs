import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { groqChatDetailed } from "../src/lib/ai-provider.mjs";
const read=path=>readFile(new URL(path,import.meta.url),"utf8");
test("AI reservations share one Lagos-day counter and failed generations are refunded",async()=>{
 const migration=await read("../supabase/migrations/20261227155031_gpa_cgpa_cloud_sync_and_ai_usage_reservations.sql"),worker=await read("../src/index.mjs"),usage=await read("../src/handlers/ai-usage.mjs");
 assert.match(migration,/create table if not exists public\.ai_tool_usage_reservations/);assert.match(migration,/enable row level security/);
 assert.match(migration,/pg_advisory_xact_lock/);assert.match(migration,/public\.premium_usage_events/);assert.match(migration,/public\.ai_quota_ledger/);
 assert.match(migration,/status='reserved'/);assert.match(migration,/status='failed'/);assert.match(migration,/status='success'/);
 assert.match(worker,/reserveAiUsage/);assert.match(worker,/finishAiUsageReservationD1/);assert.match(worker,/settleAiUsageResponse/);assert.match(usage,/ai_usage_reservations/);assert.match(usage,/ai_usage_events/);assert.match(usage,/Africa\/Lagos/);assert.doesNotMatch(usage,/ibuqvaqlkpcqqreybiec|prime_reserve_ai_usage|prime_finish_ai_usage/);
});
test("Groq provider rotation retries another key after an invalid first key",async()=>{
 const original=globalThis.fetch,calls=[],base="https://rotation-"+Date.now()+".supabase.co";
 try{
  globalThis.fetch=async(url,options={})=>{const target=String(url);if(target.includes("/rest/v1/api_keys?"))return new Response(JSON.stringify([{id:"key-one",key:"invalid-key",uses:0},{id:"key-two",key:"working-key",uses:0}]),{status:200});
   if(target.includes("/rest/v1/api_keys?id=eq."))return new Response(null,{status:204});
   if(target.includes("api.groq.com/openai/v1/chat/completions")){calls.push(options.headers.Authorization);if(options.headers.Authorization==="Bearer invalid-key")return new Response(JSON.stringify({error:{message:"Invalid API key"}}),{status:401});return new Response(JSON.stringify({choices:[{message:{content:"working response"}}]}),{status:200})}
   throw new Error("Unexpected provider request: "+target)};
  const result=await groqChatDetailed({SUPABASE_SERVICE_ROLE_KEY:"service-key"},base,[{role:"user",content:"Test"}],{maxTokens:20,timeoutMs:1000});
  assert.equal(result.error,null);assert.equal(result.response.status,200);assert.deepEqual(calls,["Bearer invalid-key","Bearer working-key"]);
 }finally{globalThis.fetch=original}
});
test("Groq reports a failed generation when every enabled key fails",async()=>{
 const original=globalThis.fetch,base="https://all-fail-"+Date.now()+".supabase.co";
 try{
  globalThis.fetch=async url=>{const target=String(url);if(target.includes("/rest/v1/api_keys?"))return new Response(JSON.stringify([{id:"key-one",key:"bad-key",uses:0}]),{status:200});if(target.includes("/rest/v1/api_keys?id=eq."))return new Response(null,{status:204});if(target.includes("api.groq.com/openai/v1/chat/completions"))return new Response(JSON.stringify({error:{message:"Invalid API key"}}),{status:401});throw new Error("Unexpected provider request: "+target)};
  const result=await groqChatDetailed({SUPABASE_SERVICE_ROLE_KEY:"service-key"},base,[{role:"user",content:"Test"}],{maxTokens:20,timeoutMs:1000});
  assert.equal(result.response,null);assert.equal(result.error.code,"invalid_groq_api_key");
 }finally{globalThis.fetch=original}
});

test("PDF AI reservations count outstanding reservations from every other AI tool", async () => {
 const migration=await read("../supabase/migrations/20261228144000_prime_phase2_unified_pdf_ai_reservations.sql");
 assert.match(migration,/pg_advisory_xact_lock\(hashtextextended\(uid::text \|\| ':ai_daily',0\)\)/);
 assert.match(migration,/from public\.ai_tool_usage_reservations[\s\S]*?status='reserved'/);
 assert.match(migration,/used := v_event_used \+ v_pdf_used \+ v_tool_reserved/);
 assert.ok(migration.includes("created_at < now() - interval '10 minutes'"));
 assert.doesNotMatch(migration,/usage_date = \(now\(\) at time zone 'Africa\/Lagos'\)::date;\s*\$function\$/);
 assert.match(migration,/and explanation_key=p_key[\s\S]*?and status = 'reserved'/);
});

test("course explanation sections reuse one owner-scoped reservation until explicit finalisation", async () => {
 const migration=await read("../supabase/migrations/20261228150017_prime_phase4_course_explainer_usage_reservation.sql");
 assert.ok(migration.includes("last_activity_at"));
 assert.ok(migration.includes("select * into existing"));
 assert.ok(migration.includes("existing.user_id <> uid or existing.feature_key <> p_feature_key"));
 assert.ok(migration.includes("set last_activity_at=now()"));
 assert.ok(migration.includes("RESERVATION_ALREADY_FINISHED"));
 assert.ok(migration.includes("last_activity_at < now() - interval '10 minutes'"));
});

test("PDF reader cleanup respects active course-explainer usage leases", async () => {
 const migration=await read("../supabase/migrations/20261228150347_prime_phase4_pdf_usage_reservation_lease.sql");
 assert.ok(migration.includes("last_activity_at<now()-interval '10 minutes'"));
 assert.ok(migration.includes("public.ai_tool_usage_reservations"));
 assert.ok(migration.includes("set search_path = ''"));
});
