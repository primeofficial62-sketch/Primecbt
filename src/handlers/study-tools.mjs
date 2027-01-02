import { listD1ProviderKeys, updateD1ProviderKey } from "../lib/d1-provider-keys.mjs";
import { groqText } from "../lib/ai-provider.mjs";
import { PRIME_AI_INTELLIGENCE_STANDARD } from "../lib/prime-ai-standard.mjs";
import { reserveAiUsage, settleAiUsageResponse } from "./ai-usage.mjs";
// Cloudflare Worker implementation of /api/study-tools.
// PDF files are passed directly to Gemini's document input; DOCX/PPTX text is
// extracted from their ZIP/XML structure. No Node Buffer, pdf-parse or Vercel runtime.
import JSZip from "jszip";
import { createClient } from "@libsql/client/web";

const MAX_FILE_BYTES = 14 * 1024 * 1024;
const MAX_CHARS = 60000;
const DEFAULT_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
let geminiKeyCache = null;
let geminiKeyCacheUntil = 0;
let geminiKeyCachePromise = null;
const GEMINI_KEY_CACHE_MS = 30000;
const SYSTEM = "You are PRIME AI, a high-capability university learning assistant. Combine deep reasoning, precise problem-solving, clear teaching, broad academic understanding and creative analysis. Use ONLY the supplied lesson when the task is explicitly lesson-grounded; never invent course-specific facts. Verify calculations and units. Format every mathematical expression in LaTeX: use $...$ for inline maths and $$...$$ for standalone equations. Never leave raw LaTeX commands unwrapped. Return the requested JSON object only, with no surrounding prose." + "\n\n" + PRIME_AI_INTELLIGENCE_STANDARD;
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const isId = (value) => typeof value === "string" && /^[0-9a-zA-Z_-]{1,64}$/.test(value);

function decodeXml(value) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");
}
function xmlText(xml) {
  return decodeXml(xml.replace(/<\/a:p>|<\/w:p>/g, "\n")
    .replace(/<a:br\s*\/>|<w:br\s*\/>/g, "\n")
    .replace(/<w:tab\s*\/>/g, " ").replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function fileNumber(name) {
  const match = name.match(/(\d+)\.xml$/);
  return match ? Number(match[1]) : 0;
}
export async function extractOfficeText(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const names = Object.keys(zip.files);
  const slides = names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => fileNumber(a) - fileNumber(b));
  if (slides.length) {
    let output = "";
    for (const slide of slides) {
      const index = fileNumber(slide);
      output += "\n" + xmlText(await zip.file(slide).async("string")) + "\n";
      const notes = zip.file("ppt/notesSlides/notesSlide" + index + ".xml");
      if (notes) output += xmlText(await notes.async("string")) + "\n";
    }
    return output;
  }
  const document = zip.file("word/document.xml");
  if (document) return xmlText(await document.async("string"));
  throw new HttpError(400, "This file could not be read. Use a PDF, PowerPoint (.pptx) or Word (.docx) file.");
}
export async function readMaterialBytes(mat, env) {
  const storageKey = String(mat && mat.storage_key || "").trim();
  if (storageKey) {
    const validKey = storageKey.startsWith("course-materials/") && !storageKey.includes("..") && /\.(pdf|pptx?|docx?|txt)$/i.test(storageKey);
    if (!validKey) throw new HttpError(403, "This material does not have a valid R2 storage key.");
    if (!env.PDF_BUCKET || typeof env.PDF_BUCKET.get !== "function") throw new HttpError(503, "PDF storage is temporarily unavailable.");
    const object = await env.PDF_BUCKET.get(storageKey);
    if (!object) throw new HttpError(404, "The PDF file could not be found in R2 storage.");
    return { bytes: new Uint8Array(await object.arrayBuffer()), contentType: object.httpMetadata?.contentType || "application/octet-stream" };
  }
  const rawUrl = String(mat && mat.file_url || "").trim();
  if (!rawUrl) throw new HttpError(404, "This material has no R2 file.");
  const fileUrl = new URL(rawUrl);
  const materialPath = "/api/material-pdf/";
  if (fileUrl.pathname.startsWith(materialPath)) {
    let key = "";
    try { key = decodeURIComponent(fileUrl.pathname.slice(materialPath.length)); } catch {}
    const validKey = /^course-materials\/[A-Za-z0-9_-]+\.(pdf|pptx?|docx?|txt)$/i.test(key);
    const secret = String(env.ADMIN_SESSION_SECRET || "");
    const signature = String(fileUrl.searchParams.get("s") || "").toLowerCase();
    if (!validKey || !secret || !/^[a-f0-9]{64}$/.test(signature)) throw new HttpError(403, "This material link is invalid or expired.");
    const encoder = new TextEncoder();
    const cryptoKey = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const digest = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode("read|" + key)));
    const expected = Array.from(digest, value => value.toString(16).padStart(2, "0")).join("");
    if (expected !== signature) throw new HttpError(403, "This material link is invalid or expired.");
    if (!env.PDF_BUCKET || typeof env.PDF_BUCKET.get !== "function") throw new HttpError(503, "PDF storage is temporarily unavailable.");
    const object = await env.PDF_BUCKET.get(key);
    if (!object) throw new HttpError(404, "The PDF file could not be found in storage.");
    const bytes = new Uint8Array(await object.arrayBuffer());
    return { bytes, contentType: object.httpMetadata?.contentType || "application/octet-stream" };
  }
  let response;
  for (let attempt = 0; attempt < 3; attempt++) {
    response = await fetch(rawUrl, { signal: AbortSignal.timeout(25000), cf: { cacheTtl: 0 } });
    if (response.ok || ![522, 520, 521, 524, 502, 503, 504].includes(response.status) || attempt === 2) break;
    await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
  }
  if (!response || !response.ok) throw new HttpError(502, "Could not open this file (" + (response ? response.status : "network error") + "). Please retry.");
  return { bytes: new Uint8Array(await response.arrayBuffer()), contentType: String(response.headers.get("content-type") || "") };
}

async function getTursoMaterial(env,id) {
  const url=String(env.TURSO_DATABASE_URL||""),authToken=String(env.TURSO_AUTH_TOKEN||"");
  if(!url.startsWith("libsql://")||!authToken)throw new HttpError(503,"The academic materials database is temporarily unavailable.");
  const client=createClient({url,authToken});
  try {
    const result=await client.execute({sql:"SELECT m.id,m.title,m.storage_key,m.content_type,m.status,c.course_code,c.title AS course_title,c.metadata_json FROM course_materials m LEFT JOIN courses c ON c.id=m.course_id WHERE m.id=? AND m.storage_key LIKE 'course-materials/%' LIMIT 1",args:[id]});
    const row=result.rows?.[0];
    if(!row||row.status!=="mapped"||!row.storage_key)return null;
    const key=String(row.storage_key);
    if(!key.startsWith("course-materials/")||key.includes("..")||!/\.(pdf|pptx?|docx?|txt)$/i.test(key))return null;
    const metadata=parseJson(row.metadata_json)||{};
    return {id:String(row.id),title:String(row.title||"Course material"),storage_key:key,storage_provider:"r2",material_type:String(row.content_type||"application/pdf"),course:String(row.course_code||row.course_title||""),topic:String(metadata.topic_title||metadata.topic||""),metadata};
  } finally { try { await client.close(); } catch {} }
}
function parseJson(value) {
  const clean = String(value || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const start = clean.indexOf("{"), end = clean.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(clean.slice(start, end + 1)); } catch { return null; }
}
async function supabase(url, publicKey, token, path, init = {}) {
  const response = await fetch(url + path, {
    method: init.method || "GET",
    headers: {
      apikey: publicKey,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      ...(init.headers || {})
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  return { ok: response.ok, status: response.status, data };
}
async function loadGeminiKeys(env, url) {
  if (geminiKeyCache && Date.now() < geminiKeyCacheUntil) return geminiKeyCache;
  if (geminiKeyCachePromise) return geminiKeyCachePromise;
  geminiKeyCachePromise = (async () => {
    const keys = [];
    const databaseKeyValues = new Set();
    try {
      const rows = await listD1ProviderKeys(env, "gemini", { includeCooldown: true, limit: 40 });
      for (const item of rows) {
        if (item.key) databaseKeyValues.add(item.key);
        if (item.key && (!item.exhausted_until || Date.parse(item.exhausted_until) <= Date.now())) keys.push(item);
      }
    } catch (error) { console.error("D1 Gemini key pool lookup failed:", error?.message || String(error)); }
    const fallback = env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "";
    if (fallback && !databaseKeyValues.has(fallback)) keys.push({ id: null, label: "environment fallback", key: fallback, uses: 0 });
    geminiKeyCache = keys;
    geminiKeyCacheUntil = Date.now() + GEMINI_KEY_CACHE_MS;
    return keys;
  })();
  try { return await geminiKeyCachePromise; }
  finally { geminiKeyCachePromise = null; }
}
function nextPacificMidnight() {
  const now = new Date();
  const la = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const next = new Date(la); next.setHours(24, 0, 0, 0);
  return now.getTime() + (next.getTime() - la.getTime());
}
async function markGeminiKeyLimited(env, url, key, model, detail) {
  if (!key?.id) return;
  const daily = /per[_ ]?day|daily|free_tier_requests|quota exceeded|current quota/i.test(String(detail || ""));
  const until = daily ? nextPacificMidnight() : Date.now() + 60000;
  const lastError = "[" + model + "]" + (daily ? "[DAILY_QUOTA]" : "") + " " + String(detail || "Gemini rate limited this key").slice(0, 180);
  key.exhausted_until = new Date(until).toISOString();
  key.last_error = lastError;
  geminiKeyCacheUntil = 0;
  try { await updateD1ProviderKey(env, key, { exhausted_until: key.exhausted_until, last_error: lastError }); }
  catch (error) { console.warn("Could not persist D1 Gemini key cooldown:", error?.message || String(error)); }
}
async function markGeminiKeyUsed(env, url, key) {
  if (!key?.id) return;
  try {
    await updateD1ProviderKey(env, key, {
      last_used: new Date().toISOString(),
      uses: (Number(key.uses) || 0) + 1,
      last_error: null
    });
  } catch (error) { console.warn("Could not update D1 Gemini key usage:", error?.message || String(error)); }
}
async function callGemini(env, url, keys, parts, system, prompt) {
  if (!keys.length) throw new HttpError(503, "No active Gemini keys are available. PRIME is checking its other configured AI providers.");
  const configured = env.GEMINI_MODEL || "gemini-2.5-flash";
  const fallback = configured === "gemini-2.5-flash" ? "gemini-2.0-flash" : "gemini-2.5-flash";
  // Two bounded attempts: configured model/key, then a different model/key.
  // Avoid trying dozens of keys serially when an upstream model is overloaded.
  const attempts = [
    { model: configured, key: keys[0] },
    { model: fallback, key: keys[1] || keys[0] }
  ].filter((item, index, all) => item.key && all.findIndex(other => other.model === item.model && other.key.key === item.key.key) === index);
  let lastStatus = 0;
  for (const item of attempts) {
    try {
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(item.model) + ":generateContent",
        {
          method: "POST",
          headers: { "x-goog-api-key": item.key.key, "content-type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [...parts, { text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 3000,
              responseMimeType: "application/json"
            }
          }),
          signal: AbortSignal.timeout(18000)
        }
      );
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        const answer = (data.candidates?.[0]?.content?.parts || []).map(part => part.text || "").join("");
        if (answer) {
          await markGeminiKeyUsed(env, url, item.key);
          return answer;
        }
        throw new HttpError(502, "The AI sent an unreadable answer. Please try again.");
      }
      lastStatus = response.status;
      const detail = data?.error?.message || "";
      console.error("Gemini key/model failed:", item.key.label || "pool-key", item.model, response.status);
      if (response.status === 429 || response.status === 503) {
        await markGeminiKeyLimited(env, url, item.key, item.model, detail);
        continue;
      }
      if (response.status === 404) continue;
      break;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      lastStatus = 504;
      console.warn("Gemini request timed out or failed:", error?.message || String(error));
    }
  }
  if (lastStatus === 429) throw new HttpError(429, "The AI providers are rate-limited right now. PRIME has tried its available fallback routes; please retry shortly.");
  if (lastStatus === 504) throw new HttpError(504, "The AI provider did not respond within 18 seconds. Please try again.");
  throw new HttpError(502, "The AI providers could not complete this request (" + lastStatus + "). Please try again shortly.");
}

async function generateFastStudyJson(env, url, system, materialText, prompt) {
  // Keep flashcard creation bounded, but use more than one configured route
  // before returning a timeout to the student.
  try {
    const answer = await groqText(env, url, system, prompt, {
      maxTokens: 2200, timeoutMs: 22000, temperature: 0.15,
      responseFormat: { type: "json_object" }
    });
    const parsed = parseJson(answer);
    if (parsed) return parsed;
  } catch (error) {
    console.warn("PRIME fast flashcard Groq route failed:", error?.message || String(error));
  }
  const keys = await loadGeminiKeys(env, url);
  if (keys.length) {
    try {
      const parsed = parseJson(await callGemini(env, url, keys.slice(0, 2), [], system, prompt));
      if (parsed) return parsed;
    } catch (error) {
      console.warn("PRIME fast flashcard Gemini fallback failed:", error?.message || String(error));
    }
  }
  if (env.OPENAI_API_KEY) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: env.OPENAI_STUDY_MODEL || env.OPENAI_ASSISTANT_MODEL || "gpt-4o-mini",
          messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
          response_format: { type: "json_object" }, max_tokens: 2200, temperature: 0.2
        }),
        signal: AbortSignal.timeout(22000)
      });
      if (response.ok) {
        const data = await response.json();
        const parsed = parseJson(data.choices?.[0]?.message?.content);
        if (parsed) return parsed;
      }
      console.warn("PRIME fast flashcard OpenAI fallback returned:", response.status);
    } catch (error) {
      console.warn("PRIME fast flashcard OpenAI fallback failed:", error?.message || String(error));
    }
  }
  throw new HttpError(502, "PRIME AI could not complete the flashcards with the available providers. Please try again.");
}
async function generateStudyJson(env, url, parts, system, materialText, prompt) {
  // Extracted DOCX/PPTX text can use the configured providers before Gemini.
  // PDFs remain on Gemini's native document input so embedded figures/layout are preserved.
  if (materialText) {
    const groqAnswer = await groqText(env, url, system, prompt, { maxTokens: 3000, timeoutMs: 35000, responseFormat: { type: "json_object" } });
    const groqParsed = parseJson(groqAnswer);
    if (groqParsed) return groqParsed;
    if (env.OPENAI_API_KEY) {
      try {
        const response = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST", headers: { Authorization: "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ model: env.OPENAI_STUDY_MODEL || env.OPENAI_ASSISTANT_MODEL || "gpt-4o-mini", messages: [{ role: "system", content: system }, { role: "user", content: prompt }], response_format: { type: "json_object" }, max_tokens: 3000, temperature: 0.3 }),
          signal: AbortSignal.timeout(30000)
        });
        if (response.ok) { const data = await response.json(); const parsed = parseJson(data.choices?.[0]?.message?.content); if (parsed) return parsed; }
        else console.error("OpenAI study tool fallback:", response.status);
      } catch (error) { console.error("OpenAI study tool request failed:", error?.message || String(error)); }
    }
    const token = env.CLOUDFLARE_API_TOKEN, account = env.CLOUDFLARE_ACCOUNT_ID;
    if (token && account) {
      try {
        const model = env.CLOUDFLARE_ASSISTANT_MODEL || "@cf/meta/llama-3.1-8b-instruct";
        const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account) + "/ai/run/" + encodeURIComponent(model), {
          method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({ messages: [{ role: "system", content: system }, { role: "user", content: prompt }], max_tokens: 3000 }),
          signal: AbortSignal.timeout(30000)
        });
        if (response.ok) { const data = await response.json(); const parsed = parseJson(data?.result?.response || data?.result?.output_text || data?.result?.output || ""); if (parsed) return parsed; }
        else console.error("Cloudflare study tool fallback:", response.status);
      } catch (error) { console.error("Cloudflare study tool request failed:", error?.message || String(error)); }
    }
  }
  const keys = await loadGeminiKeys(env, url);
  if (!keys.length) throw new HttpError(503, "Gemini's daily quota is exhausted and the other AI providers are unavailable. Please try again after 9:00 AM Nigeria time.");
  const parsed = parseJson(await callGemini(env, url, keys, parts, system, prompt));
  if (!parsed) throw new HttpError(502, "The AI sent an unreadable answer. Please try again.");
  return parsed;
}

export async function handleStudyTools(request, env) {
  let usageAccess = null;
  const reply = async (body,status=200) => settleAiUsageResponse(json(body,status),usageAccess,request,env);
  try {
    if (request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    const url = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
    const configuredAuthUrl = String(env.SUPABASE_AUTH_URL || url).replace(/\/$/, "");
    const publicKey = env.SUPABASE_AUTH_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || "";
    if (configuredAuthUrl !== url || !publicKey) throw new HttpError(503, "The current PRIME CBT Auth service is not configured.");
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) throw new HttpError(401, "Please sign in to use study tools.");
    const auth = await supabase(url, publicKey, token, "/auth/v1/user");
    if (!auth.ok || !auth.data?.id) throw new HttpError(401, "Your session has expired. Please sign in again.");
    const body = await request.json().catch(() => ({}));
    const action = body.action;
    if (!["summary", "flashcards", "quiz", "mind_map", "mastery_test", "exam_insights", "audio_explainer", "video_recommendations", "personalised_plan", "compare_documents", "learn_summary", "learn_flashcards"].includes(action)) throw new HttpError(400, "Unknown action.");
    const featureForAction = {
      summary:"ai_summaries",flashcards:"ai_flashcards",quiz:"ai_quiz_me",mind_map:"ai_mind_maps",
      mastery_test:"learn_mastery_tests",exam_insights:"learn_exam_insights",audio_explainer:"audio_explainer",
      video_recommendations:"ai_video_recommendations",personalised_plan:"learn_personalised_learning",
      compare_documents:"ai_pdf_explanations",learn_summary:"learn_ai_summaries",learn_flashcards:"learn_ai_flashcards"
    };
    usageAccess = await reserveAiUsage(request,env,featureForAction[action],crypto.randomUUID());
    if(usageAccess.denied)return usageAccess.denied;
    if (action === "learn_summary") {
      const lessonText = String(body.lesson_text || "").replace(/\0/g, "").trim().slice(0, 16000);
      if (lessonText.length < 80) throw new HttpError(400, "Open a lesson with enough content before generating a summary.");
      const title = String(body.lesson_title || "PRIME Learn lesson").slice(0, 180);
      const course = String(body.course_code || "").slice(0, 40);
      const topic = String(body.topic || "").slice(0, 180);
      const prompt = "Create a mathematically faithful revision summary of this PRIME Learn lesson. Use only the supplied lesson text. Do not add facts that are not supported by it.\n" +
        "MATHEMATICS PRESERVATION IS MANDATORY: inspect the source line by line for every equation, formula, mathematical symbol, variable, exponent, subscript, fraction, root, matrix, summation, inequality, unit and worked calculation. Preserve each expression exactly in meaning and all numerical values; never paraphrase, simplify, approximate, omit or silently correct an equation. Reproduce formulas in valid LaTeX using $...$ inline and $$...$$ on separate lines. Keep original variable names, signs, brackets, powers, indices and units. If an expression is ambiguous in the source, flag it as unclear instead of guessing. Include a dedicated 'Key formulas and mathematical relationships' subsection whenever the lesson contains mathematics, and show source calculation steps in order. Do not replace formulas with verbal descriptions.\n" +
        "LESSON: " + title + (course ? "\nCOURSE: " + course : "") + (topic ? "\nTOPIC: " + topic : "") + "\n" +
        "Return JSON: {\"summary\":\"3 to 5 concise paragraphs in clear Markdown, including exact supported formulas\",\"key_points\":[\"8 to 12 important points; keep mathematical expressions in LaTeX\"],\"likely_questions\":[\"5 to 8 revision questions based only on the lesson; preserve mathematical notation\"]}.\n" +
        "<lesson>\n" + lessonText + "\n</lesson>";
      const output = await generateStudyJson(env, url, [], SYSTEM, lessonText, prompt);
      if (!output?.summary) throw new HttpError(502, "The assistant sent an unreadable summary. Please try again.");
      return await reply({
        title, clipped: String(body.lesson_text || "").length > lessonText.length,
        summary: String(output.summary).slice(0, 9000),
        key_points: Array.isArray(output.key_points) ? output.key_points.map(String).slice(0, 12) : [],
        likely_questions: Array.isArray(output.likely_questions) ? output.likely_questions.map(String).slice(0, 8) : []
      });
    }

    if (action === "learn_flashcards") {
      const lessonText = String(body.lesson_text || "").replace(/\0/g, "").trim().slice(0, 16000);
      if (lessonText.length < 80) throw new HttpError(400, "Open a lesson with enough content before creating flashcards.");
      const title = String(body.lesson_title || "PRIME Learn lesson").slice(0, 180);
      const prompt = "Create 8 high-quality active-recall flashcards from this PRIME Learn lesson. Use only the supplied lesson text. Each front must ask one clear question or name one concept; each back must give a concise but accurate answer. Avoid duplicate cards, vague prompts and unsupported facts. Preserve equations in LaTeX: $...$ inline and $$...$$ for standalone equations. Return JSON: {\"flashcards\":[{\"front\":\"\",\"back\":\"\"}]} .\n" +
        "LESSON: " + title + "\n<lesson>\n" + lessonText + "\n</lesson>";
      const output = await generateFastStudyJson(env, url, SYSTEM, lessonText, prompt);
      const flashcards = Array.isArray(output?.flashcards)
        ? output.flashcards.filter(card => card && String(card.front || "").trim() && String(card.back || "").trim())
          .map(card => ({ front: String(card.front).slice(0, 600), back: String(card.back).slice(0, 900) })).slice(0, 12)
        : [];
      if (flashcards.length < 4) throw new HttpError(502, "The assistant could not create enough reliable flashcards. Please try again.");
      return await reply({ title, clipped: String(body.lesson_text || "").length > lessonText.length, flashcards });
    }

    // Existing document study tools remain separate from PRIME Learn feature entitlements.
    if (action === "compare_documents") {
      const ids = Array.isArray(body.material_ids) ? [...new Set(body.material_ids.map(String))].slice(0,4) : [];
      if (ids.length < 2) throw new HttpError(400, "Select at least two course materials to compare.");
      const records = await Promise.all(ids.map(id => getTursoMaterial(env,id)));
      const materials = records;
      if (materials.some(m => !m)) throw new HttpError(404, "One or more selected materials could not be found.");
      const parts = [], textSections = [];
      let totalBytes = 0, hasPdf = false;
      for (const mat of materials) {
        const materialFile = await readMaterialBytes(mat,env);
        const bytes = materialFile.bytes; totalBytes += bytes.byteLength;
        const fileRef = String(mat.storage_key || "");
        if (!/\.(pdf|pptx|docx|txt)$/i.test(fileRef)) throw new HttpError(400, "Every selected file must be PDF, PowerPoint, Word or TXT.");
        if (bytes.byteLength > MAX_FILE_BYTES || totalBytes > 24*1024*1024) throw new HttpError(400,"The selected documents exceed the 24 MB comparison limit.");
        const ext=(fileRef.match(/\.([^.]+)$/)?.[1]||"").toLowerCase();
        const label = (mat.course ? mat.course+" — " : "")+(mat.title||"Untitled material")+(mat.topic?" ("+mat.topic+")":"");
        if (ext === "pdf") {
          if (bytes[0]!==0x25||bytes[1]!==0x50||bytes[2]!==0x44||bytes[3]!==0x46) throw new HttpError(400,label+" is not a valid PDF.");
          let binary=""; for(let offset=0;offset<bytes.length;offset+=0x8000) binary+=String.fromCharCode(...bytes.subarray(offset,Math.min(offset+0x8000,bytes.length)));
          parts.push({inlineData:{mimeType:"application/pdf",data:btoa(binary)}});
          textSections.push("DOCUMENT: "+label+"\n[Original PDF attached in this comparison.]");
          hasPdf=true;
        } else {
          let extracted = ext==="txt" ? new TextDecoder().decode(bytes).replace(/^\uFEFF/,"").trim() : await extractOfficeText(bytes);
          extracted=String(extracted||"").replace(/\r/g,"").replace(/[ \t]+/g," ").trim();
          if(extracted.replace(/\s+/g,"").length<80) throw new HttpError(400,"Could not extract enough readable text from "+label+".");
          textSections.push("DOCUMENT: "+label+"\n"+extracted.slice(0,18000));
        }
      }
      const materialText=textSections.join("\n\n--- NEXT DOCUMENT ---\n\n");
      const prompt="Compare the following "+materials.length+" university course documents. Use only their contents. Do not assume two documents refer to the same concept unless their definitions support that. Distinguish genuine contradictions from differences in scope, terminology, examples or level of detail. If a claim is unclear, say so. Return JSON: {\"overall_summary\":\"\",\"agreements\":[{\"topic\":\"\",\"details\":\"\",\"documents\":[\"\"]}],\"differences\":[{\"topic\":\"\",\"document_a\":\"\",\"document_b\":\"\",\"explanation\":\"\"}],\"unique_points\":[{\"document\":\"\",\"points\":[\"\"]}],\"possible_conflicts\":[{\"claim_a\":\"\",\"claim_b\":\"\",\"documents\":[\"\"],\"assessment\":\"\"}],\"revision_recommendations\":[\"\"]}. Keep every finding traceable to a document title.";
      let output;
      if(hasPdf) {
        const keys=await loadGeminiKeys(env,url);
        if(!keys.length) throw new HttpError(503,"PDF comparison needs an available document-capable AI key. Please try again later.");
        output=parseJson(await callGemini(env,url,keys,parts,SYSTEM,materialText+"\n\n"+prompt));
      } else {
        output=await generateStudyJson(env,url,[],SYSTEM,materialText,prompt);
      }
      if(!output?.overall_summary) throw new HttpError(502,"The AI could not produce a reliable comparison. Please try again.");
      return await reply({comparison:output,documents:materials.map(m=>({id:m.id,title:m.title,course:m.course,topic:m.topic})),clipped:textSections.some(x=>x.length>=18000)});
    }

    const materialId = String(body.material_id || "");
    if (!isId(materialId)) throw new HttpError(400, "Choose a material first.");

    // Premium study tools are on-demand and have no daily student cap.

    const mat = await getTursoMaterial(env,materialId);
    if (!mat) throw new HttpError(404, "Material not found.");
    const fileRef = String(mat.storage_key || "");
    const extension = (fileRef.match(/\.([^.]+)$/)?.[1] || "").toLowerCase();
    const materialFile = await readMaterialBytes(mat, env);
    const bytes = materialFile.bytes;
    if (bytes.byteLength > MAX_FILE_BYTES) throw new HttpError(400, "This file is too large for study tools (over 14 MB).");
    const mimeType = String(materialFile.contentType || "").toLowerCase();
    const pdfSignature = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
    const isPdf = extension === "pdf" || mimeType.includes("application/pdf") || pdfSignature;
    if (isPdf && !pdfSignature) throw new HttpError(400, "This file does not appear to be a valid PDF.");
    const isTxt = extension === "txt" || mimeType.startsWith("text/plain");
    const isPptx = extension === "pptx" || mimeType.includes("presentationml.presentation");
    const isDocx = extension === "docx" || mimeType.includes("wordprocessingml.document");
    if (!isPdf && !isTxt && !isPptx && !isDocx) {
      throw new HttpError(400, "Only PDF, PowerPoint (.pptx), Word (.docx) and TXT materials can be used here.");
    }
    let materialText = "";
    const parts = [];
    if (isTxt) { materialText = new TextDecoder().decode(bytes).replace(/^\\uFEFF/, "").trim().slice(0, MAX_CHARS); }
    else if (isPdf) {
      // Always send the original PDF to Gemini's document-capable endpoint.
      // This preserves scanned pages, selectable text, diagrams, tables and mixed PDFs
      // instead of silently summarising only the text layer.
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
      }
      parts.push({ inlineData: { mimeType: "application/pdf", data: btoa(binary) } });
      materialText = "";
    } else {
      materialText = (await extractOfficeText(bytes)).replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
      if (materialText.replace(/\s+/g, "").length < 200) {
        throw new HttpError(400, "No readable text found in this file. Scanned PDFs and image-only slides cannot be used.");
      }
      materialText = materialText.slice(0, MAX_CHARS);
    }

    const head = "Material: " + (mat.title || "Study material") +
      (mat.course ? " (" + mat.course + ")" : "") + (mat.topic ? " — " + mat.topic : "") + "\n\n";
    const tail = materialText ? "\n\n<material>\n" + materialText + "\n</material>" : "";
    let output;
    if (action === "summary") {
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Write a revision summary of the attached PDF/material. Use only the supplied material.\n" +
        "Return JSON in this shape: {\"summary\":\"3 to 5 short paragraphs in plain markdown\",\"key_points\":[\"8 to 12 short bullet points\"],\"likely_questions\":[\"5 to 8 questions a lecturer could ask in an exam\"]}" + tail);
      if (!output?.summary) throw new HttpError(502, "The assistant sent an unreadable answer. Please try again.");
      return await reply({
        title: mat.title || "Material",
        clipped: materialText.length >= MAX_CHARS,
        summary: String(output.summary),
        key_points: Array.isArray(output.key_points) ? output.key_points.map(String).slice(0, 15) : [],
        likely_questions: Array.isArray(output.likely_questions) ? output.likely_questions.map(String).slice(0, 10) : []
      });
    }

    if (action === "flashcards") {
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Create 8 to 12 high-quality active-recall flashcards using ONLY the supplied material. Each front must ask one precise question or name one concept; each back must give a concise, accurate answer. Avoid duplicates, vague prompts and unsupported facts. Keep each side short enough to review quickly. Return JSON: {\"flashcards\":[{\"front\":\"\",\"back\":\"\"}]}" + tail);
      const flashcards = Array.isArray(output?.flashcards)
        ? output.flashcards.filter((card) => card && String(card.front || "").trim() && String(card.back || "").trim())
          .map((card) => ({ front: String(card.front).slice(0, 600), back: String(card.back).slice(0, 900) })).slice(0, 12)
        : [];
      if (flashcards.length < 4) throw new HttpError(502, "The assistant could not create enough reliable flashcards. Please try again.");
      return await reply({ title: mat.title || "Material", clipped: materialText.length >= MAX_CHARS, flashcards });
    }

    if (action === "quiz") {
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Create 10 challenging but fair multiple-choice revision questions using ONLY the supplied material. Each question must have exactly four distinct options and one unambiguous correct answer. Vary the correct answer position. Include a concise explanation grounded in the material. Return JSON: {\"questions\":[{\"question\":\"\",\"options\":[\"\",\"\",\"\",\"\"],\"answer_index\":0,\"explanation\":\"\"}]}" + tail);
      const questions = Array.isArray(output?.questions)
        ? output.questions.filter((q) => q && q.question && Array.isArray(q.options) && q.options.length === 4 &&
            typeof q.answer_index === "number" && Number.isInteger(q.answer_index) && q.answer_index >= 0 && q.answer_index <= 3)
          .map((q) => ({
            question: String(q.question).slice(0, 1000),
            options: q.options.map((v) => String(v).slice(0, 500)),
            answer_index: Number(q.answer_index),
            explanation: String(q.explanation || "").slice(0, 1500)
          })).slice(0, 12)
        : [];
      if (questions.length < 5) throw new HttpError(502, "The assistant could not create a reliable quiz from this material. Please try another material.");
      return await reply({ title: mat.title || "Material", clipped: materialText.length >= MAX_CHARS, questions });
    }

    if (action === "mind_map") {
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Build a clear hierarchical study mind map using ONLY the supplied material. Give one central topic and 4 to 7 main branches. Each branch must contain 2 to 5 short child concepts. Keep labels concise and preserve important relationships. Return JSON: {\"central_topic\":\"\",\"branches\":[{\"title\":\"\",\"children\":[\"\"]}]}" + tail);
      const branches = Array.isArray(output?.branches)
        ? output.branches.filter((b) => b && b.title && Array.isArray(b.children) && b.children.length)
          .map((b) => ({ title: String(b.title).slice(0, 160), children: b.children.map((v) => String(v).slice(0, 220)).slice(0, 6) }))
          .slice(0, 8)
        : [];
      if (!output?.central_topic || branches.length < 3) throw new HttpError(502, "The assistant could not create a clear mind map from this material. Please try again.");
      return await reply({ title: mat.title || "Material", clipped: materialText.length >= MAX_CHARS, central_topic: String(output.central_topic).slice(0, 180), branches });
    }

    if (action === "mastery_test") {
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Create a 10-question university-level mastery assessment based strictly on the supplied material. Mix recall, understanding, application and analysis. Four distinct options per question, exactly one correct answer, vary answer positions, and provide a useful explanation. Return JSON: {\"questions\":[{\"question\":\"\",\"options\":[\"\",\"\",\"\",\"\"],\"answer_index\":0,\"explanation\":\"\",\"difficulty\":\"understanding\"}]}" + tail);
      const questions = Array.isArray(output?.questions) ? output.questions.filter((q) => q && q.question && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(q.answer_index) && q.answer_index >= 0 && q.answer_index <= 3).map((q) => ({ question:String(q.question).slice(0,1000), options:q.options.map((v)=>String(v).slice(0,500)), answer_index:q.answer_index, explanation:String(q.explanation||"").slice(0,1500), difficulty:String(q.difficulty||"application").slice(0,40) })).slice(0,10) : [];
      if (questions.length < 8) throw new HttpError(502, "A complete mastery test could not be created from this material. Please try again.");
      return await reply({ title:mat.title||"Mastery test", questions });
    }

    if (action === "exam_insights") {
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Analyse the supplied study material to create responsible exam-preparation insights. Do not claim to predict an actual paper or know a lecturer's questions. Identify core themes, concepts that depend on each other, commonly confused ideas, and a practical revision order. Give 5 to 8 topic areas with evidence-based reasons and confidence labels. Return JSON: {\"overview\":\"\",\"priority_topics\":[{\"topic\":\"\",\"reason\":\"\",\"priority\":\"high\"}],\"key_connections\":[\"\",\"\"],\"common_confusions\":[\"\",\"\"],\"revision_steps\":[\"\"]}" + tail);
      const topics = Array.isArray(output?.priority_topics) ? output.priority_topics.filter(x=>x&&x.topic&&x.reason).map(x=>({topic:String(x.topic).slice(0,160),reason:String(x.reason).slice(0,500),priority:["high","medium","low"].includes(String(x.priority).toLowerCase())?String(x.priority).toLowerCase():"medium"})).slice(0,8) : [];
      if (!output?.overview || topics.length < 3) throw new HttpError(502, "Exam insights could not be prepared from this material.");
      return await reply({title:mat.title||"Exam insights",overview:String(output.overview).slice(0,1200),priority_topics:topics,key_connections:Array.isArray(output.key_connections)?output.key_connections.map(String).slice(0,8):[],common_confusions:Array.isArray(output.common_confusions)?output.common_confusions.map(String).slice(0,8):[],revision_steps:Array.isArray(output.revision_steps)?output.revision_steps.map(String).slice(0,8):[]});
    }

    if (action === "audio_explainer") {
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Write a clear spoken teaching script of about 3 to 5 minutes that explains the material naturally to a university student. Start with a brief orientation, explain the main ideas in a logical sequence, use simple analogies only when supported, and finish with a short recap. Avoid markdown tables, citations not present in the material, stage directions and claims beyond the source. Return JSON: {\"title\":\"\",\"script\":\"\",\"key_takeaways\":[\"\"]}" + tail);
      if (!output?.script || String(output.script).length < 250) throw new HttpError(502, "The audio explanation could not be prepared. Please try again.");
      return await reply({title:String(output.title||mat.title||"Audio explainer").slice(0,180),script:String(output.script).slice(0,14000),key_takeaways:Array.isArray(output.key_takeaways)?output.key_takeaways.map(String).slice(0,8):[]});
    }

    if (action === "video_recommendations") {
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Suggest 4 to 6 precise educational video search topics that would help a student understand this material. Do not invent video titles, channels, creators, URLs or claim that a particular video exists. Provide search phrases only, plus what each search should teach. Return JSON: {\"recommendations\":[{\"search_query\":\"\",\"learning_goal\":\"\"}]}" + tail);
      const recommendations = Array.isArray(output?.recommendations) ? output.recommendations.filter(x=>x&&x.search_query&&x.learning_goal).map(x=>({search_query:String(x.search_query).slice(0,180),learning_goal:String(x.learning_goal).slice(0,350)})).slice(0,6) : [];
      if (recommendations.length < 3) throw new HttpError(502, "Video search suggestions could not be prepared.");
      return await reply({title:mat.title||"Video recommendations",recommendations});
    }

    if (action === "personalised_plan") {
      const [lessonProgress,materialProgress]=await Promise.all([
        env.DB.prepare("SELECT lesson_id,last_position,completed,updated_at FROM lesson_reading_progress WHERE user_id=? ORDER BY updated_at DESC LIMIT 40").bind(auth.data.id).all(),
        env.DB.prepare("SELECT material_id,material_title,course,progress_percent,total_pages,completed_at,updated_at FROM material_reading_progress WHERE user_id=? ORDER BY updated_at DESC LIMIT 40").bind(auth.data.id).all()
      ]);
      const progressContext=JSON.stringify({
        lesson_progress:Array.isArray(lessonProgress?.results)?lessonProgress.results:[],
        material_reading_progress:Array.isArray(materialProgress?.results)?materialProgress.results:[]
      }).slice(0,12000);
      output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
        head + "Create a practical personalised 7-day study plan for this course material, using the student's saved learning progress below. If progress is missing, explicitly describe this as a starter plan rather than pretending to know their weaknesses. Balance reading, active recall, practice, spaced revision and rest. Keep daily tasks realistic. Return JSON: {\"student_context\":\"\",\"days\":[{\"day\":1,\"focus\":\"\",\"tasks\":[\"\",\"\"],\"time_minutes\":45}],\"study_advice\":[\"\"]}\nSTUDENT SAVED PROGRESS: "+progressContext+tail);
      const days = Array.isArray(output?.days) ? output.days.filter(x=>x&&x.focus&&Array.isArray(x.tasks)).map(x=>({day:Math.max(1,Math.min(7,Number(x.day)||1)),focus:String(x.focus).slice(0,180),tasks:x.tasks.map(String).slice(0,5),time_minutes:Math.max(10,Math.min(180,Number(x.time_minutes)||45))})).slice(0,7) : [];
      if (days.length < 5) throw new HttpError(502, "A complete study plan could not be created. Please try again.");
      return await reply({title:mat.title||"Your personalised study plan",student_context:String(output.student_context||"Starter plan based on the selected material.").slice(0,500),days,study_advice:Array.isArray(output.study_advice)?output.study_advice.map(String).slice(0,8):[]});
    }

    output = await generateStudyJson(env, url, parts, SYSTEM, materialText,
      head + "Make 15 flashcards from the attached PDF/material. Cover different facts. Keep front to a short question or term and back to a short, clear answer (1 to 3 sentences).\n" +
      "Return JSON in this shape: {\"cards\":[{\"front\":\"\",\"back\":\"\"}]}" + tail);
    const cards = Array.isArray(output?.cards)
      ? output.cards.filter((card) => card && card.front && card.back)
        .map((card) => ({ front: String(card.front), back: String(card.back) })).slice(0, 30)
      : [];
    if (!cards.length) throw new HttpError(502, "The assistant sent an unreadable answer. Please try again.");
    return await reply({ title: mat.title || "Material", clipped: materialText.length >= MAX_CHARS, cards });
  } catch (error) {
    if (error instanceof HttpError) return await reply({ error: error.message }, error.status);
    console.error("study-tools handler failed:", error?.message || String(error));
    return await reply({ error: "Something went wrong on the server." }, 500);
  }
}
