import {createClient} from "@libsql/client";
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID,tursoUrl=process.env.TURSO_DATABASE_URL,tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [n,v] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken}))if(!v)throw new Error("Missing "+n);
if(!tursoUrl.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");
const db=createClient({url:tursoUrl,authToken:tursoToken});
const d1Url=`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
async function d1(sql){const r=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});const p=await r.json();if(!r.ok||p.success!==true)throw new Error("D1 query failed: "+JSON.stringify(p.errors||[]));return p.result?.[0]||{};}
const lit=v=>"'"+String(v).replace(/'/g,"''")+"'";
const institution="funaab";
const sources={
 anp102:"https://funaab.edu.ng/funaab-ocw/opencourseware/Introductory%20Animal%20Physiology%20II.pdf",
 agriculturalAdministration:"https://funaab.edu.ng/agricultural-administration-course-sysnopsis/",
 aefm:"https://funaab.edu.ng/aefm-course-synopsis/",
 hospitality:"https://funaab.edu.ng/hospitality-and-tourism-course-synopsis/",
 abgCalendar:"https://funaab.edu.ng/wp-content/uploads/third.pdf#page=9"
};
const bagric=[
 "prg_funaab_agricultural-administration",
 "prg_funaab_agricultural-economics-and-farm-management",
 "prg_funaab_agricultural-extension-and-rural-development",
 "prg_funaab_animal-breeding-and-genetics",
 "prg_funaab_animal-nutrition",
 "prg_funaab_animal-physiology",
 "prg_funaab_animal-production-and-health",
 "prg_funaab_pasture-and-range-management",
 "prg_funaab_crop-protection",
 "prg_funaab_horticulture",
 "prg_funaab_plant-breeding-and-seed-technology",
 "prg_funaab_plant-physiology-and-crop-production",
 "prg_funaab_soil-science-and-land-management"
];
const specs=[
 {code:"ANP 102",title:"Introductory Animal Physiology II",department:"dep_funaab_animal-physiology",level:"100",programmes:bagric,source:sources.anp102,scope:"Compulsory for 100-level Agricultural students; applied to the University's 13 active B.Agric. programmes."},
 {code:"AEM 201",title:"Principles of Agricultural Economics",department:"dep_funaab_agricultural-economics-and-farm-management",level:"200",programmes:["prg_funaab_agricultural-administration","prg_funaab_agricultural-economics-and-farm-management"],source:sources.agriculturalAdministration+" ; "+sources.aefm,scope:"Listed in the 200-level Agricultural Administration course synopsis and AEFM departmental synopsis."},
 {code:"AEM 301",title:"Principles of Production Economics",department:"dep_funaab_agricultural-economics-and-farm-management",level:"300",programmes:["prg_funaab_agricultural-administration"],source:sources.agriculturalAdministration,scope:"Listed in the 300-level Agricultural Administration course synopsis."},
 {code:"CHM 101",title:"Introductory Physical Chemistry",department:"dep_funaab_chemistry",level:"100",programmes:["prg_funaab_agricultural-administration","prg_funaab_hospitality-and-tourism-management"],source:sources.agriculturalAdministration+" ; "+sources.hospitality,scope:"Listed in the 100-level Agricultural Administration and Hospitality and Tourism course synopses."},
 {code:"CHM 102",title:"Introductory Organic Chemistry",department:"dep_funaab_chemistry",level:"100",programmes:["prg_funaab_agricultural-administration","prg_funaab_hospitality-and-tourism-management"],source:sources.agriculturalAdministration+" ; "+sources.hospitality,scope:"Listed in the 100-level Agricultural Administration and Hospitality and Tourism course synopses."},
 {code:"ABG 311",title:"Applied Statistics and Animal Experimentation",department:"dep_funaab_animal-breeding-and-genetics",level:"300",programmes:["prg_funaab_animal-breeding-and-genetics"],source:sources.abgCalendar,scope:"Official FUNAAB University Calendar lists ABG 311 in the 300-level Animal Breeding and Genetics course synopses."},
 {code:"ABG 321",title:"Principles of Animal Genetics and Breeding",department:"dep_funaab_animal-breeding-and-genetics",level:"300",programmes:["prg_funaab_animal-breeding-and-genetics"],source:sources.abgCalendar,scope:"Official FUNAAB University Calendar lists ABG 321 in the 300-level Animal Breeding and Genetics course synopses."},
 {code:"BIO 101",title:"General Biology I",department:null,level:"100",programmes:["prg_funaab_hospitality-and-tourism-management"],source:sources.hospitality,scope:"Listed in the 100-level Hospitality and Tourism course synopsis."},
 {code:"STS 201",title:"Applied Statistics for Non-Majors",department:"dep_funaab_statistics",level:"200",programmes:["prg_funaab_agricultural-administration","prg_funaab_hospitality-and-tourism-management"],source:sources.agriculturalAdministration+" ; "+sources.hospitality,scope:"Listed in the 200-level Agricultural Administration and Hospitality and Tourism course synopses."},
 {code:"MTS 105",title:"Algebra and Trigonometry for Biological Sciences",department:"dep_funaab_mathematics",level:"100",programmes:["prg_funaab_agricultural-administration"],source:sources.agriculturalAdministration,scope:"Listed in the 100-level Agricultural Administration course synopsis."}
];
try{
 const inst=(await db.execute({sql:"SELECT id FROM institutions WHERE slug=?",args:[institution]})).rows;
 if(inst.length!==1)throw new Error("FUNAAB institution missing.");
 const levelRows=(await db.execute({sql:"SELECT id,level_code FROM academic_levels WHERE institution_id=? AND level_code IN ('100','200','300')",args:[inst[0].id]})).rows;
 const levels=new Map(levelRows.map(x=>[String(x.level_code),String(x.id)]));
 if(!levels.has("100")||!levels.has("200")||!levels.has("300"))throw new Error("Required academic levels missing.");
 const courseMap=new Map();
 for(const spec of specs){
  const d1Courses=(await d1("SELECT id,title,status,department_id,metadata_json FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code="+lit(spec.code))).results||[];
  const tursoCourses=(await db.execute({sql:"SELECT id,title,status,department_id,metadata_json FROM courses WHERE institution_id=? AND course_code=?",args:[inst[0].id,spec.code]})).rows;
  if(d1Courses.length!==1||tursoCourses.length!==1)throw new Error(spec.code+" must exist exactly once in D1 and Turso.");
  const a=d1Courses[0],b=tursoCourses[0];
  if(String(a.id)!==String(b.id))throw new Error(spec.code+" D1/Turso ID mismatch.");
  if(String(a.status)!=="inactive"||String(b.status)!=="inactive")throw new Error(spec.code+" must remain inactive until its question bank is ready.");
  const expectedDepartment=spec.department??"";
  if(String(a.department_id??"")!==expectedDepartment||String(b.department_id??"")!==expectedDepartment)throw new Error(spec.code+" department identity mismatch.");
  const allowed=spec.code==="AEM 301"?["Production Economics",spec.title]:[spec.title];
  if(!allowed.includes(String(a.title))||!allowed.includes(String(b.title)))throw new Error(spec.code+" unexpected title; refusing overwrite.");
  courseMap.set(spec.code,{id:String(b.id),spec});
  for(const programmeId of spec.programmes){
   const pr=(await db.execute({sql:"SELECT id,name,department_id,status FROM programmes WHERE id=? AND institution_id=?",args:[programmeId,inst[0].id]})).rows;
   if(pr.length!==1||String(pr[0].status)!=="active")throw new Error("Programme missing/inactive: "+programmeId);
  }
 }
 // Update AEM 301's title to the exact official title and attach evidence metadata.
 for(const spec of specs){
  const course=courseMap.get(spec.code);
  const metadata={official_title_source:spec.source,official_title_verified:true,official_scope_source:spec.source,official_scope_verified:true,official_level_code:spec.level,official_programme_scope:spec.programmes,scope_review_note:spec.scope};
  const meta=JSON.stringify(metadata);
  await d1("UPDATE courses SET title="+lit(spec.title)+",metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',"+lit(spec.source)+",'$.official_title_verified',json('true'),'$.official_scope_source',"+lit(spec.source)+",'$.official_scope_verified',json('true'),'$.official_level_code',"+lit(spec.level)+",'$.official_programme_scope',"+lit(JSON.stringify(spec.programmes))+",'$.scope_review_note',"+lit(spec.scope)+"),updated_at=datetime('now') WHERE id="+lit(course.id)+" AND status='inactive'");
  await db.execute({sql:"UPDATE courses SET title=?,metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_title_verified',json('true'),'$.official_scope_source',?,'$.official_scope_verified',json('true'),'$.official_level_code',?,'$.official_programme_scope',?,'$.scope_review_note',?),updated_at=datetime('now') WHERE id=? AND status='inactive'",args:[spec.title,spec.source,spec.source,spec.level,JSON.stringify(spec.programmes),spec.scope,course.id]});
  for(const programmeId of spec.programmes){
   const levelId=levels.get(spec.level);
   const existing=(await db.execute({sql:"SELECT id,academic_level_id,academic_session,semester FROM course_offerings WHERE course_id=? AND programme_id=? AND academic_level_id=? AND academic_session IS NULL AND semester IS NULL",args:[course.id,programmeId,levelId]})).rows;
   if(existing.length>1)throw new Error("Duplicate existing offering for "+spec.code+" / "+programmeId);
   if(existing.length===0){
    const id="off_"+spec.code.toLowerCase().replace(/[^a-z0-9]+/g,"_")+"_"+programmeId+"_"+spec.level;
    await db.execute({sql:"INSERT INTO course_offerings (id,course_id,programme_id,academic_level_id,academic_session,semester,is_required) VALUES (?,?,?,?,NULL,NULL,1)",args:[id,course.id,programmeId,levelId]});
   }
  }
  console.log("COURSE_SCOPE_VERIFIED:",spec.code,spec.title,"LEVEL",spec.level,"PROGRAMMES",spec.programmes.length);
 }
 // Verify exact per-course counts and no programme-unrestricted records.
 for(const spec of specs){
  const course=courseMap.get(spec.code);
  const rows=(await db.execute({sql:"SELECT co.id,p.id AS programme_id,al.level_code,c.title,c.status FROM course_offerings co JOIN programmes p ON p.id=co.programme_id JOIN academic_levels al ON al.id=co.academic_level_id JOIN courses c ON c.id=co.course_id WHERE co.course_id=? AND al.level_code=? AND co.academic_session IS NULL AND co.semester IS NULL",args:[course.id,spec.level]})).rows;
  if(rows.length!==spec.programmes.length||rows.some(x=>String(x.status)!=="inactive"||String(x.title)!==spec.title)||new Set(rows.map(x=>String(x.programme_id))).size!==spec.programmes.length)throw new Error(spec.code+" offering verification failed.");
  console.log("OFFERINGS_VERIFIED:",spec.code,rows.length);
 }
 const d1Aem=(await d1("SELECT title,status FROM courses WHERE course_code='AEM 301' AND institution_id=(SELECT id FROM institutions WHERE slug='funaab')")).results||[];
 const tAem=(await db.execute({sql:"SELECT title,status FROM courses WHERE institution_id=? AND course_code='AEM 301'",args:[inst[0].id]})).rows;
 if(d1Aem.length!==1||tAem.length!==1||String(d1Aem[0].title)!=="Principles of Production Economics"||String(tAem[0].title)!=="Principles of Production Economics")throw new Error("AEM 301 title parity verification failed.");
 const totals=await db.execute({sql:"SELECT COUNT(*) AS total,SUM(CASE WHEN c.status='inactive' THEN 1 ELSE 0 END) AS inactive FROM course_offerings co JOIN courses c ON c.id=co.course_id WHERE c.institution_id=?",args:[inst[0].id]});
 console.log("FUNAAB_TOTAL_VERIFIED_OFFERINGS:",Number(totals.rows[0].total));
 console.log("INACTIVE_COURSE_OFFERINGS:",Number(totals.rows[0].inactive));
 console.log("COURSE_STATUS_UNCHANGED:true");
 console.log("QUESTION_BANKS_MATERIALS_AND_R2_OBJECTS_TOUCHED:false");
}finally{await db.close();}
