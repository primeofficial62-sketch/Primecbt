import {createClient} from "@libsql/client";
import {createHash} from "node:crypto";
const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!url||!url.startsWith("libsql://")||!authToken)throw new Error("Missing Turso credentials.");
const db=createClient({url,authToken});
const institutionSlug="funaab";
const catalog=[
 {code:"AGX 211",title:"Introduction to Human Resource Management",department:null,evidence:["PRESIDO AGX 211 100 Questions and Answers PDF title page"]},
 {code:"COS 201",title:"Python Programming",department:null,aliases:["CSC 201"],evidence:["COS 201 CBT Practice Questions by SUNNYWISE","COS 201 Python Programming Assignment","COS 201 lecture PDF"]},
 {code:"GST 101",title:"Use of English and Communication Skills",department:null,evidence:["GST 101 PRESIDO Past Questions Answers PDF title page"]},
 {code:"PHY 103",title:"General Physics I: Mechanics and Thermal Physics",department:null,evidence:["PRESIDO PHY 103 / PHY 105 General Physics I past questions PDF title page"]},
 {code:"PHY 105",title:"General Physics I: Mechanics and Thermal Physics",department:null,evidence:["PRESIDO PHY 103 / PHY 105 General Physics I past questions PDF title page"]},
 {code:"ABG 321",title:"Principles of Animal Genetics and Breeding",department:"Animal Breeding and Genetics",evidence:["ABG 321 Revision Pack"]},
 {code:"AEM 201",title:"Principles of Agricultural Economics",department:"Agricultural Economics and Farm Management",evidence:["AEM 201 lecture PPT","AEM 201 summary and past questions"]},
 {code:"AEM 301",title:"Introduction to Agricultural Extension and Rural Sociology",department:"Agricultural Extension and Rural Development",evidence:["AEM 301 summary and past questions"]},
 {code:"AGR 207",title:"Introduction to General Agriculture",department:null,aliases:["AGR 201"],evidence:["AGR 201 course summary and practice questions","AGR 207 PDF"]},
 {code:"ANP 102",title:"Animal Physiology: Digestion",department:"Animal Physiology",evidence:["ANP 102 Digestion notes"]},
 {code:"ANS 263",title:"Fundamentals of Pasture Production and Utilization",department:"Pasture and Range Management",evidence:["ANS 263 lecture note"]},
 {code:"BIO 101",title:"General Biology I",department:null,evidence:["BIO 101 course-title pages and lecture notes"]},
 {code:"CHM 101",title:"General Physical Chemistry",department:"Chemistry",evidence:["CHM 101 past questions and answers"]},
 {code:"CHM 102",title:"Organic Chemistry",department:"Chemistry",evidence:["CHM 102 Organic Chemistry notes"]},
 {code:"CHM 202",title:"Introduction to Analytical Chemistry",department:"Chemistry",evidence:["CHM 202 Gravimetric Analysis and lecture notes"]},
 {code:"CHM 213",title:"Analytical Chemistry I",department:"Chemistry",evidence:["CHM 213 course contents"]},
 {code:"CHM 231",title:"Chemical Physics",department:"Chemistry",evidence:["CHM 231 lecture notes and tutorial questions"]},
 {code:"ENT 211",title:"Entrepreneurship and Innovation",department:"Entrepreneurial Studies",evidence:["ENT 211 course outline and lecture notes"]},
 {code:"FRM 211",title:"Introduction to Forestry and Wildlife Management",department:"Forestry and Wildlife Management",aliases:["AGR 209"],evidence:["AGR 209 / FRM 211 / FRM 201 module PDFs"]},
 {code:"FWM 203",title:"Principles of Conservation in Tropical Africa",department:"Forestry and Wildlife Management",aliases:["WEM 203"],evidence:["FWM 203 / WEM 203 lecture modules"]},
 {code:"FWM 312",title:"Amphibians",department:"Forestry and Wildlife Management",evidence:["FWM 312 Amphibians lecture material"]},
 {code:"GEO 101",title:"Geologic Features and Landforms",department:"Geology",evidence:["GEO 101 past questions and answers"]},
 {code:"GST 111",title:"Communication in English",department:null,evidence:["GST 111 communication guide and past questions"]},
 {code:"ICH 201",title:"Forensic Chemistry",department:"Chemistry",evidence:["ICH 201 Forensic Chemistry notes"]},
 {code:"ICH 241",title:"Colour Chemistry and Technology",department:"Chemistry",evidence:["ICH 241 lecture material"]},
 {code:"ICH 243",title:"Agrochemical Industries",department:"Chemistry",evidence:["ICH 243 lecture material"]},
 {code:"MTS 101",title:"Algebra and Trigonometry",department:"Mathematics",evidence:["MTS 101 past questions and answers"]},
 {code:"MTS 105",title:"Set Theory",department:"Mathematics",evidence:["MTS 100 / MTS 105 question and answer pack"]},
 {code:"PRM 263",title:"Pasture Management",department:"Pasture and Range Management",evidence:["PRM 263 100 questions and answers"]}
];
const aliasToCanonical=new Map();
for(const c of catalog)for(const a of (c.aliases||[]))aliasToCanonical.set(a,c.code);
const canonicalCodes=new Set(catalog.map(c=>c.code));
const idFor=(code)=>"funaab_course_"+createHash("sha256").update(institutionSlug+"|"+code).digest("hex").slice(0,24);
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
try{
 const inst=await db.execute({sql:"SELECT id FROM institutions WHERE slug=?",args:[institutionSlug]});
 if(inst.rows.length!==1)throw new Error("Expected exactly one FUNAAB institution record; found "+inst.rows.length);
 const institutionId=String(inst.rows[0].id);
 const deptRows=await db.execute({sql:"SELECT id,name FROM departments WHERE institution_id=?",args:[institutionId]});
 const deptMap=new Map(deptRows.rows.map(x=>[norm(x.name),String(x.id)]));
 const before=await db.execute({sql:"SELECT id,course_code,title,department_id,metadata_json FROM courses WHERE institution_id=?",args:[institutionId]});
 const existingByCode=new Map(before.rows.map(x=>[norm(x.course_code),x]));
 const planned=[];
 for(const c of catalog){
  const codeKey=norm(c.code),existing=existingByCode.get(codeKey);
  const departmentId=c.department?deptMap.get(norm(c.department))||null:null;
  if(c.department&&!departmentId)throw new Error("Required department mapping missing for "+c.code+": "+c.department);
  if(existing){
   if(String(existing.title)!==c.title)throw new Error("Existing course title conflict for "+c.code+"; refusing overwrite.");
   planned.push({...c,id:String(existing.id),departmentId,action:"existing"});
  }else planned.push({...c,id:idFor(c.code),departmentId,action:"insert"});
 }
 const statements=planned.filter(x=>x.action==="insert").map(c=>({
  sql:"INSERT OR IGNORE INTO courses (id,institution_id,department_id,course_code,title,status,metadata_json) VALUES (?,?,?,?,?,'inactive',?)",
  args:[c.id,institutionId,c.departmentId,c.code,c.title,JSON.stringify({review_status:"pending_review",source:"r2_pdf_evidence",source_evidence:c.evidence,aliases:c.aliases||[],note:"Imported as inactive pending course catalogue verification; no offerings or questions generated."})]
 }));
 for(let i=0;i<statements.length;i+=60)await db.batch(statements.slice(i,i+60),"write");
 const current=await db.execute({sql:"SELECT id,course_code,title,department_id,status,metadata_json FROM courses WHERE institution_id=?",args:[institutionId]});
 const byCode=new Map(current.rows.map(x=>[norm(x.course_code),x]));
 for(const c of planned){
  const saved=byCode.get(norm(c.code));
  if(!saved||String(saved.title)!==c.title||String(saved.id)!==c.id||String(saved.status)!=="inactive")throw new Error("Post-import course verification failed for "+c.code);
 }
 let linked=0,unlinkedMulti=0;
 const materials=await db.execute("SELECT id,course_code_candidates_json,course_id,status FROM course_materials");
 for(const m of materials.rows){
  if(m.course_id!==null&&m.course_id!==undefined)continue;
  const codes=JSON.parse(String(m.course_code_candidates_json||"[]"));
  const matched=[...new Set(codes.map(code=>aliasToCanonical.get(code)||code).filter(code=>canonicalCodes.has(code)))];
  if(matched.length===1){
   const c=byCode.get(norm(matched[0]));
   const result=await db.execute({sql:"UPDATE course_materials SET course_id=?,updated_at=datetime('now') WHERE id=? AND course_id IS NULL AND status IN ('pending_review','duplicate')",args:[String(c.id),String(m.id)]});
   if(result.rowsAffected)linked++;
  }else if(matched.length>1)unlinkedMulti++;
 }
 const verify=await db.execute({sql:"SELECT COUNT(*) AS total,SUM(CASE WHEN course_id IS NOT NULL THEN 1 ELSE 0 END) AS linked,SUM(CASE WHEN status='duplicate' THEN 1 ELSE 0 END) AS duplicates FROM course_materials"});
 const courseCount=await db.execute({sql:"SELECT COUNT(*) AS n FROM courses WHERE institution_id=?",args:[institutionId]});
 console.log("FUNAAB_COURSES_CREATED:",planned.filter(x=>x.action==="insert").length);
 console.log("FUNAAB_COURSES_ALREADY_PRESENT:",planned.filter(x=>x.action==="existing").length);
 console.log("FUNAAB_COURSES_TOTAL:",Number(courseCount.rows[0].n));
 console.log("COURSE_MATERIALS_LINKED_THIS_RUN:",linked);
 console.log("COURSE_MATERIALS_WITH_MULTIPLE_COURSE_CANDIDATES_LEFT_UNLINKED:",unlinkedMulti);
 console.log("COURSE_MATERIALS_TOTAL:",Number(verify.rows[0].total));
 console.log("COURSE_MATERIALS_LINKED_TOTAL:",Number(verify.rows[0].linked));
 console.log("COURSE_MATERIALS_DUPLICATES_PRESERVED:",Number(verify.rows[0].duplicates));
 console.log("ALL_CREATED_COURSES_STATUS_INACTIVE_PENDING_REVIEW: true");
 console.log("COURSE_OFFERINGS_CREATED: 0 (level and programme verification still required)");
 console.log("QUESTIONS_IMPORTED: 0 (separate extraction and answer validation required)");
 console.log("STUDENT_AUTH_PAYMENT_DATA_TOUCHED: false");
}finally{await db.close();}

// Additive idempotent rerun after the institution-level academic structure was completed.

// Re-run the idempotent evidence-backed course/material linker after registry reconciliation.
