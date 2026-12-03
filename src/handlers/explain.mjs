import { hasPrimeProAccess } from "../lib/pro-access.mjs";
// Cloudflare Worker handler for /api/explain.
// Uses the Fetch API and Worker bindings; no Vercel req/res or process.env.
const MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest"];
const MAX_ATTEMPTS = 2;
let cachedKeys = null;
let cachedKeysUntil = 0;
let loadingKeys = null;
const SYSTEM = `You are a friendly tutor helping university students understand study material.
Explain ONLY what is on the given page. Do not invent content that is not there.
Be clear and practical: start with the main idea in 1-2 sentences, then break down the key points, define technical terms simply, and end with one short "Remember this" line.
Format: short paragraphs, "- " bullets where useful, **bold** for key terms. No headings. Keep it under 300 words.
If the page is mostly a diagram, table or image, describe what it shows and explain it.`;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

function settings(env) {
  return {
    url: (env.SUPABASE_URL || "https://xuofkjjhupgmrphzgyun.supabase.co").replace(/\/$/, ""),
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
  const path = "api_keys?select=id,label,key,provider,uses,exhausted_until,last_error&enabled=eq.true&order=last_used.asc.nullsfirst";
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
  const daily = /per[_ ]?day|daily|free_tier_requests|quota exceeded/i.test(String(detail || ""));
  const retry = String(detail || "").match(/retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  const seconds = retry ? (+retry[1] || 0) * 3600 + (+retry[2] || 0) * 60 + (+retry[3] || 0) : 60;
  const until = daily ? Date.now() + 12 * 60 * 60 * 1000 : Date.now() + Math.max(30, seconds) * 1000;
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

export async function handleExplain(request, env) {
  const cfg = settings(env);
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!cfg.serviceKey || !cfg.publicKey) {
    return json({ error: "AI is not configured yet." }, 500);
  }

  let reserved = false;
  let quotaKey = "";
  let token = "";
  try {
    token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Please log in to use AI explanations." }, 401);

    const authResponse = await fetch(cfg.url + "/auth/v1/user", {
      headers: { apikey: cfg.publicKey, Authorization: "Bearer " + token }
    });
    if (!authResponse.ok) return json({ error: "Please log in to use AI explanations." }, 401);
    const user = await authResponse.json();
    if (!user || !user.id) return json({ error: "Please log in to use AI explanations." }, 401);
    let proAccess = false;
    try {
      proAccess = await hasPrimeProAccess({ url: cfg.url, publicKey: cfg.publicKey, token, user, feature: 'detailed_answer_explanations' });
    } catch (error) {
      console.error("PRIME-CBT Pro access check failed:", error?.message || String(error));
      return json({ error: "We couldn't verify your PRIME-CBT Pro access. Please try again." }, 503);
    }
    if (!proAccess) return json({
      code: "PRO_REQUIRED",
      error: "AI PDF explanations are a PRIME-CBT Pro feature. Upgrade to Pro to unlock them."
    }, 403);

    let body;
    try { body = await request.json(); } catch { body = {}; }
    const page = parseInt(body.page, 10);
    const mode = ["explain", "simpler", "example"].includes(body.mode) ? body.mode : "explain";
    const pageText = String(body.text ?? "").slice(0, 12000);
    const image = String(body.image ?? "");
    const materialKey = String(body.material_key ?? "").slice(0, 500);
    if (!page || !materialKey || (!pageText && !image)) {
      return json({ error: "Nothing to explain on this page." }, 400);
    }
    if (image.length > 2500000) return json({ error: "This page is too large to read." }, 400);

    // Reuse shared page explanations where possible. Premium explanations are on-demand
    // and are not blocked or charged by the legacy daily allowance.
    if (mode === "explain") {
      const cacheResponse = await serviceRest(cfg,
        "page_explanations?select=explanation,file_url&material_key=eq." +
        encodeURIComponent(materialKey) + "&page=eq." + page + "&limit=1"
      );
      if (cacheResponse.ok) {
        const rows = await cacheResponse.json();
        const hit = rows && rows[0];
        if (hit && (hit.file_url ?? null) === (body.file_url ?? null)) {
          return json({ explanation: hit.explanation, cached: true, quota: null });
        }
      }
    }

    const keys = await loadKeys(cfg);
    if (!keys.length) {
      console.error("No Gemini keys available");
      return json({ error: "AI is not configured yet." }, 500);
    }

    const extra = mode === "simpler"
      ? "Explain it again in much simpler words, as if to a student who struggled to understand the first time."
      : mode === "example"
      ? "Give 1-2 concrete, relatable worked examples that make this page's content easy to understand."
      : "Explain this page in detail.";
    const prompt = "Course/material: " + (body.title ?? "Unknown") +
      (body.category ? " (" + body.category + ")" : "") +
      "\nPage " + page + "\n\n" + extra +
      (pageText ? "\n\nPage text:\n\"\"\"\n" + pageText + "\n\"\"\"" :
        "\n\nThe page is attached as an image.");
    const parts = [];
    if (image) parts.push({ inlineData: { mimeType: "image/jpeg", data: image } });
    parts.push({ text: prompt });
    const geminiBody = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts }],
      generationConfig: { maxOutputTokens: 3000, temperature: 0.5 }
    });

    let explanation = "";
    let usedKey = null;
    let tries = 0;
    outer: for (const model of MODELS) {
      for (const key of keys) {
        if (tries++ >= MAX_ATTEMPTS) break outer;
        try {
          const response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
            {
              method: "POST",
              headers: { "x-goog-api-key": key.key, "content-type": "application/json" },
              body: geminiBody,
              signal: AbortSignal.timeout(15000)
            }
          );
          if (!response.ok) {
            const detail = (await response.text()).slice(0, 300);
            console.error("Gemini error", key.label, model, response.status, detail);
            if (response.status === 429) {
              await markExplainKeyLimited(cfg, key, model, detail);
              break outer;
            }
            if (response.status === 503) break outer;
            if (response.status === 404) break;
            continue;
          }
          const data = await response.json();
          const answer = ((data.candidates?.[0]?.content?.parts) || [])
            .map((part) => part.text || "").join("").trim();
          if (answer) {
            explanation = answer;
            usedKey = key;
            break outer;
          }
          console.error("Gemini empty answer", key.label, model,
            data.promptFeedback || data.candidates?.[0]?.finishReason || "");
        } catch (error) {
          console.error("Gemini request failed", key.label, model, String(error?.name || error));
        }
      }
    }

    if (!explanation) {
      if (reserved) {
        await studentRpc(cfg, "finish_ai_explanation", { p_key: quotaKey, p_success: false }, token);
        reserved = false;
      }
      return json({ error: "The AI is busy right now. You were not charged. Try again shortly." }, 502);
    }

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

    if (reserved) {
      await studentRpc(cfg, "finish_ai_explanation", { p_key: quotaKey, p_success: true }, token);
      reserved = false;
    }
    if (mode === "explain") {
      await serviceRest(cfg, "page_explanations?on_conflict=material_key,page", {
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
        })
      });
    }
    return json({ explanation, cached: false, quota: null });
  } catch (error) {
    console.error("explain handler failed:", error?.message || String(error));
    if (reserved && quotaKey && token) {
      await studentRpc(cfg, "finish_ai_explanation", { p_key: quotaKey, p_success: false }, token);
    }
    return json({ error: "Something went wrong. You were not charged. Try again." }, 500);
  }
}
