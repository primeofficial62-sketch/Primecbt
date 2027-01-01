import {createClient} from "@libsql/client";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
const require=createRequire(import.meta.url),pdfParse=require("pdf-parse");
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!accountId||!apiToken||!url||!url.startsWith("libsql://")||!authToken)throw new Error("Missing required credentials.");
const db=createClient({url,authToken});
const base="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/prime-cbt-pdfs/objects";
const clean=s=>String(s||"").replace(/\s+/g," ").trim();
const hash=s=>createHash("sha256").update(s).digest("hex").slice(0,24);
const packs=[
 {code:"AGX 211",expected:100,match:["%AGX 211%","%AGX211%","%AGX_211%"],publisher:"PRESIDO",title:"AGX 211 — Introduction to Human Resource Management (100 practice questions)",description:"Original past-question-style practice questions prepared from the supplied AGX 211 note. Not an official university past paper."},
 {code:"ANP 101",expected:30,match:["%30Q CBT%","%MR JOGGERS%"],publisher:"MR JOGGERS",title:"ANP 101 — Introductory Animal Physiology (30 CBT practice questions)",description:"Practice questions from the supplied ANP 101 CBT PDF. Requires academic review before publication."}
];
function parseQuestionSection(text,expected){
 const questions=new Map();let current=null,currentOption=null;
 for(const raw of text.split("\n")){
  const line=clean(raw.replace(/\s*ANSWER\s+KEY\s*&\s*EXPLANATIONS.*$/i,""));
  if(!line||/^PRESIDO OF FUNAAB|^ANTICIPATE PRESIDO|^MR JOGGERS|^Page\s+\d+/i.test(line)||/^SECTION\s+[A-Z]\s*:/i.test(line))continue;
  const qm=line.match(/^(\d{1,3})[.)]\s*(.+)$/);
  if(qm){const n=Number(qm[1]);if(n>=1&&n<=expected){current={n,stem:clean(qm[2]),options:{}};questions.set(n,current);currentOption=null;continue;}}
  const om=line.match(/^([A-D])[.)]\s*(.+)$/i);
  if(om&&current){const key=om[1].toUpperCase();current.options[key]=clean(om[2]);currentOption=key;continue;}
  if(current){if(currentOption)current.options[currentOption]=clean(current.options[currentOption]+" "+line);else current.stem=clean(current.stem+" "+line);}
 }
 return questions;
}
function parseAnswerSection(text,expected){
 const answers=new Map();let current=null,collect=false;
 for(const raw of text.split("\n")){
  const line=raw.trim();
  if(!line||/^PRESIDO OF FUNAAB|^ANTICIPATE PRESIDO|^MR JOGGERS|^Page\s+\d+/i.test(line))continue;
  const am=line.match(/^(\d{1,3})[.)]\s*(?:Answer\s*:\s*)?([A-D])\s*[-–—:]?\s*(.*)$/i);
  if(am){const n=Number(am[1]);if(n>=1&&n<=expected){current={n,key:am[2].toUpperCase(),answerText:clean(am[3]),explanation:clean(am[3])};answers.set(n,current);collect=true;continue;}}
  if(/^Explanation\s*:/i.test(line)&&current){current.explanation=clean(line.replace(/^Explanation\s*:\s*/i,""));collect=true;continue;}
  if(current&&collect)current.explanation=clean(current.explanation+" "+line);
 }
 return answers;
}
try{
 const institution=await db.execute("SELECT id FROM institutions WHERE slug='funaab'");
 if(institution.rows.length!==1)throw new Error("Expected exactly one FUNAAB institution in Turso.");
 for(const pack of packs){
  const course=await db.execute({sql:"SELECT id,title FROM courses WHERE institution_id=? AND course_code=?",args:[String(institution.rows[0].id),pack.code]});
  if(course.rows.length!==1)throw new Error("Expected exactly one FUNAAB "+pack.code+" course.");
  const courseId=String(course.rows[0].id);
  const likeParts=pack.match.map(()=>"(title LIKE ? OR storage_key LIKE ?)").join(" OR ");
  const args=pack.match.flatMap(pattern=>[pattern,pattern]);
  const material=await db.execute({sql:"SELECT id,title,storage_key,source_etag,status,course_id FROM course_materials WHERE status='pending_review' AND ("+likeParts+") ORDER BY title LIMIT 2",args});
  if(material.rows.length!==1)throw new Error("Expected exactly one pending R2 PDF for "+pack.code+"; found "+material.rows.length+": "+JSON.stringify(material.rows.map(row=>({title:row.title,storage_key:row.storage_key}))));
  const sourceMaterial=material.rows[0];
  if(sourceMaterial.course_id&&String(sourceMaterial.course_id)!==courseId)throw new Error("Source PDF is linked to a different course for "+pack.code);
  const response=await fetch(base+"/"+encodeURIComponent(String(sourceMaterial.storage_key)),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw new Error("R2 PDF fetch failed for "+pack.code+": HTTP "+response.status);
  const pdf=await pdfParse(Buffer.from(await response.arrayBuffer()));
  const raw=String(pdf.text||"").replace(/\r/g,"");
  const answerStart=raw.search(/^[ ]*0*1[.)]?[ ]*(?:Answer[ ]*:[ ]*)?[A-D](?:[ ]*[-–—:][ ]*.*)?[ ]*$/im);
  if(answerStart<0)throw new Error("Could not locate numbered answer key for "+pack.code);
  const questionText=raw.slice(0,answerStart),answerText=raw.slice(answerStart);
  const questions=parseQuestionSection(questionText,pack.expected);
  const answers=parseAnswerSection(answerText,pack.expected);
  if(questions.size!==pack.expected||answers.size!==pack.expected)throw new Error(pack.code+" preflight expected "+pack.expected+" questions and answer keys; found "+questions.size+" and "+answers.size);
  for(let n=1;n<=pack.expected;n++){
   const q=questions.get(n),a=answers.get(n);
   if(!q||!a||Object.keys(q.options).length!==4||!q.stem||!q.options[a.key])throw new Error(pack.code+" incomplete item "+n);
   if(/PRESIDO OF FUNAAB|Page\s+\d+/i.test(a.explanation))throw new Error(pack.code+" page header/footer leaked into answer explanation "+n);

  }
  const sourceId="src_r2_"+normCode(pack.code)+"_"+hash(String(sourceMaterial.storage_key));
  const setId="set_r2_"+normCode(pack.code)+"_"+hash(String(sourceMaterial.storage_key));
  const existingSet=await db.execute({sql:"SELECT id,status FROM question_sets WHERE id=?",args:[setId]});
  if(existingSet.rows.length&&String(existingSet.rows[0].status)!=="draft")throw new Error("Existing question set is not draft for "+pack.code+"; refusing to modify.");
  await db.execute({sql:"INSERT OR IGNORE INTO question_sources (id,source_type,title,institution_id,publisher,source_reference,metadata_json) VALUES (?,'other',?,? ,?,?,?)",args:[sourceId,pack.title,String(institution.rows[0].id),pack.publisher,String(sourceMaterial.storage_key),JSON.stringify({source_material_id:String(sourceMaterial.id),source_etag:String(sourceMaterial.source_etag||""),classification:"original_practice_questions",official_past_paper:false,review_required:true})]});
  await db.execute({sql:"INSERT OR IGNORE INTO question_sets (id,course_id,set_type,title,description,question_count,status,metadata_json) VALUES (?,?,'practice',?,?,?,'draft',?)",args:[setId,courseId,pack.title,pack.description,pack.expected,JSON.stringify({source_id:sourceId,source_material_id:String(sourceMaterial.id),review_required:true,official_past_paper:false})]});
  const existing=await db.execute({sql:"SELECT COUNT(*) AS n FROM questions WHERE course_id=? AND source_id=?",args:[courseId,sourceId]});
  const existingCount=Number(existing.rows[0]?.n||0);
  if(existingCount!==0&&existingCount!==pack.expected)throw new Error("Partial pre-existing question set detected for "+pack.code+"; refusing to overwrite.");
  if(existingCount===0){
   const statements=[];
   for(let n=1;n<=pack.expected;n++){
    const q=questions.get(n),a=answers.get(n),qid="q_r2_"+normCode(pack.code)+"_"+String(n).padStart(3,"0")+"_"+hash(String(sourceMaterial.storage_key));
    statements.push({sql:"INSERT INTO questions (id,course_id,source_id,question_type,question_text,correct_answer,explanation,status,metadata_json) VALUES (?,?,?,'multiple_choice',?,?,?,'review',?)",args:[qid,courseId,sourceId,q.stem,a.key,a.explanation||null,JSON.stringify({source_material_id:String(sourceMaterial.id),source_question_number:n,source_storage_key:String(sourceMaterial.storage_key),review_required:true})]});
    for(const key of ["A","B","C","D"])statements.push({sql:"INSERT INTO question_options (id,question_id,option_key,option_text,sort_order) VALUES (?,?,?,?,?)",args:["qo_"+qid+"_"+key,qid,key,q.options[key],["A","B","C","D"].indexOf(key)]});
    statements.push({sql:"INSERT INTO question_set_items (question_set_id,question_id,sort_order,marks) VALUES (?,?,?,1)",args:[setId,qid,n-1]});
   }
   for(let i=0;i<statements.length;i+=80)await db.batch(statements.slice(i,i+80),"write");
  }
  if(pack.code==="ANP 101"){
   const lastQuestionId="q_r2_ANP101_030_"+hash(String(sourceMaterial.storage_key));
   const expectedLastOption=questions.get(30)?.options?.D;
   if(expectedLastOption!=="Animal physiology")throw new Error("ANP 101 final option did not parse cleanly; refusing content repair.");
   await db.execute({sql:"UPDATE question_options SET option_text=? WHERE question_id=? AND option_key='D' AND option_text='Animal physiology ANSWER KEY & EXPLANATIONS'",args:[expectedLastOption,lastQuestionId]});
  }
  const verify=await db.execute({sql:"SELECT COUNT(*) AS n FROM questions WHERE course_id=? AND source_id=?",args:[courseId,sourceId]});
  const options=await db.execute({sql:"SELECT COUNT(*) AS n FROM question_options o JOIN questions q ON q.id=o.question_id WHERE q.course_id=? AND q.source_id=?",args:[courseId,sourceId]});
  const items=await db.execute({sql:"SELECT COUNT(*) AS n FROM question_set_items WHERE question_set_id=?",args:[setId]});
  if(Number(verify.rows[0].n)!==pack.expected||Number(options.rows[0].n)!==pack.expected*4||Number(items.rows[0].n)!==pack.expected)throw new Error("Post-import verification mismatch for "+pack.code);
  await db.execute({sql:"UPDATE question_sets SET question_count=?,updated_at=datetime('now') WHERE id=? AND status='draft'",args:[pack.expected,setId]});
  await db.execute({sql:"INSERT OR IGNORE INTO content_import_batches (id,source_system,source_reference,status,records_seen,records_imported,records_skipped,started_at,completed_at,metadata_json) VALUES (?,?,?,'completed',?,?,0,?,?,?)",args:["r2_"+normCode(pack.code)+"_practice_v1","cloudflare_r2",String(sourceMaterial.storage_key),pack.expected,pack.expected,new Date().toISOString(),new Date().toISOString(),JSON.stringify({course_code:pack.code,questions:pack.expected,options:pack.expected*4,question_set_id:setId,source_id:sourceId,question_status:"review",set_status:"draft"})]});
  console.log(pack.code+"_QUESTIONS_IMPORTED:",Number(verify.rows[0].n));
  console.log(pack.code+"_OPTIONS_IMPORTED:",Number(options.rows[0].n));
  console.log(pack.code+"_QUESTION_SET_ITEMS:",Number(items.rows[0].n));
  console.log(pack.code+"_QUESTION_SET_STATUS: draft");
  console.log(pack.code+"_QUESTION_STATUS: review");
  console.log(pack.code+"_OFFICIAL_PAST_PAPER_CLAIM: false");
 }
 console.log("R2_PRACTICE_QUESTION_PACKS_IMPORT_COMPLETE: true");
 console.log("NO_STUDENT_AUTH_PAYMENT_DATA_TOUCHED: true");
}finally{await db.close();}
function normCode(value){return String(value||"").toUpperCase().replace(/[^A-Z0-9]/g,"");}
