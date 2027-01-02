import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { handleYearReview } from "../src/handlers/year-review.mjs";
import { handleYearReviewAdmin } from "../src/handlers/year-review-admin.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("Year in Review authenticates the student and scopes snapshot reads to their D1 identity",async()=>{
 const original=globalThis.fetch;const calls=[];
 const DB={prepare(sql){return{bind(...args){return{async first(){calls.push({sql,args});if(sql.includes("prime_year_review_editions"))return{review_year:2026,status:"published",admin_message:"",published_at:"2027-01-01"};if(sql.includes("prime_year_review_snapshots"))return{payload_json:JSON.stringify({year:2026,tests_completed:0}),viewed_at:null,dismissed_at:null};if(sql.includes("prime_student_award_visibility"))return{allow_public_recognition:0};return null;}};}};}};
 try{
  globalThis.fetch=async(url)=>{calls.push({url:String(url)});return new Response(JSON.stringify({id:"11111111-1111-4111-8111-111111111111"}),{status:200});};
  const response=await handleYearReview(new Request("https://prime-cbt.name.ng/api/year-in-review?year=2026",{headers:{authorization:"Bearer student-token"}}),{SUPABASE_AUTH_PUBLISHABLE_KEY:"public-key",DB});
  const data=await response.json();
  assert.equal(response.status,200);assert.equal(data.published,true);assert.equal(data.payload.tests_completed,0);
  assert.equal(calls.length,4);assert.ok(calls.slice(1).every(x=>x.sql.includes("prime_")));
 }finally{globalThis.fetch=original;}
});

test("Year in Review rejects missing student sessions before querying snapshots",async()=>{
 const original=globalThis.fetch;let calls=0;
 const DB={prepare(){throw new Error("D1 must not be queried without a session");}};
 try{
  globalThis.fetch=async()=>{calls++;return new Response("{}",{status:401});};
  const response=await handleYearReview(new Request("https://prime-cbt.name.ng/api/year-in-review?year=2026"),{SUPABASE_AUTH_PUBLISHABLE_KEY:"public-key",DB});
  assert.equal(response.status,401);assert.equal(calls,0);
 }finally{globalThis.fetch=original;}
});

test("Phase 4 database stores immutable year-specific award and review snapshots with private access",()=>{
 const sql=read("../supabase/migrations/20261227183000_prime_student_of_year_and_year_review_phase4.sql");
 assert.match(sql,/prime_student_year_awards/);assert.match(sql,/prime_year_review_snapshots/);
 assert.match(sql,/primary key/);assert.match(sql,/unique\(review_year,user_id\)/);
 assert.match(sql,/Africa\/Lagos/);assert.match(sql,/prime_is_referral_test_account/);
 assert.match(sql,/test_performance":40/);assert.match(sql,/consistency":25/);
 assert.match(sql,/completed_tests":20/);assert.match(sql,/improvement":15/);
 assert.match(sql,/Published award snapshots are immutable/);
 assert.match(sql,/Published Year in Review editions are immutable/);
 assert.match(sql,/fewer_than_5_completed_tests/);assert.match(sql,/fewer_than_5_active_study_days/);assert.match(sql,/insufficient_improvement_data/);
 assert.match(sql,/prime_set_student_award_visibility/);assert.match(sql,/allow_public_recognition/);assert.match(sql,/exists\(select 1 from public\.prime_student_award_visibility/);
 assert.match(sql,/revoke all on public\.prime_student_year_awards,[\s\S]*?from anon,authenticated/);
 assert.match(sql,/prime_get_my_year_review/);assert.match(sql,/prime_mark_my_year_review_viewed/);
 assert.match(sql,/prime_publish_year_review/);assert.match(sql,/Catch accounts registered after the admin preview\/build/);assert.match(sql,/Your PRIME CBT account joined after the activity snapshot was built/);assert.match(sql,/lifetime_tests_completed/);assert.match(sql,/prime_year_study_streak/);assert.match(sql,/longest_study_streak/);
 assert.match(sql,/material_reading_progress/);assert.match(sql,/pdf_pages_read/);assert.match(sql,/learning_progress/);assert.match(sql,/ai_revision_cards/);assert.match(sql,/ai_study_plans/);assert.match(sql,/revision_cards_reviewed/);
});

test("Phase 4 student and admin pages are routed and the admin page requires main-admin verification",()=>{
 const index=read("../src/index.mjs"),admin=read("../src/handlers/year-review-admin.mjs");
 const student=read("../src/handlers/year-review.mjs"),prompt=read("../year-review-prompt.js");
 const studentPage=read("../year-in-review.html"),adminPage=read("../admin/year-review.html"),profile=read("../profile.html");
 assert.match(index,/\/api\/year-in-review/);assert.match(index,/\/api\/year-review-admin/);
 assert.match(index,/year-review-prompt\.js/);assert.match(index,/Student Awards &amp; Year Review/);
 assert.match(admin,/action:"subadmin_list"/);assert.match(admin,/handleAdmin/);
 assert.doesNotMatch(admin,/SUPABASE_SERVICE_ROLE_KEY|ibuqvaqlkpcqqreybiec/);
 assert.match(student,/FROM prime_year_review_snapshots/);assert.match(student,/dismissed_at/);assert.match(student,/prime_student_award_visibility/);assert.doesNotMatch(student,/\\/rest\\/v1\\/rpc\\//);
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

test("Year in Review dismissal writes a server-side per-user D1 edition marker",async()=>{
 const original=globalThis.fetch;const calls=[];
 const DB={prepare(sql){return{bind(...args){return{async run(){calls.push({sql,args});return{success:true};}};}};}};
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({id:"11111111-1111-4111-8111-111111111111"}),{status:200});
  const response=await handleYearReview(new Request("https://prime-cbt.name.ng/api/year-in-review?year=2026",{method:"POST",headers:{authorization:"Bearer student-token","content-type":"application/json"},body:JSON.stringify({action:"mark_dismissed"})}),{SUPABASE_AUTH_PUBLISHABLE_KEY:"public-key",DB});
  const data=await response.json();
  assert.equal(response.status,200);assert.equal(data.ok,true);assert.equal(calls.length,1);
  assert.match(calls[0].sql,/UPDATE prime_year_review_snapshots SET dismissed_at/);
  assert.equal(calls[0].args[1],2026);assert.equal(calls[0].args[2],"11111111-1111-4111-8111-111111111111");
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

