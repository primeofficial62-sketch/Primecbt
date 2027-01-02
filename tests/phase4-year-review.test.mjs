import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { handleYearReview } from "../src/handlers/year-review.mjs";
import { handleYearReviewAdmin } from "../src/handlers/year-review-admin.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("Year in Review authenticates the student and reads only that student's D1 snapshot", async () => {
 const original=globalThis.fetch;const calls=[];const queries=[];
 const DB={prepare(sql){return {bind(...args){this.args=args;return this;},async first(){queries.push({sql,args:this.args});if(sql.includes("FROM prime_year_review_editions"))return {review_year:2026,status:"published",admin_message:"Keep learning",published_at:"2026-12-31T23:00:00.000Z"};if(sql.includes("FROM prime_year_review_snapshots"))return {payload_json:JSON.stringify({year:2026,tests_completed:4}),viewed_at:null,dismissed_at:null};if(sql.includes("FROM prime_student_award_visibility"))return {allow_public_recognition:0};return null;}};}};
 try{
  globalThis.fetch=async(url)=>{calls.push(String(url));return new Response(JSON.stringify({id:"11111111-1111-4111-8111-111111111111"}),{status:200});};
  const response=await handleYearReview(new Request("https://prime-cbt.name.ng/api/year-in-review?year=2026",{headers:{authorization:"Bearer student-token"}}),{SUPABASE_AUTH_URL:"https://ndwoatgzmrsvedvgbrpe.supabase.co",SUPABASE_AUTH_PUBLISHABLE_KEY:"public-key",DB});
  const data=await response.json();
  assert.equal(response.status,200);assert.equal(data.published,true);assert.equal(data.payload.tests_completed,4);assert.equal(calls.length,1);
  assert.ok(queries.some(q=>q.sql.includes("prime_year_review_snapshots")&&q.args.includes("11111111-1111-4111-8111-111111111111")));
  assert.ok(queries.every(q=>!q.sql.includes("SUPABASE")&&!q.sql.includes("rest/v1")));
 }finally{globalThis.fetch=original;}
});

test("Year in Review rejects missing or invalid student sessions before querying D1 snapshots", async () => {
 const original=globalThis.fetch;let calls=0,queries=0;
 const DB={prepare(){queries++;return {bind(){return this;},async first(){return null;}};}};
 try{
  globalThis.fetch=async()=>{calls++;return new Response("{}",{status:401});};
  const response=await handleYearReview(new Request("https://prime-cbt.name.ng/api/year-in-review?year=2026"),{SUPABASE_AUTH_URL:"https://ndwoatgzmrsvedvgbrpe.supabase.co",SUPABASE_AUTH_PUBLISHABLE_KEY:"public-key",DB});
  assert.equal(response.status,401);assert.equal(calls,0);assert.equal(queries,0);
 }finally{globalThis.fetch=original;}
});

test("Phase 4 D1 migration stores private year-specific award and review snapshots", () => {
 const sql=read("../migrations/0032_operational_cutover_tables.sql");
 assert.match(sql,/prime_student_year_awards/);assert.match(sql,/prime_year_review_editions/);
 assert.match(sql,/prime_year_review_snapshots/);assert.match(sql,/prime_student_award_visibility/);
 assert.match(sql,/prime_year_review_admin_audit/);assert.match(sql,/UNIQUE\(review_year,user_id\)/i);
 assert.match(sql,/winner_public/);assert.match(sql,/top10_public/);assert.match(sql,/payload_json/);
});

test("Phase 4 student and admin pages use D1 snapshots with Auth-only Supabase access",()=>{
 const index=read("../src/index.mjs"),admin=read("../src/handlers/year-review-admin.mjs");
 const student=read("../src/handlers/year-review.mjs"),prompt=read("../year-review-prompt.js");
 const studentPage=read("../year-in-review.html"),adminPage=read("../admin/year-review.html"),profile=read("../profile.html");
 assert.match(index,/\/api\/year-in-review/);assert.match(index,/\/api\/year-review-admin/);
 assert.match(index,/year-review-prompt\.js/);assert.match(index,/Student Awards &amp; Year Review/);
 assert.match(admin,/action:"subadmin_list"/);assert.match(admin,/handleAdmin/);
 assert.match(admin,/prime_year_review_admin_audit/);assert.match(admin,/prime_year_review_snapshots/);
 assert.doesNotMatch(admin,/SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|\/rest\/v1\/rpc/);
 assert.match(student,/prime_year_review_editions/);assert.match(student,/prime_year_review_snapshots/);
 assert.match(student,/prime_student_award_visibility/);
 assert.doesNotMatch(student,/SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|\/rest\/v1\/rpc/);
 assert.match(prompt,/prime-year-review-dismissed-/);assert.match(prompt,/dismissed_at/);assert.match(prompt,/mark_dismissed/);assert.match(profile,/My Year in Review/);
 assert.match(studentPage,/year-in-review\.js/);assert.match(adminPage,/year-review-admin\.js/);
 assert.doesNotThrow(()=>new vm.Script(prompt));
 assert.doesNotThrow(()=>new vm.Script(read("../year-in-review.js")));
 assert.doesNotThrow(()=>new vm.Script(read("../year-review-admin.js")));
});
test("Phase 4 admin endpoint blocks cross-origin requests before checking the admin session",async()=>{
 const response=await handleYearReviewAdmin(new Request("https://prime-cbt.name.ng/api/year-review-admin",{method:"POST",headers:{origin:"https://evil.example","content-type":"application/json"},body:"{}"}),{},{});
 assert.equal(response.status,403);
});

test("Year in Review dismissal writes a server-side per-user D1 edition marker", async () => {
 const original=globalThis.fetch;const queries=[];
 const DB={prepare(sql){return {bind(...args){this.args=args;return this;},async run(){queries.push({sql,args:this.args});return {success:true};}};}};
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({id:"11111111-1111-4111-8111-111111111111"}),{status:200});
  const response=await handleYearReview(new Request("https://prime-cbt.name.ng/api/year-in-review?year=2026",{method:"POST",headers:{authorization:"Bearer student-token","content-type":"application/json"},body:JSON.stringify({action:"mark_dismissed"})}),{SUPABASE_AUTH_URL:"https://ndwoatgzmrsvedvgbrpe.supabase.co",SUPABASE_AUTH_PUBLISHABLE_KEY:"public-key",DB});
  const data=await response.json();
  assert.equal(response.status,200);assert.equal(data.ok,true);assert.equal(queries.length,1);
  assert.match(queries[0].sql,/UPDATE prime_year_review_snapshots SET dismissed_at/);
  assert.deepEqual(queries[0].args.slice(1),[2026,"11111111-1111-4111-8111-111111111111",2026]);
 }finally{globalThis.fetch=original;}
});

test("Christmas greeting and seasonal Home slides are removed outside the holiday season",()=>{
 const home=read("../home.html");
 const homeCss=read("../assets/phase4-home-inline-3.css");
 const profileCss=read("../assets/phase4-profile-inline-1.css");
 assert.doesNotMatch(home,/primeChristmasNotice|Merry Christmas|christmas-greetings|christmas-community/);
 assert.doesNotMatch(homeCss,/prime-christmas-notice|premium-hero-christmas|Santa caps/);
 assert.doesNotMatch(profileCss,/Santa caps|profile-trigger-avatar::before/);
});

test("Year in Review popup card matches the opaque Christmas notice design",()=>{
 const prompt=read("../year-review-prompt.js");
 assert.match(prompt,/background-color:#10192B/);
 assert.ok(prompt.includes("linear-gradient(135deg,#142B3A 0%,#10192B 58%,#142B3A 100%)"));
 assert.match(prompt,/opacity:1/);
 assert.match(prompt,/backdrop-filter:none/);
 assert.match(prompt,/prime-year-art/);
 assert.match(prompt,/prime-year-close/);
 const receipt=read("../pro-ui.js");
 assert.ok(receipt.includes("#ppReceiptCard{position:relative;background:linear-gradient(135deg,#142B3A 0%,#10192B 58%,#142B3A 100%)!important"));
});

