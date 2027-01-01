import { createClient } from "@libsql/client";

const accountId=process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken=process.env.CLOUDFLARE_API_TOKEN;
const databaseId=process.env.PRIME_CBT_D1_ID;
const tursoUrl=process.env.TURSO_DATABASE_URL;
const tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [name,value] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken}))if(!value)throw new Error("Missing "+name);
if(!tursoUrl.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");

const db=createClient({url:tursoUrl,authToken:tursoToken});
const key="course-materials/1796826068008-864c017bd4d01005f40cf041-AEM_301_Summary_Past_Questions_PRESIDO.pdf";
const officialTitle="Production Economics";
const legacyTitle="Introduction to Agricultural Extension and Rural Sociology";
const source="https://funaab.edu.ng/aem-301-course-synopsis/";
const calendar="https://funaab.edu.ng/wp-content/uploads/second.pdf#page=74";
const note="Official FUNAAB AEM 301 synopsis and University Calendar identify AEM 301 as Production Economics. The linked PRESIDO student-created PDF is titled Introduction to Agricultural Extension and Rural Sociology, which conflicts with the official AEM 301 identity. Keep the PDF in R2 and pending review but unlinked; do not reassign it to ARD 202/301 without independent content and course verification.";
const lit=v=>"'"+String(v).replace(/'/g,"''")+"'";
const d1Url=`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
async function d1(sql){
 const response=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});
 const payload=await response.json();
 if(!response.ok||payload.success!==true)throw new Error("D1 query failed: "+JSON.stringify(payload.errors||[]));
 return payload.result?.[0]||{};
}
try{
 const d1Courses=(await d1("SELECT id,course_code,title,status FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='AEM 301'")).results||[];
 const tursoCourses=(await db.execute("SELECT id,course_code,title,status FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='AEM 301'")).rows;
 if(d1Courses.length!==1||tursoCourses.length!==1)throw new Error("Expected exactly one AEM 301 course in D1 and Turso.");
 const a=d1Courses[0],b=tursoCourses[0];
 if(String(a.id)!==String(b.id))throw new Error("AEM 301 D1/Turso course IDs differ.");
 const d1Departments=(await d1("SELECT id,name FROM departments WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND name='Agricultural Economics and Farm Management'")).results||[];
 const tursoDepartments=(await db.execute("SELECT id,name FROM departments WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND name='Agricultural Economics and Farm Management'")).rows;
 if(d1Departments.length!==1||tursoDepartments.length!==1||String(d1Departments[0].id)!==String(tursoDepartments[0].id))throw new Error("Official AEM department identity is not consistent between D1 and Turso.");
 const officialDepartmentId=String(d1Departments[0].id);
 if(String(a.department_id||"")!==String(b.department_id||""))throw new Error("AEM 301 D1/Turso department assignments differ before reconciliation.");
 if(![legacyTitle,officialTitle].includes(String(a.title))||![legacyTitle,officialTitle].includes(String(b.title)))throw new Error("AEM 301 title is neither the expected legacy nor official title.");
 if(String(a.status)!=="inactive"||String(b.status)!=="inactive")throw new Error("AEM 301 must remain inactive.");

 const d1Materials=(await d1("SELECT id,storage_key,course_id,status,source_etag FROM material_registry WHERE storage_key="+lit(key))).results||[];
 const tursoMaterials=(await db.execute({sql:"SELECT id,storage_key,course_id,status,source_etag FROM course_materials WHERE storage_key=?",args:[key]})).rows;
 if(d1Materials.length!==1||tursoMaterials.length!==1)throw new Error("Expected the exact AEM 301 PRESIDO material in D1 and Turso.");
 const ma=d1Materials[0],mb=tursoMaterials[0];
 if(String(ma.id)!==String(mb.id)||String(ma.storage_key)!==key||String(mb.storage_key)!==key)throw new Error("D1/Turso material identity mismatch.");
 if(String(ma.status)!=="pending_review"||String(mb.status)!=="pending_review")throw new Error("Material is not pending_review; refusing to change it.");
 for(const row of [ma,mb])if(row.course_id&&String(row.course_id)!==String(a.id))throw new Error("Material is linked to a different course; refusing to overwrite.");

 await d1("UPDATE courses SET title="+lit(officialTitle)+",department_id="+lit(officialDepartmentId)+",metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',"+lit(source)+",'$.official_calendar_source',"+lit(calendar)+",'$.official_course_title_verified',json('true'),'$.course_identity_review',"+lit(note)+"),updated_at=datetime('now') WHERE id="+lit(String(a.id))+" AND course_code='AEM 301' AND title IN ("+lit(legacyTitle)+","+lit(officialTitle)+") AND status='inactive'");
 await db.execute({sql:"UPDATE courses SET title=?,department_id=?,metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_calendar_source',?,'$.official_course_title_verified',json('true'),'$.course_identity_review',?),updated_at=datetime('now') WHERE id=? AND course_code='AEM 301' AND title IN (?,?) AND status='inactive'",args:[officialTitle,officialDepartmentId,source,calendar,note,String(b.id),legacyTitle,officialTitle]});

 if(ma.course_id)await d1("UPDATE material_registry SET course_id=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id="+lit(String(ma.id))+" AND status='pending_review' AND course_id="+lit(String(a.id)));
 if(mb.course_id)await db.execute({sql:"UPDATE course_materials SET course_id=NULL,updated_at=datetime('now') WHERE id=? AND status='pending_review' AND course_id=?",args:[String(mb.id),String(b.id)]});

 const d1After=(await d1("SELECT id,course_code,title,status,department_id FROM courses WHERE id="+lit(String(a.id)))).results||[];
 const tursoAfter=(await db.execute({sql:"SELECT id,course_code,title,status,department_id FROM courses WHERE id=?",args:[String(b.id)]})).rows;
 const d1MatAfter=(await d1("SELECT id,course_id,status FROM material_registry WHERE id="+lit(String(ma.id)))).results||[];
 const tursoMatAfter=(await db.execute({sql:"SELECT id,course_id,status FROM course_materials WHERE id=?",args:[String(mb.id)]})).rows;
 if(d1After.length!==1||tursoAfter.length!==1||String(d1After[0].title)!==officialTitle||String(tursoAfter[0].title)!==officialTitle||String(d1After[0].department_id)!==officialDepartmentId||String(tursoAfter[0].department_id)!==officialDepartmentId||String(d1After[0].status)!=="inactive"||String(tursoAfter[0].status)!=="inactive")throw new Error("AEM 301 post-update course verification failed.");
 if(d1MatAfter.length!==1||tursoMatAfter.length!==1||d1MatAfter[0].course_id!==null||tursoMatAfter[0].course_id!==null||String(d1MatAfter[0].status)!=="pending_review"||String(tursoMatAfter[0].status)!=="pending_review")throw new Error("AEM 301 material unmapping verification failed.");
 console.log("AEM301_OFFICIAL_TITLE: "+officialTitle);
 console.log("AEM301_OFFICIAL_SYNOPSIS: "+source);
 console.log("AEM301_OFFICIAL_CALENDAR: "+calendar);
 console.log("D1_TURSO_COURSE_TITLE_AND_DEPARTMENT_PARITY: verified");
 console.log("OFFICIAL_DEPARTMENT: Agricultural Economics and Farm Management");
 console.log("AEM301_COURSE_STATUS: inactive (unchanged)");
 console.log("CONFLICTING_PRESIDO_PDF: retained in R2, pending_review, course_id=NULL in D1 and Turso");
 console.log("MATERIAL_CONTENT_OR_R2_OBJECT: unchanged");
 console.log("NO_REASSIGNMENT_TO_ARD_COURSE: true");
 console.log("NO_STUDENT_AUTH_PAYMENT_DATA_TOUCHED: true");
}finally{await db.close();}
