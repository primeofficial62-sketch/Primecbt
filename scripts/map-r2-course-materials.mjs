import { createClient } from "@libsql/client";
import { readFile } from "node:fs/promises";
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID;
const tursoUrl=process.env.TURSO_DATABASE_URL,tursoToken=process.env.TURSO_AUTH_TOKEN;
if(!accountId||!apiToken||!databaseId||!tursoUrl||!tursoToken)throw new Error("Missing required D1/Turso credentials.");
const report=JSON.parse(await readFile("artifacts/r2-course-code-evidence.json","utf8"));
if(!Array.isArray(report.documents)||report.documents.length<50)throw new Error("Course-code evidence report is missing or incomplete.");
const norm=value=>String(value||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const sqlValue=value=>value===null||value===undefined?"NULL":"'"+String(value).replace(/'/g,"''")+"'";
const d1Url="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/d1/database/"+databaseId+"/query";
async function d1Query(sql){
 const response=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});
 const payload=await response.json();
 if(!response.ok||payload.success!==true)throw new Error("D1 query failed: "+JSON.stringify(payload.errors||[]));
 return payload.result?.[0]?.results||[];
}
const d1Write=async sql=>{const response=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});const payload=await response.json();if(!response.ok||payload.success!==true)throw new Error("D1 update failed: "+JSON.stringify(payload.errors||[]));return Number(payload.result?.[0]?.meta?.changes||0);};
const turso=createClient({url:tursoUrl,authToken:tursoToken});
try{
 const d1Institution=await d1Query("SELECT id FROM institutions WHERE slug='funaab'");
 const tursoInstitution=await turso.execute("SELECT id FROM institutions WHERE slug='funaab'");
 if(d1Institution.length!==1||tursoInstitution.rows.length!==1||String(d1Institution[0].id)!==String(tursoInstitution.rows[0].id))throw new Error("FUNAAB institution identity is not consistent between D1 and Turso.");
 const institutionId=String(d1Institution[0].id);
 const d1Courses=await d1Query("SELECT id,course_code,metadata_json FROM courses WHERE institution_id="+sqlValue(institutionId));
 const tursoCourses=await turso.execute({sql:"SELECT id,course_code,metadata_json FROM courses WHERE institution_id=?",args:[institutionId]});
 const courseByCode=new Map();
 for(const course of d1Courses){
  const code=norm(course.course_code);
  courseByCode.set(code,{id:String(course.id),code:String(course.course_code)});
  let meta={};try{meta=JSON.parse(course.metadata_json||"{}");}catch(_){}
  for(const alias of Array.isArray(meta.aliases)?meta.aliases:[])courseByCode.set(norm(alias),{id:String(course.id),code:String(course.course_code)});
 }
 for(const course of tursoCourses.rows){
  const existing=courseByCode.get(norm(course.course_code));
  if(!existing||existing.id!==String(course.id))throw new Error("D1/Turso course identity mismatch for "+course.course_code);
 }
 const docs=report.documents.filter(doc=>doc.r2_key&&doc.etag&&Array.isArray(doc.candidates));
 let d1Updated=0,tursoUpdated=0,linked=0,ambiguous=0,unmatched=0,missingD1=0,missingTurso=0;
 const linkedByCode={};
 for(const doc of docs){
  const candidates=new Map();
  for(const candidate of doc.candidates){
   const sourceCode=norm(candidate.code);
   const course=courseByCode.get(sourceCode);
   if(!course)continue;
   const evidence=(candidate.evidence||[]).join(" ");
   const strong=Boolean(candidate.filename_match)||Number(candidate.body_occurrences||0)>=2||/COURSE\s*(CODE|OUTLINE)|CODE\s*:/i.test(evidence);
   if(!strong)continue;
   candidates.set(course.id,course);
  }
  const matches=[...candidates.values()];
  if(!matches.length){unmatched++;continue;}
  const candidateCodes=matches.map(x=>x.code).sort();
  const chosen=matches.length===1?matches[0]:null;
  if(!chosen)ambiguous++;
  const key=String(doc.r2_key);
  const d1Rows=await d1Query("SELECT id,course_id,status FROM material_registry WHERE storage_key="+sqlValue(key)+" LIMIT 1");
  if(!d1Rows.length){missingD1++;continue;}
  const d1Row=d1Rows[0];
  if(String(d1Row.status)!=="pending_review"){continue;}
  if(d1Row.course_id&&chosen&&String(d1Row.course_id)!==chosen.id)throw new Error("D1 material already links to a different course: "+key);
  const d1Sql="UPDATE material_registry SET course_code_candidates_json="+sqlValue(JSON.stringify(candidateCodes))+
   (chosen?",course_id="+sqlValue(chosen.id):"")+
   ",updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id="+sqlValue(d1Row.id)+" AND status='pending_review'";
  d1Updated+=await d1Write(d1Sql);
  const tursoRows=await turso.execute({sql:"SELECT id,course_id,status FROM course_materials WHERE storage_key=? LIMIT 1",args:[key]});
  if(!tursoRows.rows.length){missingTurso++;continue;}
  const tursoRow=tursoRows.rows[0];
  if(String(tursoRow.status)!=="pending_review")continue;
  if(tursoRow.course_id&&chosen&&String(tursoRow.course_id)!==chosen.id)throw new Error("Turso material already links to a different course: "+key);
  await turso.execute({sql:"UPDATE course_materials SET course_code_candidates_json=?,course_id=COALESCE(course_id,?),updated_at=datetime('now') WHERE id=? AND status='pending_review'",args:[JSON.stringify(candidateCodes),chosen?chosen.id:null,String(tursoRow.id)]});
  tursoUpdated++;
  if(chosen){linked++;linkedByCode[chosen.code]=(linkedByCode[chosen.code]||0)+1;}
 }
 const d1Summary=await d1Query("SELECT COUNT(*) AS total,SUM(CASE WHEN course_id IS NOT NULL THEN 1 ELSE 0 END) AS mapped,SUM(CASE WHEN status='duplicate' THEN 1 ELSE 0 END) AS duplicates FROM material_registry");
 const tursoSummary=await turso.execute("SELECT COUNT(*) AS total,SUM(CASE WHEN course_id IS NOT NULL THEN 1 ELSE 0 END) AS mapped,SUM(CASE WHEN status='duplicate' THEN 1 ELSE 0 END) AS duplicates FROM course_materials");
 console.log("R2_EVIDENCE_DOCUMENTS_REVIEWED:",docs.length);
 console.log("SINGLE_COURSE_MATERIAL_LINKS_CREATED:",linked);
 console.log("AMBIGUOUS_MATERIALS_RETAINED_UNASSIGNED:",ambiguous);
 console.log("NO_STRONG_COURSE_MATCH:",unmatched);
 console.log("D1_MATERIAL_ROWS_UPDATED:",d1Updated);
 console.log("TURSO_MATERIAL_ROWS_UPDATED:",tursoUpdated);
 console.log("D1_MATERIALS_TOTAL_MAPPED:",Number(d1Summary[0]?.mapped||0));
 console.log("TURSO_MATERIALS_TOTAL_MAPPED:",Number(tursoSummary.rows[0]?.mapped||0));
 console.log("D1_MATERIALS_TOTAL:",Number(d1Summary[0]?.total||0));
 console.log("TURSO_MATERIALS_TOTAL:",Number(tursoSummary.rows[0]?.total||0));
 console.log("LINKS_BY_COURSE:",JSON.stringify(linkedByCode));
 console.log("MATERIAL_STATUS_UNCHANGED_PENDING_REVIEW:",true);
 console.log("DUPLICATES_DELETED_OR_CHANGED:",false);
 console.log("R2_OBJECTS_MODIFIED:",false);
}finally{await turso.close();}
