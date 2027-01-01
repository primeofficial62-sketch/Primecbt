import { createClient } from "@libsql/client";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url),pdfParse=require("pdf-parse");
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!accountId||!apiToken||!url||!authToken)throw new Error("Missing read credentials.");
const db=createClient({url,authToken});
const base="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/prime-cbt-pdfs/objects";
try{
 for(const code of ["AGX 211","GST 101","GST 111","PHY 103","CHM 101","GEO 101","MTS 101","PRM 263"]){
  const compactCode=code.replace(/\s/g,"");
  const material=await db.execute({sql:"SELECT title,storage_key FROM course_materials WHERE status='pending_review' AND (title LIKE ? OR title LIKE ? OR storage_key LIKE ? OR storage_key LIKE ?) ORDER BY title LIMIT 1",args:["%"+code+"%","%"+compactCode+"%","%"+code.replace(/ /g,"_")+"%","%"+compactCode+"%"]});
  if(!material.rows.length){console.log("MATERIAL_NOT_FOUND:",code);continue;}
  const row=material.rows[0];
  const response=await fetch(base+"/"+encodeURIComponent(String(row.storage_key)),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw new Error("R2 "+response.status+" for "+code);
  const parsed=await pdfParse(Buffer.from(await response.arrayBuffer()));
  const raw=String(parsed.text||"").replace(/\r/g,"");
  const heading=/(?:section\s+[a-z]\s*:\s*answer\s*key|answer\s*key|correct\s*answers?|^\s*001\.\s*answer\s*:)/im.exec(raw);
  const qText=heading?raw.slice(0,heading.index):raw;
  const aText=heading?raw.slice(heading.index):"";
  const numbered=[...aText.matchAll(/(\d{1,3})\s*[.)]?\s*(?:Answer\s*:\s*)?([A-D])(?=\s|$)/gim)];
  const compact=[...aText.matchAll(/(?:^|\s)(\d{1,3})\s*([A-D])(?=\s|$)/g)];
  const answers=new Set([...numbered,...compact].map(x=>Number(x[1])).filter(n=>n>=1&&n<=500));
  console.log("\n=== R2_QUESTION_FORMAT_BEGIN:",code,"|",row.title,"| pages:",parsed.numpages,"| question chars:",qText.length,"| answer key:",Boolean(heading),"| answer nums:",answers.size,"===");
  console.log("QUESTION_SECTION_SAMPLE:",qText.slice(0,4500));
  console.log("ANSWER_SECTION_SAMPLE:",aText.slice(0,4500));
  console.log("=== R2_QUESTION_FORMAT_END:",code,"===");
 }
}finally{await db.close();}
