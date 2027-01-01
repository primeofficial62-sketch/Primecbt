import {createClient} from "@libsql/client";
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID,tursoUrl=process.env.TURSO_DATABASE_URL,tursoToken=process.env.TURSO_AUTH_TOKEN;
for(const [n,v] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken}))if(!v)throw new Error("Missing "+n);
if(!tursoUrl.startsWith("libsql://"))throw new Error("TURSO_DATABASE_URL must use libsql://.");
const db=createClient({url:tursoUrl,authToken:tursoToken});
const d1Url=`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
async function d1(sql){const r=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});const p=await r.json();if(!r.ok||p.success!==true)throw new Error("D1 query failed: "+JSON.stringify(p.errors||[]));return p.result?.[0]||{};}
const lit=v=>"'"+String(v).replace(/'/g,"''")+"'";
const facultySlug="college-of-entrepreneurial-and-development-studies";
const records=[
 {departmentId:"dep_funaab_accounting-and-cooperative-studies",department:"Accounting and Cooperative Studies",departmentSlug:"accounting-and-cooperative-studies",programmeId:"prg_funaab_cooperative-studies",programme:"Cooperative Studies",programmeSlug:"cooperative-studies"},
 {departmentId:"dep_funaab_development-studies",department:"Development Studies",departmentSlug:"development-studies",programmeId:"prg_funaab_development-studies",programme:"Development Studies",programmeSlug:"development-studies"}
];
try{
 const df=(await d1("SELECT id,name,slug FROM faculties WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND slug="+lit(facultySlug))).results||[];
 const tf=(await db.execute({sql:"SELECT id,name,slug FROM faculties WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND slug=?",args:[facultySlug]})).rows;
 if(df.length!==1||tf.length!==1||String(df[0].id)!==String(tf[0].id)||String(df[0].name)!==String(tf[0].name))throw new Error("COLENDS faculty is missing or inconsistent between D1 and Turso.");
 const facultyId=String(df[0].id);
 for(const r of records){
  const de=(await d1("SELECT id,name,slug,faculty_id FROM departments WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND (id="+lit(r.departmentId)+" OR slug="+lit(r.departmentSlug)+")")).results||[];
  const te=(await db.execute({sql:"SELECT id,name,slug,faculty_id FROM departments WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND (id=? OR slug=?)",args:[r.departmentId,r.departmentSlug]})).rows;
  if(de.length>1||te.length>1)throw new Error(r.department+" has a conflicting ID/slug collision.");
  for(const row of [...de,...te])if(String(row.id)!==r.departmentId||String(row.name)!==r.department||String(row.slug)!==r.departmentSlug||String(row.faculty_id)!==facultyId)throw new Error(r.department+" conflicts with an existing academic record.");
  const pe=(await d1("SELECT id,name,slug,award,department_id FROM programmes WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND (id="+lit(r.programmeId)+" OR slug="+lit(r.programmeSlug)+")")).results||[];
  const pt=(await db.execute({sql:"SELECT id,name,slug,award,department_id FROM programmes WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND (id=? OR slug=?)",args:[r.programmeId,r.programmeSlug]})).rows;
  if(pe.length>1||pt.length>1)throw new Error(r.programme+" has a conflicting ID/slug collision.");
  for(const row of [...pe,...pt])if(String(row.id)!==r.programmeId||String(row.name)!==r.programme||String(row.slug)!==r.programmeSlug||String(row.award)!=="B.Sc."||String(row.department_id)!==r.departmentId)throw new Error(r.programme+" conflicts with an existing academic record.");
 }
 for(const r of records){
  await d1("INSERT OR IGNORE INTO departments (id,institution_id,faculty_id,name,slug) SELECT "+lit(r.departmentId)+",i.id,"+lit(facultyId)+","+lit(r.department)+","+lit(r.departmentSlug)+" FROM institutions i WHERE i.slug='funaab'");
  await db.execute({sql:"INSERT OR IGNORE INTO departments (id,institution_id,faculty_id,name,slug) SELECT ?,i.id,?,?,? FROM institutions i WHERE i.slug='funaab'",args:[r.departmentId,facultyId,r.department,r.departmentSlug]});
  await d1("INSERT OR IGNORE INTO programmes (id,institution_id,department_id,name,award,slug,status) SELECT "+lit(r.programmeId)+",i.id,"+lit(r.departmentId)+","+lit(r.programme)+",'B.Sc.',"+lit(r.programmeSlug)+",'active' FROM institutions i WHERE i.slug='funaab'");
  await db.execute({sql:"INSERT OR IGNORE INTO programmes (id,institution_id,department_id,name,award,slug,status) SELECT ?,i.id,?,?,'B.Sc.',?,'active' FROM institutions i WHERE i.slug='funaab'",args:[r.programmeId,r.departmentId,r.programme,r.programmeSlug]});
 }
 for(const r of records){
  const de=(await d1("SELECT id,name,slug,faculty_id FROM departments WHERE id="+lit(r.departmentId))).results||[];
  const te=(await db.execute({sql:"SELECT id,name,slug,faculty_id FROM departments WHERE id=?",args:[r.departmentId]})).rows;
  const pe=(await d1("SELECT id,name,slug,award,department_id,status FROM programmes WHERE id="+lit(r.programmeId))).results||[];
  const pt=(await db.execute({sql:"SELECT id,name,slug,award,department_id,status FROM programmes WHERE id=?",args:[r.programmeId]})).rows;
  if(de.length!==1||te.length!==1||pe.length!==1||pt.length!==1)throw new Error(r.programme+" missing after insert.");
  for(const row of [...de,...te])if(String(row.name)!==r.department||String(row.faculty_id)!==facultyId)throw new Error(r.department+" verification failed.");
  for(const row of [...pe,...pt])if(String(row.name)!==r.programme||String(row.award)!=="B.Sc."||String(row.department_id)!==r.departmentId||String(row.status)!=="active")throw new Error(r.programme+" verification failed.");
  console.log("PROGRAMME_VERIFIED_D1_TURSO:",r.programme,"B.Sc.",r.department);
 }
 const countsD=(await d1("SELECT COUNT(*) AS n FROM programmes WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab')")).results||[];
 const countsT=(await db.execute("SELECT COUNT(*) AS n FROM programmes WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab')")).rows;
 console.log("FUNAAB_PROGRAMME_COUNTS_BEFORE_FINAL_CHECK:",JSON.stringify({d1:Number(countsD[0]?.n),turso:Number(countsT[0]?.n)}));
 if(Number(countsD[0]?.n)!==Number(countsT[0]?.n))throw new Error("FUNAAB programme catalogue count parity mismatch.");
 if(Number(countsD[0]?.n)<57)throw new Error("Expected at least 57 programmes after adding the two approved programmes.");
 console.log("FUNAAB_PROGRAMME_COUNT_D1_TURSO:",Number(countsD[0].n));
 console.log("COURSE_OFFERINGS_CREATED:0");
 console.log("COURSE_RECORDS_QUESTIONS_MATERIALS_AND_R2_OBJECTS_TOUCHED:false");
}finally{await db.close();}
