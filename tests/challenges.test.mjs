import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { handleChallenges, processEndedChallenges } from "../src/handlers/challenges.mjs";

const userId="00000000-0000-4000-8000-000000000001";
const authEnv={SUPABASE_AUTH_URL:"https://ndwoatgzmrsvedvgbrpe.supabase.co",SUPABASE_AUTH_PUBLISHABLE_KEY:"public-test-key"};
function mockDb(settings=[],challengeRows=[]){
 return {prepare(sql){
  const query={args:[],bind(...args){this.args=args;return this;},
   async all(){if(sql.includes("FROM admin_settings"))return {results:settings};if(sql.includes("FROM quiz_challenges"))return {results:challengeRows};return {results:[]};},
   async first(){return null;},
   async run(){return {success:true,meta:{changes:1}};}
  };return query;
 }};
}
async function withAuthFetch(fn,email="imodumicheal519@gmail.com"){
 const original=globalThis.fetch;
 globalThis.fetch=async input=>{
  const url=String(input);
  if(url.endsWith("/auth/v1/user"))return new Response(JSON.stringify({id:userId,email}),{status:200});
  throw new Error("Unexpected external request: "+url);
 };
 try{return await fn();}finally{globalThis.fetch=original;}
}

test("Quiz Challenges rejects unsupported methods",async()=>{
 const response=await handleChallenges(new Request("https://prime-cbt.name.ng/api/challenges",{method:"DELETE"}),{});
 assert.equal(response.status,405);
 assert.deepEqual(await response.json(),{error:"Method not allowed."});
});

test("Quiz Challenges fails closed when the D1 binding is missing",async()=>{
 const response=await handleChallenges(new Request("https://prime-cbt.name.ng/api/challenges"),authEnv);
 assert.equal(response.status,503);
 assert.deepEqual(await response.json(),{error:"Quiz Challenges are not configured yet."});
});

test("Quiz Challenges requires a student bearer token before reading D1",async()=>{
 const response=await handleChallenges(new Request("https://prime-cbt.name.ng/api/challenges"),{...authEnv,DB:mockDb()});
 assert.equal(response.status,401);
 assert.deepEqual(await response.json(),{error:"Please sign in to view Quiz Challenges."});
});

test("Quiz Challenge list uses the D1 visibility settings and returns an empty list",async()=>{
 await withAuthFetch(async()=>{
  const response=await handleChallenges(new Request("https://prime-cbt.name.ng/api/challenges",{headers:{authorization:"Bearer valid-test-token"}}),{
   ...authEnv,DB:mockDb([{key:"quiz_challenge_visibility_mode",value:'"test"'},{key:"quiz_challenge_test_emails",value:'["imodumicheal519@gmail.com"]'}])
  });
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{challenges:[]});
 });
});

test("Quiz Challenge test mode accepts an email from the D1 tester allowlist",async()=>{
 await withAuthFetch(async()=>{
  const response=await handleChallenges(new Request("https://prime-cbt.name.ng/api/challenges",{headers:{authorization:"Bearer valid-test-token"}}),{
   ...authEnv,DB:mockDb([{key:"quiz_challenge_visibility_mode",value:'"test"'},{key:"quiz_challenge_test_emails",value:'["newtester@example.com"]'}])
  });
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{challenges:[]});
 },"newtester@example.com");
});

test("Quiz Challenge actions require a challenge id",async()=>{
 await withAuthFetch(async()=>{
  const response=await handleChallenges(new Request("https://prime-cbt.name.ng/api/challenges",{method:"POST",headers:{authorization:"Bearer valid-test-token","content-type":"application/json"},body:JSON.stringify({action:"heartbeat"})}),{...authEnv,DB:mockDb()});
  assert.equal(response.status,400);assert.deepEqual(await response.json(),{error:"Choose a challenge."});
 });
});

test("ended Quiz Challenges are discovered and processed from D1",async()=>{
 const result=await processEndedChallenges({DB:mockDb()});
 assert.deepEqual(result,{completed:0,notifications:0});
});

test("Quiz Challenge state stays in D1 while question content and answer keys come from Turso",async()=>{
 const handler=await readFile(new URL("../src/handlers/challenges.mjs",import.meta.url),"utf8");
 const migration=await readFile(new URL("../migrations/0032_operational_cutover_tables.sql",import.meta.url),"utf8");
 const coreMigration=await readFile(new URL("../migrations/0001_prime_cbt_application_core.sql",import.meta.url),"utf8");
 assert.match(handler,/quiz_challenges/);assert.match(handler,/quiz_challenge_attempts/);
 assert.match(handler,/quiz_challenge_participants/);assert.match(handler,/quiz_challenge_notification_deliveries/);
 assert.match(handler,/@libsql\/client\/web/);assert.match(handler,/FROM questions/);assert.match(handler,/FROM question_options/);
 assert.match(handler,/FROM admin_settings/);assert.match(handler,/INSERT OR IGNORE INTO notifications/);
 assert.doesNotMatch(handler,/ibuqvaqlkpcqqreybiec|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_URL|\/rest\/v1\//);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS quiz_challenges/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS quiz_challenge_attempts/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS quiz_challenge_questions/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS quiz_challenge_participants/);
 assert.match(coreMigration,/CREATE TABLE IF NOT EXISTS notifications/);
 assert.match(handler,/if\(includeAnswers\)/);
 assert.match(handler,/loadAttemptQuestions\(env,currentAttempt,false\)/);
 assert.match(handler,/loadAttemptQuestions\(env,currentAttempt,true\)/);
});

test("Quiz Challenges browser widget reuses the shared active Supabase Auth client",async()=>{
 const widget=await readFile(new URL("../challenges-widget.js",import.meta.url),"utf8");
 assert.match(widget,/window\.PrimeAuth\?\.client/);
 assert.doesNotMatch(widget,/ibuqvaqlkpcqqreybiec|sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV|createClient\(SUPABASE_URL/);
});
