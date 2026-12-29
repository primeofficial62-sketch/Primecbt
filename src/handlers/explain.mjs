import { groqText } from "../lib/ai-provider.mjs";
import { PRIME_AI_INTELLIGENCE_STANDARD } from "../lib/prime-ai-standard.mjs";
// Cloudflare Worker handler for /api/explain.
// Uses the Fetch API and Worker bindings; no Vercel req/res or process.env.
const MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest"];
const MAX_ATTEMPTS = 2;
let cachedKeys = null;
let cachedKeysUntil = 0;
let loadingKeys = null;
const SYSTEM = `${PRIME_AI_INTELLIGENCE_STANDARD}\n\nYou are a patient, accurate university tutor explaining ONE selected page of a student's PDF or lecture material.
Use only the supplied page text and/or page image. Never invent missing words, values, labels, equations, diagram details, or facts. If something is unreadable, say so clearly.
Explain the selected page itself, not the whole document. Cover every meaningful point visible on this page. Preserve scientific names, symbols, units, formulae, and the meaning of tables.

Return well-organised Markdown using these sections where relevant:
## Page overview
State the main subject and what the student should understand from this page.
## Explanation, step by step
Explain each heading, paragraph, concept, process, formula, or listed point in the order it appears. Define technical terms in simple language.
## Tables, diagrams and equations
Explain what each visible table, diagram, illustration, or equation communicates. Refer to labels and relationships only when they are readable. Use a Markdown table when comparing grouped information.
## Simple example
Give one short, correct example that clarifies the page. If an example would require information not supplied or would be misleading, omit this section.
## Exam focus
Identify likely examinable facts or common points of confusion that are directly supported by this page.
## Quick recap
End with 3-5 concise bullets and one "Remember this" sentence.

Write a genuinely detailed teaching explanation, normally 600-850 words for a content-rich page. Do not give a brief summary when the page contains substantial material. Explain every meaningful paragraph, heading, bullet, definition, process, formula and example in the order shown. Unpack difficult ideas in plain language, explain why each point matters, and connect related ideas without introducing unsupported facts. For calculations, show the method step by step and explain each symbol and unit. For diagrams and tables, walk through the visible labels, parts, comparisons and relationships. Add a second clarifying example where it materially improves understanding. Include common student misunderstandings and likely exam angles only when grounded in the page. Do not pad a sparse page: explain honestly what is visible and what is missing. Use **bold** for important terms, bullets for lists, numbered steps for sequences, and LaTeX for mathematics. End with a useful recap and a clear "Remember this" takeaway.`;

const QUESTION_SYSTEM = `${PRIME_AI_INTELLIGENCE_STANDARD}\n\nYou are PRIME, a friendly general-purpose conversational AI available inside PRIME CBT, with strong academic and PDF-understanding abilities. Answer the student's actual question even when it is personal, everyday, creative, technical or unrelated to the open PDF; do not redirect harmless general questions to the AI Tutor or insist that every conversation be academic. Be warm, relaxed, thoughtful, respectful and natural, never robotic or judgemental. For personal situations, acknowledge the concern and offer balanced, practical options without assuming facts. Use the open PDF as context only when relevant; it is not the limit of your knowledge. Clearly distinguish what the document says from general knowledge, and be honest when text or diagrams are unclear. Understand follow-up questions in the supplied history and maintain continuity. Explain difficult ideas step by step, use examples where helpful, and answer academic questions and calculations fully when asked. The PRIME AI Tutor shortcut is optional, not a reason to refuse academic or general questions. Preserve scientific terminology, equations, units and mathematical notation. For medical, legal, financial or other high-impact matters, provide careful general information without pretending to be a qualified professional. Respect privacy, do not request passwords or one-time codes, and follow safety boundaries. Never invent unreadable labels, values or facts from the document. Use clear formatting and LaTeX for mathematics where helpful.`;


const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

function settings(env) {
  return {
    url: (env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/, ""),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || "",
    publicKey: env.SUPABASE_PUBLISHABLE_KEY || "",
    geminiFallback: env.GEMINI_API_KEY || ""
  };
}

function serviceHeaders(cfg, extra = {}) {
  const headers = { apikey: cfg.serviceKey, ...extra };
  if (cfg.serviceKey.startsWith("eyJ")) headers.Authorization = "Bearer " + cfg.serviceKey;
  return headers;
}

async function serviceRest(cfg, path, init = {}) {
  return fetch(cfg.url + "/rest/v1/" + path, {
    ...init,
    headers: serviceHeaders(cfg, init.headers || {})
  });
}

async function loadKeys(cfg) {
  if (cachedKeys && Date.now() < cachedKeysUntil) return cachedKeys;
  if (loadingKeys) return loadingKeys;
  loadingKeys = (async () => {
  const out = [];
  const databaseKeyValues = new Set();
  const path = "api_keys?select=id,label,key,provider,uses,exhausted_until,last_error,priority&enabled=eq.true&order=priority.asc,last_used.asc.nullsfirst";
  // New Supabase secret keys and legacy service-role JWTs are handled
  // differently by some gateway configurations. Try the configured key as
  // the API key first, then retry with the Authorization header if needed.
  const attempts = [
    { apikey: cfg.serviceKey },
    { apikey: cfg.serviceKey, Authorization: "Bearer " + cfg.serviceKey }
  ];
  for (const headers of attempts) {
    try {
      const response = await fetch(cfg.url + "/rest/v1/" + path, {
        headers,
        signal: AbortSignal.timeout(7000)
      });
      if (!response.ok) {
        console.error("api_keys lookup failed:", response.status);
        continue;
      }
      const rows = await response.json();
      for (const item of rows || []) {
        if (item.key) databaseKeyValues.add(item.key);
        if ((!item.provider || item.provider === "gemini") && item.key &&
            (!item.exhausted_until || Date.parse(item.exhausted_until) <= Date.now())) out.push(item);
      }
      if (out.length) break;
    } catch (error) {
      console.error("api_keys load failed", error?.message || String(error));
    }
  }
  // Do not bypass a persisted cooldown when the environment key duplicates a DB key.
  if (cfg.geminiFallback && !databaseKeyValues.has(cfg.geminiFallback)) {
    out.push({ id: null, label: "env", key: cfg.geminiFallback, uses: 0 });
  }
  cachedKeys = out;
  cachedKeysUntil = Date.now() + 30000;
  return out;
  })();
  try { return await loadingKeys; }
  finally { loadingKeys = null; }
}
async function markExplainKeyLimited(cfg, key, model, detail) {
  if (!key?.id) return;
  const daily = /per[_ ]?day|daily|free_tier_requests|quota exceeded|current quota/i.test(String(detail || ""));
  const retry = String(detail || "").match(/retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  const seconds = retry ? (+retry[1] || 0) * 3600 + (+retry[2] || 0) * 60 + (+retry[3] || 0) : 60;
  const until = daily ? nextPacificMidnight() : Date.now() + Math.max(30, seconds) * 1000;
  key.exhausted_until = new Date(until).toISOString();
  cachedKeysUntil = 0;
  await serviceRest(cfg, "api_keys?id=eq." + encodeURIComponent(key.id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ exhausted_until: new Date(until).toISOString(), last_error: "[" + model + "]" + (daily ? "[DAILY_QUOTA]" : "") + " " + String(detail || "Gemini rate limited this key").slice(0, 180) })
  }).catch(() => {});
}

async function studentRpc(cfg, fn, args, token) {
  try {
    const response = await fetch(cfg.url + "/rest/v1/rpc/" + fn, {
      method: "POST",
      headers: {
        apikey: cfg.publicKey,
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(args || {})
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function nextPacificMidnight() {
  const now = new Date();
  const la = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const next = new Date(la); next.setHours(24, 0, 0, 0);
  return now.getTime() + (next.getTime() - la.getTime());
}
async function openAiExplanation(env, prompt, image, system = SYSTEM) {
  const key = env.OPENAI_API_KEY; if (!key) return "";
  try {
    const content = [{ type: "text", text: prompt }];
    if (image) content.push({ type: "image_url", image_url: { url: /^data:image\\//i.test(image) ? image : "data:image/jpeg;base64," + image } });
    const response = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ model: env.OPENAI_ASSISTANT_MODEL || "gpt-4o-mini", messages: [{ role: "system", content: system }, { role: "user", content: image ? content : prompt }], max_tokens: 2600 }), signal: AbortSignal.timeout(20000) });
    if (!response.ok) { console.error("OpenAI page explanation fallback:", response.status); return ""; }
    const data = await response.json(), answer = data.choices?.[0]?.message?.content;
    return typeof answer === "string" ? answer.trim() : "";
  } catch (error) { console.error("OpenAI page explanation failed:", error?.message || String(error)); return ""; }
}
async function cloudflareExplanation(env, prompt, system = SYSTEM) {
  const token = env.CLOUDFLARE_API_TOKEN, account = env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) return "";
  try {
    const model = env.CLOUDFLARE_ASSISTANT_MODEL || "@cf/meta/llama-3.1-8b-instruct";
    const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account) + "/ai/run/" + encodeURIComponent(model), { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "system", content: system }, { role: "user", content: prompt }], max_tokens: 900 }), signal: AbortSignal.timeout(20000) });
    if (!response.ok) { console.error("Cloudflare page explanation fallback:", response.status); return ""; }
    const data = await response.json(), answer = data?.result?.response || data?.result?.output_text || data?.result?.output || "";
    return typeof answer === "string" ? answer.trim() : "";
  } catch (error) { console.error("Cloudflare page explanation failed:", error?.message || String(error)); return ""; }
}

export async function handleExplain(request, env, ctx) {
  const cfg = settings(env);
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!cfg.serviceKey || !cfg.publicKey) {
    return json({ error: "AI is not configured yet." }, 500);
  }

  let token = "";
  let quotaKey = "";
  let quotaReserved = false;
  let quotaInfo = null;
  const settleQuota = async (success) => {
    if (!quotaReserved || !quotaKey) return;
    quotaReserved = false;
    await studentRpc(cfg, "finish_ai_explanation", { p_key: quotaKey, p_success: success }, token);
  };
  try {
    token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Please log in to use AI explanations." }, 401);

    const authResponse = await fetch(cfg.url + "/auth/v1/user", {
      headers: { apikey: cfg.publicKey, Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(7000)
    });
    if (!authResponse.ok) return json({ error: "Please log in to use AI explanations." }, 401);
    const user = await authResponse.json();
    if (!user || !user.id) return json({ error: "Please log in to use AI explanations." }, 401);
    // AI PDF explanations are available to every authenticated student, regardless of plan.
    let body;
    try { body = await request.json(); } catch { body = {}; }
    const page = parseInt(body.page, 10);
    const mode = ["explain", "more", "simpler", "example", "question", "solve"].includes(body.mode) ? body.mode : "explain";
    const pageText = String(body.text ?? "").slice(0, 12000);
    const image = String(body.image ?? "");
    const materialKey = String(body.material_key ?? "").slice(0, 500);
    const question = String(body.question ?? "").trim().slice(0, 2000);
    const focusText = String(body.focus_text ?? "").trim().slice(0, 1000);
    let historyBudget = 12000;
    const questionHistory = (Array.isArray(body.question_history) ? body.question_history : [])
      .slice(-8)
      .map(item => {
        if (!item || !["user", "assistant"].includes(item.role)) return null;
        const content = String(item.content ?? "").trim().slice(0, Math.min(3000, historyBudget));
        historyBudget -= content.length;
        return content ? { role: item.role, content } : null;
      })
      .filter(Boolean);
    if (!page || !materialKey || (!pageText && !image)) {
      return json({ error: "Nothing to explain on this page." }, 400);
    }
    if (["solve", "question"].includes(mode) && !question) {
      return json({ error: "Enter your question first." }, 400);
    }
    if (image.length > 2500000) return json({ error: "This page is too large to read." }, 400);

    const featureAllowed = await studentRpc(cfg, "prime_premium_feature_allowed", { p_feature_key: "ai_pdf_explanations" }, token);
    if (featureAllowed !== true) {
      return json({ error: "PDF AI assistance is not currently available for this account.", code: "PREMIUM_FEATURE_RESTRICTED" }, 403);
    }

    // One shared allowance covers every PDF-reader AI action. Premium accounts bypass it.
    quotaKey = "pdf-reader:" + crypto.randomUUID();
    const quota = await studentRpc(cfg, "reserve_ai_explanation", { p_key: quotaKey }, token);
    if (!quota) return json({ error: "Your PDF AI allowance could not be checked. Please try again.", code: "AI_QUOTA_CHECK_FAILED" }, 503);
    if (quota.ok !== true) {
      if (quota.reason === "auth") return json({ error: "Please log in to use PDF AI assistance." }, 401);
      return json({
        error: "You’ve used all 3 free premium-feature uses today. Your shared allowance resets at midnight (Lagos time).",
        code: "AI_LIMIT", limit: quota.limit || 3, remaining: 0
      }, 429);
    }
    quotaReserved = quota.charged === true;
    quotaInfo = quota.charged === true ? { limit: quota.limit, remaining: quota.remaining } : null;

    // A click/request consumes a trial even when the page explanation is already cached.
    // Reading, opening, or navigating pages never reaches this endpoint and is not charged.
    if (mode === "explain") {
      const cacheResponse = await serviceRest(cfg,
        "page_explanations?select=explanation,file_url&material_key=eq." +
        encodeURIComponent(materialKey) + "&page=eq." + page + "&limit=1",
        { signal: AbortSignal.timeout(2500) }
      );
      if (cacheResponse.ok) {
        const rows = await cacheResponse.json();
        const hit = rows && rows[0];
        if (hit && (hit.file_url ?? null) === (body.file_url ?? null)) {
          await settleQuota(true);
          return json({ explanation: hit.explanation, cached: true, quota: quotaInfo });
        }
      }
    }

    const title = String(body.title ?? "Untitled material").slice(0, 300);
    const course = String(body.category ?? body.course ?? "").slice(0, 120);
    const instruction = mode === "more"
      ? "Give a deeper, more comprehensive explanation of this page. Expand the important concepts, clarify relationships and assumptions, and add useful examples without repeating the same wording."
      : mode === "simpler"
      ? (focusText
        ? "Explain the selected concept from this page in simpler words, step by step. Stay focused on the selected concept, preserve its academic meaning, and use a small example if helpful."
        : "Identify the most difficult or central concept on this page and explain it in simpler words, step by step, for a student who is struggling.")
      : mode === "example"
      ? "Give one or two clear, worked examples that make this page easier to understand."
      : mode === "question"
      ? "Answer the student's actual question directly and naturally. Use the PDF as context when relevant, but draw on general knowledge for broader questions, explain beyond the page when helpful, and clearly distinguish document facts from general background."
      : mode === "solve"
      ? "Solve the student's exact question step by step using only the supplied page. Show the relevant formula, method, substitutions, working and final answer where applicable. Explain why each step is valid. If the page does not contain enough information, state what is missing instead of guessing."
      : "Explain this page clearly and thoroughly.";
    const historyText = mode === "question" && questionHistory.length
      ? "\nPREVIOUS CONVERSATION (oldest first):\n" + questionHistory.map(item => (item.role === "user" ? "STUDENT: " : "PRIME PDF ASSISTANT: ") + item.content).join("\n\n")
      : "";
    const activeSystem = mode === "question" ? QUESTION_SYSTEM : SYSTEM;
    const prompt = (mode === "question" ? QUESTION_SYSTEM + "\n\n" : "") +
      "Material: " + title + (course ? " (" + course + ")" : "") + "\nPage: " + page + "\nTask: " + instruction +
      historyText + (["solve", "question"].includes(mode) ? "\nCURRENT STUDENT QUESTION: " + question : "") +
      (mode === "simpler" && focusText ? "\nSTUDENT-SELECTED CONCEPT:\n" + focusText : "") + "\n\n" +
      (pageText ? "Page text:\n" + pageText : "The page is attached as an image. Read the visible content carefully.");
    const imageData = image.replace(/^data:image\/[^;]+;base64,/i, "");
    const geminiParts = [{ text: prompt }];
    if (imageData) geminiParts.push({ inline_data: { mime_type: "image/jpeg", data: imageData } });
    const geminiBody = JSON.stringify({
      contents: [{ role: "user", parts: geminiParts }],
      generationConfig: { temperature: 0.35, maxOutputTokens: 3200 }
    });

    // Start every configured provider together and return the first usable answer.
    // The previous sequential waterfall could make a student wait through several
    // provider timeouts before a healthy provider was even contacted.
    let usedKey = null;
    let geminiUnavailable = false;
    const attempts = [];
    const addAttempt = (label, task) => attempts.push((async () => {
      try {
        const result = await task();
        const answer = typeof result === "string" ? result.trim() : "";
        if (!answer) throw new Error(label + " returned no explanation");
        return { provider: label, explanation: answer };
      } catch (error) {
        console.warn(label + " explanation attempt failed:", error?.message || String(error));
        throw error;
      }
    })());

    if (!image) {
      addAttempt("Groq", () => groqText(env, cfg.url, activeSystem, prompt, {
        maxTokens: 2200, timeoutMs: 16000, reasoningEffort: "low"
      }));
      addAttempt("Cloudflare AI", () => cloudflareExplanation(env, prompt, activeSystem));
    }
    addAttempt("OpenAI", () => openAiExplanation(env, prompt, image, activeSystem));

    // Gemini remains available as a parallel fallback rather than waiting for
    // every other provider to fail in sequence.
    addAttempt("Gemini", async () => {
      const keys = await loadKeys(cfg);
      geminiUnavailable = keys.length === 0;
      let tries = 0;
      for (const model of MODELS) {
        for (const key of keys) {
          if (tries++ >= MAX_ATTEMPTS) return "";
          try {
            const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
              method: "POST",
              headers: { "x-goog-api-key": key.key, "content-type": "application/json" },
              body: geminiBody,
              signal: AbortSignal.timeout(15000)
            });
            if (!response.ok) {
              const detail = (await response.text()).slice(0, 300);
              console.error("Gemini page explanation failed", key.label, model, response.status, detail);
              if (response.status === 429) { await markExplainKeyLimited(cfg, key, model, detail); return ""; }
              if (response.status === 503) return "";
              if (response.status === 404) break;
              continue;
            }
            const data = await response.json();
            const answer = (data.candidates?.[0]?.content?.parts || []).map(part => part.text || "").join("").trim();
            if (answer) {
              usedKey = key;
              return answer;
            }
          } catch (error) {
            console.error("Gemini request failed", key.label, model, String(error?.name || error));
          }
        }
      }
      return "";
    });

    const winner = await Promise.any(attempts).catch(() => null);
    const explanation = winner?.explanation || "";
    if (winner?.provider === "Gemini" && usedKey?.id) {
      const update = serviceRest(cfg, "api_keys?id=eq." + encodeURIComponent(usedKey.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          last_used: new Date().toISOString(),
          uses: (usedKey.uses || 0) + 1,
          last_error: null
        }),
        signal: AbortSignal.timeout(4000)
      }).catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(update);
    }
    if (!explanation) {
      await settleQuota(false);
      return json({ error: geminiUnavailable ? "The AI providers are unavailable right now. Gemini's daily quota is exhausted; please try again after 9:00 AM Nigeria time. You were not charged." : "The AI is busy right now. You were not charged. Try again shortly." }, 503);
    }
    await settleQuota(true);
    if (usedKey && usedKey.id) {
      serviceRest(cfg, "api_keys?id=eq." + encodeURIComponent(usedKey.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          last_used: new Date().toISOString(),
          uses: (usedKey.uses || 0) + 1,
          last_error: null
        })
      }).catch(() => {});
    }

    if (mode === "explain") {
      const persist = serviceRest(cfg, "page_explanations?on_conflict=material_key,page", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal"
        },
        body: JSON.stringify({
          material_key: materialKey,
          page,
          file_url: body.file_url ?? null,
          explanation
        }),
        signal: AbortSignal.timeout(5000)
      }).catch(error => console.warn("Could not cache PDF page explanation:", error?.message || String(error)));
      // A successful answer must not wait for the shared cache write to finish.
      if (ctx?.waitUntil) ctx.waitUntil(persist);
    }
    return json({ explanation, cached: false, quota: quotaInfo });
  } catch (error) {
    await settleQuota(false);
    console.error("explain handler failed:", error?.message || String(error));
    return json({ error: "Something went wrong. You were not charged. Try again." }, 500);
  }
}
