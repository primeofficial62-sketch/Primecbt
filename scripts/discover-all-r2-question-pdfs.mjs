import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !apiToken) throw new Error("Missing Cloudflare R2 credentials.");
const accountBase = "https://api.cloudflare.com/client/v4/accounts/" + accountId;
const bucketListUrl = accountBase + "/r2/buckets";
const authHeaders = { Authorization: "Bearer " + apiToken };

async function listBuckets() {
  const response = await fetch(bucketListUrl, { headers: authHeaders });
  const payload = await response.json();
  if (!response.ok || payload.success !== true) throw new Error("R2 bucket listing failed: " + JSON.stringify(payload.errors || []));
  const result = payload.result;
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.buckets)) return result.buckets;
  if (Array.isArray(result?.items)) return result.items;
  throw new Error("Unexpected R2 bucket-list response shape: " + JSON.stringify({ resultType: typeof result, resultKeys: result && typeof result === "object" ? Object.keys(result) : [], errors: payload.errors || [] }));
}
async function listObjects(bucketName) {
  const endpoint = accountBase + "/r2/buckets/" + encodeURIComponent(bucketName) + "/objects";
  let cursor = "";
  const objects = [];
  do {
    const url = new URL(endpoint);
    url.searchParams.set("per_page", "1000");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, { headers: authHeaders });
    const payload = await response.json();
    if (!response.ok || payload.success !== true) throw new Error("R2 list failed for " + bucketName + ": " + JSON.stringify(payload.errors || []));
    objects.push(...(payload.result || []));
    cursor = payload.result_info?.is_truncated ? (payload.result_info?.cursor || "") : "";
    if (payload.result_info?.is_truncated && !cursor) throw new Error("R2 listing truncated without a continuation cursor for " + bucketName);
  } while (cursor);
  return { endpoint, objects };
}
const clean = s => String(s || "").replace(/\s+/g, " ").trim();
const extension = key => {
  const match = String(key || "").toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return match ? match[1] : "(none)";
};
const questionCount = text => {
  const matches = [...text.matchAll(/^\s*(\d{1,3})[.)]\s+\S/gm)].map(x => Number(x[1])).filter(n => n >= 1 && n <= 500);
  return new Set(matches).size;
};
const answerCount = text => {
  const numbered = [...text.matchAll(/^\s*(\d{1,3})[.)]?\s*(?:Answer|Ans)\s*[:.)-]\s*([A-D])/gim)];
  const compact = [...text.matchAll(/(?:^|\s)(\d{1,3})\s*([A-D])(?=\s|$)/g)];
  return Math.max(new Set(numbered.map(x => Number(x[1]))).size, new Set(compact.map(x => Number(x[1]))).size);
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

const buckets = await listBuckets();
const allReports = [];
const bucketSummary = [];
let pdfFailures = 0, structuredFailures = 0;
for (const bucket of buckets) {
  const bucketName = String(bucket.name || "");
  if (!bucketName) continue;
  const { endpoint, objects } = await listObjects(bucketName);
  const extensionCounts = {};
  for (const item of objects) { const ext=extension(item.key); extensionCounts[ext]=(extensionCounts[ext]||0)+1; }
  const unique = new Map();
  for (const item of objects) {
    const identity = bucketName + "|" + String(item.etag || item.key);
    if (!unique.has(identity)) unique.set(identity,item);
  }
  let bucketPdfCount=0,bucketCandidateCount=0;
  for (const item of unique.values()) {
    const key=String(item.key||"");
    const ext=extension(key);
    const size=Number(item.size||0);
    const baseRecord={bucket:bucketName,key,size,etag:item.etag||null,extension:ext};
    if (ext==="pdf") {
      bucketPdfCount++;
      try {
        const response=await fetch(endpoint+"/"+encodeURIComponent(key),{headers:authHeaders,signal:AbortSignal.timeout(120000)});
        if(!response.ok)throw new Error("R2 object fetch HTTP "+response.status);
        const parsed=await pdfParse(Buffer.from(await response.arrayBuffer()));
        const raw=String(parsed.text||"").replace(/\r/g,"");
        const q=questionCount(raw),a=answerCount(raw);
        const options=(raw.match(/\([A-D]\)\s*|^\s*[A-D][.)]\s+/gim)||[]).length;
        const answerHeadingMatches=[...raw.matchAll(/(?:section\s+[a-z]\s*:\s*answer\s*key|answer\s*key|correct\s*answers?|answers?\s*(?:and|with)\s*(?:explanations?|solutions?))/gim)];
        const answerHeading=answerHeadingMatches.length?answerHeadingMatches[answerHeadingMatches.length-1]:null;
        const answerLinePattern=/^[ \t]*(\d{1,3})[.)]?[ \t]*(?:answer[ \t]*:[ \t]*)?([A-D])(?:[ \t]*[-–—:][ \t]*.*)?[ \t]*$/gim;
        const answerLineMatches=[...raw.matchAll(answerLinePattern)];
        const answerNumbers=new Set(answerLineMatches.map(m=>Number(m[1])).filter(n=>n>=1&&n<=500));
        const answerStart=raw.search(/^[ \\t]*0*1[.)]?[ \\t]*(?:answer[ \\t]*:[ \\t]*)?[A-D](?:[ \\t]*[-–—:][ \\t]*.*)?[ \\t]*$/im);
        const questionText=answerStart>=0?raw.slice(0,answerStart):(answerHeading?raw.slice(0,answerHeading.index):raw);
        const questionLinesBeforeAnswerKey=questionCount(questionText);
        const hasAnswerKey=Boolean(answerHeading)||answerNumbers.size>=10;
        const completeQuestionAnswerKey=questionLinesBeforeAnswerKey>=20&&answerNumbers.size>=20&&answerNumbers.size>=questionLinesBeforeAnswerKey*0.9;
        const candidate=q>=5||/past questions?|objective questions?|question bank|multiple choice/i.test(raw.slice(0,12000));
        if(candidate)bucketCandidateCount++;
        allReports.push({...baseRecord,pages:parsed.numpages||0,text_chars:raw.length,numbered_question_lines:q,question_lines_before_answer_key:questionLinesBeforeAnswerKey,option_markers:options,answer_entries_estimate:a,answer_key_heading_found:hasAnswerKey,answer_key_entries:answerNumbers.size,complete_question_answer_key:completeQuestionAnswerKey,question_candidate:candidate,title:clean(key.split("/").pop()).slice(0,180)});
      } catch(error) {
        pdfFailures++;
        allReports.push({...baseRecord,parse_error:String(error?.message||error).slice(0,180),question_candidate:false});
      }
      continue;
    }
    if(["json","jsonl","ndjson","csv","sql","txt","md"].includes(ext)&&size<=25*1024*1024){
      try{
        const response=await fetch(endpoint+"/"+encodeURIComponent(key),{headers:authHeaders,signal:AbortSignal.timeout(60000)});
        if(!response.ok)throw new Error("R2 object fetch HTTP "+response.status);
        const raw=await response.text();
        let structuredCount=0,sqlQuestionInserts=0,header="";
        if(ext==="json")structuredCount=countJsonQuestions(JSON.parse(raw));
        else if(ext==="jsonl"||ext==="ndjson"){
          for(const line of raw.split(/\r?\n/).filter(Boolean)){try{structuredCount+=countJsonQuestions(JSON.parse(line));}catch(_){}}
        }else if(ext==="csv"){
          header=raw.split(/\r?\n/)[0]||"";
          if(/question|prompt/i.test(header)&&/option|answer|correct/i.test(header))structuredCount=Math.max(0,raw.split(/\r?\n/).filter(Boolean).length-1);
        }else if(ext==="sql")sqlQuestionInserts=(raw.match(/(?:INSERT\s+INTO|REPLACE\s+INTO)\s+["']?questions?\b/gi)||[]).length;
        const q=questionCount(raw),a=answerCount(raw);
        const candidate=structuredCount>0||sqlQuestionInserts>0||q>=5||a>=5||/question bank|past questions?|objective questions?/i.test(raw.slice(0,12000));
        if(candidate)bucketCandidateCount++;
        allReports.push({...baseRecord,bytes_read:Buffer.byteLength(raw),structured_question_records:structuredCount,question_insert_statements:sqlQuestionInserts,numbered_question_lines:q,answer_entries_estimate:a,csv_header:header||undefined,question_candidate:candidate});
      }catch(error){
        structuredFailures++;
        allReports.push({...baseRecord,parse_error:String(error?.message||error).slice(0,180),question_candidate:false});
      }
    }else allReports.push({...baseRecord,inspected:false,question_candidate:false});
  }
  bucketSummary.push({bucket:bucketName,object_count:objects.length,unique_contents:unique.size,extension_counts:extensionCounts,pdf_objects:bucketPdfCount,question_candidate_files:bucketCandidateCount});
}
const candidates=allReports.filter(x=>x.question_candidate);
const report={generated_at:new Date().toISOString(),bucket_count:buckets.length,buckets:bucketSummary,pdf_parse_failures:pdfFailures,structured_parse_failures:structuredFailures,question_candidates:candidates,all_objects:allReports};
await mkdir("artifacts",{recursive:true});
await writeFile("artifacts/r2-full-question-discovery.json",JSON.stringify(report,null,2));
console.log("R2_BUCKET_COUNT:",buckets.length);
console.log("R2_BUCKET_SUMMARY:",JSON.stringify(bucketSummary));
console.log("PDF_PARSE_FAILURES:",pdfFailures);
console.log("STRUCTURED_FILE_PARSE_FAILURES:",structuredFailures);
console.log("QUESTION_CANDIDATE_FILES:",candidates.length);
console.log("QUESTION_CANDIDATES_SUMMARY:",JSON.stringify(candidates.map(x=>({bucket:x.bucket,key:x.key,extension:x.extension,pages:x.pages,numbered_question_lines:x.numbered_question_lines,question_lines_before_answer_key:x.question_lines_before_answer_key,answer_entries_estimate:x.answer_entries_estimate,answer_key_heading_found:x.answer_key_heading_found,answer_key_entries:x.answer_key_entries,complete_question_answer_key:x.complete_question_answer_key,structured_question_records:x.structured_question_records,question_insert_statements:x.question_insert_statements}))));
console.log("EVIDENCE_REPORT: artifacts/r2-full-question-discovery.json");
console.log("READ_ONLY_R2_INVENTORY: true");
console.log("D1_TURSO_WRITES: 0");
