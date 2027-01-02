import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleEmail } from "../src/handlers/email.mjs";

const USER="11111111-1111-4111-8111-111111111111";
const APPLICATION="22222222-2222-4222-8222-222222222222";
function fixture({pref=null,application=null}={}){
  const calls={sql:[],brevo:[]};
  const db={prepare(sql){
    const s={sql,values:[],bind(...values){this.values=values;return this;},
      async first(){
        calls.sql.push({kind:"first",sql,values:this.values});
        if(sql.includes("FROM email_prefs"))return pref;
        if(sql.includes("FROM staff_role_applications"))return application;
        if(sql.includes("FROM student_profiles"))return {phone_number:"08000000000",matriculation_number:"MAT/001",department_id:"dept-1",institution_id:"inst-1",metadata_json:"{}"};
        if(sql.includes("FROM departments"))return {name:"Computer Science"};
        if(sql.includes("FROM institutions"))return {name:"FUNAAB"};
        return null;
      },
      async all(){
        calls.sql.push({kind:"all",sql,values:this.values});
        if(sql.includes("FROM department_courses"))return {results:[{id:"course-1",course_code:"CSC 101",course_title:"Introduction to Computing",level:"100L",semester:"1"}]};
        if(sql.includes("FROM staff_role_applications"))return {results:[]};
        return {results:[]};
      },
      async run(){calls.sql.push({kind:"run",sql,values:this.values});return {success:true,meta:{changes:1}};}
    };return s;
  }};
  return {env:{DB:db,SUPABASE_AUTH_URL:"https://auth.example.test",SUPABASE_AUTH_PUBLISHABLE_KEY:"public-key",CRON_SECRET:"cron-secret",BREVO_API_KEY:"brevo-key",STAFF_APPLICATION_NOTIFY_EMAIL:"admin@example.test"},calls};
}
function mockFetch(t,user={id:USER,email:"student@example.test",user_metadata:{full_name:"Student"}}){
  const original=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async(url,init)=>{
    calls.push({url:String(url),init});
    if(String(url)==="https://auth.example.test/auth/v1/user")return new Response(JSON.stringify(user),{status:200});
    if(String(url)==="https://api.brevo.com/v3/smtp/email")return new Response(JSON.stringify({messageId:"mail-1"}),{status:201});
    throw new Error("Unexpected external request: "+url);
  };
  t.after(()=>{globalThis.fetch=original;});
  return calls;
}

test("email ping verifies Auth and writes welcome state to D1 without PostgREST",async t=>{
  const calls=mockFetch(t);
  const {env,calls:dbCalls}=fixture();
  env.BREVO_API_KEY="";
  const response=await handleEmail(new Request("https://prime-cbt.name.ng/api/email?action=ping",{method:"POST",headers:{authorization:"Bearer session"}}),env);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true,welcomed:false,email_pending:true});
  assert.ok(calls.some(x=>x.url.endsWith("/auth/v1/user")));
  assert.ok(dbCalls.sql.some(x=>x.sql.includes("INSERT INTO email_prefs")&&x.sql.includes("welcomed")));
});

test("staff application notification reads D1 application, profile and department courses then marks delivery",async t=>{
  const calls=mockFetch(t);
  const application={id:APPLICATION,user_id:USER,requested_role:"lecturer",applicant_name:"Student",applicant_email:"student@example.test",applicant_student_id:"MAT/001",department:"Computer Science",requested_course_ids_json:'["course-1"]',requested_course_names_json:'["CSC 101"]',status:"pending",created_at:"2027-01-02T08:00:00.000Z",school_id:"inst-1",notification_sent_at:null};
  const {env,calls:dbCalls}=fixture({application});
  const response=await handleEmail(new Request("https://prime-cbt.name.ng/api/email?action=staff-application",{method:"POST",headers:{authorization:"Bearer session","content-type":"application/json"},body:JSON.stringify({application_id:APPLICATION})}),env);
  const payload=await response.json();
  assert.equal(response.status,200,JSON.stringify(payload));
  assert.deepEqual(payload,{ok:true,notified:true});
  assert.ok(calls.some(x=>x.url==="https://api.brevo.com/v3/smtp/email"));
  assert.ok(dbCalls.sql.some(x=>x.sql.includes("FROM staff_role_applications")));
  assert.ok(dbCalls.sql.some(x=>x.sql.includes("FROM student_profiles")));
  assert.ok(dbCalls.sql.some(x=>x.sql.includes("FROM department_courses")));
  assert.ok(dbCalls.sql.some(x=>x.sql.includes("UPDATE staff_role_applications SET notification_sent_at")));
});

test("staff application retry is cron-protected and reads pending D1 rows",async()=>{
  const {env,calls}=fixture();
  const response=await handleEmail(new Request("https://prime-cbt.name.ng/api/email?action=staff-application-retry",{method:"POST",headers:{authorization:"Bearer cron-secret"}}),env);
  assert.equal(response.status,200);
  assert.equal((await response.json()).checked,0);
  assert.ok(calls.sql.some(x=>x.sql.includes("FROM staff_role_applications")&&x.sql.includes("notification_sent_at IS NULL")));
});

test("email handler contains no Supabase service-role or PostgREST database calls",async()=>{
  const source=await readFile(new URL("../src/handlers/email.mjs",import.meta.url),"utf8");
  const migration=await readFile(new URL("../migrations/0033_email_welcome_preference.sql",import.meta.url),"utf8");
  assert.doesNotMatch(source,/SUPABASE_SERVICE_ROLE_KEY|\/rest\/v1\/|auth\/v1\/admin\/users/);
  assert.match(source,/INSERT INTO email_prefs/);
  assert.match(source,/FROM staff_role_applications/);
  assert.match(migration,/ALTER TABLE email_prefs ADD COLUMN welcomed/);
});
