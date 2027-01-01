import { createClient } from "@libsql/client";
const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!url||!authToken)throw new Error("Missing Turso credentials.");
const db=createClient({url,authToken});
try{
 const course=await db.execute({sql:"SELECT id,course_code,title,department_id,status,metadata_json FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='ANP 101'"});
 if(course.rows.length!==1)throw new Error("Expected exactly one FUNAAB ANP 101 course.");
 const courseId=String(course.rows[0].id);
 const sets=await db.execute({sql:"SELECT id,title,status,question_count,metadata_json FROM question_sets WHERE course_id=? ORDER BY created_at",args:[courseId]});
 const rows=await db.execute({sql:"SELECT q.id,q.question_text,q.correct_answer,q.explanation,q.status,qo.option_key,qo.option_text,qo.sort_order FROM questions q LEFT JOIN question_options qo ON qo.question_id=q.id WHERE q.course_id=? ORDER BY q.id,qo.sort_order,qo.option_key",args:[courseId]});
 const map=new Map();
 for(const r of rows.rows){const id=String(r.id);if(!map.has(id))map.set(id,{id,question:String(r.question_text||""),correct_answer:String(r.correct_answer||""),explanation:String(r.explanation||""),status:String(r.status||""),options:[]});if(r.option_key!==null)map.get(id).options.push({key:String(r.option_key),text:String(r.option_text||"")});}
 const questions=[...map.values()];
 const missing=questions.filter(q=>!q.question.trim()||q.options.length!==4||!q.options.some(o=>o.key===q.correct_answer)||q.options.some(o=>!o.text.trim()||/ANSWER KEY|EXPLANATIONS|PRESIDO|Page\\s+\\d/i.test(o.text)));
 const duplicateStems=questions.map(q=>q.question.trim().toLowerCase()).filter((v,i,a)=>a.indexOf(v)!==i);
 console.log("ANP101_COURSE:",JSON.stringify(course.rows[0]));
 console.log("ANP101_SETS:",JSON.stringify(sets.rows));
 console.log("ANP101_QUESTION_COUNT:",questions.length);
 console.log("ANP101_STRUCTURAL_ERRORS:",JSON.stringify(missing.map(q=>q.id)));
 console.log("ANP101_DUPLICATE_STEMS:",JSON.stringify(duplicateStems));
 console.log("ANP101_REVIEW_CONTENT:",JSON.stringify(questions));
 console.log("READ_ONLY_NO_WRITES:true");
 if(questions.length!==30||missing.length||duplicateStems.length||questions.some(q=>q.status!=="review"))throw new Error("ANP 101 structural review failed.");
}finally{await db.close();}
