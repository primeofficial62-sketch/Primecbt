import {createClient} from "@libsql/client";
const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!url||!authToken)throw new Error("Missing Turso credentials.");
const db=createClient({url,authToken});
try{
 const institution=await db.execute("SELECT id FROM institutions WHERE slug='funaab'");
 if(institution.rows.length!==1)throw new Error("FUNAAB institution missing or duplicated.");
 const institutionId=String(institution.rows[0].id);
 const course=await db.execute({sql:"SELECT id,status,department_id FROM courses WHERE institution_id=? AND course_code='ANP 101'",args:[institutionId]});
 const level=await db.execute({sql:"SELECT id FROM academic_levels WHERE institution_id=? AND level_code='100'",args:[institutionId]});
 const programmes=await db.execute({sql:"SELECT id,slug,name,award FROM programmes WHERE institution_id=? AND award='B.Agric.' AND status='active' ORDER BY slug",args:[institutionId]});
 if(course.rows.length!==1||String(course.rows[0].status)!=="active"||level.rows.length!==1||programmes.rows.length!==13)throw new Error("ANP 101 common-course prerequisites did not match the verified FUNAAB records.");
 const published=await db.execute({sql:"SELECT COUNT(*) AS n FROM question_sets WHERE course_id=? AND set_type='practice' AND status='published'",args:[String(course.rows[0].id)]});
 if(Number(published.rows[0]?.n)!==1)throw new Error("ANP 101 must have exactly one published practice set before programme offering expansion.");
 const levelId=String(level.rows[0].id),courseId=String(course.rows[0].id);
 const existing=await db.execute({sql:"SELECT DISTINCT programme_id FROM course_offerings WHERE course_id=? AND academic_level_id=? AND programme_id IS NOT NULL",args:[courseId,levelId]});
 const existingIds=new Set(existing.rows.map(r=>String(r.programme_id)));
 const missing=programmes.rows.filter(p=>!existingIds.has(String(p.id)));
 const statements=missing.map(p=>({sql:"INSERT INTO course_offerings (id,course_id,programme_id,academic_level_id,academic_session,semester,is_required) VALUES (?,?,?,?,NULL,NULL,1)",args:["off_funaab_anp101_"+String(p.slug)+"_100",courseId,String(p.id),levelId]}));
 if(statements.length)await db.batch(statements,"write");
 // Remove only the exact deterministic duplicate created by the first additive pass;
 // preserve the pre-existing canonical offering row.
 for(const p of programmes.rows){
  const deterministicId="off_funaab_anp101_"+String(p.slug)+"_100";
  const same=await db.execute({sql:"SELECT id FROM course_offerings WHERE course_id=? AND programme_id=? AND academic_level_id=? AND academic_session IS NULL AND semester IS NULL ORDER BY id",args:[courseId,String(p.id),levelId]});
  if(same.rows.length>1){
   const owned=same.rows.filter(r=>String(r.id)===deterministicId);
   const keep=same.rows.filter(r=>String(r.id)!==deterministicId);
   if(owned.length!==1||keep.length!==1)throw new Error("Unexpected duplicate offering for "+p.slug+"; no row was deleted.");
   await db.execute({sql:"DELETE FROM course_offerings WHERE id=? AND course_id=? AND programme_id=? AND academic_level_id=? AND academic_session IS NULL AND semester IS NULL AND EXISTS (SELECT 1 FROM course_offerings k WHERE k.id<>? AND k.course_id=? AND k.programme_id=? AND k.academic_level_id=? AND k.academic_session IS NULL AND k.semester IS NULL)",args:[deterministicId,courseId,String(p.id),levelId,deterministicId,courseId,String(p.id),levelId]});
  }
 }
 const verify=await db.execute({sql:"SELECT co.programme_id,p.slug,p.award,al.level_code,co.is_required,COUNT(*) OVER (PARTITION BY co.programme_id) AS duplicate_count FROM course_offerings co JOIN programmes p ON p.id=co.programme_id JOIN academic_levels al ON al.id=co.academic_level_id WHERE co.course_id=? AND al.level_code='100' ORDER BY p.slug",args:[courseId]});
 const correct=verify.rows.length===13&&new Set(verify.rows.map(r=>String(r.programme_id))).size===13&&verify.rows.every(r=>String(r.award)==="B.Agric."&&String(r.level_code)==="100"&&Number(r.is_required)===1&&Number(r.duplicate_count)===1);
 if(!correct)throw new Error("ANP 101 B.Agric. offering verification failed.");
 console.log("ANP101_COMMON_COURSE_SCOPE: all 13 active B.Agric. programmes");
 console.log("ANP101_100_LEVEL_REQUIRED_OFFERINGS:",verify.rows.length);
 console.log("ANP101_PROGRAMMES:",JSON.stringify(verify.rows.map(r=>r.slug)));
 console.log("READ_ONLY_VERIFICATION_AFTER_ADDITIVE_INSERT: passed");
 console.log("NO_EXISTING_COURSES_QUESTIONS_STUDENT_RECORDS_CHANGED: true");
}finally{await db.close();}
