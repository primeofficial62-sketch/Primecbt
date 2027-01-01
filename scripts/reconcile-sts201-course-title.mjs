import {createClient} from "@libsql/client";
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID,tursoUrl=process.env.TURSO_DATABASE_URL,tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [n,v] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken}))if(!v)throw new Error("Missing "+n);
if(!tursoUrl.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");
const db=createClient({url:tursoUrl,authToken:tursoToken});
const d1Url=`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
async function d1(sql){const r=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});const p=await r.json();if(!r.ok||p.success!==true)throw new Error("D1 query failed: "+JSON.stringify(p.errors||[]));return p.result?.[0]||{};}
const lit=v=>"'"+String(v).replace(/'/g,"''")+"'";
try{
 const d1Rows=(await d1("SELECT id,course_code,title,status,department_id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='STS 201'")).results||[];
 const tursoRows=(await db.execute("SELECT id,course_code,title,status,department_id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='STS 201'")).rows;
 if(d1Rows.length!==1||tursoRows.length!==1)throw new Error("Expected exactly one STS 201 row in D1 and Turso.");
 const a=d1Rows[0],b=tursoRows[0],official="Applied Statistics for Non-Majors",legacy="Introduction to Statistics";
 if(String(a.id)!==String(b.id))throw new Error("STS 201 D1/Turso IDs differ.");
 if(String(a.department_id)!=="dep_funaab_statistics"||String(b.department_id)!=="dep_funaab_statistics")throw new Error("STS 201 department identity is not verified.");
 if(![legacy,official].includes(String(a.title))||![legacy,official].includes(String(b.title)))throw new Error("STS 201 title is neither expected legacy nor official value.");
 if(String(a.status)!=="inactive"||String(b.status)!=="inactive")throw new Error("STS 201 must remain inactive.");
 const source="https://funaab.edu.ng/agricultural-administration-course-sysnopsis/";
 const calendar="https://funaab.edu.ng/wp-content/uploads/seventh.pdf#page=61";
 const note="Current FUNAAB STS 201 synopsis names the course Applied Statistics (for Non-Majors). The 2019–2022 University Calendar also uses Statistics for Agricultural and Biological Sciences for the same non-major course. Keep the STA 201 alias and leave the course inactive until programme scope and the merged question/material content are verified.";
 await d1("UPDATE courses SET title="+lit(official)+",metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',"+lit(source)+",'$.official_calendar_source',"+lit(calendar)+",'$.official_course_title_verified',json('true'),'$.course_identity_review',"+lit(note)+"),updated_at=datetime('now') WHERE id="+lit(String(a.id))+" AND title IN ("+lit(legacy)+","+lit(official)+") AND status='inactive'");
 await db.execute({sql:"UPDATE courses SET title=?,metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_calendar_source',?,'$.official_course_title_verified',json('true'),'$.course_identity_review',?),updated_at=datetime('now') WHERE id=? AND title IN (?,?) AND status='inactive'",args:[official,source,calendar,note,String(b.id),legacy,official]});
 const aa=(await d1("SELECT id,title,status,department_id FROM courses WHERE id="+lit(String(a.id)))).results||[];
 const bb=(await db.execute({sql:"SELECT id,title,status,department_id FROM courses WHERE id=?",args:[String(b.id)]})).rows;
 if(aa.length!==1||bb.length!==1||String(aa[0].title)!==official||String(bb[0].title)!==official||String(aa[0].department_id)!=="dep_funaab_statistics"||String(bb[0].department_id)!=="dep_funaab_statistics"||String(aa[0].status)!=="inactive"||String(bb[0].status)!=="inactive")throw new Error("STS 201 post-update verification failed.");
 console.log("STS201_OFFICIAL_TITLE:",official);
 console.log("OFFICIAL_SYNOPSIS:",source);
 console.log("ALTERNATE_CALENDAR_TITLE: Statistics for Agricultural and Biological Sciences");
 console.log("STA201_ALIAS_PRESERVED:true");
 console.log("D1_TURSO_TITLE_AND_DEPARTMENT_PARITY:true");
 console.log("STATUS: inactive (unchanged)");
 console.log("QUESTIONS_MATERIALS_AND_R2_OBJECTS_TOUCHED:false");
}finally{await db.close();}
