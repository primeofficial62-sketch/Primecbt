import {createClient} from "@libsql/client";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
const require=createRequire(import.meta.url),pdfParse=require("pdf-parse");
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!accountId||!apiToken||!url||!url.startsWith("libsql://")||!authToken)throw new Error("Missing credentials.");
const db=createClient({url,authToken}),base="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/prime-cbt-pdfs/objects";
const clean=s=>String(s||"").replace(/\s+/g," ").trim();
const hash=s=>createHash("sha256").update(s).digest("hex").slice(0,24);
try{
 const course=await db.execute({sql:"SELECT id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='MTS 101'"});
 if(course.rows.length!==1)throw new Error("Expected exactly one MTS 101 course.");
 const courseId=String(course.rows[0].id);
 const material=await db.execute({sql:"SELECT id,title,storage_key,source_etag FROM course_materials WHERE course_id=? AND title LIKE '%MTS 101%' AND status='pending_review' ORDER BY title LIMIT 1",args:[courseId]});
 if(material.rows.length!==1)throw new Error("Expected exactly one MTS 101 question PDF.");
 const sourceMaterial=material.rows[0],response=await fetch(base+"/"+encodeURIComponent(String(sourceMaterial.storage_key)),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
 if(!response.ok)throw new Error("R2 PDF fetch failed: HTTP "+response.status);
 const pdf=await pdfParse(Buffer.from(await response.arrayBuffer()));
 const text=String(pdf.text||"").replace(/\r/g,"");
 const keyAt=text.search(/^Section B: Answer Key/im);
 if(keyAt<0)throw new Error("MTS 101 answer key heading missing.");
 const questionText=text.slice(0,keyAt),keyText=text.slice(keyAt);
 const questions=new Map();let current=null,currentOption=null;
 const consume=fragment=>{
  if(!current||!fragment.trim())return;
  const re=/\(([A-D])\)\s*/g,markers=[...fragment.matchAll(re)];
  if(!markers.length){if(currentOption)current.options[currentOption]=clean((current.options[currentOption]||"")+" "+fragment);else current.stem=clean(current.stem+" "+fragment);return;}
  const prefix=fragment.slice(0,markers[0].index);if(prefix.trim())current.stem=clean(current.stem+" "+prefix);
  for(let i=0;i<markers.length;i++){const key=markers[i][1],start=markers[i].index+markers[i][0].length,end=i+1<markers.length?markers[i+1].index:fragment.length;current.options[key]=clean((current.options[key]||"")+" "+fragment.slice(start,end));currentOption=key;}
 };
 for(const raw of questionText.split("\n")){
  const line=raw.trim();if(!line||/^PRESIDO OF FUNAAB|^ANTICIPATE PRESIDO|^Page \d+/i.test(line))continue;
  const qm=line.match(/^(\d{1,3})\.\s*(.*)$/);
  if(qm){const n=Number(qm[1]);if(n>=1&&n<=100){current={n,stem:"",options:{}};questions.set(n,current);currentOption=null;consume(qm[2]);continue;}}
  consume(line);
 }
 const answers=new Map();
 for(const match of keyText.matchAll(/(\d{1,3})\s*([A-D])/g)){const n=Number(match[1]);if(n>=1&&n<=100)answers.set(n,match[2]);}
 const list=[...questions.values()].sort((a,b)=>a.n-b.n);
 if(list.length!==100||answers.size!==100)throw new Error("Expected 100 questions and answer keys; found "+list.length+" and "+answers.size+".");
 for(let i=1;i<=100;i++){const q=questions.get(i);if(!q||!q.stem||Object.keys(q.options).length!==4||!answers.has(i))throw new Error("Incomplete MTS 101 question "+i);}
 const sourceId="src_mts101_r2_"+hash(String(sourceMaterial.storage_key)),setId="set_mts101_r2_"+hash(String(sourceMaterial.storage_key));
 const existingSet=await db.execute({sql:"SELECT id,status FROM question_sets WHERE id=?",args:[setId]});
 if(existingSet.rows.length&&String(existingSet.rows[0].status)!=="draft")throw new Error("Existing MTS 101 set is no longer draft.");
 await db.execute({sql:"INSERT OR IGNORE INTO question_sources (id,source_type,title,institution_id,publisher,source_reference,metadata_json) VALUES (?,'other',?,(SELECT id FROM institutions WHERE slug='funaab'),'PRESIDO',?,?)",args:[sourceId,"MTS 101 question and answer compilation",String(sourceMaterial.storage_key),JSON.stringify({source_material_id:String(sourceMaterial.id),source_etag:String(sourceMaterial.source_etag||""),classification:"practice_and_past_style_question_compilation",official_past_paper:false,answer_key_included:true,explanations_in_source:false,review_required:true})]});
 await db.execute({sql:"INSERT OR IGNORE INTO question_sets (id,course_id,set_type,title,description,question_count,status,metadata_json) VALUES (?,?,'practice',?,?,100,'draft',?)",args:[setId,courseId,"MTS 101 — Algebra and Trigonometry (100 practice questions)","Practice and past-style questions with an answer key. Not verified as an official past paper. The source does not provide explanations; academic review is required before publication.",JSON.stringify({source_id:sourceId,source_material_id:String(sourceMaterial.id),review_required:true,official_past_paper:false,explanations_in_source:false})]});
 const existing=await db.execute({sql:"SELECT id FROM questions WHERE course_id=? AND source_id=?",args:[courseId,sourceId]});
 if(existing.rows.length&&existing.rows.length!==100)throw new Error("Partial MTS 101 question import detected; refusing to overwrite.");
 if(existing.rows.length===0){
  const statements=[];
  for(const q of list){const qid="q_mts101_r2_"+String(q.n).padStart(3,"0")+"_"+hash(String(sourceMaterial.storage_key));
   statements.push({sql:"INSERT INTO questions (id,course_id,source_id,question_type,question_text,correct_answer,status,metadata_json) VALUES (?,?,?,'multiple_choice',?,?,'review',?)",args:[qid,courseId,sourceId,q.stem,answers.get(q.n),JSON.stringify({source_material_id:String(sourceMaterial.id),source_question_number:q.n,source_storage_key:String(sourceMaterial.storage_key),review_required:true})]});
   for(const key of["A","B","C","D"])statements.push({sql:"INSERT INTO question_options (id,question_id,option_key,option_text,sort_order) VALUES (?,?,?,?,?)",args:["qo_"+qid+"_"+key,qid,key,q.options[key],["A","B","C","D"].indexOf(key)]});
   statements.push({sql:"INSERT INTO question_set_items (question_set_id,question_id,sort_order,marks) VALUES (?,?,?,1)",args:[setId,qid,q.n-1]});
  }
  for(let i=0;i<statements.length;i+=80)await db.batch(statements.slice(i,i+80),"write");
 }
 const qCount=await db.execute({sql:"SELECT COUNT(*) AS n FROM questions WHERE course_id=? AND source_id=?",args:[courseId,sourceId]});
 const oCount=await db.execute({sql:"SELECT COUNT(*) AS n FROM question_options o JOIN questions q ON q.id=o.question_id WHERE q.course_id=? AND q.source_id=?",args:[courseId,sourceId]});
 const iCount=await db.execute({sql:"SELECT COUNT(*) AS n FROM question_set_items WHERE question_set_id=?",args:[setId]});
 if(Number(qCount.rows[0].n)!==100||Number(oCount.rows[0].n)!==400||Number(iCount.rows[0].n)!==100)throw new Error("Post-import MTS 101 verification mismatch.");
 await db.execute({sql:"UPDATE question_sets SET question_count=100,updated_at=datetime('now') WHERE id=? AND status='draft'",args:[setId]});
 await db.execute({sql:"INSERT OR IGNORE INTO content_import_batches (id,source_system,source_reference,status,records_seen,records_imported,records_skipped,started_at,completed_at,metadata_json) VALUES (?,?,?,'completed',100,100,0,?,?,?)",args:["mts101_question_pack_v1","cloudflare_r2",String(sourceMaterial.storage_key),new Date().toISOString(),new Date().toISOString(),JSON.stringify({course_code:"MTS 101",questions:100,options:400,question_set_id:setId,source_id:sourceId,question_status:"review",set_status:"draft"})]});
 console.log("MTS101_QUESTIONS_IMPORTED:",Number(qCount.rows[0].n));
 console.log("MTS101_OPTIONS_IMPORTED:",Number(oCount.rows[0].n));
 console.log("MTS101_QUESTION_SET_ITEMS:",Number(iCount.rows[0].n));
 console.log("QUESTION_SET_STATUS: draft");
 console.log("QUESTION_STATUS: review");
 console.log("EXPLANATIONS_IN_SOURCE: false");
 console.log("OFFICIAL_PAST_PAPER_CLAIM: false");
 console.log("QUESTION_AND_ANSWER_KEY_VALIDATION: 100 of 100 passed");
 console.log("NO_STUDENT_AUTH_PAYMENT_DATA_TOUCHED: true");
}finally{await db.close();}
