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
try{
 const course=await db.execute({sql:"SELECT id,title FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='PRM 263'"});
 if(course.rows.length!==1)throw new Error("Expected exactly one FUNAAB PRM 263 course.");
 const courseId=String(course.rows[0].id);
 const material=await db.execute({sql:"SELECT id,title,storage_key,source_etag FROM course_materials WHERE course_id=? AND title LIKE '%PRM263%' AND status='pending_review' ORDER BY title LIMIT 1",args:[courseId]});
 if(material.rows.length!==1)throw new Error("Expected exactly one linked PRM 263 question PDF.");
 const sourceMaterial=material.rows[0],response=await fetch(base+"/"+encodeURIComponent(String(sourceMaterial.storage_key)),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
 if(!response.ok)throw new Error("R2 PDF fetch failed: HTTP "+response.status);
 const pdf=await pdfParse(Buffer.from(await response.arrayBuffer()));
 const text=String(pdf.text||"").replace(/\r/g,"");
 const answerAt=text.search(/^\s*001\.\s*Answer:/im);
 if(answerAt<0)throw new Error("Could not locate the numbered answer section.");
 const questionText=text.slice(0,answerAt),answerText=text.slice(answerAt);
 const questions=new Map();let current=null,currentOption=null;
 for(const raw of questionText.split("\n")){
  const line=raw.trim();if(!line||/^PRESIDO OF FUNAAB|^ANTICIPATE PRESIDO|^Page \d+/i.test(line))continue;
  const qm=line.match(/^(\d{1,3})\.\s*(.+)$/);
  if(qm){const n=Number(qm[1]);if(n>=1&&n<=100){current={n,stem:clean(qm[2]),options:{}};questions.set(n,current);currentOption=null;continue;}}
  const om=line.match(/^([A-D])[.)]\s*(.+)$/i);
  if(om&&current){const key=om[1].toUpperCase();current.options[key]=clean(om[2]);currentOption=key;continue;}
  if(current){if(currentOption)current.options[currentOption]=clean(current.options[currentOption]+" "+line);else current.stem=clean(current.stem+" "+line);}
 }
 const answers=new Map();let answer=null,collectExplanation=false;
 for(const raw of answerText.split("\n")){
  const line=raw.trim();if(!line||/^PRESIDO OF FUNAAB|^ANTICIPATE PRESIDO|^Page \d+/i.test(line))continue;
  const am=line.match(/^(\d{1,3})\.\s*Answer:\s*([A-D])\s*[-–—:]?\s*(.*)$/i);
  if(am){answer={n:Number(am[1]),key:am[2].toUpperCase(),answerText:clean(am[3]),explanation:""};answers.set(answer.n,answer);collectExplanation=false;continue;}
  if(/^Explanation:/i.test(line)&&answer){answer.explanation=clean(line.replace(/^Explanation:\s*/i,""));collectExplanation=true;continue;}
  if(answer&&collectExplanation)answer.explanation=clean(answer.explanation+" "+line);
 }
 const list=[...questions.values()].sort((a,b)=>a.n-b.n);
 if(list.length!==100||answers.size!==100)throw new Error("Expected 100 questions and 100 answer keys; got "+list.length+" and "+answers.size+".");
 for(let i=1;i<=100;i++){
  const q=questions.get(i),a=answers.get(i);
  if(!q||!a||Object.keys(q.options).length!==4||!q.stem||!a.explanation||!q.options[a.key])throw new Error("Incomplete question/answer record at item "+i);
  if(/PRESIDO OF FUNAAB|Page \d+/i.test(a.explanation))throw new Error("Page header/footer leaked into explanation at item "+i);
  const expected=clean(q.options[a.key]).toLowerCase().replace(/[^a-z0-9]/g,"");
  const given=clean(a.answerText).toLowerCase().replace(/[^a-z0-9]/g,"");
  if(given.length>12&&!expected.includes(given)&&!given.includes(expected.slice(0,Math.min(20,expected.length))))throw new Error("Answer text does not match option "+a.key+" at item "+i);
 }
 const sourceId="src_prm263_r2_"+hash(String(sourceMaterial.storage_key));
 const setId="set_prm263_r2_"+hash(String(sourceMaterial.storage_key));
 const existing=await db.execute({sql:"SELECT id,question_count,status FROM question_sets WHERE id=?",args:[setId]});
 if(existing.rows.length&&String(existing.rows[0].status)!=="draft")throw new Error("Existing question set is no longer draft; refusing to modify.");
 await db.execute({sql:"INSERT OR IGNORE INTO question_sources (id,source_type,title,institution_id,publisher,source_reference,metadata_json) VALUES (?,'other',?,(SELECT id FROM institutions WHERE slug='funaab'),'PRESIDO',?,?)",args:[sourceId,"PRM 263 original practice question pack",String(sourceMaterial.storage_key),JSON.stringify({source_material_id:String(sourceMaterial.id),source_etag:String(sourceMaterial.source_etag||""),classification:"original_practice_questions",official_past_paper:false,review_required:true})]});
 await db.execute({sql:"INSERT OR IGNORE INTO question_sets (id,course_id,set_type,title,description,question_count,status,metadata_json) VALUES (?,?,'practice',?,?,100,'draft',?)",args:[setId,courseId,"PRM 263 — Pasture Management (100 practice questions)","Original practice questions based on the supplied PRM 263 PowerPoint note. This is not a verified official past paper. Requires academic review before publication.",JSON.stringify({source_id:sourceId,source_material_id:String(sourceMaterial.id),review_required:true,official_past_paper:false})]});
 const existingQuestions=await db.execute({sql:"SELECT id,question_text,correct_answer,explanation FROM questions WHERE course_id=? AND source_id=?",args:[courseId,sourceId]});
 if(existingQuestions.rows.length&&existingQuestions.rows.length!==100)throw new Error("Partial pre-existing question set detected; refusing to overwrite.");
 if(existingQuestions.rows.length===0){
  const statements=[];
  for(const q of list){
   const a=answers.get(q.n),qid="q_prm263_r2_"+String(q.n).padStart(3,"0")+"_"+hash(String(sourceMaterial.storage_key));
   statements.push({sql:"INSERT INTO questions (id,course_id,source_id,question_type,question_text,correct_answer,explanation,status,metadata_json) VALUES (?,?,?,'multiple_choice',?,?,?,'review',?)",args:[qid,courseId,sourceId,q.stem,a.key,a.explanation,JSON.stringify({source_material_id:String(sourceMaterial.id),source_question_number:q.n,source_storage_key:String(sourceMaterial.storage_key),review_required:true})]});
   for(const key of ["A","B","C","D"])statements.push({sql:"INSERT INTO question_options (id,question_id,option_key,option_text,sort_order) VALUES (?,?,?,?,?)",args:["qo_"+qid+"_"+key,qid,key,q.options[key],["A","B","C","D"].indexOf(key)]});
   statements.push({sql:"INSERT INTO question_set_items (question_set_id,question_id,sort_order,marks) VALUES (?,?,?,1)",args:[setId,qid,q.n-1]});
  }
  for(let i=0;i<statements.length;i+=80)await db.batch(statements.slice(i,i+80),"write");
 }
 const verify=await db.execute({sql:"SELECT COUNT(*) AS n FROM questions WHERE course_id=? AND source_id=?",args:[courseId,sourceId]});
 const options=await db.execute({sql:"SELECT COUNT(*) AS n FROM question_options o JOIN questions q ON q.id=o.question_id WHERE q.course_id=? AND q.source_id=?",args:[courseId,sourceId]});
 const items=await db.execute({sql:"SELECT COUNT(*) AS n FROM question_set_items WHERE question_set_id=?",args:[setId]});
 if(Number(verify.rows[0].n)!==100||Number(options.rows[0].n)!==400||Number(items.rows[0].n)!==100)throw new Error("Post-import verification mismatch.");
 await db.execute({sql:"UPDATE question_sets SET question_count=100,updated_at=datetime('now') WHERE id=? AND status='draft'",args:[setId]});
 await db.execute({sql:"INSERT OR IGNORE INTO content_import_batches (id,source_system,source_reference,status,records_seen,records_imported,records_skipped,started_at,completed_at,metadata_json) VALUES (?,?,?,'completed',100,100,0,?,?,?)",args:["prm263_question_pack_v1","cloudflare_r2",String(sourceMaterial.storage_key),new Date().toISOString(),new Date().toISOString(),JSON.stringify({course_code:"PRM 263",questions:100,options:400,question_set_id:setId,source_id:sourceId,question_status:"review",set_status:"draft"})]});
 console.log("PRM263_QUESTIONS_IMPORTED:",Number(verify.rows[0].n));
 console.log("PRM263_OPTIONS_IMPORTED:",Number(options.rows[0].n));
 console.log("PRM263_QUESTION_SET_ITEMS:",Number(items.rows[0].n));
 console.log("QUESTION_SET_STATUS: draft");
 console.log("QUESTION_STATUS: review");
 console.log("OFFICIAL_PAST_PAPER_CLAIM: false");
 console.log("ANSWER_AND_EXPLANATION_VALIDATION: 100 of 100 passed");
 console.log("NO_STUDENT_AUTH_PAYMENT_DATA_TOUCHED: true");
}finally{await db.close();}
