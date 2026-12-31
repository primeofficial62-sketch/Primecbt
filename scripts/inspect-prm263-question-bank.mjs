import {createClient} from "@libsql/client";import{createRequire}from"node:module";const require=createRequire(import.meta.url),pdfParse=require("pdf-parse");
const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!accountId||!apiToken||!url||!authToken)throw new Error("Missing credentials.");
const db=createClient({url,authToken}),base="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/prime-cbt-pdfs/objects";
const clean=s=>String(s||"").replace(/\s+/g," ").trim();
try{
 const course=await db.execute({sql:"SELECT id,title FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='PRM 263'"});
 if(course.rows.length!==1)throw new Error("Expected one PRM 263 course.");
 const material=await db.execute({sql:"SELECT id,title,storage_key FROM course_materials WHERE course_id=? AND title LIKE '%PRM263%' AND status='pending_review' ORDER BY title LIMIT 1",args:[String(course.rows[0].id)]});
 if(material.rows.length!==1)throw new Error("Expected one linked PRM 263 question PDF.");
 const row=material.rows[0],response=await fetch(base+"/"+encodeURIComponent(String(row.storage_key)),{headers:{Authorization:"Bearer "+apiToken},signal:AbortSignal.timeout(120000)});
 if(!response.ok)throw new Error("R2 fetch failed: "+response.status);
 const parsed=await pdfParse(Buffer.from(await response.arrayBuffer()));
 const text=String(parsed.text||"").replace(/\r/g,"");
 const answerAt=text.search(/ANSWER\s+(KEY|SECTION)|ANSWERS\s+AND\s+EXPLANATIONS|ANSWER\s+KEY\s+AND\s+EXPLANATIONS/i);
 const questionText=answerAt>0?text.slice(0,answerAt):text;
 const answerText=answerAt>0?text.slice(answerAt):text;
 const qMap=new Map();let current=null,currentOption=null;
 for(const raw of questionText.split("\n")){
  const line=raw.trim();if(!line)continue;
  const qm=line.match(/^(\d{1,3})\.\s*(.+)$/);
  if(qm){const n=Number(qm[1]);if(n>=1&&n<=200){current={n,stem:clean(qm[2]),options:{}};qMap.set(n,current);currentOption=null;continue;}}
  const om=line.match(/^([A-D])[.)]\s*(.+)$/i);
  if(om&&current){const key=om[1].toUpperCase();current.options[key]=clean(om[2]);currentOption=key;continue;}
  if(current){if(currentOption)current.options[currentOption]=clean(current.options[currentOption]+" "+line);else current.stem=clean(current.stem+" "+line);}
 }
 const answers=new Map();let answer=null,explanation=false;
 for(const raw of answerText.split("\n")){
  const line=raw.trim();if(!line)continue;
  const am=line.match(/^(\d{1,3})\.\s*Answer:\s*([A-D])\s*[-–—:]?\s*(.*)$/i);
  if(am){answer={n:Number(am[1]),key:am[2].toUpperCase(),answerText:clean(am[3]),explanation:""};answers.set(answer.n,answer);explanation=false;continue;}
  if(/^Explanation:/i.test(line)&&answer){answer.explanation=clean(line.replace(/^Explanation:\s*/i,""));explanation=true;continue;}
  if(answer&&explanation)answer.explanation=clean(answer.explanation+" "+line);
 }
 const qList=[...qMap.values()].sort((a,b)=>a.n-b.n);
 const missingOptions=qList.filter(q=>Object.keys(q.options).length!==4);
 const missingAnswers=qList.filter(q=>!answers.has(q.n));
 const missingExplanations=qList.filter(q=>!answers.get(q.n)?.explanation);
 const mismatches=qList.filter(q=>{const a=answers.get(q.n);if(!a||!a.answerText||!q.options[a.key])return false;const left=clean(q.options[a.key]).toLowerCase().replace(/[^a-z0-9]/g,"");const right=clean(a.answerText).toLowerCase().replace(/[^a-z0-9]/g,"");return right.length>12&&!left.includes(right)&&!right.includes(left.slice(0,Math.min(20,left.length)));});
 console.log("SOURCE_PDF:",String(row.title));
 console.log("PARSED_PDF_PAGES:",parsed.numpages);
 console.log("QUESTIONS_DETECTED:",qList.length);
 console.log("ANSWER_KEYS_DETECTED:",answers.size);
 console.log("QUESTIONS_WITHOUT_FOUR_OPTIONS:",missingOptions.map(q=>q.n));
 console.log("QUESTIONS_WITHOUT_ANSWER:",missingAnswers.map(q=>q.n));
 console.log("QUESTIONS_WITHOUT_EXPLANATION:",missingExplanations.map(q=>q.n));
 console.log("ANSWER_TEXT_MISMATCH_SUSPECTS:",mismatches.map(q=>({n:q.n,option:q.options[answers.get(q.n).key],answer:answers.get(q.n).answerText})).slice(0,20));
 console.log("QUESTION_SAMPLE:",JSON.stringify(qList.slice(0,3).map(q=>({n:q.n,stem:q.stem,options:q.options,answer:answers.get(q.n)}))));
 console.log("NO_DATABASE_WRITES: true");
}finally{await db.close();}
