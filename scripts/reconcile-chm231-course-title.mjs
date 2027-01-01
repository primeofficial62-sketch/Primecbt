const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID,tursoUrl=process.env.TURSO_DATABASE_URL,tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [n,v] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken}))if(!v)throw new Error("Missing "+n);
if(!tursoUrl.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");
const {createClient}=await import("@libsql/client");
const db=createClient({url:tursoUrl,authToken:tursoToken});
const d1Url=`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
async function d1(sql){const r=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});const p=await r.json();if(!r.ok||p.success!==true)throw new Error("D1 query failed: "+JSON.stringify(p.errors||[]));return p.result?.[0]||{};}
const lit=v=>"'"+String(v).replace(/'/g,"''")+"'";
try{
 const a=(await d1("SELECT id,title,status,department_id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='CHM 231'")).results||[];
 const inst=(await db.execute("SELECT id FROM institutions WHERE slug='funaab'")).rows;
 if(inst.length!==1)throw new Error("FUNAAB institution missing in Turso.");
 const b=(await db.execute({sql:"SELECT id,title,status,department_id,metadata_json FROM courses WHERE institution_id=? AND course_code='CHM 231'",args:[inst[0].id]})).rows;
 if(a.length!==1||b.length!==1||String(a[0].id)!==String(b[0].id))throw new Error("CHM 231 must exist exactly once with matching D1/Turso IDs.");
 const oldTitles=["Chemical Physics","Basic Physical Chemistry I"];
 if(!oldTitles.includes(String(a[0].title))||!oldTitles.includes(String(b[0].title)))throw new Error("CHM 231 title is not an expected old or corrected value.");
 if(String(a[0].status)!=="inactive"||String(b[0].status)!=="inactive")throw new Error("CHM 231 must remain inactive.");
 const dept="dep_funaab_chemistry";
 if(![null,undefined,"",dept].includes(a[0].department_id)||![null,undefined,"",dept].includes(b[0].department_id))throw new Error("CHM 231 has a conflicting non-Chemistry department assignment.");
 const source="https://funaab.edu.ng/chm-231-course-synopsis/";
 const note="Official FUNAAB CHM 231 course synopsis identifies the course as Basic Physical Chemistry I (2 Units). Programme/level offering scope remains pending; do not activate until verified question content and curriculum scope are established.";
 await d1("UPDATE courses SET title="+lit("Basic Physical Chemistry I")+",department_id="+lit(dept)+",metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',"+lit(source)+",'$.official_title_verified',json('true'),'$.scope_review_note',"+lit(note)+"),updated_at=datetime('now') WHERE id="+lit(String(a[0].id))+" AND status='inactive'");
 await db.execute({sql:"UPDATE courses SET title=?,department_id=?,metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_title_verified',json('true'),'$.scope_review_note',?),updated_at=datetime('now') WHERE id=? AND status='inactive'",args:["Basic Physical Chemistry I",dept,source,note,String(b[0].id)]});
 const aa=(await d1("SELECT id,title,status,department_id FROM courses WHERE id="+lit(String(a[0].id)))).results||[];
 const bb=(await db.execute({sql:"SELECT id,title,status,department_id FROM courses WHERE id=?",args:[String(b[0].id)]})).rows;
 if(aa.length!==1||bb.length!==1||String(aa[0].title)!=="Basic Physical Chemistry I"||String(bb[0].title)!=="Basic Physical Chemistry I"||String(aa[0].status)!=="inactive"||String(bb[0].status)!=="inactive"||String(aa[0].department_id)!==dept||String(bb[0].department_id)!==dept)throw new Error("CHM 231 title parity verification failed.");
 console.log("CHM231_OFFICIAL_TITLE_VERIFIED: Basic Physical Chemistry I");
 console.log("D1_TURSO_TITLE_PARITY:true");
 console.log("COURSE_STATUS_UNCHANGED:inactive");
 console.log("COURSE_OFFERINGS_CREATED:0");
 console.log("QUESTION_BANKS_MATERIALS_AND_R2_OBJECTS_TOUCHED:false");
}finally{await db.close();}
