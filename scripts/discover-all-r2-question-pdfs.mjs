import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !apiToken) throw new Error("Missing Cloudflare R2 credentials.");
const endpoint = "https://api.cloudflare.com/client/v4/accounts/" + accountId + "/r2/buckets/prime-cbt-pdfs/objects";

async function listAllObjects() {
  let cursor = "";
  const objects = [];
  do {
    const url = new URL(endpoint);
    url.searchParams.set("per_page", "1000");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, { headers: { Authorization: "Bearer " + apiToken } });
    const payload = await response.json();
    if (!response.ok || payload.success !== true) throw new Error("R2 list failed: " + JSON.stringify(payload.errors || []));
    objects.push(...(payload.result || []));
    cursor = payload.result_info?.is_truncated ? (payload.result_info?.cursor || "") : "";
    if (payload.result_info?.is_truncated && !cursor) throw new Error("R2 listing truncated without a continuation cursor.");
  } while (cursor);
  return objects;
}
const clean = s => String(s || "").replace(/\\s+/g, " ").trim();
const extension = key => {
  const match = String(key || "").toLowerCase().match(/\\.([a-z0-9]{1,8})$/);
  return match ? match[1] : "(none)";
};
const questionCount = text => {
  const matches = [...text.matchAll(/^\\s*(\\d{1,3})[.)]\\s+\\S/gm)].map(x => Number(x[1])).filter(n => n >= 1 && n <= 500);
  return new Set(matches).size;
};
const answerCount = text => {
  const numbered = [...text.matchAll(/^\\s*(\\d{1,3})[.)]?\\s*(?:Answer|Ans)\\s*[:.)-]\\s*([A-D])/gim)];
  const compact = [...text.matchAll(/(?:^|\\s)(\\d{1,3})\\s*([A-D])(?=\\s|$)/g)];
  return Math.max(new Set(numbered.map(x => Number(x[1])).size, new Set(compact.map(x => Number(x[1])).size));
};
function countJsonQuestions(value) {
  let count = 0;
  const visit = node => {
    if (Array.isArray(node)) { for (const item of node) visit(item); return; }
    if (!node || typeof node !== "object") return;
    const keys = Object.keys(node).map(x => x.toLowerCase());
    if (keys.some(k => ["question","question_text","questiontext","prompt"].includes(k)) &&
        keys.some(k => ["options","choices","answers","correct_answer","correct_index"].includes(k))) count++;
    for (const child of Object.values(node)) visit(child);
  };
  visit(value);
  return count;
}
const objects = await listAllObjects();
const extCounts = {};
for (const item of objects) { const ext=extension(item.key); extCounts[ext]=(extCounts[ext]||0)+1; }
const unique = new Map();
for (const item of objects) {
  const identity = String(item.etag || item.key);
  if (!unique.has(identity)) unique.set(identity,item);
}
const reports = [];
let pdfFailed = 0, structuredFailed = 0;
for (const item of unique.values()) {
  const key=String(item.key||"");
  const ext=extension(key);
  const size=Number(item.size||0);
  const baseRecord={key,size,etag:item.etag||null,extension:ext};
  if (ext==="pdf") {
    try {
      const response=await fetch(endpoint+"/"+encodeURIComponent(key),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
      if(!response.ok)throw new Error("R2 object fetch HTTP "+response.status);
      const parsed=await pdfParse(Buffer.from(await response.arrayBuffer()));
      const raw=String(parsed.text||"").replace(/\\r/g,"");
      const q=questionCount(raw),a=answerCount(raw);
      const options=(raw.match(/\\([A-D]\\)\\s*|^\\s*[A-D][.)]\\s+/gim)||[]).length;
      const hasQuestionSignals=q>=5||/past questions?|objective questions?|question bank|multiple choice/i.test(raw.slice(0,12000));
      reports.push({...baseRecord,pages:parsed.numpages||0,numbered_question_lines:q,option_markers:options,answer_entries_estimate:a,question_candidate:hasQuestionSignals,title:clean(key.split("/").pop()).slice(0,180)});
    } catch(error) {
      pdfFailed++;
      reports.push({...baseRecord,parse_error:String(error?.message||error).slice(0,180),question_candidate:false});
    }
    continue;
  }
  if(["json","jsonl","ndjson","csv","sql","txt","md"].includes(ext)&&size<=25*1024*1024){
    try{
      const response=await fetch(endpoint+"/"+encodeURIComponent(key),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(60000)});
      if(!response.ok)throw new Error("R2 object fetch HTTP "+response.status);
      const raw=await response.text();
      let structuredCount=0,sqlQuestionInserts=0,header="";
      if(ext==="json"){
        const parsed=JSON.parse(raw);
        structuredCount=countJsonQuestions(parsed);
        if(Array.isArray(parsed))structuredCount=Math.max(structuredCount,parsed.length);
      }else if(ext==="jsonl"||ext==="ndjson"){
        for(const line of raw.split(/\\r?\\n/).filter(Boolean)){try{structuredCount+=countJsonQuestions(JSON.parse(line));}catch(_){}}
      }else if(ext==="csv"){
        header=raw.split(/\\r?\\n/)[0]||"";
        if(/question|prompt/i.test(header)&&/option|answer|correct/i.test(header))structuredCount=Math.max(0,raw.split(/\\r?\\n/).filter(Boolean).length-1);
      }else if(ext==="sql"){
        sqlQuestionInserts=(raw.match(/(?:INSERT\\s+INTO|REPLACE\\s+INTO)\\s+["']?questions?\\b/gi)||[]).length;
      }
      const q=questionCount(raw),a=answerCount(raw);
      const candidate=structuredCount>0||sqlQuestionInserts>0||q>=5||a>=5||/question bank|past questions?|objective questions?/i.test(raw.slice(0,12000));
      reports.push({...baseRecord,bytes_read:Buffer.byteLength(raw),structured_question_records:structuredCount,question_insert_statements:sqlQuestionInserts,numbered_question_lines:q,answer_entries_estimate:a,csv_header:header||undefined,question_candidate:candidate});
    }catch(error){
      structuredFailed++;
      reports.push({...baseRecord,parse_error:String(error?.message||error).slice(0,180),question_candidate:false});
    }
  }else{
    reports.push({...baseRecord,inspected:false,question_candidate:false});
  }
}
const candidates=reports.filter(x=>x.question_candidate);
const report={generated_at:new Date().toISOString(),bucket:"prime-cbt-pdfs",total_objects:objects.length,unique_contents:unique.size,extension_counts:extCounts,pdf_parse_failures:pdfFailed,structured_parse_failures:structuredFailed,question_candidates:candidates,all_objects:reports};
await mkdir("artifacts",{recursive:true});
await writeFile("artifacts/r2-full-question-discovery.json",JSON.stringify(report,null,2));
console.log("R2_BUCKET: prime-cbt-pdfs");
console.log("ALL_OBJECTS:",objects.length);
console.log("UNIQUE_CONTENTS_BY_ETAG:",unique.size);
console.log("EXTENSION_COUNTS:",JSON.stringify(extCounts));
console.log("PDF_PARSE_FAILURES:",pdfFailed);
console.log("STRUCTURED_FILE_PARSE_FAILURES:",structuredFailed);
console.log("QUESTION_CANDIDATE_FILES:",candidates.length);
console.log("QUESTION_CANDIDATES_SUMMARY:",JSON.stringify(candidates.map(x=>({key:x.key,extension:x.extension,pages:x.pages,numbered_question_lines:x.numbered_question_lines,answer_entries_estimate:x.answer_entries_estimate,structured_question_records:x.structured_question_records,question_insert_statements:x.question_insert_statements}))));
console.log("EVIDENCE_REPORT: artifacts/r2-full-question-discovery.json");
console.log("READ_ONLY_R2_INVENTORY: true");
console.log("D1_TURSO_WRITES: 0");
