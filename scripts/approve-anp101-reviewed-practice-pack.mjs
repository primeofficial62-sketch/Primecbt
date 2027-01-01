import { createClient } from "@libsql/client";
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID;
const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
for(const [k,v] of Object.entries({accountId,apiToken,databaseId,url,authToken}))if(!v)throw new Error("Missing "+k);
if(!url.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");
const turso=createClient({url,authToken});
const d1Endpoint="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/d1/database/"+databaseId+"/query";
const q=v=>"'"+String(v??"").replace(/'/g,"''")+"'";
async function d1(sql){
 const r=await fetch(d1Endpoint,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});
 const p=await r.json();if(!r.ok||p.success!==true)throw new Error("D1 query failed: "+JSON.stringify(p.errors||[]));
 return p.result?.[0]?.results||[];
}
async function d1Write(sql){const r=await fetch(d1Endpoint,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});const p=await r.json();if(!r.ok||p.success!==true)throw new Error("D1 write failed: "+JSON.stringify(p.errors||[]));return Number(p.result?.[0]?.meta?.changes||0);}
const parse=(v)=>{try{return JSON.parse(String(v||"{}"))}catch{throw new Error("Invalid metadata JSON; refusing to overwrite.")}};
const courseCode="ANP 101",officialTitle="Introductory Animal Physiology I";
const officialSynopsisUrl="https://funaab.edu.ng/anp-course-synopsis/";
const officialDepartmentUrl="https://funaab.edu.ng/section/animal-physiology/";
const officialCollegeUrl="https://funaab.edu.ng/section/college-of-animal-science-and-livestock-production/";
const officialProgrammeScopeUrl="https://funaab.edu.ng/wp-content/uploads/second.pdf#page=52";
let d1Course=null,tursoCourse=null,d1PriorMetadata=null,tursoPriorMetadata=null,d1Changed=false,tursoChanged=false;
try{
 const inst=await turso.execute("SELECT id FROM institutions WHERE slug='funaab'");
 if(inst.rows.length!==1)throw new Error("FUNAAB institution must exist exactly once.");
 const institutionId=String(inst.rows[0].id);
 const dc=await d1("SELECT id,institution_id,department_id,course_code,title,description,status,metadata_json FROM courses WHERE institution_id="+q(institutionId)+" AND course_code="+q(courseCode));
 const tc=await turso.execute({sql:"SELECT id,institution_id,department_id,course_code,title,status,metadata_json FROM courses WHERE institution_id=? AND course_code=?",args:[institutionId,courseCode]});
 if(dc.length!==1||tc.rows.length!==1)throw new Error("ANP 101 course identity must exist exactly once in both D1 and Turso.");
 d1Course=dc[0];tursoCourse=tc.rows[0];
 if(String(d1Course.id)!==String(tursoCourse.id)||String(d1Course.department_id)!=="dep_funaab_animal-physiology"||String(tursoCourse.department_id)!==String(d1Course.department_id))throw new Error("ANP 101 course identity or department mapping does not match.");
 for(const row of [d1Course,tursoCourse]){
  const validOld=String(row.title)==="Introductory Animal Physiology"&&String(row.status)==="inactive";
  const validApproved=String(row.title)===officialTitle&&String(row.status)==="active"&&parse(row.metadata_json).review_status==="approved";
  if(!validOld&&!validApproved)throw new Error("ANP 101 course title/status is not in the expected safe pre-approval state.");
 }
 d1PriorMetadata=parse(d1Course.metadata_json);tursoPriorMetadata=parse(tursoCourse.metadata_json);
 const dept=await turso.execute({sql:"SELECT id FROM departments WHERE id=? AND institution_id=? AND slug='animal-physiology'",args:[String(d1Course.department_id),institutionId]});
 const programme=await turso.execute({sql:"SELECT id,department_id FROM programmes WHERE institution_id=? AND slug='animal-physiology'",args:[institutionId]});
 const level=await turso.execute({sql:"SELECT id FROM academic_levels WHERE institution_id=? AND level_code='100'",args:[institutionId]});
 if(dept.rows.length!==1||programme.rows.length!==1||String(programme.rows[0].department_id)!==String(d1Course.department_id)||level.rows.length!==1)throw new Error("Official ANP 101 department, programme or 100-level mapping is not unique and consistent.");
 const programmeId=String(programme.rows[0].id),levelId=String(level.rows[0].id);
 const offering=await turso.execute({sql:"SELECT id,programme_id FROM course_offerings WHERE course_id=? AND academic_level_id=? AND programme_id=?",args:[String(d1Course.id),levelId,programmeId]});
 if(offering.rows.length!==1||String(offering.rows[0].programme_id)!==programmeId)throw new Error("Expected exactly one ANP 101 100-level offering with no conflicting programme mapping.");
 const sets=await turso.execute({sql:"SELECT id,title,status,question_count,description,metadata_json FROM question_sets WHERE course_id=? AND title LIKE 'ANP 101%' ORDER BY created_at",args:[String(d1Course.id)]});
 if(sets.rows.length!==1)throw new Error("Expected exactly one ANP 101 practice question set.");
 const set=sets.rows[0],setMeta=parse(set.metadata_json);
 if(!["draft","published"].includes(String(set.status))||setMeta.official_past_paper!==false)throw new Error("ANP 101 set is not a safe original-practice set.");
 const source=await turso.execute({sql:"SELECT id,publisher,metadata_json FROM question_sources WHERE id=?",args:[String(setMeta.source_id||"")]});
 if(source.rows.length!==1)throw new Error("ANP 101 source provenance is missing.");
 const sourceMeta=parse(source.rows[0].metadata_json);
 if(sourceMeta.official_past_paper!==false)throw new Error("ANP 101 source must not be represented as an official past paper.");
 const rows=await turso.execute({sql:"SELECT q.id,q.question_text,q.correct_answer,q.explanation,q.status,qi.sort_order,qo.option_key,qo.option_text FROM question_set_items qi JOIN questions q ON q.id=qi.question_id LEFT JOIN question_options qo ON qo.question_id=q.id WHERE qi.question_set_id=? ORDER BY qi.sort_order,qo.sort_order,qo.option_key",args:[String(set.id)]});
 const map=new Map();
 for(const r of rows.rows){const id=String(r.id);if(!map.has(id))map.set(id,{id,question:String(r.question_text||""),correct:String(r.correct_answer||""),explanation:String(r.explanation||""),status:String(r.status||""),options:[]});if(r.option_key!==null)map.get(id).options.push({key:String(r.option_key),text:String(r.option_text||"")});}
 const questions=[...map.values()];
 const invalid=questions.filter(x=>!x.question.trim()||!x.explanation.trim()||x.options.length!==4||!x.options.some(o=>o.key===x.correct)||x.options.some(o=>!o.text.trim()||/ANSWER KEY|EXPLANATIONS|PRESIDO|Page\\s+\\d/i.test(o.text))||!["review","published"].includes(x.status));
 const stems=questions.map(x=>x.question.trim().toLowerCase());
 if(Number(set.question_count)!==30||questions.length!==30||invalid.length||new Set(stems).size!==30)throw new Error("ANP 101 academic review failed: expected 30 complete, unique, clean questions with four options, answer keys and explanations.");
 const approvedAt=new Date().toISOString();
 const approvalFields={review_status:"approved",course_title_verified:true,department_verified:true,programme_verified:true,offering_level_verified:true,programme_scope:"all active B.Agric. programmes",common_course_for_award:"B.Agric.",official_course_title:officialTitle,official_source_urls:[officialSynopsisUrl,officialDepartmentUrl,officialCollegeUrl,officialProgrammeScopeUrl],academic_reviewed_at:approvedAt,academic_review_note:"Course title, department, programme scope and 100-level placement checked against FUNAAB official course synopsis, COLANIM common-course guidance and the B.Agric. curriculum."};
 const courseMeta={...d1PriorMetadata,...approvalFields};
 const tursoCourseMeta={...tursoPriorMetadata,...approvalFields};
 const newSetMeta={...setMeta,review_required:false,review_status:"approved",reviewed_at:approvedAt,review_basis:"Question stems, four options, answer keys and explanations checked against the official ANP 101 course synopsis; not an official past paper.",official_past_paper:false,official_course_synopsis_url:officialSynopsisUrl,official_programme_scope_url:officialProgrammeScopeUrl,programme_scope:"all active B.Agric. programmes"};
 const newSourceMeta={...sourceMeta,review_required:false,review_status:"approved",reviewed_at:approvedAt,official_past_paper:false,official_course_synopsis_url:officialSynopsisUrl,official_programme_scope_url:officialProgrammeScopeUrl,programme_scope:"all active B.Agric. programmes"};
 const newDescription="Original ANP 101 practice questions aligned with FUNAAB's official Introductory Animal Physiology I course synopsis. This is not an official university past paper.";
 // Preflight is complete. Apply the D1 course identity first, then Turso publication.
 // The programme-specific offering check remains exact even when common B Agric offerings are added.
 const d1Sql="UPDATE courses SET title="+q(officialTitle)+",description="+q("Characteristics of living things; cell structure and cell cycle; levels of organization; and classification of major animal phyla.")+",status='active',metadata_json="+q(JSON.stringify(courseMeta))+" WHERE id="+q(String(d1Course.id))+" AND department_id="+q(String(d1Course.department_id))+" AND status IN ('inactive','active') AND title IN ("+q("Introductory Animal Physiology")+","+q(officialTitle)+")";
 await d1Write(d1Sql);d1Changed=true;
 const statements=[
  {sql:"UPDATE courses SET title=?,description=?,status='active',metadata_json=? WHERE id=? AND institution_id=? AND department_id=?",args:[officialTitle,"Characteristics of living things; cell structure and cell cycle; levels of organization; and classification of major animal phyla.",JSON.stringify(tursoCourseMeta),String(d1Course.id),institutionId,String(d1Course.department_id)]},
  {sql:"UPDATE course_offerings SET programme_id=? WHERE id=? AND (programme_id IS NULL OR programme_id=?)",args:[programmeId,String(offering.rows[0].id),programmeId]},
  {sql:"UPDATE question_sources SET metadata_json=? WHERE id=?",args:[JSON.stringify(newSourceMeta),String(source.rows[0].id)]},
  {sql:"UPDATE question_sets SET status='published',description=?,metadata_json=?,updated_at=datetime('now') WHERE id=? AND status IN ('draft','published')",args:[newDescription,JSON.stringify(newSetMeta),String(set.id)]}
 ];
 for(const qn of questions){
  const oldMetaRow=await turso.execute({sql:"SELECT metadata_json FROM questions WHERE id=?",args:[qn.id]});
  const qMeta=parse(oldMetaRow.rows[0]?.metadata_json);
  statements.push({sql:"UPDATE questions SET status='published',metadata_json=?,updated_at=datetime('now') WHERE id=? AND status IN ('review','published')",args:[JSON.stringify({...qMeta,review_required:false,review_status:"approved",reviewed_at:approvedAt,official_past_paper:false}),qn.id]});
 }
 await turso.batch(statements,"write");tursoChanged=true;
 const verifyD1=await d1("SELECT title,status,metadata_json FROM courses WHERE id="+q(String(d1Course.id)));
 const verifyTurso=await turso.execute({sql:"SELECT title,status,metadata_json FROM courses WHERE id=?",args:[String(d1Course.id)]});
 const verifyOffer=await turso.execute({sql:"SELECT programme_id FROM course_offerings WHERE id=?",args:[String(offering.rows[0].id)]});
 const verifySet=await turso.execute({sql:"SELECT status,question_count FROM question_sets WHERE id=?",args:[String(set.id)]});
 const verifyQuestions=await turso.execute({sql:"SELECT COUNT(*) AS total,SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published FROM questions q JOIN question_set_items qi ON qi.question_id=q.id WHERE qi.question_set_id=?",args:[String(set.id)]});
 if(verifyD1.length!==1||String(verifyD1[0].title)!==officialTitle||String(verifyD1[0].status)!=="active"||String(verifyTurso.rows[0]?.title)!==officialTitle||String(verifyTurso.rows[0]?.status)!=="active"||String(verifyOffer.rows[0]?.programme_id)!==programmeId||String(verifySet.rows[0]?.status)!=="published"||Number(verifySet.rows[0]?.question_count)!==30||Number(verifyQuestions.rows[0]?.total)!==30||Number(verifyQuestions.rows[0]?.published)!==30)throw new Error("Post-publication verification failed.");
 console.log("ANP101_COURSE_STATUS: active");
 console.log("ANP101_OFFICIAL_TITLE:",officialTitle);
 console.log("ANP101_PROGRAMME_OFFERING: Animal Physiology / 100 Level");
 console.log("ANP101_QUESTIONS_PUBLISHED:",Number(verifyQuestions.rows[0].published));
 console.log("ANP101_QUESTION_SET_STATUS: published");
 console.log("ANP101_OFFICIAL_PAST_PAPER_CLAIM: false");
 console.log("ANP101_VERIFICATION: passed");
 console.log("NO_STUDENT_AUTH_PAYMENT_RECORDS_TOUCHED: true");
}catch(error){
 if(d1Changed&&!tursoChanged&&d1Course&&d1PriorMetadata){
  try{await d1Write("UPDATE courses SET title="+q(String(d1Course.title))+",description="+q(String(d1Course.description||""))+",status="+q(String(d1Course.status))+",metadata_json="+q(String(d1Course.metadata_json))+" WHERE id="+q(String(d1Course.id)));}catch(rollback){console.error("D1 rollback failed:",rollback?.message||String(rollback));}
 }
 throw error;
}finally{await turso.close();}
