import { createClient } from "@libsql/client";

const accountId=process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken=process.env.CLOUDFLARE_API_TOKEN;
const databaseId=process.env.PRIME_CBT_D1_ID;
const tursoUrl=process.env.TURSO_DATABASE_URL;
const tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [name,value] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken})) if(!value) throw new Error("Missing "+name);
if(!tursoUrl.startsWith("libsql://")) throw new Error("TURSO_DATABASE_URL must use libsql://");
const turso=createClient({url:tursoUrl,authToken:tursoToken});
async function d1(sql){
 const response=await fetch("https://api.cloudflare.com/client/v4/accounts/"+accountId+"/d1/database/"+databaseId+"/query",{
  method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})
 });
 const payload=await response.json();
 if(!response.ok||payload.success!==true) throw new Error("D1 query failed: "+JSON.stringify(payload.errors||[]));
 return payload.result?.[0]?.results||[];
}
try{
 const candidates=await turso.execute("SELECT DISTINCT value FROM course_materials, json_each(course_code_candidates_json) WHERE status<>'duplicate' ORDER BY value");
 const codes=candidates.rows.map(x=>String(x.value));
 const d1Tables=await d1("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('department_courses','courses')");
 if(!d1Tables.some(x=>x.name==="department_courses")) throw new Error("D1 department_courses table is missing.");
 const catalogue=await d1("SELECT id,institution,institution_key,department,department_key,level,level_key,semester,course_title,course_code,course_code_key,course_id FROM department_courses ORDER BY institution_key,department_key,course_code_key");
 const codeSet=new Set(codes.map(x=>x.replace(/[^A-Z0-9]/g,"")));
 const matches=catalogue.filter(row=>codeSet.has(String(row.course_code_key||row.course_code||"").toUpperCase().replace(/[^A-Z0-9]/g,"")));
 const institutions=await turso.execute("SELECT id,name,slug FROM institutions");
 const depts=await turso.execute("SELECT id,institution_id,name,slug FROM departments");
 const norm=x=>String(x||"").toLowerCase().replace(/[^a-z0-9]/g,"");
 const instByName=new Map(institutions.rows.map(x=>[norm(x.name),x]));
 const deptKeys=new Set(depts.rows.map(x=>String(x.institution_id)+"|"+norm(x.name)));
 const report=matches.map(row=>{
  const inst=instByName.get(norm(row.institution));
  const departmentMatch=inst&&deptKeys.has(String(inst.id)+"|"+norm(row.department));
  return {code:row.course_code,title:row.course_title,institution:row.institution,department:row.department,level:row.level,semester:row.semester,source_course_id:row.course_id||null,institution_in_turso:!!inst,department_in_turso:!!departmentMatch,d1_department_course_id:row.id};
 });
 const byCode={};
 for(const row of report){const k=String(row.code);(byCode[k] ||= []).push(row);}
 console.log("R2_CANDIDATE_CODES:",codes.length);
 console.log("D1_CATALOGUE_ROWS:",catalogue.length);
 console.log("MATCHED_D1_COURSE_ROWS:",matches.length);
 console.log("MATCHED_COURSE_CODES:",Object.keys(byCode).length);
 console.log("UNMATCHED_CANDIDATE_CODES:",JSON.stringify(codes.filter(code=>!Object.keys(byCode).some(k=>norm(k)===norm(code)))));
 console.log("D1_COURSE_MATCH_REPORT:",JSON.stringify(report));
 console.log("NO_ROWS_WRITTEN: true");
}finally{await turso.close();}

// Trigger a fresh read-only catalogue reconciliation after the D1 material registry sync.
