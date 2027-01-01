import { createClient } from "@libsql/client";
import { createHash } from "node:crypto";

const accountId=process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken=process.env.CLOUDFLARE_API_TOKEN;
const databaseId=process.env.PRIME_CBT_D1_ID;
const tursoUrl=process.env.TURSO_DATABASE_URL;
const tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [name,value] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken}))if(!value)throw new Error("Missing "+name);
if(!tursoUrl.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");

const catalog=[
 {code:"AGX 211",title:"Introduction to Human Resource Management",department:null,evidence:["PRESIDO AGX 211 100 Questions and Answers PDF title page"]},
 {code:"COS 201",title:"Python Programming",department:null,aliases:["CSC 201"],evidence:["COS 201 CBT Practice Questions by SUNNYWISE","COS 201 Python Programming Assignment","COS 201 lecture PDF"]},
 {code:"GST 101",title:"Use of English and Communication Skills",department:null,evidence:["GST 101 PRESIDO Past Questions Answers PDF title page"]},
 {code:"PHY 103",title:"General Physics I: Mechanics and Thermal Physics",department:null,evidence:["PRESIDO PHY 103 / PHY 105 General Physics I past questions PDF title page"]},
 {code:"PHY 105",title:"General Physics I: Mechanics and Thermal Physics",department:null,evidence:["PRESIDO PHY 103 / PHY 105 General Physics I past questions PDF title page"]},
 {code:"ABG 311",title:"Applied Statistics and Animal Experimentation",department:"Animal Breeding and Genetics",evidence:["ABG 311 Summary and Past Questions PDF title page"]},
 {code:"ABG 321",title:"Principles of Animal Genetics and Breeding",department:"Animal Breeding and Genetics",evidence:["ABG 321 Revision Pack PDF title page"]},
 {code:"AEM 201",title:"Principles of Agricultural Economics",department:"Agricultural Economics and Farm Management",evidence:["AEM 201 lecture PPT","AEM 201 summary and past questions"]},
 {code:"AEM 301",title:"Principles of Production Economics",department:"Agricultural Economics and Farm Management",evidence:["Official FUNAAB Agricultural Administration and AEFM course synopses: https://funaab.edu.ng/agricultural-administration-course-sysnopsis/ and https://funaab.edu.ng/aefm-course-synopsis/; conflicting student-created AEM 301 extension pack remains unlinked for review"]},
 {code:"AGR 207",title:"Introduction to General Agriculture",department:null,aliases:["AGR 201"],evidence:["AGR 201 course summary and practice questions","AGR 207 PDF; canonical mapping retained from PRIME CBT course decisions"]},
 {code:"ANP 101",title:"Introductory Animal Physiology I",department:"Animal Physiology",evidence:["Official FUNAAB ANP 101 departmental synopsis; common B.Agric. 100-level course"]},
 {code:"ANP 102",title:"Introductory Animal Physiology II",department:"Animal Physiology",evidence:["Official FUNAAB ANP 102 course synopsis; R2 digestion notes are a topic resource"]},
 {code:"ANS 263",title:"Fundamentals of Pasture Production and Utilization",department:"Pasture and Range Management",evidence:["ANS 263 lecture note"]},
 {code:"BIO 101",title:"General Biology I",department:null,evidence:["BIO 101 course-title pages and lecture notes"]},
 {code:"BCH 201",title:"General Biochemistry I",department:"Biochemistry",evidence:["BCH 201 Dr Akinloye lecture note"]},
 {code:"BUA 103",title:"Introduction to Computing",department:null,evidence:["BUA 103 study-session PDF title page"]},
 {code:"CHM 101",title:"Introductory Physical Chemistry",department:"Chemistry",evidence:["Official FUNAAB CHM 101 synopsis and lecture note; R2 General Physical Chemistry pack is a title variant"]},
 {code:"CHM 102",title:"Introductory Organic Chemistry",department:"Chemistry",evidence:["Official FUNAAB CHM 102 synopsis; R2 Organic Chemistry notes are a shortened title"]},
 {code:"CHM 104",title:"Introductory Inorganic Chemistry",department:null,evidence:["Official FUNAAB CHM course synopsis: https://funaab.edu.ng/chm-course-synopsis/; official CHM 104 course synopsis: https://funaab.edu.ng/chm-104-course-synopsis/"]},
 {code:"CHM 202",title:"Introductory Analytical Chemistry",department:"Chemistry",evidence:["Official FUNAAB CHM 202 synopsis and R2 Introductory Analytical Chemistry materials"]},
 {code:"CHM 211",title:"Basic Inorganic Chemistry I",department:"Chemistry",evidence:["Official FUNAAB CHM 211 synopsis; conflicting organic CHM 211/221 assignment materials remain pending review"]},
 {code:"CHM 213",title:"Analytical Chemistry I",department:"Chemistry",evidence:["CHM 213 course contents"]},
 {code:"CHM 231",title:"Basic Physical Chemistry I",department:"Chemistry",evidence:["Official FUNAAB CHM 231 course synopsis: https://funaab.edu.ng/chm-231-course-synopsis/; official CHM course synopsis also lists Basic Physical Chemistry I"]},
 {code:"FIS 201",title:"Introduction to Fisheries Management",department:null,evidence:["Official FUNAAB FIS 201 course synopsis: https://funaab.edu.ng/fis-201-course-synopsis/; official FUNAAB Fisheries courseware"]},
 {code:"ENT 211",title:"Entrepreneurship and Innovation",department:"Entrepreneurial Studies",evidence:["ENT 211 course outline and lecture notes"]},
 {code:"FRM 211",title:"Introduction to Forestry Resources Management",department:"Forestry and Wildlife Management",aliases:["AGR 209","FRM 201","FWM 211"],evidence:["Official FUNAAB University Calendar 2019–2022; R2 module PDFs retained as source evidence"]},
 {code:"FWM 201",title:"Introduction to Forest and Wildlife Resources Management",department:null,evidence:["Official FUNAAB FWM course synopsis: https://funaab.edu.ng/fwm-course-synopsis/; official FUNAAB Forestry and Wildlife Management course listing: https://funaab.edu.ng/forestry-and-wildlife-management-courses/"]},
 {code:"FWM 203",title:"Principles of Conservation in Tropical Africa",department:"Forestry and Wildlife Management",aliases:["WEM 203"],evidence:["FWM 203 / WEM 203 lecture modules"]},
 {code:"FWM 312",title:"Herpetology: Amphibians",department:"Forestry and Wildlife Management",evidence:["Official FUNAAB Forestry and Wildlife Management course listing: https://funaab.edu.ng/forestry-and-wildlife-management-courses/; R2 amphibians lecture material"]},
 {code:"GEO 101",title:"Geologic Features and Landforms",department:"Geology",evidence:["GEO 101 past questions and answers"]},
 {code:"GST 111",title:"Communication in English",department:null,evidence:["GST 111 communication guide and past questions"]},
 {code:"ICH 201",title:"Forensic Chemistry",department:"Chemistry",evidence:["ICH 201 Forensic Chemistry notes"]},
 {code:"ICH 241",title:"Colour Chemistry and Technology",department:"Chemistry",evidence:["ICH 241 lecture material"]},
 {code:"ICH 243",title:"Agrochemical Industries",department:"Chemistry",evidence:["ICH 243 lecture material"]},
 {code:"MTS 101",title:"Algebra",department:"Mathematics",evidence:["Official FUNAAB MTS 101 synopsis; 100-question R2 pack titled Algebra and Trigonometry remains draft for MTS 102 content review"]},
 {code:"MTS 105",title:"Algebra and Trigonometry for Biological Sciences",department:"Mathematics",evidence:["Official FUNAAB MTS 105 synopsis; Set Theory is a topic in the course, not its official title"]},
 {code:"PRM 263",title:"Pasture Management",department:"Pasture and Range Management",evidence:["PRM 263 100 questions and answers"]},
 {code:"STS 201",title:"Applied Statistics for Non-Majors",department:"Statistics",aliases:["STA 201","Statistics for Agricultural and Biological Sciences"],evidence:["Official FUNAAB STS 201 course synopsis: https://funaab.edu.ng/agricultural-administration-course-sysnopsis/; University Calendar 2019–2022 also labels the non-major course Statistics for Agricultural and Biological Sciences"]},
 {code:"WMA 201",title:"Introductory Meteorology",department:null,evidence:["Official FUNAAB Water Resources Management and Agrometeorology course listing: https://funaab.edu.ng/water-resources-management-a-agrometerology-courses/; official WMA 201 course synopsis: https://funaab.edu.ng/wma-201-course-synopsis/"]},
 {code:"WMA 202",title:"Introductory Climatology and Biogeography",department:null,evidence:["Official FUNAAB Water Resources Management and Agrometeorology course listing: https://funaab.edu.ng/water-resources-management-a-agrometerology-courses/; official WMA course synopsis: https://funaab.edu.ng/wma-course-synopsis/"]}
];

const normalize=value=>String(value||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const stableId=code=>"funaab_course_"+createHash("sha256").update("funaab|"+normalize(code)).digest("hex").slice(0,24);
const sqlValue=value=>{
 if(value===null||value===undefined)return "NULL";
 if(typeof value==="number"&&Number.isFinite(value))return String(Math.trunc(value));
 const text=String(value);
 if(text.includes(String.fromCharCode(0)))throw new Error("Course data contains NUL; refusing import.");
 return "'"+text.replace(/'/g,"''")+"'";
};
const d1Endpoint="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/d1/database/"+databaseId+"/query";
async function d1Request(sql){
 const response=await fetch(d1Endpoint,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});
 const payload=await response.json();
 if(!response.ok||payload.success!==true)throw new Error("D1 query failed (HTTP "+response.status+"): "+JSON.stringify(payload.errors||[]));
 return payload.result?.[0]||{};
}
const d1Rows=async sql=>(await d1Request(sql)).results||[];
const d1Write=async sql=>Number((await d1Request(sql)).meta?.changes||0);
const turso=createClient({url:tursoUrl,authToken:tursoToken});

try{
 const d1Institutions=await d1Rows("SELECT id,name,slug FROM institutions WHERE slug='funaab'");
 const tursoInstitutions=await turso.execute("SELECT id,name,slug FROM institutions WHERE slug='funaab'");
 if(d1Institutions.length!==1||tursoInstitutions.rows.length!==1)throw new Error("FUNAAB directory must exist exactly once in both D1 and Turso before course import.");
 const institutionId=String(d1Institutions[0].id);
 if(String(tursoInstitutions.rows[0].id)!==institutionId)throw new Error("D1 and Turso FUNAAB institution IDs differ; no course writes performed.");

 const d1Departments=await d1Rows("SELECT id,name FROM departments WHERE institution_id="+sqlValue(institutionId));
 const tursoDepartments=await turso.execute({sql:"SELECT id,name FROM departments WHERE institution_id=?",args:[institutionId]});
 const d1DeptMap=new Map(d1Departments.map(x=>[normalize(x.name),String(x.id)]));
 const tursoDeptMap=new Map(tursoDepartments.rows.map(x=>[normalize(x.name),String(x.id)]));
 const d1Existing=await d1Rows("SELECT id,course_code,title,department_id,status FROM courses WHERE institution_id="+sqlValue(institutionId));
 const tursoExisting=await turso.execute({sql:"SELECT id,course_code,title,department_id,status FROM courses WHERE institution_id=?",args:[institutionId]});
 const d1ByCode=new Map(d1Existing.map(x=>[normalize(x.course_code),x]));
 const tursoByCode=new Map(tursoExisting.rows.map(x=>[normalize(x.course_code),x]));
 const levelRows=await turso.execute({sql:"SELECT id,level_code FROM academic_levels WHERE institution_id=?",args:[institutionId]});
 const levelMap=new Map(levelRows.rows.map(x=>[String(x.level_code),String(x.id)]));
 const planned=[];

 for(const course of catalog){
  const codeKey=normalize(course.code);
  const d1Prior=d1ByCode.get(codeKey),tursoPrior=tursoByCode.get(codeKey);
  if(d1Prior&&tursoPrior&&String(d1Prior.id)!==String(tursoPrior.id))throw new Error("Course ID mismatch between D1 and Turso for "+course.code);
  const id=String(d1Prior?.id||tursoPrior?.id||stableId(course.code));
  if(d1Prior&&String(d1Prior.title)!==course.title)throw new Error("D1 title conflict for "+course.code+"; no overwrite attempted.");
  if(tursoPrior&&String(tursoPrior.title)!==course.title)throw new Error("Turso title conflict for "+course.code+"; no overwrite attempted.");
  const departmentKey=course.department?normalize(course.department):"";
  const d1DepartmentId=departmentKey?d1DeptMap.get(departmentKey)||null:null;
  const tursoDepartmentId=departmentKey?tursoDeptMap.get(departmentKey)||null:null;
  const departmentId=d1DepartmentId&&d1DepartmentId===tursoDepartmentId?d1DepartmentId:null;
  const levelMatch=String(course.code).match(/([1-6])\d{2}$/);
  const levelCode=levelMatch?String(Number(levelMatch[1])*100):null;
  const levelId=levelCode?levelMap.get(levelCode)||null:null;
  if(levelCode&&!levelId)throw new Error("Turso level "+levelCode+" is missing for "+course.code);
  const aliases=course.aliases||[];
  const metadata={
   review_status:"pending_review",
   source:"verified_funaab_catalogue_and_r2_material_evidence",
   source_evidence:course.evidence,
   aliases,
   department_candidate:course.department||null,
   department_mapping_status:course.department?(departmentId?"matched":"pending_review"):"not_assigned",
   offering_levels:levelCode?[levelCode]:[],
   note:"Course identity matched to official FUNAAB catalogue evidence and PRIME CBT material evidence. Imported inactive pending academic placement and programme-offering review; Practice remains locked until verified questions and the D1/Turso CBT runner are ready."
  };
  const description="Course identity matched to official FUNAAB catalogue evidence and PRIME CBT material evidence; academic placement and programme offering remain pending review.";
  planned.push({ ...course,id,institutionId,departmentId,levelCode,levelId,metadata,description,d1Action:d1Prior?"existing":"insert",tursoAction:tursoPrior?"existing":"insert" });
 }

 // Validate all natural keys and IDs before the first write.
 const plannedIds=new Set();
 const plannedCodes=new Set();
 for(const c of planned){
  if(plannedIds.has(c.id)||plannedCodes.has(normalize(c.code)))throw new Error("Duplicate planned course identity: "+c.code);
  plannedIds.add(c.id);plannedCodes.add(normalize(c.code));
 }

 const d1Inserts=planned.filter(c=>c.d1Action==="insert");
 for(const c of d1Inserts){
  const sql="INSERT OR IGNORE INTO courses (id,institution_id,department_id,course_code,title,description,status,metadata_json) VALUES ("+
   [c.id,c.institutionId,c.departmentId,c.code,c.title,c.description,"inactive",JSON.stringify(c.metadata)].map(sqlValue).join(",")+")";
  await d1Write(sql);
 }
 const tursoStatements=planned.filter(c=>c.tursoAction==="insert").map(c=>({
  sql:"INSERT OR IGNORE INTO courses (id,institution_id,department_id,course_code,title,description,status,metadata_json) VALUES (?,?,?,?,?,?,?,?)",
  args:[c.id,c.institutionId,c.departmentId,c.code,c.title,c.description,"inactive",JSON.stringify(c.metadata)]
 }));
 for(let i=0;i<tursoStatements.length;i+=60)await turso.batch(tursoStatements.slice(i,i+60),"write");

 // Do not create programme-unrestricted offerings for courses still under academic review.
 // Verified programme-specific offerings are managed by their own evidence-backed reconciliation.
 const offeringStatements=[];
  const d1After=await d1Rows("SELECT id,course_code,title,status,metadata_json FROM courses WHERE institution_id="+sqlValue(institutionId));
 const tursoAfter=await turso.execute({sql:"SELECT id,course_code,title,status,metadata_json FROM courses WHERE institution_id=?",args:[institutionId]});
 const d1Map=new Map(d1After.map(x=>[normalize(x.course_code),x]));
 const tursoMap=new Map(tursoAfter.rows.map(x=>[normalize(x.course_code),x]));
 for(const c of planned){
  const a=d1Map.get(normalize(c.code)),b=tursoMap.get(normalize(c.code));
  const expectedStatus=c.code==="ANP 101"?"active":"inactive";
  if(!a||!b||String(a.id)!==c.id||String(b.id)!==c.id||String(a.title)!==c.title||String(b.title)!==c.title||String(a.status)!==expectedStatus||String(b.status)!==expectedStatus)throw new Error("Post-import D1/Turso verification failed for "+c.code);
 }
 const d1Total=d1After.length;
 const tursoTotal=tursoAfter.rows.length;
 const offerings=await turso.execute({sql:"SELECT COUNT(*) AS n FROM course_offerings WHERE course_id IN (SELECT id FROM courses WHERE institution_id=?)",args:[institutionId]});
 console.log("FUNAAB_COURSES_CATALOGUED:",planned.length);
 console.log("D1_COURSES_CREATED:",d1Inserts.length);
 console.log("TURSO_COURSES_CREATED:",tursoStatements.length);
 console.log("D1_FUNAAB_COURSES_TOTAL:",d1Total);
 console.log("TURSO_FUNAAB_COURSES_TOTAL:",tursoTotal);
 console.log("TURSO_COURSE_OFFERINGS_CREATED:",offeringStatements.length);
 console.log("TURSO_FUNAAB_COURSE_OFFERINGS_TOTAL:",Number(offerings.rows[0].n));
 console.log("D1_TURSO_COURSE_IDS_MATCH:",true);
 console.log("INACTIVE_COURSES_PENDING_REVIEW:",planned.filter(c=>c.code!=="ANP 101").length);
 console.log("VERIFIED_ANP101_ACTIVE_COURSE_PRESERVED:",true);
 console.log("STUDENT_SELECTIONS_ENROLLMENTS_PAYMENTS_ENTITLEMENTS_TOUCHED:",false);
 console.log("R2_OBJECTS_MODIFIED:",false);
 console.log("QUESTIONS_IMPORTED:",0);
 console.log("PRACTICE_LAUNCH_ENABLED:",false);
}finally{await turso.close();}
