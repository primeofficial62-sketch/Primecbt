import test from "node:test";
import assert from "node:assert/strict";
import { handleStudyTools, readMaterialBytes } from "../src/handlers/study-tools.mjs";

const AUTH_URL="https://ndwoatgzmrsvedvgbrpe.supabase.co";
const authEnv={SUPABASE_AUTH_URL:AUTH_URL,SUPABASE_AUTH_PUBLISHABLE_KEY:"sb_publishable_test_key"};

test("study tools rejects non-POST requests",async()=>{
 const response=await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools"),authEnv);
 assert.equal(response.status,405);assert.deepEqual(await response.json(),{error:"Method not allowed."});
});

test("study tools rejects unauthenticated requests without touching application data",async()=>{
 const response=await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"summary"})}),authEnv);
 assert.equal(response.status,401);assert.deepEqual(await response.json(),{error:"Please sign in to use study tools."});
});

test("study tools refuses any Auth URL other than the current Supabase project",async()=>{
 const response=await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer test-token"},body:JSON.stringify({action:"summary"})}),{...authEnv,SUPABASE_AUTH_URL:"https://ibuqvaqlkpcqqreybiec.supabase.co"});
 assert.equal(response.status,503);assert.match((await response.json()).error,/current PRIME CBT Auth service/);
});

test("study tools requires the D1 AI usage gate after authenticating",async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async url=>String(url).endsWith("/auth/v1/user")?new Response(JSON.stringify({id:"student-basic"}),{status:200}):(()=>{throw new Error("Unexpected request: "+url)})();
  const response=await handleStudyTools(new Request("https://prime-cbt.name.ng/api/study-tools",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer test-token"},body:JSON.stringify({action:"summary"})}),authEnv);
  assert.equal(response.status,503);assert.match((await response.json()).error,/AI usage service is temporarily unavailable/);
 }finally{globalThis.fetch=original;}
});

test("study tools reads mapped course materials from Turso and progress from D1",async()=>{
 const {readFile}=await import("node:fs/promises");
 const handler=await readFile(new URL("../src/handlers/study-tools.mjs",import.meta.url),"utf8");
 assert.match(handler,/@libsql\/client\/web/);assert.match(handler,/FROM course_materials/);
 assert.match(handler,/status!==\"mapped\"/);assert.match(handler,/env\.PDF_BUCKET\.get\(storageKey\)/);
 assert.match(handler,/FROM lesson_reading_progress/);assert.match(handler,/FROM material_reading_progress/);
 assert.match(handler,/reserveAiUsage/);assert.match(handler,/settleAiUsageResponse/);
 assert.doesNotMatch(handler,/SUPABASE_URL|NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|prime_premium_feature_allowed|\/rest\/v1\//);
});

test("R2 material reader loads the exact stored object without an external file URL",async()=>{
 const bytes=new Uint8Array([0x25,0x50,0x44,0x46,0x2d]);
 let requestedKey="";
 const result=await readMaterialBytes({id:"material-1",storage_key:"course-materials/BIO101_notes.pdf"},{PDF_BUCKET:{async get(key){requestedKey=key;return {httpMetadata:{contentType:"application/pdf"},async arrayBuffer(){return bytes.buffer;}};}}});
 assert.equal(requestedKey,"course-materials/BIO101_notes.pdf");
 assert.equal(result.contentType,"application/pdf");
 assert.deepEqual([...result.bytes],[0x25,0x50,0x44,0x46,0x2d]);
});
