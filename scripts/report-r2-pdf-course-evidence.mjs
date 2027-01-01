import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const require=createRequire(import.meta.url);
const pdfParse=require("pdf-parse");
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN;
if(!accountId||!apiToken)throw new Error("Missing R2 read credentials.");
const base="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/prime-cbt-pdfs/objects";
async function list(){let cursor="",out=[];do{const u=new URL(base);u.searchParams.set("per_page","1000");u.searchParams.set("prefix","course-materials/");if(cursor)u.searchParams.set("cursor",cursor);const r=await fetch(u,{headers:{Authorization:"Bearer "+apiToken}});const j=await r.json();if(!r.ok||!j.success)throw new Error("R2 list failed: "+JSON.stringify(j.errors||[]));out.push(...(j.result||[]));cursor=j.result_info?.is_truncated?(j.result_info?.cursor||""):"";if(j.result_info?.is_truncated&&!cursor)throw new Error("Missing R2 cursor");}while(cursor);return out.filter(x=>String(x.key||"").toLowerCase().endsWith(".pdf"));}
const objects=await list(),unique=new Map();for(const o of objects){const k=o.etag||o.key;if(!unique.has(k))unique.set(k,o);}
const codeRx=/\b[A-Z]{2,4}[-_ ]?\d{3}\b/g;
const evidence=[];let parsed=0,skipped=0;
for(const o of unique.values()){
 const key=String(o.key),filename=key.split("/").pop();
 try{
  const r=await fetch(base+"/"+encodeURIComponent(key),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
  if(!r.ok)throw new Error("HTTP "+r.status);
  const data=await pdfParse(Buffer.from(await r.arrayBuffer()),{max:3});
  const text=String(data.text||"").replace(/\s+/g," ").trim();
  const codes=[...new Set([...(filename.toUpperCase().match(codeRx)||[]),...(text.toUpperCase().match(codeRx)||[])].map(x=>x.replace(/[-_ ]/g," ")))];
  const snippets=text.split(/(?<=[.!?])\s+/).filter(line=>/(course|department|faculty|college|university|semester|level|agriculture|abeokuta|funaab|title|code)/i.test(line)).slice(0,4).map(x=>x.slice(0,180));
  evidence.push({file:filename.slice(0,160),codes,header_evidence:snippets});
  parsed++;
 }catch(e){skipped++;evidence.push({file:filename.slice(0,160),codes:[],parse_error:String(e?.message||e).slice(0,120)});}
}
console.log("R2_OBJECTS:",objects.length);
console.log("UNIQUE_PDF_CONTENTS:",unique.size);
console.log("PARSED_PDFS:",parsed);
console.log("SKIPPED_PDFS:",skipped);
console.log("PDF_COURSE_EVIDENCE:",JSON.stringify(evidence));
await mkdir("artifacts",{recursive:true});
await writeFile("artifacts/r2-pdf-course-evidence.json",JSON.stringify({generated_at:new Date().toISOString(),object_count:objects.length,unique_pdf_contents:unique.size,parsed_pdfs:parsed,skipped_pdfs:skipped,evidence},null,2));
console.log("EVIDENCE_ARTIFACT_WRITTEN: artifacts/r2-pdf-course-evidence.json");
console.log("READ_ONLY_NO_DATA_WRITTEN: true");

// Read-only evidence refresh for course catalogue review; no records are written.
