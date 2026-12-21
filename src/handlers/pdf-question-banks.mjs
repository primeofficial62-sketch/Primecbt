import crypto from "node:crypto";

const json = (body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const enc = value=>encodeURIComponent(String(value));
async function rest(env,path,init={}) {
  const base=String(env.SUPABASE_URL||"").replace(/\/$/,"");
  const key=env.SUPABASE_SERVICE_ROLE_KEY||"";
  if(!base||!key) throw new Error("PDF question-bank worker is missing Supabase service configuration.");
  const response=await fetch(base+path,{method:init.method||"GET",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:init.prefer||"return=representation",...(init.headers||{})},body:init.body===undefined?undefined:JSON.stringify(init.body),signal:AbortSignal.timeout(12000)});
  const raw=await response.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch{}
  if(!response.ok) throw new Error("Supabase PDF bank request failed ("+response.status+"): "+String(raw).slice(0,240));
  return data;
}
async function readPdf(env,material) {
  const fileUrl=new URL(material.file_url);
  if(fileUrl.pathname.startsWith("/api/material-pdf/")) {
    const key=decodeURIComponent(fileUrl.pathname.slice("/api/material-pdf/".length));
    const secret=String(env.ADMIN_SESSION_SECRET||"");
    if(!secret||!/^course-materials\/[A-Za-z0-9_-]+\.pdf$/i.test(key)) throw new Error("The PDF storage link is invalid.");
    const expected=crypto.createHmac("sha256",secret).update("read|"+key).digest("hex");
    const supplied=String(fileUrl.searchParams.get("s")||"");
    const a=Buffer.from(expected,"hex"),b=Buffer.from(supplied,"hex");
    if(a.length!==b.length||!a.length||!crypto.timingSafeEqual(a,b)) throw new Error("The PDF storage signature is invalid.");
    if(!env.PDF_BUCKET?.get) throw new Error("PDF storage is unavailable.");
    const object=await env.PDF_BUCKET.get(key);
    if(!object) throw new Error("PDF file is missing from R2.");
    return new Uint8Array(await object.arrayBuffer());
  }
  const response=await fetch(material.file_url,{signal:AbortSignal.timeout(60000)});
  if(!response.ok) throw new Error("Could not retrieve the source PDF ("+response.status+").");
  return new Uint8Array(await response.arrayBuffer());
}
async function loadKeys(env) {
  // Do not keep selecting keys whose daily Gemini quota has already been
  // exhausted. Their exhausted_until timestamps can be stale after a reset.
  const rows=await rest(env,"/rest/v1/api_keys?select=key,provider,exhausted_until,last_error&enabled=eq.true&order=priority.asc,last_used.asc.nullsfirst");
  const usable=(Array.isArray(rows)?rows:[]).filter(x=>{
    if(!x.key||(x.provider&&x.provider!=="gemini"))return false;
    if(x.exhausted_until&&Date.parse(x.exhausted_until)>Date.now())return false;
    const error=String(x.last_error||"");
    return !/DAILY_QUOTA|exceeded your current quota|quota exceeded/i.test(error);
  });
  // Prefer keys with no recorded failure, then retain transiently failing
  // keys as fallback. A wider pool prevents stale keys starving PDF jobs.
  usable.sort((a,b)=>(a.last_error?1:0)-(b.last_error?1:0));
  const keys=usable.slice(0,12).map(x=>x.key);
  const fallback=env.GEMINI_API_KEY||env.GOOGLE_API_KEY||"";
  if(fallback&&!keys.includes(fallback))keys.unshift(fallback);
  return keys.slice(0,12);
}
async function askGemini(env,keys,pdf,batch,previous) {
  let binary="";for(let i=0;i<pdf.length;i+=0x8000)binary+=String.fromCharCode(...pdf.subarray(i,Math.min(i+0x8000,pdf.length)));
  const focus=["opening 10% of the document","next 10% of the document","third 10% of the document","fourth 10% of the document","middle 10% of the document","sixth 10% of the document","seventh 10% of the document","eighth 10% of the document","ninth 10% of the document","final 10% of the document"][Math.min(batch,9)];
  const prompt="This is batch "+(batch+1)+" of 10 for a permanent 100-question bank for a university PDF. Create exactly 10 distinct, high-quality multiple-choice questions, with this batch primarily testing "+focus+". Across the complete bank all pages and meaningful content must be covered. Use the attached PDF only, including tables, diagrams, examples and scanned pages. Do not use outside facts. Four concise, distinct options, exactly one defensible answer, varied answer positions, and a concise explanation supported by the PDF. Do not repeat or paraphrase any earlier questions listed below. Return JSON only: {\"questions\":[{\"question\":\"\",\"options\":[\"\",\"\",\"\",\"\"],\"answer_index\":0,\"explanation\":\"\"}]}\nEarlier questions to avoid:\n"+previous.slice(-80).map((q,i)=>(i+1)+". "+q).join("\n");
  for(const model of [...new Set([env.GEMINI_MODEL,"gemini-3.8-flash","gemini-3.5-flash-lite"].filter(Boolean))].slice(0,2)){
    for(const key of keys){
      const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",{method:"POST",headers:{"x-goog-api-key":key,"content-type":"application/json"},body:JSON.stringify({systemInstruction:{parts:[{text:"You are a careful university assessment writer. Ground every item strictly in the attached source. Never invent facts."}]},contents:[{role:"user",parts:[{inlineData:{mimeType:"application/pdf",data:btoa(binary)}},{text:prompt}]}],generationConfig:{temperature:0.25,maxOutputTokens:7000,responseMimeType:"application/json"}}),signal:AbortSignal.timeout(90000)});
      const data=await response.json().catch(()=>({}));
      if(response.ok){const raw=(data.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("");try{return JSON.parse(raw);}catch{throw new Error("AI returned invalid JSON for PDF question batch "+(batch+1)+".");}}
      if(response.status===429||response.status===503||response.status===403)continue;
      throw new Error("AI could not process PDF question batch "+(batch+1)+" ("+response.status+").");
    }
  }
  throw new Error("No available AI key could process PDF question batch "+(batch+1)+".");
}
function cleanQuestions(output) {
  const rows=Array.isArray(output?.questions)?output.questions:[];
  return rows.map(q=>{
    const options=Array.isArray(q?.options)?q.options.map(x=>String(x??"").trim()):[];
    const answer=Number(q?.answer_index);
    if(!String(q?.question||"").trim()||options.length!==4||options.some(x=>!x)||new Set(options.map(x=>x.toLowerCase())).size!==4||!Number.isInteger(answer)||answer<0||answer>3)return null;
    const question=String(q.question).trim().slice(0,1000);
    return {question,options:options.map(x=>x.slice(0,500)),answer_index:answer,explanation:String(q.explanation||"").trim().slice(0,1200),question_hash:crypto.createHash("sha256").update(question.toLowerCase().replace(/\s+/g," ")).digest("hex")};
  }).filter(Boolean);
}
export async function processPdfQuestionBankJobs(env,limit=1) {
  const now=new Date().toISOString();
  const candidates=await rest(env,"/rest/v1/pdf_question_bank_jobs?select=id,bank_id,attempts,retry_at,locked_until&status=in.(pending,running)&manual_requested=eq.true&order=retry_at.asc.nullsfirst,created_at.asc&limit=100");
  const jobs=(candidates||[]).filter(job=>(!job.retry_at||Date.parse(job.retry_at)<=Date.now())&&(!job.locked_until||Date.parse(job.locked_until)<=Date.now())).slice(0,Math.min(2,Math.max(1,limit)));
  let completed=0,retried=0,failed=0;
  for(const job of jobs||[]){
    const claimed=await rest(env,"/rest/v1/pdf_question_bank_jobs?id=eq."+enc(job.id)+"&status=in.(pending,running)&or=(locked_until.is.null,locked_until.lt."+enc(now)+")",{method:"PATCH",body:{status:"running",attempts:Number(job.attempts||0)+1,locked_until:new Date(Date.now()+90000).toISOString(),updated_at:now}});
    if(!claimed?.length)continue;
    try{
      const banks=await rest(env,"/rest/v1/pdf_question_banks?id=eq."+enc(job.bank_id)+"&select=id,material_id,source_signature,batch_number,generated_count");
      const bank=banks?.[0];if(!bank)throw new Error("PDF question bank no longer exists.");
      const materials=await rest(env,"/rest/v1/materials?id=eq."+enc(bank.material_id)+"&select=id,title,course,file_url,file_hash");
      const material=materials?.[0];if(!material)throw new Error("Source material no longer exists.");
      const signature=String(material.file_hash||material.file_url||"");
      if(signature!==bank.source_signature)throw new Error("Source PDF changed; a new question bank is required.");
      const existing=await rest(env,"/rest/v1/pdf_questions?select=question&bank_id=eq."+enc(bank.id)+"&order=created_at.asc&limit=100");
      const keys=await loadKeys(env);if(!keys.length)throw new Error("No active Gemini API keys are configured.");
      const pdf=await readPdf(env,material);if(pdf.length>14*1024*1024)throw new Error("PDF exceeds the 14 MB processing limit.");
      const batch=Number(bank.batch_number||0);
      const output=await askGemini(env,keys,pdf,batch,(existing||[]).map(x=>x.question));
      const valid=cleanQuestions(output);
      if(!valid.length)throw new Error("AI did not return valid questions for batch "+(batch+1)+".");
      const remaining=100-Number(bank.generated_count||0);
      const rows=valid.slice(0,Math.min(10,remaining)).map(q=>({bank_id:bank.id,question:q.question,options:q.options,answer_index:q.answer_index,explanation:q.explanation,batch_number:batch,question_hash:q.question_hash}));
      await rest(env,"/rest/v1/pdf_questions?on_conflict=bank_id,question_hash",{method:"POST",prefer:"resolution=ignore-duplicates,return=minimal",body:rows});
      const countRows=await rest(env,"/rest/v1/pdf_questions?select=id&bank_id=eq."+enc(bank.id)+"&limit=101");
      const count=Math.min(100,(countRows||[]).length);
      const ready=count===100;
      await rest(env,"/rest/v1/pdf_question_banks?id=eq."+enc(bank.id),{method:"PATCH",body:{generated_count:count,batch_number:batch+1,status:ready?"ready":"pending",last_error:null,ready_at:ready?new Date().toISOString():null,updated_at:new Date().toISOString()}});
      await rest(env,"/rest/v1/pdf_question_bank_jobs?id=eq."+enc(job.id),{method:"PATCH",body:{status:ready?"done":"pending",attempts:0,locked_until:null,retry_at:ready?null:new Date(Date.now()+1000).toISOString(),error:null,updated_at:new Date().toISOString()}});
      if(ready)completed++;
    }catch(error){
      const message=String(error?.message||error).slice(0,300);
      const attempts=Number(job.attempts||0)+1,terminal=attempts>=8;
      await rest(env,"/rest/v1/pdf_question_banks?id=eq."+enc(job.bank_id),{method:"PATCH",body:{status:terminal?"failed":"pending",last_error:message,updated_at:new Date().toISOString()}});
      await rest(env,"/rest/v1/pdf_question_bank_jobs?id=eq."+enc(job.id),{method:"PATCH",body:{status:terminal?"failed":"pending",locked_until:null,retry_at:terminal?null:new Date(Date.now()+Math.min(60,2**attempts)*60000).toISOString(),error:message,updated_at:new Date().toISOString()}});
      if(terminal)failed++;else retried++;
    }
  }
  return {completed,retried,failed};
}
export async function handlePdfQuestionBank(request,env) {
  if(request.method!=="POST")return json({error:"Method not allowed."},405);
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  if(!token)return json({error:"Please sign in."},401);
  const body=await request.json().catch(()=>({}));
  const materialId=String(body.material_id||"");
  if(!/^[0-9a-f-]{36}$/i.test(materialId))return json({error:"Choose a PDF first."},400);
  const url=String(env.SUPABASE_URL||"").replace(/\/$/,""),key=env.SUPABASE_PUBLISHABLE_KEY||"";
  const headers={apikey:key,Authorization:"Bearer "+token};
  const materialResponse=await fetch(url+"/rest/v1/materials?select=id,title,course,file_url,file_hash&id=eq."+enc(materialId)+"&limit=1",{headers});
  const materials=materialResponse.ok?await materialResponse.json():[];
  const material=materials?.[0];if(!material)return json({error:"Material not found."},404);
  if(!/\.pdf([?#]|$)/i.test(String(material.file_url||"")))return json({error:"PDF practice is available only for PDF materials."},400);
  const signature=String(material.file_hash||material.file_url||"");
  const bankResponse=await fetch(url+"/rest/v1/pdf_question_banks?select=id,status,generated_count,target_count,last_error,source_signature&material_id=eq."+enc(materialId)+"&source_signature=eq."+enc(signature)+"&limit=1",{headers});
  const banks=bankResponse.ok?await bankResponse.json():[];
  const bank=banks?.[0];
  if(!bank)return json({status:"pending",generated_count:0,target_count:100,message:"The 100-question bank is being prepared for this PDF."},202);
  if(bank.status!=="ready"||Number(bank.generated_count)!==100)return json({status:bank.status,generated_count:Number(bank.generated_count)||0,target_count:100,message:"This PDF's permanent 100-question bank is still being prepared."},202);
  const requested=Number(body.question_count||10);
  if(!Number.isInteger(requested)||requested<5||requested>30)return json({error:"Choose between 5 and 30 questions."},400);
  const excluded=new Set(Array.isArray(body.exclude_questions)?body.exclude_questions.map(x=>String(x).slice(0,1000)).slice(-100):[]);
  const questionResponse=await fetch(url+"/rest/v1/pdf_questions?select=question,options,answer_index,explanation&bank_id=eq."+enc(bank.id)+"&order=created_at.asc&limit=100",{headers});
  if(!questionResponse.ok)return json({error:"The saved PDF question bank could not be loaded."},502);
  const all=(await questionResponse.json()).map(q=>({question:q.question,options:q.options,answer_index:q.answer_index,explanation:q.explanation}));
  if(all.length!==100)return json({error:"The saved PDF bank is incomplete. Please retry after preparation finishes."},503);
  let pool=all.filter(q=>!excluded.has(q.question));
  if(pool.length<requested)pool=pool.concat(all.filter(q=>excluded.has(q.question)));
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
  const questions=pool.slice(0,requested);
  return json({title:material.title||"PDF",questions,source:"saved_pdf_question_bank",total_available:100});
}
