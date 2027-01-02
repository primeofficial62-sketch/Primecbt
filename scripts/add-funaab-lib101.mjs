import { createClient } from "@libsql/client";
import { createHash } from "node:crypto";

const account=process.env.CLOUDFLARE_ACCOUNT_ID, token=process.env.CLOUDFLARE_API_TOKEN;
const dbId=process.env.PRIME_CBT_D1_ID, url=process.env.TURSO_DATABASE_URL, authToken=process.env.TURSO_AUTH_TOKEN;
for(const [k,v] of Object.entries({account,token,dbId,url,authToken})) if(!v) throw Error("Missing "+k);
if(!url.startsWith("libsql://")) throw Error("TURSO_DATABASE_URL must use libsql://.");
const code="LIB 101";
const title="LIB 101 (title pending academic verification)";
const institutionSlug="funaab";
const id="funaab_course_"+createHash("sha256").update("funaab|lib101").digest("hex").slice(0,24);
const evidence=["R2 file LIB101_MANUAL_PDF_BY_GEN_DAVID_com.pdf; OCR identifies a manual on use of libraries in tertiary institutions."];
const metadata={review_status:"pending_review",source:"r2_pdf_evidence",source_evidence:evidence,aliases:["LIB101"],offering_levels:["100"],note:"Course identity added from an R2 LIB101 manual. Official course title and programme placement require academic verification; imported inactive and not enabled for practice."};
const description="Library-use and information-literacy course; official title pending academic verification.";
const literal=v=>"'"+String(v).replace(/'/g,"''")+"'";
const endpoint=`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${dbId}/query`;
async function d1(sql){const r=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql})});const j=await r.json();if(!r.ok||j.success!==true)throw Error("D1 query failed: "+JSON.stringify(j.errors||[]));return j.result?.[0]?.results||[];}
const turso=createClient({url,authToken});
try{
 const di=await d1("SELECT id FROM institutions WHERE slug="+literal(institutionSlug));
 const ti=await turso.execute({sql:"SELECT id FROM institutions WHERE slug=?",args:[institutionSlug]});
 if(di.length!==1||ti.rows.length!==1||String(di[0].id)!==String(ti.rows[0].id)) throw Error("FUNAAB institution is missing or D1/Turso IDs differ.");
 const inst=String(di[0].id);
 const ds=await d1("SELECT id,title FROM courses WHERE institution_id="+literal(inst)+" AND upper(replace(course_code,' ',''))='LIB101'");
 const ts=await turso.execute({sql:"SELECT id,title FROM courses WHERE institution_id=? AND upper(replace(course_code,' ',''))='LIB101'",args:[inst]});
 for(const x of [...ds,...ts.rows]) if(String(x.id)!==id || String(x.title)!==title) throw Error("Existing LIB101 record conflicts; no overwrite attempted.");
 if(!ds.length) await d1("INSERT INTO courses (id,institution_id,course_code,title,description,status,metadata_json) VALUES ("+[id,inst,code,title,description,"inactive",JSON.stringify(metadata)].map(literal).join(",")+")");
 if(!ts.rows.length) await turso.execute({sql:"INSERT INTO courses (id,institution_id,course_code,title,description,status,metadata_json) VALUES (?,?,?,?,?,?,?)",args:[id,inst,code,title,description,"inactive",JSON.stringify(metadata)]});
 const dv=await d1("SELECT id,course_code,title,status,metadata_json FROM courses WHERE id="+literal(id));
 const tv=await turso.execute({sql:"SELECT id,course_code,title,status,metadata_json FROM courses WHERE id=?",args:[id]});
 if(dv.length!==1||tv.rows.length!==1||String(dv[0].id)!==String(tv.rows[0].id)||dv[0].title!==tv.rows[0].title) throw Error("Post-write D1/Turso parity verification failed.");
 for(const row of [dv[0],tv.rows[0]]){const m=JSON.parse(row.metadata_json||"{}");if(!m.offering_levels?.includes("100")||m.review_status!=="pending_review")throw Error("LIB101 metadata verification failed.");}
 console.log("LIB101_D1_TURSO_PARITY: PASS");
 console.log("COURSE_ID:",id);
 console.log("COURSE_TITLE:",title);
 console.log("LEVEL:", "100 (metadata offering level)");
 console.log("STATUS: inactive pending academic title/programme verification");
 console.log("TOPICS_CREATED: 0");
 console.log("QUESTIONS_CREATED: 0");
}finally{await turso.close();}
