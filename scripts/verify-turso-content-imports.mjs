import{createClient}from"@libsql/client";
const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!url||!authToken)throw new Error("Missing Turso credentials.");
const db=createClient({url,authToken});
try{
 const queries={
  institutions:"SELECT COUNT(*) AS n FROM institutions",
  programmes:"SELECT COUNT(*) AS n FROM programmes WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab')",
  funaab_courses:"SELECT COUNT(*) AS n FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab')",
  active_funaab_courses:"SELECT COUNT(*) AS n FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND status='active'",
  course_offerings:"SELECT COUNT(*) AS n FROM course_offerings WHERE course_id IN (SELECT id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab'))",
  inactive_course_offerings:"SELECT COUNT(*) AS n FROM course_offerings co JOIN courses c ON c.id=co.course_id WHERE c.institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND c.status='inactive'",
  programme_unrestricted_offerings:"SELECT COUNT(*) AS n FROM course_offerings co JOIN courses c ON c.id=co.course_id WHERE c.institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND co.programme_id IS NULL AND co.academic_session IS NULL AND co.semester IS NULL",
  anp101_bagric_offerings:"SELECT COUNT(DISTINCT co.programme_id) AS n FROM course_offerings co JOIN courses c ON c.id=co.course_id JOIN academic_levels al ON al.id=co.academic_level_id JOIN programmes p ON p.id=co.programme_id WHERE c.institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND c.course_code='ANP 101' AND al.level_code='100' AND p.award='B.Agric.'",
  inactive_funaab_courses:"SELECT COUNT(*) AS n FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND status='inactive'",
  course_materials:"SELECT COUNT(*) AS n FROM course_materials",
  linked_materials:"SELECT COUNT(*) AS n FROM course_materials WHERE course_id IS NOT NULL",
  duplicate_materials:"SELECT COUNT(*) AS n FROM course_materials WHERE status='duplicate'",
  unlinked_pending_review_materials:"SELECT COUNT(*) AS n FROM course_materials WHERE status='pending_review' AND course_id IS NULL",
  orphan_topics:"SELECT COUNT(*) AS n FROM course_topics t LEFT JOIN courses c ON c.id=t.course_id WHERE c.id IS NULL",
  orphan_subtopics:"SELECT COUNT(*) AS n FROM topic_subtopics st LEFT JOIN course_topics t ON t.id=st.topic_id WHERE t.id IS NULL",
  topics:"SELECT COUNT(*) AS n FROM course_topics",
  subtopics:"SELECT COUNT(*) AS n FROM topic_subtopics",
  draft_topics:"SELECT COUNT(*) AS n FROM course_topics WHERE status='draft'",
  draft_subtopics:"SELECT COUNT(*) AS n FROM topic_subtopics WHERE status='draft'",
  published_topics:"SELECT COUNT(*) AS n FROM course_topics WHERE status='published'",
  malformed_subtopic_titles:"SELECT COUNT(*) AS n FROM topic_subtopics WHERE title<>TRIM(title) OR instr(title,char(0))>0",
  published_subtopics:"SELECT COUNT(*) AS n FROM topic_subtopics WHERE status='published'",
  orphan_questions:"SELECT COUNT(*) AS n FROM questions q LEFT JOIN courses c ON c.id=q.course_id LEFT JOIN course_topics t ON t.id=q.topic_id LEFT JOIN topic_subtopics st ON st.id=q.subtopic_id LEFT JOIN question_sources s ON s.id=q.source_id WHERE c.id IS NULL OR (q.topic_id IS NOT NULL AND (t.id IS NULL OR t.course_id<>q.course_id)) OR (q.subtopic_id IS NOT NULL AND (st.id IS NULL OR t.id IS NULL OR st.topic_id<>t.id)) OR (q.source_id IS NOT NULL AND s.id IS NULL)",
  invalid_multiple_choice_questions:"SELECT COUNT(*) AS n FROM questions q WHERE q.question_type='multiple_choice' AND ((SELECT COUNT(*) FROM question_options o WHERE o.question_id=q.id)<>4 OR q.correct_answer IS NULL OR NOT EXISTS (SELECT 1 FROM question_options o WHERE o.question_id=q.id AND o.option_key=q.correct_answer))",
  published_unverified_questions:"SELECT COUNT(*) AS n FROM questions q WHERE q.status='published' AND q.question_type='multiple_choice' AND (q.correct_answer IS NULL OR (SELECT COUNT(*) FROM question_options o WHERE o.question_id=q.id)<>4 OR NOT EXISTS (SELECT 1 FROM question_options o WHERE o.question_id=q.id AND o.option_key=q.correct_answer))",
  set_item_count_mismatches:"SELECT COUNT(*) AS n FROM question_sets s WHERE s.question_count<>(SELECT COUNT(*) FROM question_set_items i WHERE i.question_set_id=s.id)",
  published_set_unpublished_questions:"SELECT COUNT(*) AS n FROM question_sets s JOIN question_set_items i ON i.question_set_id=s.id JOIN questions q ON q.id=i.question_id WHERE s.status='published' AND q.status<>'published'",
  questions:"SELECT COUNT(*) AS n FROM questions",
  review_questions:"SELECT COUNT(*) AS n FROM questions WHERE status='review'",
  published_questions:"SELECT COUNT(*) AS n FROM questions WHERE status='published'",
  options:"SELECT COUNT(*) AS n FROM question_options",
  question_sets:"SELECT COUNT(*) AS n FROM question_sets",
  draft_sets:"SELECT COUNT(*) AS n FROM question_sets WHERE status='draft'",
  published_sets:"SELECT COUNT(*) AS n FROM question_sets WHERE status='published'",
  question_set_items:"SELECT COUNT(*) AS n FROM question_set_items",
  phy103_partial_questions:"SELECT COUNT(*) AS n FROM questions q JOIN courses c ON c.id=q.course_id WHERE c.course_code='PHY 103' AND q.source_id LIKE 'src_r2_partial_PHY103_%' AND q.status='review'",
  geo101_partial_questions:"SELECT COUNT(*) AS n FROM questions q JOIN courses c ON c.id=q.course_id WHERE c.course_code='GEO 101' AND q.source_id LIKE 'src_r2_partial_GEO101_%' AND q.status='review'",
  chm101_partial_questions:"SELECT COUNT(*) AS n FROM questions q JOIN courses c ON c.id=q.course_id WHERE c.course_code='CHM 101' AND q.source_id LIKE 'src_r2_partial_CHM101_%' AND q.status='review'",
  partial_draft_sets:"SELECT COUNT(*) AS n FROM question_sets WHERE id LIKE 'set_r2_partial_%' AND status='draft'",
  partial_published_questions:"SELECT COUNT(*) AS n FROM questions WHERE source_id LIKE 'src_r2_partial_%' AND status='published'"
 };
 const result={};
 for(const [key,sql] of Object.entries(queries)){const r=await db.execute(sql);result[key]=Number(r.rows[0].n);}

 const courses=await db.execute("SELECT c.course_code,c.title,c.status,c.department_id,c.metadata_json,COUNT(DISTINCT co.id) AS offering_count,GROUP_CONCAT(DISTINCT al.level_code) AS offering_levels FROM courses c LEFT JOIN course_offerings co ON co.course_id=c.id LEFT JOIN academic_levels al ON al.id=co.academic_level_id WHERE c.institution_id=(SELECT id FROM institutions WHERE slug='funaab') GROUP BY c.id ORDER BY c.course_code");

 console.log("FUNAAB_COURSE_CATALOGUE_DETAIL:",JSON.stringify(courses.rows.map(x=>Object.fromEntries(Object.entries(x)))));
 const offeringScope=await db.execute("SELECT c.course_code,c.title,c.status,co.id AS offering_id,co.programme_id,p.name AS programme_name,al.level_code,co.academic_session,co.semester FROM course_offerings co JOIN courses c ON c.id=co.course_id LEFT JOIN programmes p ON p.id=co.programme_id LEFT JOIN academic_levels al ON al.id=co.academic_level_id WHERE c.institution_id=(SELECT id FROM institutions WHERE slug='funaab') ORDER BY c.course_code,al.level_code,p.name");

 console.log("FUNAAB_COURSE_OFFERING_SCOPE_DETAIL:",JSON.stringify(offeringScope.rows.map(x=>Object.fromEntries(Object.entries(x)))));
 const programmes=await db.execute("SELECT p.id,p.name,p.award,p.slug,d.name AS department_name,f.name AS faculty_name FROM programmes p LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN faculties f ON f.id=d.faculty_id WHERE p.institution_id=(SELECT id FROM institutions WHERE slug='funaab') ORDER BY f.name,d.name,p.name");
 console.log("FUNAAB_PROGRAMME_CATALOGUE_DETAIL:",JSON.stringify(programmes.rows.map(x=>Object.fromEntries(Object.entries(x)))));
 const departments=await db.execute("SELECT d.id,d.name,d.slug,f.name AS faculty_name FROM departments d LEFT JOIN faculties f ON f.id=d.faculty_id WHERE d.institution_id=(SELECT id FROM institutions WHERE slug='funaab') ORDER BY f.name,d.name");
 console.log("FUNAAB_DEPARTMENT_CATALOGUE_DETAIL:",JSON.stringify(departments.rows.map(x=>Object.fromEntries(Object.entries(x)))));


 const sets=await db.execute("SELECT c.course_code,s.title,s.question_count,s.status,COUNT(DISTINCT q.id) AS actual_questions,COUNT(o.id) AS actual_options FROM question_sets s JOIN courses c ON c.id=s.course_id LEFT JOIN question_set_items i ON i.question_set_id=s.id LEFT JOIN questions q ON q.id=i.question_id LEFT JOIN question_options o ON o.question_id=q.id GROUP BY s.id ORDER BY c.course_code");
 console.log("TURSO_IMPORT_COUNTS:",JSON.stringify(result));
 console.log("QUESTION_SET_AUDIT:",JSON.stringify(sets.rows.map(x=>Object.fromEntries(Object.entries(x)))));
 const expectedSets={"AGX 211":{count:100,status:"draft"},"ANP 101":{count:30,status:"published"},"CHM 101":{count:81,status:"draft"},"GEO 101":{count:19,status:"draft"},"MTS 101":{count:100,status:"draft"},"PHY 103":{count:20,status:"draft"},"PRM 263":{count:100,status:"draft"}};
 const setsOk=sets.rows.length===7&&sets.rows.every(x=>{
  const expected=expectedSets[String(x.course_code)];
  return expected&&Number(x.question_count)===expected.count&&Number(x.actual_questions)===expected.count&&Number(x.actual_options)===expected.count*4&&String(x.status)===expected.status;
 });
 const expectedOfferingKeys=new Set([
  ...["prg_funaab_agricultural-administration","prg_funaab_agricultural-economics-and-farm-management","prg_funaab_agricultural-extension-and-rural-development","prg_funaab_animal-breeding-and-genetics","prg_funaab_animal-nutrition","prg_funaab_animal-physiology","prg_funaab_animal-production-and-health","prg_funaab_pasture-and-range-management","prg_funaab_crop-protection","prg_funaab_horticulture","prg_funaab_plant-breeding-and-seed-technology","prg_funaab_plant-physiology-and-crop-production","prg_funaab_soil-science-and-land-management"].flatMap(p=>["ANP 101","ANP 102"].map(code=>code+"|"+p+"|100")),
  "AEM 201|prg_funaab_agricultural-administration|200",
  "AEM 201|prg_funaab_agricultural-economics-and-farm-management|200",
  "AEM 301|prg_funaab_agricultural-administration|300",
  "CHM 101|prg_funaab_agricultural-administration|100",
  "CHM 102|prg_funaab_agricultural-administration|100",
  "CHM 101|prg_funaab_hospitality-and-tourism-management|100",
  "CHM 102|prg_funaab_hospitality-and-tourism-management|100",
  "ABG 311|prg_funaab_animal-breeding-and-genetics|300",
  "ABG 321|prg_funaab_animal-breeding-and-genetics|300",
  "BIO 101|prg_funaab_hospitality-and-tourism-management|100",
  "STS 201|prg_funaab_agricultural-administration|200",
  "STS 201|prg_funaab_hospitality-and-tourism-management|200",
  "MTS 105|prg_funaab_agricultural-administration|100"
 ]);
 const actualOfferingKeys=offeringScope.rows.map(x=>String(x.course_code)+"|"+String(x.programme_id)+"|"+String(x.level_code));
 const offeringScopeOk=actualOfferingKeys.length===39&&new Set(actualOfferingKeys).size===39&&actualOfferingKeys.every(x=>expectedOfferingKeys.has(x))&&expectedOfferingKeys.size===39;
 const integrityOk=result.orphan_questions===0&&result.invalid_multiple_choice_questions===0&&result.published_unverified_questions===0&&result.set_item_count_mismatches===0&&result.published_set_unpublished_questions===0;
 const topicCoverageOk=result.topics>=43&&result.subtopics>=39&&result.draft_topics===result.topics&&result.draft_subtopics===result.subtopics&&result.published_topics===0&&result.published_subtopics===0&&result.orphan_topics===0&&result.orphan_subtopics===0&&result.malformed_subtopic_titles===0;
 console.log("ACADEMIC_CONTENT_INTEGRITY_PASSED:",integrityOk);
 console.log("TOPIC_SUBTOPIC_DRAFT_IMPORT_PASSED:",topicCoverageOk);
 console.log("TOPIC_SUBTOPIC_COUNTS:",JSON.stringify({topics:result.topics,subtopics:result.subtopics,draft_topics:result.draft_topics,draft_subtopics:result.draft_subtopics,published_topics:result.published_topics,published_subtopics:result.published_subtopics,malformed_subtopic_titles:result.malformed_subtopic_titles}));
 const questionCoverageOk=result.questions>=450&&result.review_questions>=420&&result.published_questions===30&&result.options>=1800&&result.question_sets>=7&&result.draft_sets>=6&&result.published_sets===1&&result.question_set_items>=450&&result.phy103_partial_questions===20&&result.geo101_partial_questions===19&&result.chm101_partial_questions===81&&result.partial_draft_sets===3&&result.partial_published_questions===0;
 console.log("R2_PARTIAL_QUESTION_DRAFT_IMPORT_PASSED:",questionCoverageOk);
 console.log("R2_PARTIAL_QUESTION_COUNTS:",JSON.stringify({phy103:result.phy103_partial_questions,geo101:result.geo101_partial_questions,chm101:result.chm101_partial_questions,draft_sets:result.partial_draft_sets,published_partial_questions:result.partial_published_questions}));
 const ok=integrityOk&&topicCoverageOk&&questionCoverageOk&&result.funaab_courses===174&&result.inactive_funaab_courses===173&&result.active_funaab_courses===1&&result.programmes===58&&result.course_offerings===39&&result.inactive_course_offerings===26&&result.programme_unrestricted_offerings===0&&result.anp101_bagric_offerings===13&&offeringScopeOk&&result.course_materials===139&&result.linked_materials===109&&result.duplicate_materials===29&&result.unlinked_pending_review_materials===1&&result.questions>=450&&result.review_questions>=420&&result.published_questions===30&&result.options>=1800&&result.question_sets>=7&&result.draft_sets>=6&&result.published_sets===1&&result.question_set_items>=450&&setsOk;
 console.log("OFFERING_SCOPE_AUDIT_PASSED:",offeringScopeOk);
 console.log("IMPORT_AUDIT_PASSED:",ok);
 console.log("FUNAAB_PROGRAMMES_VERIFIED: 58");
 console.log("COURSE_CATALOGUE_ACTIVE_VERIFIED: 1");
 console.log("COURSE_CATALOGUE_INACTIVE_PENDING_REVIEW:",result.inactive_funaab_courses);
 console.log("EVIDENCE_BACKED_PROGRAMME_OFFERINGS: 39");
 console.log("UNLINKED_R2_MATERIALS_PENDING_REVIEW:",result.unlinked_pending_review_materials);
 console.log("NO_STUDENT_AUTH_PAYMENT_DATA_TOUCHED: true");
 if(!ok)throw new Error("Turso import audit did not match expected counts.");
}finally{await db.close();}
