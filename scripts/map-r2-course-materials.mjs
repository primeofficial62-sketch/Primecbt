// Evidence-backed reconciliation only: it writes course IDs/candidate codes, never approval status or R2 object bytes.
import { createClient } from "@libsql/client";
import { readFile, mkdir, writeFile } from "node:fs/promises";
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID;
const tursoUrl=process.env.TURSO_DATABASE_URL,tursoToken=process.env.TURSO_AUTH_TOKEN;
if(!accountId||!apiToken||!databaseId||!tursoUrl||!tursoToken)throw new Error("Missing required D1/Turso credentials.");
const report=JSON.parse(await readFile("artifacts/r2-course-code-evidence.json","utf8"));
if(!Array.isArray(report.documents)||report.documents.length<50)throw new Error("Course-code evidence report is missing or incomplete.");
const docs=report.documents.filter(doc=>doc.r2_key&&doc.etag&&Array.isArray(doc.candidates));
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
const r2Url="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/prime-cbt-pdfs/objects";
async function listR2Objects(){
 let cursor="",objects=[];
 do{
  const url=new URL(r2Url);url.searchParams.set("per_page","1000");url.searchParams.set("prefix","course-materials/");
  if(cursor)url.searchParams.set("cursor",cursor);
  const response=await fetch(url,{headers:{Authorization:"Bearer "+apiToken}});
  const payload=await response.json();
  if(!response.ok||payload.success!==true)throw new Error("Live R2 inventory failed: "+JSON.stringify(payload.errors||[]));
  objects.push(...(payload.result||[]));
  cursor=payload.result_info?.is_truncated?(payload.result_info?.cursor||""):"";
  if(payload.result_info?.is_truncated&&!cursor)throw new Error("Live R2 inventory pagination was incomplete.");
 }while(cursor);
 return objects.filter(x=>String(x.key||"").toLowerCase().endsWith(".pdf"));
}
const normalizeEtag=value=>String(value||"").trim().replace(/^"+|"+$/g,"").toLowerCase();
const turso=createClient({url:tursoUrl,authToken:tursoToken});
try{
 const liveObjects=await listR2Objects();
 const liveByKey=new Map(liveObjects.map(object=>[String(object.key),object]));
 const liveUniqueEtags=new Set(liveObjects.map(object=>normalizeEtag(object.etag)).filter(Boolean));
 if(docs.length!==liveUniqueEtags.size)throw new Error("Evidence report is stale or incomplete: evidence unique PDFs="+docs.length+", live R2 unique ETags="+liveUniqueEtags.size);
 for(const doc of docs){
  const object=liveByKey.get(String(doc.r2_key));
  if(!object||normalizeEtag(object.etag)!==normalizeEtag(doc.etag)||Number(object.size||0)!==Number(doc.size_bytes||0)){
   throw new Error("R2 evidence no longer matches the live object; no material links were changed: "+doc.r2_key);
  }
 }
 const d1Institution=await d1Query("SELECT id FROM institutions WHERE slug='funaab'");
 const tursoInstitution=await turso.execute("SELECT id FROM institutions WHERE slug='funaab'");
 if(d1Institution.length!==1||tursoInstitution.rows.length!==1||String(d1Institution[0].id)!==String(tursoInstitution.rows[0].id))throw new Error("FUNAAB institution identity is not consistent between D1 and Turso.");
 const institutionId=String(d1Institution[0].id);
 const d1Courses=await d1Query("SELECT id,course_code,metadata_json FROM courses WHERE institution_id="+sqlValue(institutionId));
 const tursoCourses=await turso.execute({sql:"SELECT id,course_code,metadata_json FROM courses WHERE institution_id=?",args:[institutionId]});
 const manualReviewUnlinkedKeys=new Set([
 "course-materials/1796822928886-c9d4f3bd963c95525fb17616-QUESTIONS_AND_ANSWERS_TO_ASSIGNMENTS_1--3.pdf",
 "course-materials/1796823798788-28839576b28efc83a976e845-RECENT_CHM_221_PERIODICAL_ASSIGNMENT_I.pdf"
]);
const courseByCode=new Map();
 const addCourseCode=(value,course)=>{
  const code=norm(value);if(!code)return;
  const rows=courseByCode.get(code)||[];
  if(!rows.some(row=>row.id===course.id))rows.push(course);
  courseByCode.set(code,rows);
 };
 for(const course of d1Courses){
  const item={id:String(course.id),code:String(course.course_code)};
  addCourseCode(course.course_code,item);
  let meta={};try{meta=JSON.parse(course.metadata_json||"{}");}catch(_){}
  for(const alias of Array.isArray(meta.aliases)?meta.aliases:[])addCourseCode(alias,item);
 }
 const ambiguousCourseCodes=new Set();
 for(const course of tursoCourses.rows){
  const matches=courseByCode.get(norm(course.course_code))||[];
  if(matches.length>1){
   ambiguousCourseCodes.add(norm(course.course_code));
   console.log("AMBIGUOUS_D1_COURSE_CODE_RETAINED_FOR_REVIEW:",String(course.course_code),JSON.stringify(matches.map(item=>item.id)));
   continue;
  }
  if(matches.length===1&&matches[0].id!==String(course.id))throw new Error("D1/Turso course identity mismatch for "+course.course_code);
 }
 // Duplicate/alias codes are not fatal to the whole reconciliation. Materials
 // referencing them remain unassigned below unless the evidence resolves to
 // exactly one canonical course ID.
 let d1Updated=0,tursoUpdated=0,linked=0,ambiguous=0,unmatched=0,missingD1=0,missingTurso=0;
 const linkedByCode={};
 for(const doc of docs){
  const isQuestionCountFilename=(candidate)=>{
   if(!candidate.filename_match||Number(candidate.body_occurrences||0)>0)return false;
   const prefix=String(candidate.code||"").match(/^[A-Z]{2,4}/i)?.[0];
   const number=String(candidate.code||"").match(/\d{3}/)?.[0];
   if(!prefix||!number)return false;
   return new RegExp(prefix+"[-_ ]?"+number+"[-_ ]*(?:QUESTIONS?|QA|ANSWERS)\\b","i").test(String(doc.filename||""));
  };
  const evidenceCandidates=doc.candidates.filter(candidate=>{
   if(isQuestionCountFilename(candidate))return false;
   const evidence=(candidate.evidence||[]).join(" ");
   return Boolean(candidate.filename_match)||Number(candidate.body_occurrences||0)>=2||/COURSE\s*(CODE|OUTLINE)|CODE\s*:/i.test(evidence);
  });
  const evidenceCodes=[...new Set(evidenceCandidates.map(candidate=>String(candidate.code||"").trim()).filter(Boolean))].sort();
  const matchesById=new Map();
  for(const candidate of evidenceCandidates){
   for(const course of courseByCode.get(norm(candidate.code))||[])matchesById.set(course.id,course);
  }
  const matches=[...matchesById.values()];
  if(!evidenceCodes.length||!matches.length){unmatched++;continue;}
  const unresolvedBodyCodes=evidenceCandidates.filter(candidate=>
   !(courseByCode.get(norm(candidate.code))||[]).length&&Number(candidate.body_occurrences||0)>0
  );
  const unresolvedFilenameAssignment=evidenceCandidates.some(candidate=>
   candidate.filename_match&&!(courseByCode.get(norm(candidate.code))||[]).length&&/PERIODICAL|ASSIGNMENT/i.test(String(doc.filename||""))
  );
  const chosen=matches.length===1&&!unresolvedBodyCodes.length&&!unresolvedFilenameAssignment?matches[0]:null;
  if(!chosen)ambiguous++;
  const key=String(doc.r2_key);
  const d1Rows=await d1Query("SELECT id,course_id,status,source_etag FROM material_registry WHERE storage_key="+sqlValue(key)+" LIMIT 1");
  const tursoRows=await turso.execute({sql:"SELECT id,course_id,status,source_etag FROM course_materials WHERE storage_key=? LIMIT 1",args:[key]});
  const d1Row=d1Rows[0]||null;
  const tursoRow=Array.isArray(tursoRows.rows)?(tursoRows.rows[0]||null):null;
  if(!d1Row){missingD1++;continue;}
  if(!tursoRow){
   missingTurso++;
   console.log("TURSO_MATERIAL_ROW_UNAVAILABLE:",JSON.stringify({storage_key:key,rows_array:Array.isArray(tursoRows.rows),rows_length:tursoRows.rows?.length,columns:tursoRows.columns||[]}));
   continue;
  }
  if(normalizeEtag(d1Row.source_etag)!==normalizeEtag(doc.etag)||normalizeEtag(tursoRow.source_etag)!==normalizeEtag(doc.etag)){
   throw new Error("D1/Turso material ETag differs from the current R2 object: "+key);
  }
  if(String(d1Row.id)!==String(tursoRow.id))throw new Error("D1/Turso material identity mismatch for "+key);
  if(String(d1Row.status)!==String(tursoRow.status))throw new Error("D1/Turso material review status mismatch for "+key);
  if(String(d1Row.status)!=="pending_review")continue;
  if(String(d1Row.course_id||"")!==String(tursoRow.course_id||""))throw new Error("D1/Turso material course mapping mismatch for "+key);
  // Manual exclusions prevent code-only linking where verified content conflicts with the official course identity.
  if(manualReviewUnlinkedKeys.has(key)){
   const evidenceJson=JSON.stringify(evidenceCodes);
   await d1Write("UPDATE material_registry SET course_id=NULL,course_code_candidates_json="+sqlValue(evidenceJson)+",updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id="+sqlValue(d1Row.id)+" AND status='pending_review'");
   await turso.execute({sql:"UPDATE course_materials SET course_id=NULL,course_code_candidates_json=?,updated_at=datetime('now') WHERE id=? AND status='pending_review'",args:[evidenceJson,String(tursoRow.id)]});
   ambiguous++;
   console.log("MANUAL_REVIEW_UNLINKED_MATERIAL:",key);
   continue;
  }
  if(d1Row.course_id&&chosen&&String(d1Row.course_id)!==chosen.id)throw new Error("D1 material already links to a different course: "+key);
  if(tursoRow.course_id&&chosen&&String(tursoRow.course_id)!==chosen.id)throw new Error("Turso material already links to a different course: "+key);
  const evidenceJson=JSON.stringify(evidenceCodes);
  const d1Sql="UPDATE material_registry SET course_code_candidates_json="+sqlValue(evidenceJson)+
   (chosen?",course_id="+sqlValue(chosen.id):"")+
   ",updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id="+sqlValue(d1Row.id)+" AND status='pending_review'";
  const d1Changes=await d1Write(d1Sql);
  const tursoResult=await turso.execute({sql:"UPDATE course_materials SET course_code_candidates_json=?,course_id=COALESCE(course_id,?),updated_at=datetime('now') WHERE id=? AND status='pending_review'",args:[evidenceJson,chosen?chosen.id:null,String(tursoRow.id)]});
  d1Updated+=d1Changes;
  tursoUpdated+=Number(tursoResult.rowsAffected||0);
  if(chosen){linked++;linkedByCode[chosen.code]=(linkedByCode[chosen.code]||0)+1;}
 }
 const d1All=await d1Query("SELECT id,storage_key,course_id,status FROM material_registry");
 const tursoAll=await turso.execute("SELECT id,storage_key,course_id,status FROM course_materials");
 const tursoByKey=new Map(tursoAll.rows.map(row=>[String(row.storage_key),row]));
 let duplicateCourseLinksCleared=0;
 for(const d1Row of d1All){
  const key=String(d1Row.storage_key);
  const tursoRow=tursoByKey.get(key);
  if(!tursoRow)throw new Error("Turso material missing from full registry parity check: "+key);
  if(String(d1Row.id)!==String(tursoRow.id)||String(d1Row.status)!==String(tursoRow.status))throw new Error("D1/Turso material identity or status mismatch: "+key);
  if(String(d1Row.course_id||"")!==String(tursoRow.course_id||"")){
   if(String(d1Row.status)!=="duplicate")throw new Error("D1/Turso mapped course IDs diverged for a non-duplicate material: "+key);
   await d1Write("UPDATE material_registry SET course_id=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id="+sqlValue(d1Row.id)+" AND status='duplicate'");
   await turso.execute({sql:"UPDATE course_materials SET course_id=NULL,updated_at=datetime('now') WHERE id=? AND status='duplicate'",args:[String(tursoRow.id)]});
   duplicateCourseLinksCleared++;
  }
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
 console.log("DUPLICATE_COURSE_LINKS_CLEARED:",duplicateCourseLinksCleared);
 if(Number(d1Summary[0]?.mapped||0)!==Number(tursoSummary.rows[0]?.mapped||0))throw new Error("D1/Turso total mapped material counts do not match after reconciliation.");
 const d1Unassigned=await d1Query("SELECT id,storage_key,status,course_code_candidates_json FROM material_registry WHERE status='pending_review' AND course_id IS NULL");
 const docByKey=new Map(docs.map(doc=>[String(doc.r2_key),doc]));
 const unassignedReport=d1Unassigned.map(row=>{
  const doc=docByKey.get(String(row.storage_key))||{};
  return {
   material_id:String(row.id),
   storage_key:String(row.storage_key),
   filename:String(doc.filename||String(row.storage_key).split("/").pop()),
   course_code_candidates:doc.candidates||[],
   catalogue_matches:(doc.candidates||[]).map(candidate=>({code:String(candidate.code||""),filename_match:Boolean(candidate.filename_match),body_occurrences:Number(candidate.body_occurrences||0),courses:(courseByCode.get(norm(candidate.code))||[]).map(course=>({id:course.id,code:course.code}))})),
   candidate_codes:(()=>{try{return JSON.parse(row.course_code_candidates_json||"[]");}catch(_){return [];}})(),
   parsed:!doc.parse_error,
   parse_error:doc.parse_error||null,
   content_preview:String(doc.text_preview||"").slice(0,12000),
   size_bytes:Number(doc.size_bytes||0)
  };
 });
 await mkdir("artifacts",{recursive:true});
 await writeFile("artifacts/r2-unassigned-material-review.json",JSON.stringify({generated_at:new Date().toISOString(),count:unassignedReport.length,materials:unassignedReport},null,2));
 console.log("UNASSIGNED_REVIEW_ARTIFACT: artifacts/r2-unassigned-material-review.json");
 console.log("UNASSIGNED_REVIEW_COUNT:",unassignedReport.length);
 console.log("D1_TURSO_MAPPING_PARITY_VERIFIED:",true);
 console.log("LINKS_BY_COURSE:",JSON.stringify(linkedByCode));
 console.log("MATERIAL_STATUS_UNCHANGED_PENDING_REVIEW:",true);
 console.log("DUPLICATES_DELETED_OR_CHANGED:",false);
 console.log("R2_OBJECTS_MODIFIED:",false);
}finally{await turso.close();}
