import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCourseKnowledge, handleAIIntelligence } from "../src/handlers/ai-intelligence.mjs";

const USER="11111111-1111-4111-8111-111111111111";
const vector=(index)=>Array.from({length:768},(_,i)=>i===index?1:0);

function makeDb(rows=[]){
  const calls=[];
  return {calls,db:{prepare(sql){
    const statement={sql,values:[],bind(...values){this.values=values;return this;},
      async all(){calls.push({sql,values:this.values});if(sql.includes("ai_knowledge_chunks"))return {results:rows};return {results:[]};},
      async first(){calls.push({sql,values:this.values});return null;},
      async run(){calls.push({sql,values:this.values});return {success:true,meta:{changes:1}};}
    };return statement;
  }}};
}
function mockAuth(t){
  const original=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async(url,init)=>{
    calls.push({url:String(url),init});
    if(String(url)==="https://auth.example.test/auth/v1/user")return new Response(JSON.stringify({id:USER}),{status:200});
    if(String(url).includes("generativelanguage.googleapis.com"))return new Response(JSON.stringify({embedding:{values:vector(0)}}),{status:200});
    throw new Error("Unexpected external request "+url);
  };
  t.after(()=>{globalThis.fetch=original;});
  return calls;
}

test("AI semantic retrieval ranks D1 chunks by cosine similarity and filters by course",async t=>{
  mockAuth(t);
  const {db,calls}=makeDb([
    {source_id:"mat-1",content:"Strong source evidence",embedding_json:JSON.stringify(vector(0)),metadata_json:JSON.stringify({source_title:"AGR notes",course_code:"AGR 101",topic:"Soils",page_number:2})},
    {source_id:"mat-2",content:"Other course evidence",embedding_json:JSON.stringify(vector(1)),metadata_json:JSON.stringify({source_title:"BIO notes",course_code:"BIO 101",topic:"Cells"})}
  ]);
  const env={DB:db,GEMINI_API_KEY:"test-embedding-key"};
  const result=await retrieveCourseKnowledge(env,USER,"soil fertility",{kind:"course_material",course_code:"AGR 101",limit:5});
  assert.equal(result.length,1);
  assert.equal(result[0].source_title,"AGR notes");
  assert.equal(result[0].page_number,2);
  assert.ok(result[0].similarity>0.99);
  assert.ok(calls.some(x=>x.sql.includes("WHERE owner_id=? AND kind=?")));
});

test("AI Intelligence task history validates Auth and reads owner-scoped tasks from D1",async t=>{
  const original=globalThis.fetch;
  let authCalls=0;
  globalThis.fetch=async url=>{
    authCalls++;
    assert.equal(String(url),"https://auth.example.test/auth/v1/user");
    return new Response(JSON.stringify({id:USER}),{status:200});
  };
  t.after(()=>{globalThis.fetch=original;});
  const tasks=[{id:"task-1",task_type:"academic_review",title:"Review",status:"completed"}];
  const {db,calls}=makeDb();
  db.prepare=(sql)=>{
    const statement={sql,values:[],bind(...values){this.values=values;return this;},
      async all(){calls.push({sql,values:this.values});return {results:tasks};}};
    return statement;
  };
  const response=await handleAIIntelligence(new Request("https://prime-cbt.name.ng/api/ai-intelligence",{method:"GET",headers:{authorization:"Bearer valid-session"}}),{
    DB:db,SUPABASE_AUTH_URL:"https://auth.example.test",SUPABASE_AUTH_PUBLISHABLE_KEY:"public-key"
  });
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).tasks,tasks);
  assert.equal(authCalls,1);
  assert.ok(calls[0].sql.includes("FROM ai_agent_tasks WHERE owner_id=?"));
  assert.equal(calls[0].values[0],USER);
});

test("AI Intelligence contains no Supabase PostgREST or retired-project database dependency",async()=>{
  const {readFile}=await import("node:fs/promises");
  const source=await readFile(new URL("../src/handlers/ai-intelligence.mjs",import.meta.url),"utf8");
  assert.doesNotMatch(source,/\/rest\/v1\/|match_ai_knowledge_chunks|SUPABASE_SERVICE_ROLE_KEY|ibuqvaqlkpcqqreybiec/);
});
