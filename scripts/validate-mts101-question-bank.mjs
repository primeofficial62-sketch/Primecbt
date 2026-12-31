import {createClient} from "@libsql/client";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url),pdfParse=require("pdf-parse");
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!accountId||!apiToken||!url||!authToken)throw new Error("Missing credentials.");
const db=createClient({url,authToken}),base="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/prime-cbt-pdfs/objects";
const clean=s=>String(s||"").replace(/\s+/g," ").trim();
try{
 const c=await db.execute({sql:"SELECT id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='MTS 101'"});
 if(!c.rows.length)throw new Error("MTS 101 course not found.");
 const m=await db.execute({sql:"SELECT title,storage_key FROM course_materials WHERE course_id=? AND title LIKE '%MTS 101%' AND status='pending_review' ORDER BY title LIMIT 1",args:[String(c.rows[0].id)]});
 if(!m.rows.length)throw new Error("MTS 101 question PDF not found.");
 const row=m.rows[0],r=await fetch(base+"/"+encodeURIComponent(String(row.storage_key)),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
 if(!r.ok)throw new Error("R2 fetch failed: "+r.status);
 const pdf=await pdfParse(Buffer.from(await r.arrayBuffer()));
 const text=String(pdf.text||"").replace(/\r/g,"");
 const keyAt=text.search(/^Section B: Answer Key/im);
 if(keyAt<0)throw new Error("MTS 101 answer key heading not found.");
 const questionText=text.slice(0,keyAt),keyText=text.slice(keyAt);
 const questions=new Map();let current=null,currentOption=null;
 const consume=(fragment)=>{
  if(!current||!fragment.trim())return;
  const re=/\(([A-D])\)\s*/g;const markers=[...fragment.matchAll(re)];
  if(!markers.length){if(currentOption)current.options[currentOption]=clean((current.options[currentOption]||"")+" "+fragment);else current.stem=clean(current.stem+" "+fragment);return;}
  const prefix=fragment.slice(0,markers[0].index);
  if(prefix.trim())current.stem=clean(current.stem+" "+prefix);
  for(let i=0;i<markers.length;i++){
   const key=markers[i][1],start=markers[i].index+markers[i][0].length,end=i+1<markers.length?markers[i+1].index:fragment.length;
   const value=clean(fragment.slice(start,end));
   current.options[key]=clean((current.options[key]||"")+" "+value);
   currentOption=key;
  }
 };
 for(const raw of questionText.split("\n")){
  const line=raw.trim();if(!line||/^PRESIDO OF FUNAAB|^ANTICIPATE PRESIDO|^Page \d+/i.test(line))continue;
  const qm=line.match(/^(\d{1,3})\.\s*(.*)$/);
  if(qm){const n=Number(qm[1]);if(n>=1&&n<=100){current={n,stem:"",options:{}};questions.set(n,current);currentOption=null;consume(qm[2]);continue;}}
  consume(line);
 }
 const answers=new Map();
 for(const match of keyText.matchAll(/(?:^|\s)(\d{1,3})\s*([A-D])(?=\s|\d|$)/g)){
  const n=Number(match[1]);if(n>=1&&n<=100)answers.set(n,match[2]);
 }
 const list=[...questions.values()].sort((a,b)=>a.n-b.n);
 const missing=list.filter(q=>Object.keys(q.options).length!==4||!q.stem);
 const noAnswer=list.filter(q=>!answers.has(q.n));
 console.log("MTS101_PAGES:",pdf.numpages);
 console.log("MTS101_QUESTIONS_DETECTED:",list.length);
 console.log("MTS101_ANSWER_KEYS_DETECTED:",answers.size);
 console.log("MTS101_QUESTIONS_WITH_INVALID_STEM_OR_OPTIONS:",JSON.stringify(missing.map(q=>({n:q.n,stem:q.stem,options:q.options})).slice(0,15)));
 console.log("MTS101_QUESTIONS_WITHOUT_ANSWER:",JSON.stringify(noAnswer.map(q=>q.n)));
 console.log("MTS101_QUESTION_SAMPLE:",JSON.stringify(list.slice(0,3).map(q=>({n:q.n,stem:q.stem,options:q.options,answer:answers.get(q.n)}))));
 console.log("NO_DATABASE_WRITES: true");
}finally{await db.close();}
