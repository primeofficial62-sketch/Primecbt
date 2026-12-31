import {createClient} from "@libsql/client";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url),pdfParse=require("pdf-parse");
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!accountId||!apiToken||!url||!authToken)throw new Error("Missing R2/Turso credentials.");
const db=createClient({url,authToken});
const base="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/prime-cbt-pdfs/objects";
try{
 for(const code of ["PRM 263","MTS 101","GST 111","CHM 101"]){
  const c=await db.execute({sql:"SELECT id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code=?",args:[code]});
  if(!c.rows.length){console.log("NO_COURSE:",code);continue;}
  const m=await db.execute({sql:"SELECT title,storage_key FROM course_materials WHERE course_id=? AND status='pending_review' ORDER BY title LIMIT 2",args:[String(c.rows[0].id)]});
  for(const row of m.rows){
   const r=await fetch(base+"/"+encodeURIComponent(String(row.storage_key)),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
   if(!r.ok)throw new Error("R2 object fetch failed: "+r.status);
   const data=await pdfParse(Buffer.from(await r.arrayBuffer()));
   console.log("PDF_SAMPLE_BEGIN:",code,"|",String(row.title).slice(0,100));
   console.log(String(data.text||"").slice(0,7000).replace(/\r/g,""));
   console.log("PDF_SAMPLE_END:",code);
  }
 }
}finally{await db.close();}
