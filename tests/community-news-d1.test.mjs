import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { saveCommunityNewsItems, startCommunityNewsSyncRun, finishCommunityNewsSyncRun } from "../src/handlers/community-news.mjs";

function makeDb(existing=[]) {
  const calls={queries:[],batches:[],runs:[]};
  const db={prepare(sql) {
    const statement={sql,values:[],bind(...values){this.values=values;return this;},
      async all(){calls.queries.push({sql,values:this.values});return {results:existing.map(source_url=>({source_url}))};},
      async run(){calls.runs.push({sql,values:this.values});return {success:true,meta:{changes:1}};}
    };return statement;
  },async batch(statements){calls.batches.push(statements);return statements.map(()=>({success:true}));}};
  return {db,calls};
}
const sample=(overrides={})=>({
  title:"FUNAAB student scholarship applications open",sourceUrl:"https://example.org/scholarship",
  description:"Applications are open for eligible students.",publishedAt:"2027-01-01T10:00:00.000Z",
  sourceName:"FUNAAB",sourceTier:"official",category:"Scholarships & Grants",
  tags:["scholarship","funding"],applicationDeadline:"2027-02-01",opportunityStatus:"open",
  imageUrl:"https://example.org/image.jpg",fullContent:"Full announcement",
  applicationSteps:["Visit portal","Submit form"],applicationUrl:"https://example.org/apply",
  ...overrides
});

test("Community news upserts source-deduplicated records into D1 without touching Supabase",async()=>{
  const {db,calls}=makeDb(["https://example.org/existing"]);
  const result=await saveCommunityNewsItems({DB:db,batch:db.batch},[
    sample(),sample({sourceUrl:"https://example.org/existing",title:"Updated announcement"})
  ]);
  assert.deepEqual(result,{inserted:1,updated:1,skipped:0});
  assert.equal(calls.batches.flat().length,2);
  const sql=calls.batches.flat()[0].sql;
  assert.match(sql,/INSERT INTO connect_campus_posts/);
  assert.match(sql,/ON CONFLICT\(source_url\) DO UPDATE/);
  assert.equal(calls.batches.flat()[0].values[9],"global");
  assert.equal(calls.batches.flat()[0].values[15],"open");
  assert.equal(calls.batches.flat()[0].values[16],1);
});

test("Community news does not publish a newly expired opportunity",async()=>{
  const {db,calls}=makeDb([]);
  const result=await saveCommunityNewsItems({DB:db,batch:db.batch},[sample({sourceUrl:"https://example.org/expired",opportunityStatus:"expired"})]);
  assert.deepEqual(result,{inserted:0,updated:0,skipped:1});
  assert.equal(calls.batches.length,0);
});

test("Community news marks existing expired opportunities but retains their published record",async()=>{
  const {db,calls}=makeDb(["https://example.org/expired"]);
  const result=await saveCommunityNewsItems({DB:db,batch:db.batch},[sample({sourceUrl:"https://example.org/expired",opportunityStatus:"expired"})]);
  assert.deepEqual(result,{inserted:0,updated:1,skipped:0});
  const statement=calls.batches[0][0];
  assert.equal(statement.values[12],1);
  assert.equal(statement.values[15],"expired");
});

test("Community news sync monitor writes run status and source errors to D1",async()=>{
  const {db,calls}=makeDb([]);
  const env={DB:db};
  const id=await startCommunityNewsSyncRun(env,"2027-01-02T10:00:00.000Z");
  assert.ok(id);
  await finishCommunityNewsSyncRun(env,id,{sources:10,registeredSources:80,collected:20,inserted:12,skipped:8,failures:[{source:"Feed",error:"timeout"}]},null);
  assert.match(calls.runs[0].sql,/INSERT INTO community_news_sync_runs/);
  assert.match(calls.runs[1].sql,/UPDATE community_news_sync_runs SET finished_at/);
  assert.equal(calls.runs[1].values[1],"partial");
  assert.match(calls.runs[1].values[7],/"timeout"/);
});

test("Community news Worker code has no Supabase database or service-role dependency",async()=>{
  const source=await readFile(new URL("../src/handlers/community-news.mjs",import.meta.url),"utf8");
  assert.doesNotMatch(source,/SUPABASE_SERVICE_ROLE_KEY|\/rest\/v1\/|prime_community_sync_upsert/);
  assert.match(source,/connect_campus_posts/);
  assert.match(source,/community_news_sync_runs/);
});
