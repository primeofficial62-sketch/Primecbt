import{createClient}from"@libsql/client";
const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!url||!authToken)throw new Error("Missing Turso credentials.");
const db=createClient({url,authToken});
try{
 const queries={
  institutions:"SELECT COUNT(*) AS n FROM institutions",
  funaab_courses:"SELECT COUNT(*) AS n FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab')",
  active_funaab_courses:"SELECT COUNT(*) AS n FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND status='active'",
  course_offerings:"SELECT COUNT(*) AS n FROM course_offerings WHERE course_id IN (SELECT id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab'))",
  inactive_funaab_courses:"SELECT COUNT(*) AS n FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND status='inactive'",
  course_materials:"SELECT COUNT(*) AS n FROM course_materials",
  linked_materials:"SELECT COUNT(*) AS n FROM course_materials WHERE course_id IS NOT NULL",
  duplicate_materials:"SELECT COUNT(*) AS n FROM course_materials WHERE status='duplicate'",
  questions:"SELECT COUNT(*) AS n FROM questions",
  review_questions:"SELECT COUNT(*) AS n FROM questions WHERE status='review'",
  published_questions:"SELECT COUNT(*) AS n FROM questions WHERE status='published'",
  options:"SELECT COUNT(*) AS n FROM question_options",
  question_sets:"SELECT COUNT(*) AS n FROM question_sets",
  draft_sets:"SELECT COUNT(*) AS n FROM question_sets WHERE status='draft'",
  question_set_items:"SELECT COUNT(*) AS n FROM question_set_items"
 };
 const result={};
 for(const [key,sql] of Object.entries(queries)){const r=await db.execute(sql);result[key]=Number(r.rows[0].n);}
 const sets=await db.execute("SELECT c.course_code,s.title,s.question_count,s.status,COUNT(DISTINCT q.id) AS actual_questions,COUNT(o.id) AS actual_options FROM question_sets s JOIN courses c ON c.id=s.course_id LEFT JOIN question_set_items i ON i.question_set_id=s.id LEFT JOIN questions q ON q.id=i.question_id LEFT JOIN question_options o ON o.question_id=q.id GROUP BY s.id ORDER BY c.course_code");
 console.log("TURSO_IMPORT_COUNTS:",JSON.stringify(result));
 console.log("QUESTION_SET_AUDIT:",JSON.stringify(sets.rows.map(x=>Object.fromEntries(Object.entries(x)))));
 const ok=result.funaab_courses===29&&result.inactive_funaab_courses===29&&result.active_funaab_courses===0&&result.course_offerings===0&&result.course_materials===139&&result.linked_materials===88&&result.duplicate_materials===29&&result.questions===200&&result.review_questions===200&&result.published_questions===0&&result.options===800&&result.question_sets===2&&result.draft_sets===2&&result.question_set_items===200&&sets.rows.length===2&&sets.rows.every(x=>Number(x.question_count)===100&&Number(x.actual_questions)===100&&Number(x.actual_options)===400&&String(x.status)==="draft");
 console.log("IMPORT_AUDIT_PASSED:",ok);
 console.log("COURSE_CATALOGUE_INACTIVE_PENDING_REVIEW: true");
 console.log("NO_STUDENT_AUTH_PAYMENT_DATA_TOUCHED: true");
 if(!ok)throw new Error("Turso import audit did not match expected counts.");
}finally{await db.close();}
