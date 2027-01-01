import { createClient } from "@libsql/client";

const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID;
const tursoUrl=process.env.TURSO_DATABASE_URL,tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [name,value] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken}))if(!value)throw new Error("Missing "+name);
if(!tursoUrl.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");
const db=createClient({url:tursoUrl,authToken:tursoToken});
const d1Url=`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
async function d1(sql){
 const r=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});
 const p=await r.json();if(!r.ok||p.success!==true)throw new Error("D1 query failed: "+JSON.stringify(p.errors||[]));
 return p.result?.[0]||{};
}
const lit=v=>"'"+String(v).replace(/'/g,"''")+"'";
const officialDepartmentId="dep_funaab_chemistry";
const courses=[
 {code:"CHM 101",old:"General Physical Chemistry",title:"Introductory Physical Chemistry",source:"https://funaab.edu.ng/chm-101-course-synopsis/",note:"Official FUNAAB CHM 101 synopsis identifies the course as Introductory Physical Chemistry. The R2 practice pack uses the shortened variant General Physical Chemistry; keep the course inactive pending content and offering review."},
 {code:"CHM 102",old:"Organic Chemistry",title:"Introductory Organic Chemistry",source:"https://funaab.edu.ng/chm-102-course-synopsis/",note:"Official FUNAAB CHM 102 synopsis identifies the course as Introductory Organic Chemistry. The R2 note uses a shortened title; keep the course inactive pending content and offering review."},
 {code:"CHM 211",old:"Basic Organic Chemistry",title:"Basic Inorganic Chemistry I",source:"https://funaab.edu.ng/chm-course-synopsis/",note:"Official FUNAAB CHM 211 synopsis identifies the course as Basic Inorganic Chemistry I. The linked student-created CHM 211/221 assignment material contains organic-chemistry content and must remain under review; do not publish or reassign it."},
 {code:"CHM 202",old:"Introduction to Analytical Chemistry",title:"Introductory Analytical Chemistry",source:"https://funaab.edu.ng/chm-202-course-synopsis/",note:"Official FUNAAB CHM 202 synopsis identifies the course as Introductory Analytical Chemistry, matching the R2 lecture material title. Keep the course inactive pending content and offering review."}
];
try{
 const d1Department=(await d1("SELECT id,name FROM departments WHERE id='dep_funaab_chemistry'")).results||[];
 const tursoDepartment=(await db.execute("SELECT id,name FROM departments WHERE id='dep_funaab_chemistry'")).rows;
 if(d1Department.length!==1||tursoDepartment.length!==1||String(d1Department[0].name)!==String(tursoDepartment[0].name))throw new Error("Official FUNAAB Chemistry department is missing or inconsistent in D1/Turso.");
 for(const course of courses){
  const d1Rows=(await d1("SELECT id,course_code,title,status,department_id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code="+lit(course.code))).results||[];
  const tursoRows=(await db.execute({sql:"SELECT id,course_code,title,status,department_id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code=?",args:[course.code]})).rows;
  if(d1Rows.length!==1||tursoRows.length!==1)throw new Error("Expected exactly one "+course.code+" row in D1 and Turso.");
  const a=d1Rows[0],b=tursoRows[0];
  console.log("CHEMISTRY_COURSE_PREFLIGHT:",JSON.stringify({code:course.code,d1_id:a.id,turso_id:b.id,d1_department_id:a.department_id,turso_department_id:b.department_id,d1_title:a.title,turso_title:b.title}));
  if(String(a.id)!==String(b.id))throw new Error(course.code+" D1/Turso course IDs differ.");
  if(![null,undefined,"",officialDepartmentId].includes(a.department_id)||![null,undefined,"",officialDepartmentId].includes(b.department_id))throw new Error(course.code+" has an unexpected department assignment.");
  if(![course.old,course.title].includes(String(a.title))||![course.old,course.title].includes(String(b.title)))throw new Error(course.code+" title is neither expected legacy nor official value.");
  if(String(a.status)!=="inactive"||String(b.status)!=="inactive")throw new Error(course.code+" must remain inactive.");
  const updateD1="UPDATE courses SET title="+lit(course.title)+",department_id="+lit(officialDepartmentId)+",metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',"+lit(course.source)+",'$.official_course_title_verified',json('true'),'$.course_identity_review',"+lit(course.note)+"),updated_at=datetime('now') WHERE id="+lit(String(a.id))+" AND course_code="+lit(course.code)+" AND title IN ("+lit(course.old)+","+lit(course.title)+") AND status='inactive'";
  await d1(updateD1);
  await db.execute({sql:"UPDATE courses SET title=?,department_id=?,metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_course_title_verified',json('true'),'$.course_identity_review',?),updated_at=datetime('now') WHERE id=? AND course_code=? AND title IN (?,?) AND status='inactive'",args:[course.title,officialDepartmentId,course.source,course.note,String(b.id),course.code,course.old,course.title]});
  const d1After=(await d1("SELECT id,course_code,title,status,department_id FROM courses WHERE id="+lit(String(a.id)))).results||[];
  const tursoAfter=(await db.execute({sql:"SELECT id,course_code,title,status,department_id FROM courses WHERE id=?",args:[String(b.id)]})).rows;
  if(d1After.length!==1||tursoAfter.length!==1||String(d1After[0].title)!==course.title||String(tursoAfter[0].title)!==course.title||String(d1After[0].status)!=="inactive"||String(tursoAfter[0].status)!=="inactive"||String(d1After[0].department_id)!==officialDepartmentId||String(tursoAfter[0].department_id)!==officialDepartmentId)throw new Error(course.code+" post-update parity failed.");
  console.log("OFFICIAL_COURSE_TITLE_VERIFIED:",course.code,course.title);
  console.log("SOURCE:",course.source);
  console.log("D1_TURSO_TITLE_AND_DEPARTMENT_PARITY: true");
  console.log("OFFICIAL_DEPARTMENT: Chemistry");
  console.log("STATUS: inactive (unchanged)");
 }
 console.log("NO_QUESTION_BANKS_MATERIALS_STUDENT_AUTH_OR_PAYMENT_DATA_TOUCHED: true");
}finally{await db.close();}
