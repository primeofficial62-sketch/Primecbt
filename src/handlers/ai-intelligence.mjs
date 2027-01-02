import { listD1ProviderKeys, updateD1ProviderKey } from "../lib/d1-provider-keys.mjs";
import { groqChat, groqText as providerGroqText } from "../lib/ai-provider.mjs";
import { PRIME_AI_INTELLIGENCE_STANDARD } from "../lib/prime-ai-standard.mjs";
import { extractOfficeText, readMaterialBytes } from "./study-tools.mjs";
import { createClient } from "@libsql/client/web";

const groqText = (env, url, system, prompt, options = {}) => providerGroqText(env, url, PRIME_AI_INTELLIGENCE_STANDARD + "\n\n" + system, prompt, options);

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const text = (value, max = 5000) => String(value || "").trim().slice(0, max);
const iso = () => new Date().toISOString();

async function supa(url, key, token, path, options = {}) {
  const response = await fetch(url + path, {
    method: options.method || "GET",
    headers: {
      apikey: key, authorization: "Bearer " + token, "content-type": "application/json",
      ...(options.prefer ? { Prefer: options.prefer } : {})
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(options.timeoutMs || 15000)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch {}
  return { ok: response.ok, status: response.status, data };
}
const errorText = (r, fallback) => r?.data?.message || r?.data?.details || r?.data?.hint || fallback;

async function d1All(env, sql, args = []) {
  const result = await env.DB.prepare(sql).bind(...args).all();
  return Array.isArray(result?.results) ? result.results : [];
}
function taskFromD1(row) {
  if (!row) return null;
  const parse=(value,fallback)=>{try{return value==null?fallback:JSON.parse(value);}catch{return fallback;}};
  const state=parse(row.plan_json,{});
  return {id:row.id,task_type:row.task_type,title:row.title,status:row.status,plan:Array.isArray(state)?state:(state.steps||[]),input:Array.isArray(state)?{}:(state.input||state),result:parse(row.result_json,null),error_message:row.error_message,created_at:row.created_at,updated_at:row.updated_at,completed_at:row.completed_at};
}
async function createD1Task(env,userId,task) {
  const id=crypto.randomUUID(),now=iso();
  await env.DB.prepare("INSERT INTO ai_agent_tasks (id,owner_id,task_type,title,status,plan_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(id,userId,task.task_type,task.title,"queued",JSON.stringify({input:{goal:task.goal,context:task.context,course_code:task.course_code},steps:[]}),now,now).run();
  return id;
}
async function updateD1Task(env,userId,taskId,patch) {
  const current=await env.DB.prepare("SELECT plan_json FROM ai_agent_tasks WHERE id=? AND owner_id=? LIMIT 1").bind(taskId,userId).first();
  if(!current)return {ok:false};
  let state={input:{},steps:[]};
  try{const parsed=JSON.parse(current.plan_json||"{}");if(Array.isArray(parsed))state.steps=parsed;else if(parsed&&typeof parsed==="object")state={...state,...parsed};}catch{}
  if(Array.isArray(patch.plan))state.steps=patch.plan;
  const columns={status:"status",result:"result_json",error_message:"error_message",completed_at:"completed_at"};
  const sets=["plan_json = ?"],args=[JSON.stringify(state)];
  for(const [key,column] of Object.entries(columns))if(Object.prototype.hasOwnProperty.call(patch,key)){
    sets.push(column+" = ?");
    args.push(key==="result"?(patch[key]==null?null:JSON.stringify(patch[key])):patch[key]);
  }
  sets.push("updated_at = ?");args.push(iso(),taskId,userId);
  await env.DB.prepare("UPDATE ai_agent_tasks SET "+sets.join(",")+" WHERE id=? AND owner_id=?").bind(...args).run();
  return {ok:true};
}
async function getD1Task(env,userId,taskId) {
  return taskFromD1(await env.DB.prepare("SELECT id,task_type,title,status,plan_json,result_json,error_message,created_at,updated_at,completed_at FROM ai_agent_tasks WHERE owner_id = ? AND id = ? LIMIT 1").bind(userId,taskId).first());
}

async function activeGeminiKeys(env, url) {
  const keys = [];
  try {
    const rows = await listD1ProviderKeys(env, "gemini", { limit: 40 });
    for (const row of rows) {
      if (row.key && (!row.exhausted_until || Date.parse(row.exhausted_until) <= Date.now())) {
        keys.push({ id: row.id, key: row.key, uses: Number(row.uses) || 0 });
      }
    }
  } catch (error) { console.warn("PRIME D1 embedding key-pool lookup failed:", error?.message || String(error)); }
  if (env.GEMINI_API_KEY && !keys.some(item => item.key === env.GEMINI_API_KEY)) keys.push({id:null,key:env.GEMINI_API_KEY,uses:0});
  return keys;
}

async function updateGeminiKey(env, url, key, limited, detail) {
  if (!key?.id) return;
  const daily = /per[_ ]?day|daily|free_tier_requests|quota exceeded|current quota/i.test(String(detail || ""));
  const until = new Date(Date.now() + (daily ? 12 * 60 * 60 * 1000 : 60 * 1000)).toISOString();
  const patch = limited
    ? { exhausted_until: until, last_error: String(detail || "Gemini rate limited this key").slice(0,180) }
    : { last_used: new Date().toISOString(), uses: (key.uses || 0) + 1, last_error: null };
  try { await updateD1ProviderKey(env, key, patch); }
  catch (error) { console.warn("PRIME D1 embedding key bookkeeping failed:",error?.message||String(error)); }
}

async function embed(env, url, value, taskType) {
  const keys = await activeGeminiKeys(env, url);
  if (!keys.length) throw new Error("Semantic search needs an active Gemini embedding key. Add one to the existing Gemini key pool or configure GEMINI_API_KEY.");
  let lastStatus = 0;
  for (const key of keys.slice(0, 3)) {
    try {
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent", {
        method: "POST",
        headers: { "x-goog-api-key": key.key, "content-type": "application/json" },
        body: JSON.stringify({
          model: "models/gemini-embedding-001",
          content: { parts: [{ text: value }] },
          taskType,
          outputDimensionality: 768
        }),
        signal: AbortSignal.timeout(20000)
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && Array.isArray(data.embedding?.values) && data.embedding.values.length === 768) { await updateGeminiKey(env,url,key,false,""); return data.embedding.values; }
      lastStatus = response.status;
      if ([403,429,503].includes(response.status)) await updateGeminiKey(env,url,key,true,data?.error?.message || "");
      if (response.status !== 429 && response.status !== 403 && response.status !== 503) break;
    } catch (error) { console.warn("PRIME embedding request failed:", error?.message || String(error)); }
  }
  throw new Error("The embedding service did not return a valid 768-dimension vector (status " + lastStatus + ").");
}

function chunkText(input, size = 1100, overlap = 140) {
  const clean = String(input || "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").trim();
  const chunks = [];
  let start = 0;
  while (start < clean.length && chunks.length < 24) {
    let end = Math.min(clean.length, start + size);
    if (end < clean.length) {
      const boundary = clean.lastIndexOf("\n", end);
      const sentence = clean.lastIndexOf(". ", end);
      const split = Math.max(boundary, sentence);
      if (split > start + Math.floor(size * 0.55)) end = split + 1;
    }
    const part = clean.slice(start, end).trim();
    if (part) chunks.push(part);
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i=0;i<bytes.length;i+=0x8000) binary += String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return btoa(binary);
}

async function saveKnowledgeText(env,url,key,token,userId,options) {
  if (!env.DB || typeof env.DB.prepare !== "function") throw new Error("The application database is not configured.");
  const parts=chunkText(options.content);
  if(!parts.length) throw new Error("No readable text was extracted from this material.");
  const kind=options.kind||"course_material";
  const rows=[];
  for(let i=0;i<parts.length;i+=3) {
    const batch=await Promise.all(parts.slice(i,i+3).map(async(part,j)=>({
      id:crypto.randomUUID(),owner_id:userId,kind,source_id:String(options.source_id),
      chunk_index:i+j,content:part,
      embedding_json:JSON.stringify(await embed(env,url,part,"RETRIEVAL_DOCUMENT")),
      metadata_json:JSON.stringify({
        source_title:options.title||"",course_code:options.course_code||null,
        topic:options.topic||null,page_number:options.page_number||null,
        ...(options.metadata||{})
      })
    })));
    rows.push(...batch);
  }
  for(const row of rows) {
    await env.DB.prepare(
      "INSERT INTO ai_knowledge_chunks (id,owner_id,kind,source_id,chunk_index,content,embedding_json,metadata_json) VALUES (?,?,?,?,?,?,?,?) " +
      "ON CONFLICT(owner_id,kind,source_id,chunk_index) DO UPDATE SET content=excluded.content,embedding_json=excluded.embedding_json,metadata_json=excluded.metadata_json,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')"
    ).bind(row.id,row.owner_id,row.kind,row.source_id,row.chunk_index,row.content,row.embedding_json,row.metadata_json).run();
  }
  await env.DB.prepare("DELETE FROM ai_knowledge_chunks WHERE owner_id=? AND kind=? AND source_id=? AND chunk_index>=?")
    .bind(userId,kind,String(options.source_id),parts.length).run();
  return {chunks:rows.length};
}

function cosineSimilarity(a,b) {
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length||!a.length)return 0;
  let dot=0,aa=0,bb=0;
  for(let i=0;i<a.length;i++){const x=Number(a[i]),y=Number(b[i]);if(!Number.isFinite(x)||!Number.isFinite(y))return 0;dot+=x*y;aa+=x*x;bb+=y*y;}
  return aa&&bb?dot/(Math.sqrt(aa)*Math.sqrt(bb)):0;
}
async function semanticSearch(env,url,key,token,userId,query,options={}) {
  if (!env.DB || typeof env.DB.prepare !== "function") throw new Error("The application database is not configured.");
  const vector=await embed(env,url,query,"RETRIEVAL_QUERY");
  const kind=options.kind||null;
  const rows=await d1All(env,
    "SELECT id,kind,source_id,content,embedding_json,metadata_json,chunk_index FROM ai_knowledge_chunks WHERE owner_id=? AND (? IS NULL OR kind=?) ORDER BY updated_at DESC LIMIT 600",
    [userId,kind,kind]);
  const matches=[];
  for(const row of rows) {
    let metadata={},embedding=[];
    try{metadata=JSON.parse(row.metadata_json||"{}");}catch{}
    try{embedding=JSON.parse(row.embedding_json||"[]");}catch{}
    if(options.course_code&&String(metadata.course_code||"").toLowerCase()!==String(options.course_code).toLowerCase())continue;
    const similarity=cosineSimilarity(vector,embedding);
    if(similarity>0)matches.push({
      id:row.id,kind:row.kind,source_id:row.source_id,content:row.content,similarity,
      source_title:metadata.source_title||"",course_code:metadata.course_code||null,
      topic:metadata.topic||null,page_number:metadata.page_number||null,metadata
    });
  }
  return matches.sort((a,b)=>b.similarity-a.similarity).slice(0,Math.min(20,Math.max(1,Number(options.limit)||8)));
}

export { semanticSearch as retrieveCourseKnowledge };


async function extractVisualText(env, dataUrl, prompt) {
  const match = /^data:(application\/pdf|image\/(?:jpeg|png|webp)|audio\/(?:mpeg|mp3|mp4|wav|x-wav|ogg|flac|webm)|video\/(?:mp4|webm));base64,([A-Za-z0-9+/=]+)$/i.exec(String(dataUrl || ""));
  if (!match || match[2].length > 11200000) throw new Error("Attach a supported PDF, image, audio or short video file smaller than 8 MB.");
  const mimeType = match[1].toLowerCase();
  const defaultInstruction = mimeType.startsWith("audio/") ? "Transcribe the audio faithfully. Preserve speaker turns when distinguishable, meaningful pauses, technical terms and numbers. Add timestamps at clear topic or speaker changes when possible. Mark uncertain words instead of guessing; do not summarise in place of transcription." : mimeType.startsWith("video/") ? "Analyze this short video lecture in time order. Transcribe spoken content where possible, capture on-screen text, explain visible diagrams and charts, and attach approximate timestamps to key points. Separate what is visible from what is inferred; mark uncertain speech instead of guessing." : "Transcribe all readable text faithfully. Preserve headings, numbered lists, equations, tables, labels, units and page order. For handwriting, mark uncertain words rather than guessing. Describe charts, diagrams and figures with their visible labels and relationships. Do not add facts that are not visible. Add page markers only when the source makes page boundaries clear.";
  const instruction = text(prompt, 1800) || defaultInstruction;
  const keys = await activeGeminiKeys(env, "");
  if (!keys.length) throw new Error("Visual document extraction needs an active Gemini key in PRIME's existing key pool.");
  const model = env.GEMINI_VISION_MODEL || env.GEMINI_MODEL || "gemini-3.8-flash";
  let lastStatus = 0;
  for (const key of keys.slice(0, 3)) {
    try {
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
        method: "POST",
        headers: { "x-goog-api-key": key.key, "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [
            { inlineData: { mimeType, data: match[2] } },
            { text: instruction }
          ] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 8000 }
        }),
        signal: AbortSignal.timeout(90000)
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        const output = (data.candidates?.[0]?.content?.parts || []).map(part => part.text || "").join("").trim();
        if (output) { await updateGeminiKey(env, "", key, false, ""); return output; }
      }
      lastStatus = response.status;
      if ([403,429,503].includes(response.status)) await updateGeminiKey(env, "", key, true, data?.error?.message || "");
      if (![403,429,503].includes(response.status)) break;
    } catch (error) { console.warn("PRIME visual extraction request failed:", error?.message || String(error)); }
  }
  throw new Error("The visual extraction service could not read this file (status " + lastStatus + "). Try a clearer scan or a smaller file.");
}

function calculateExpression(expression) {
  const source = String(expression || "").replace(/\s+/g, "");
  if (!source || source.length > 240) throw new Error("Enter a mathematical expression of up to 240 characters.");
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-zA-Z]+|[()+\-*/%^,]/gi) || [];
  if (tokens.join("") !== source) throw new Error("The expression contains unsupported characters.");
  let index = 0;
  const peek = () => tokens[index];
  const take = () => tokens[index++];
  const number = () => {
    const t = take();
    if (t === "+") return number();
    if (t === "-") return -number();
    if (t === "(") { const v = add(); if (take() !== ")") throw new Error("Missing closing parenthesis."); return v; }
    if (/^(?:\d|\.)/.test(t || "")) { const v = Number(t); if (!Number.isFinite(v)) throw new Error("Invalid number."); return v; }
    if (/^[a-z]+$/i.test(t || "")) {
      const name = t.toLowerCase();
      if (peek() === "(") {
        take(); const args = [add()];
        while (peek() === ",") { take(); args.push(add()); }
        if (take() !== ")") throw new Error("Missing closing parenthesis.");
        const f = { sqrt: x => Math.sqrt(x), abs: x => Math.abs(x), round: x => Math.round(x), floor: x => Math.floor(x), ceil: x => Math.ceil(x), sin: x => Math.sin(x), cos: x => Math.cos(x), tan: x => Math.tan(x), log: x => Math.log10(x), ln: x => Math.log(x), exp: x => Math.exp(x), min: (...x) => Math.min(...x), max: (...x) => Math.max(...x) }[name];
        if (!f || (["min","max"].includes(name) ? args.length < 1 : args.length !== 1)) throw new Error("Unsupported function or argument count: " + name);
        return f(...args);
      }
      if (name === "pi") return Math.PI;
      if (name === "e") return Math.E;
    }
    throw new Error("Expected a number, constant, function or parenthesised expression.");
  };
  const power = () => { let v = number(); if (peek() === "^") { take(); v = Math.pow(v, power()); } return v; };
  const multiply = () => { let v = power(); while (["*","/","%"].includes(peek())) { const op=take(), rhs=power(); v=op==="*" ? v*rhs : op==="/" ? v/rhs : v%rhs; } return v; };
  const add = () => { let v = multiply(); while (peek()==="+" || peek()==="-") { const op=take(), rhs=multiply(); v=op==="+" ? v+rhs : v-rhs; } return v; };
  const value = add();
  if (index !== tokens.length) throw new Error("Unexpected token: " + tokens[index]);
  if (!Number.isFinite(value)) throw new Error("The calculation is undefined or outside the supported numeric range.");
  return value;
}

function datasetStats(values) {
  if (!Array.isArray(values) || values.length < 1 || values.length > 10000) throw new Error("Provide between 1 and 10,000 numeric values.");
  const nums = values.map(Number);
  if (nums.some(n => !Number.isFinite(n))) throw new Error("Every data value must be a finite number.");
  const sorted = [...nums].sort((a,b)=>a-b), n=nums.length, mean=nums.reduce((a,b)=>a+b,0)/n;
  const median = n%2 ? sorted[(n-1)/2] : (sorted[n/2-1]+sorted[n/2])/2;
  const variance = nums.reduce((s,x)=>s+(x-mean)**2,0)/n;
  const frequencies = new Map(); nums.forEach(x=>frequencies.set(x,(frequencies.get(x)||0)+1));
  const maxFreq = Math.max(...frequencies.values());
  return { count:n, mean, median, mode:[...frequencies].filter(([,f])=>f===maxFreq).map(([x])=>x), minimum:sorted[0], maximum:sorted[n-1], range:sorted[n-1]-sorted[0], population_variance:variance, population_standard_deviation:Math.sqrt(variance), sample_standard_deviation:n>1?Math.sqrt(nums.reduce((s,x)=>s+(x-mean)**2,0)/(n-1)):null };
}

async function groqResearchText(env, url, input) {
  const response = await groqChat(env, url, [
    { role:"system", content:"You are PRIME's web research agent. Investigate the student's question using browser search. Search multiple relevant angles, compare credible and current sources, and cite source URLs returned by the search tool. Separate sourced facts from analysis, note publication dates where available, disclose disagreement and evidence gaps, and never invent a citation or claim a source was inspected when it was not." },
    { role:"user", content:input }
  ], {
    model:env.GROQ_ASSISTANT_MODEL || env.GROQ_MODEL || "openai/gpt-oss-120b",
    maxTokens:3000,timeoutMs:90000,stream:false,
    reasoningEffort:env.GROQ_REASONING_EFFORT || "high",
    temperature:0.2,tools:[{type:"browser_search"}]
  });
  if (!response || !response.ok) return null;
  const data = await response.json().catch(()=>({}));
  const answer = data?.choices?.[0]?.message?.content;
  return typeof answer === "string" && answer.trim() ? answer.trim() : null;
}


async function loadTursoCourseMaterial(env,materialId) {
  const databaseUrl=String(env.TURSO_DATABASE_URL||""),authToken=String(env.TURSO_AUTH_TOKEN||"");
  if(!databaseUrl.startsWith("libsql://")||!authToken)throw new Error("Turso academic materials are not configured.");
  if(!env.ADMIN_SESSION_SECRET)throw new Error("Private R2 material access is not configured.");
  const client=createClient({url:databaseUrl,authToken});
  try {
    const result=await client.execute({
      sql:"SELECT m.id,m.title,m.storage_key,m.content_type,m.course_id,m.status,c.course_code FROM course_materials m LEFT JOIN courses c ON c.id=m.course_id WHERE m.id=? AND m.status='mapped' LIMIT 1",
      args:[materialId]
    });
    const row=result.rows?.[0];if(!row?.storage_key)return null;
    const storageKey=String(row.storage_key);
    if(!/^course-materials\/[A-Za-z0-9_-]+\.(pdf|pptx?|docx?|txt)$/i.test(storageKey))throw new Error("The material has an unsupported R2 storage key.");
    const cryptoKey=await crypto.subtle.importKey("raw",new TextEncoder().encode(String(env.ADMIN_SESSION_SECRET)),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const digest=new Uint8Array(await crypto.subtle.sign("HMAC",cryptoKey,new TextEncoder().encode("read|"+storageKey)));
    const signature=Array.from(digest,value=>value.toString(16).padStart(2,"0")).join("");
    const fileUrl="https://prime-cbt.name.ng/api/material-pdf/"+storageKey.split("/").map(encodeURIComponent).join("/")+"?s="+signature;
    return {id:String(row.id),title:String(row.title||"Course material"),course:String(row.course_code||""),topic:"",file_url:fileUrl,status:String(row.status||"")};
  } finally { try{await client.close();}catch{} }
}

export async function handleAIIntelligence(request, env) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 12000000) return json({error:"This file is too large. Use a supported PDF, image, audio or video file smaller than 8 MB."},413);
  if (request.method !== "POST" && request.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const url = String(env.SUPABASE_AUTH_URL || env.SUPABASE_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/, "");
  const key = env.SUPABASE_AUTH_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
  if (url !== "https://ndwoatgzmrsvedvgbrpe.supabase.co") return json({ error: "Authentication is not configured for the current PRIME CBT project." }, 503);
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in to use PRIME Intelligence." }, 401);
  const auth = await supa(url, key, token, "/auth/v1/user");
  if (!auth.ok || !auth.data?.id) return json({ error: "Your session has expired. Please sign in again." }, 401);
  const userId = auth.data.id;
  if (request.method === "GET") {
    if (!env.DB || typeof env.DB.prepare !== "function") return json({error:"The application database is not configured."},503);
    const tasks = await d1All(env,"SELECT id,task_type,title,status,created_at,updated_at,completed_at FROM ai_agent_tasks WHERE owner_id = ? ORDER BY created_at DESC LIMIT 30",[userId]);
    return json({tasks});
  }
  let body;
  try { body = await request.json(); } catch { return json({error:"Invalid request."},400); }
  const action = text(body.action,40);
  try {
    if (action === "extract_visual") {
      const extracted = await extractVisualText(env, body.data_url, body.prompt);
      return json({ extracted_text: extracted, characters: extracted.length });
    }

    if (action === "calculate") {
      if (Array.isArray(body.values)) return json({type:"statistics",result:datasetStats(body.values)});
      const expression = text(body.expression,240);
      return json({type:"calculation",expression,result:calculateExpression(expression)});
    }

    if (action === "ingest_material" || action === "remember") {
      const isMemory = action === "remember";
      const content = text(body.content, 25000);
      const title = text(isMemory ? (body.title || "Academic memory") : body.title, 180);
      if (!content) return json({error:"Supply readable text to index."},400);
      if (!title) return json({error:"A source title is required."},400);
      const sourceId = text(body.source_id || (isMemory ? "memory-" + crypto.randomUUID() : ""), 120);
      if (!sourceId) return json({error:"A source ID is required."},400);
      const saved = await saveKnowledgeText(env,url,key,token,userId,{
        kind:isMemory?"conversation_memory":"course_material",source_id:sourceId,title,content,
        course_code:text(body.course_code,80)||null,topic:text(body.topic,160)||null,
        page_number:Number.isInteger(Number(body.page_number))&&Number(body.page_number)>0?Number(body.page_number):null,
        metadata:body.metadata&&typeof body.metadata==="object"&&!Array.isArray(body.metadata)?body.metadata:{}
      });
      return json({saved:true,source_id:sourceId,chunks:saved.chunks,kind:isMemory?"conversation_memory":"course_material"});
    }

    if (action === "index_existing_material") {
      const materialId=text(body.material_id,64);
      if(!/^[0-9a-zA-Z_-]{1,64}$/.test(materialId)) return json({error:"Select a valid course material."},400);
      const material=await loadTursoCourseMaterial(env,materialId);
      if(!material?.file_url) return json({error:"That course material has no downloadable file."},404);
      let fileUrl;
      try { fileUrl=new URL(material.file_url); } catch { return json({error:"The material file link is invalid."},400); }
      const allowedHosts=new Set([new URL(url).hostname,"prime-cbt.name.ng"]);
      if(fileUrl.protocol!=="https:"||!allowedHosts.has(fileUrl.hostname.toLowerCase())) return json({error:"This material is not stored on a trusted PRIME file host."},403);
      const materialFile=await readMaterialBytes(material,env);
      const bytes=materialFile.bytes;
      if(bytes.byteLength>8*1024*1024) return json({error:"This material is larger than the 8 MB indexing limit. Use a smaller PDF or paste its extracted text."},413);
      const extension=fileUrl.pathname.split(".").pop().toLowerCase();
      const mime=String(materialFile.contentType||"").split(";")[0].toLowerCase();
      let extracted="";
      if(["docx","pptx"].includes(extension)) extracted=await extractOfficeText(bytes);
      else if(["txt","md","csv"].includes(extension)) extracted=new TextDecoder("utf-8",{fatal:false}).decode(bytes);
      else {
        const mimeByExtension={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg",flac:"audio/flac",m4a:"audio/mp4",mp4:"video/mp4",webm:"video/webm"};
        const supported=["application/pdf","image/jpeg","image/png","image/webp","audio/mpeg","audio/mp3","audio/mp4","audio/wav","audio/x-wav","audio/ogg","audio/flac","video/mp4","video/webm"];
        const contentType=supported.includes(mime)?mime:mimeByExtension[extension];
        if(!contentType||!supported.includes(contentType)) return json({error:"Use a PDF, Word, PowerPoint, TXT, Markdown, CSV, image, audio or MP4/WebM video file."},415);
        extracted=await extractVisualText(env,"data:"+contentType+";base64,"+bytesToBase64(bytes),"");
      }
      if(!extracted.trim()) return json({error:"No readable text could be extracted from that file."},422);
      const sourceId="material-"+material.id;
      const saved=await saveKnowledgeText(env,url,key,token,userId,{
        kind:"course_material",source_id:sourceId,title:text(material.title,180)||"Course material",
        content:text(extracted,25000),course_code:text(material.course,80)||null,topic:text(material.topic,160)||null,
        metadata:{material_id:material.id,source:"existing_prime_cbt_material",file_extension:extension}
      });
      return json({saved:true,source_id:sourceId,title:material.title,chunks:saved.chunks,kind:"course_material",characters:extracted.length});
    }

    if (action === "formula_library") {
      const courseCode = text(body.course_code,80);
      const materialIds = Array.isArray(body.material_ids)
        ? [...new Set(body.material_ids.map(id => text(id,64)).filter(id => /^[0-9a-zA-Z_-]{1,64}$/.test(id)))].slice(0,8)
        : [];
      if (!courseCode || !materialIds.length) return json({error:"Choose a course with available materials first."},400);
      const indexed = [], failures = [];
      for (const materialId of materialIds) {
        try {
          const material = await loadTursoCourseMaterial(env,materialId);
          if (!material?.file_url) throw new Error("This material has no downloadable file.");
          if (String(material.course||"").trim().toLowerCase() !== courseCode.trim().toLowerCase()) throw new Error("This material does not belong to the selected course.");
          const fileUrl = new URL(material.file_url);
          const allowedHosts = new Set([new URL(url).hostname,"prime-cbt.name.ng"]);
          if (fileUrl.protocol !== "https:" || !allowedHosts.has(fileUrl.hostname.toLowerCase())) throw new Error("This material is not stored on a trusted PRIME file host.");
          const materialFile = await readMaterialBytes(material,env);
          const bytes = materialFile.bytes;
          if (bytes.byteLength > 8*1024*1024) throw new Error("The file exceeds the 8 MB scan limit.");
          const extension = fileUrl.pathname.split(".").pop().toLowerCase();
          const mime = String(materialFile.contentType||"").split(";")[0].toLowerCase();
          let extracted = "";
          if (["docx","pptx"].includes(extension)) extracted = await extractOfficeText(bytes);
          else if (["txt","md","csv"].includes(extension)) extracted = new TextDecoder("utf-8",{fatal:false}).decode(bytes);
          else {
            const mimeByExtension = {pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg",flac:"audio/flac",m4a:"audio/mp4",mp4:"video/mp4",webm:"video/webm"};
            const supported = ["application/pdf","image/jpeg","image/png","image/webp","audio/mpeg","audio/mp3","audio/mp4","audio/wav","audio/x-wav","audio/ogg","audio/flac","video/mp4","video/webm"];
            const contentType = supported.includes(mime) ? mime : mimeByExtension[extension];
            if (!contentType || !supported.includes(contentType)) throw new Error("Use a supported PDF, Word, PowerPoint, TXT, Markdown, CSV, image, audio or video material.");
            extracted = await extractVisualText(env,"data:"+contentType+";base64,"+bytesToBase64(bytes),"");
          }
          if (!extracted.trim()) throw new Error("No readable text could be extracted.");
          const saved = await saveKnowledgeText(env,url,key,token,userId,{
            kind:"course_material",source_id:"material-"+material.id,title:text(material.title,180)||"Course material",
            content:text(extracted,25000),course_code:courseCode,topic:text(material.topic,160)||null,
            metadata:{material_id:material.id,source:"formula_library_course_scan",file_extension:extension}
          });
          indexed.push({id:material.id,title:material.title||"Course material",chunks:saved.chunks});
        } catch (error) {
          failures.push({material_id:materialId,message:text(error?.message||"Could not scan this material.",240)});
        }
      }
      if (!indexed.length) return json({error:"PRIME could not read any materials for "+courseCode+". "+failures.map(item=>item.message).join(" "),scanned:0,failures},422);
      const query = "Extract all verifiable formulas, equations, numerical methods, statistics and calculation rules for "+courseCode+" from the course materials.";
      const retrieved = await semanticSearch(env,url,key,token,userId,query,{kind:"course_material",course_code:courseCode,limit:20});
      if (!retrieved.length) return json({error:"The materials were indexed, but PRIME could not retrieve formula evidence for "+courseCode+". Try again after checking the course materials.",scanned:indexed.length,failures},422);
      const sourceContext = retrieved.map((item,index)=>"SOURCE "+(index+1)+": "+item.source_title+(item.page_number?" · page "+item.page_number:"")+(item.topic?" · "+item.topic:"")+"\n"+item.content).join("\n\n");
      const deliverable = await groqText(env,url,
        "You are PRIME CBT's careful academic formula librarian. Build a complete, well-organised formula reference for the selected university course using ONLY the supplied retrieved PRIME course-source excerpts. Do not use general knowledge to fill gaps. Do not invent or silently correct equations. If notation is ambiguous, flag it and quote the source context. For each verified formula provide: topic, formula in readable mathematical notation, definition of every variable, units when the source states them, assumptions/conditions, when to use it, and a worked example only when the source supplies enough information. Group related formulas and cite source titles and page numbers exactly as supplied. Clearly identify topics for which no verifiable formula was found. Return student-friendly Markdown.",
        "COURSE: "+courseCode+"\n\nSOURCE EXCERPTS:\n"+sourceContext,
        {maxTokens:4800,timeoutMs:60000,temperature:0.1});
      if (!deliverable) return json({error:"The source scan completed, but the formula explanation service did not return a result. Please retry.",scanned:indexed.length,failures},502);
      return json({deliverable,scanned:indexed.length,failures,sources:retrieved.map(item=>({title:item.source_title,page:item.page_number,topic:item.topic}))});
    }

    if (action === "search_materials" || action === "recall") {
      const query = text(body.query,1500);
      if (!query) return json({error:"Enter what PRIME should search for."},400);
      const matches = await semanticSearch(env,url,key,token,userId,query,{
        kind:action==="recall"?"conversation_memory":"course_material",
        course_code:text(body.course_code,80)||null,limit:body.limit
      });
      return json({matches:matches.map(row=>({
        source_title:row.source_title,course_code:row.course_code,topic:row.topic,
        page_number:row.page_number,content:row.content,similarity:Number(row.similarity)||0,
        source_id:row.source_id
      }))});
    }

    if (action === "run_task") {
      const taskType = ["study_plan","academic_review","research_brief","revision_pack"].includes(body.task_type)?body.task_type:"academic_review";
      const goal = text(body.goal,3000);
      const context = text(body.context,12000);
      if (!goal) return json({error:"Describe what you want PRIME to complete."},400);
      const retrieved = await semanticSearch(env,url,key,token,userId,goal,{kind:"course_material",course_code:text(body.course_code,80)||null,limit:8}).catch(error=>{console.warn("Optional task retrieval skipped:",error.message);return[];});
      const taskTitle = text(body.title || goal,180);
      if (!env.DB || typeof env.DB.prepare !== "function") return json({error:"The application database is not configured."},503);
      const taskId = await createD1Task(env,userId,{task_type:taskType,title:taskTitle,goal,context,course_code:text(body.course_code,80)||null});
      const update = (patch) => updateD1Task(env,userId,taskId,patch);
      await update({status:"running",started_at:iso(),plan:[
        {step:1,name:"Retrieve relevant PRIME course knowledge",status:retrieved.length?"completed":"no_matches"},
        {step:2,name:"Create independent specialist analyses",status:"running"},
        {step:3,name:"Review evidence and reconcile findings",status:"pending"},
        {step:4,name:"Save the completed task",status:"pending"}
      ]});
      const sourceContext = retrieved.map((r,i)=>"SOURCE "+(i+1)+": "+r.source_title+(r.page_number?" · page "+r.page_number:"")+(r.topic?" · "+r.topic:"")+"\n"+r.content).join("\n\n");
      const shared = JSON.stringify({goal,student_context:context||"No extra context supplied.",course_material:sourceContext||"No matching indexed course material was found."});
      const agents = [
        {role:"Lecturer",instruction:"Explain the subject accurately and teach the essential concepts in a structured way."},
        {role:"Examiner",instruction:"Identify learning outcomes, likely knowledge gaps, useful practice questions and transparent assessment criteria. Never claim generated questions are official."},
        {role:"Academic reviewer",instruction:"Audit factual claims, logic, assumptions, missing evidence and source consistency. Flag anything that cannot be verified."}
      ];
      if(taskType==="research_brief") agents[1]={role:"Research planner",instruction:"Use the live web research tool to investigate the question, compare credible sources, and report citations and evidence gaps."};
      if(taskType==="study_plan") agents[1]={role:"Study coach",instruction:"Create a realistic sequence of study actions, checkpoints and revision intervals based only on supplied goals and context."};
      if(taskType==="revision_pack") agents[1]={role:"Revision designer",instruction:"Create a high-yield revision structure, definitions, retrieval prompts and spaced-revision activities."};
      const outputs=await Promise.all(agents.map(async agent=>({
        role:agent.role,
        response:taskType==="research_brief" && agent.role==="Research planner"
          ? await groqResearchText(env,url,shared)
          : await groqText(env,url,"You are an independent PRIME academic specialist. "+agent.instruction+" Treat supplied course content as the source of truth for course-specific claims. Cite source titles and page numbers when present. Do not invent page references or official assessment criteria. Return useful structured Markdown.",shared,{maxTokens:1500,timeoutMs:45000,temperature:0.25})
      })));
      if(outputs.some(item=>!item.response)) {
        await update({status:"failed",error_message:"A specialist agent failed to return a complete response.",completed_at:iso()});
        return json({error:"One specialist agent did not complete the task. The failed task is saved in your history; please retry."},502);
      }
      const synthesisRaw=await groqText(env,url,
        "You are PRIME's task coordinator and final quality reviewer. Synthesize three independent analyses into one complete deliverable. Resolve disagreements transparently; do not hide unresolved uncertainty. Check every course-specific statement against supplied source excerpts. Include clear source notes. Return JSON only with keys: deliverable (Markdown string), disagreements (string array), evidence_gaps (string array), next_actions (string array).",
        JSON.stringify({goal,task_type:taskType,specialist_outputs:outputs,sources:retrieved.map(r=>({title:r.source_title,page:r.page_number,similarity:r.similarity}))}),
        {maxTokens:4000,timeoutMs:60000,temperature:0.2,responseFormat:{type:"json_object"}});
      let result=null;
      try { const clean=String(synthesisRaw||"").replace(/^\s*```(?:json)?\s*/i,"").replace(/\s*```\s*$/,""); result=JSON.parse(clean); } catch {}
      if(!result?.deliverable) {
        await update({status:"failed",error_message:"The final reviewer could not produce a valid consolidated deliverable.",completed_at:iso()});
        return json({error:"The specialist work finished, but the final quality review could not be saved. Retry the task."},502);
      }
      const finalResult={deliverable:result.deliverable,agents:outputs,disagreements:Array.isArray(result.disagreements)?result.disagreements.slice(0,8):[],evidence_gaps:Array.isArray(result.evidence_gaps)?result.evidence_gaps.slice(0,8):[],next_actions:Array.isArray(result.next_actions)?result.next_actions.slice(0,8):[],sources:retrieved.map(r=>({title:r.source_title,page:r.page_number,similarity:r.similarity}))};
      const saved=await update({status:"completed",result:finalResult,completed_at:iso(),plan:[
        {step:1,name:"Retrieve relevant PRIME course knowledge",status:retrieved.length?"completed":"no_matches"},
        {step:2,name:"Create independent specialist analyses",status:"completed"},
        {step:3,name:"Review evidence and reconcile findings",status:"completed"},
        {step:4,name:"Save the completed task",status:"completed"}
      ]});
      if(!saved.ok) return json({error:"The task ran, but PRIME could not persist its result. Refresh your task history before retrying."},502);
      return json({completed:true,task_id:taskId,result:finalResult});
    }

    if (action === "get_task") {
      const id=text(body.task_id,64);
      if(!id) return json({error:"Task ID is required."},400);
      if (!env.DB || typeof env.DB.prepare !== "function") return json({error:"The application database is not configured."},503);
      const task = await getD1Task(env,userId,id);
      if(!task) return json({error:"Task not found."},404);
      return json({task});
    }

    return json({error:"Unknown PRIME Intelligence action."},400);
  } catch(error) {
    console.error("PRIME Intelligence request failed:",error?.stack||error?.message||String(error));
    return json({error:text(error?.message||"PRIME Intelligence could not complete this request.",500)},error?.message?.includes("embedding")?503:500);
  }
}
