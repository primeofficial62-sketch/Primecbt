import {createClient} from "@libsql/client";
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID,tursoUrl=process.env.TURSO_DATABASE_URL,tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [n,v] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken}))if(!v)throw new Error("Missing "+n);
if(!tursoUrl.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");
const db=createClient({url:tursoUrl,authToken:tursoToken});
const d1Url=`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
async function d1(sql){const r=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});const p=await r.json();if(!r.ok||p.success!==true)throw new Error("D1 query failed: "+JSON.stringify(p.errors||[]));return p.result?.[0]||{};}
const lit=v=>"'"+String(v).replace(/'/g,"''")+"'";
const departmentId="dep_funaab_forestry-and-wildlife-management";
const courses=[
 {code:"FRM 211",old:"Introduction to Forestry and Wildlife Management",title:"Introduction to Forestry Resources Management",source:"https://funaab.edu.ng/wp-content/uploads/second.pdf#page=53",note:"Official FUNAAB University Calendar 2019–2022 lists FRM 211 as Introduction to Forestry Resources Management. Keep inactive pending material and programme verification."},
 {code:"FWM 312",old:"Amphibians",title:"Herpetology: Amphibians",source:"https://funaab.edu.ng/forestry-and-wildlife-management-courses/",note:"Official FUNAAB Forestry and Wildlife Management course listing names FWM 312 Herpetology: Amphibians. Keep inactive pending material and programme verification."}
];
try{
 const d1Dept=(await d1("SELECT id,name FROM departments WHERE id="+lit(departmentId))).results||[];
 const tursoDept=(await db.execute({sql:"SELECT id,name FROM departments WHERE id=?",args:[departmentId]})).rows;
 if(d1Dept.length!==1||tursoDept.length!==1||String(d1Dept[0].name)!==String(tursoDept[0].name))throw new Error("Forestry and Wildlife department mismatch.");
 for(const c of courses){
  const aRows=(await d1("SELECT id,course_code,title,status,department_id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code="+lit(c.code))).results||[];
  const bRows=(await db.execute({sql:"SELECT id,course_code,title,status,department_id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code=?",args:[c.code]})).rows;
  if(aRows.length!==1||bRows.length!==1)throw new Error("Expected one "+c.code+" course in both stores.");
  const a=aRows[0],b=bRows[0];
  if(String(a.id)!==String(b.id))throw new Error(c.code+" D1/Turso course ID mismatch.");
  if(![c.old,c.title].includes(String(a.title))||![c.old,c.title].includes(String(b.title)))throw new Error(c.code+" unexpected course title.");
  if(String(a.status)!=="inactive"||String(b.status)!=="inactive")throw new Error(c.code+" must remain inactive.");
  if(![null,undefined,"",departmentId].includes(a.department_id)||![null,undefined,"",departmentId].includes(b.department_id))throw new Error(c.code+" unexpected department.");
  await d1("UPDATE courses SET title="+lit(c.title)+",department_id="+lit(departmentId)+",metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',"+lit(c.source)+",'$.official_course_title_verified',json('true'),'$.course_identity_review',"+lit(c.note)+"),updated_at=datetime('now') WHERE id="+lit(String(a.id))+" AND title IN ("+lit(c.old)+","+lit(c.title)+") AND status='inactive'");
  await db.execute({sql:"UPDATE courses SET title=?,department_id=?,metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_course_title_verified',json('true'),'$.course_identity_review',?),updated_at=datetime('now') WHERE id=? AND title IN (?,?) AND status='inactive'",args:[c.title,departmentId,c.source,c.note,String(b.id),c.old,c.title]});
  const aa=(await d1("SELECT id,title,status,department_id FROM courses WHERE id="+lit(String(a.id)))).results||[];
  const bb=(await db.execute({sql:"SELECT id,title,status,department_id FROM courses WHERE id=?",args:[String(b.id)]})).rows;
  if(aa.length!==1||bb.length!==1||String(aa[0].title)!==c.title||String(bb[0].title)!==c.title||String(aa[0].department_id)!==departmentId||String(bb[0].department_id)!==departmentId||String(aa[0].status)!=="inactive"||String(bb[0].status)!=="inactive")throw new Error(c.code+" post-update verification failed.");
  console.log("OFFICIAL_COURSE_TITLE_VERIFIED:",c.code,c.title);
  console.log("SOURCE:",c.source);
  console.log("D1_TURSO_TITLE_AND_DEPARTMENT_PARITY: true");
  console.log("STATUS: inactive (unchanged)");
 }
 console.log("QUESTION_BANKS_MATERIALS_AND_R2_OBJECTS_TOUCHED: false");
}finally{await db.close();}
