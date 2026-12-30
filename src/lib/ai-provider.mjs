const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const cache = new Map();
const fallbackKeyCache = new Map();
let groqRateLimitCooldownUntil = 0;

function headers(serviceKey) {
  return { apikey: serviceKey, ...(String(serviceKey || "").startsWith("eyJ") ? { Authorization: "Bearer " + serviceKey } : {}) };
}
async function getKeys(env, url) {
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
  const cacheKey = url + "|" + (serviceKey ? serviceKey.slice(-8) : "none");
  const cached = cache.get(cacheKey);
  if (cached && cached.until > Date.now()) return cached.keys;
  const keys = [], seen = new Set();
  if (serviceKey) {
    try {
      const response = await fetch(url + "/rest/v1/api_keys?select=id,label,key,uses,exhausted_until,last_error,priority&provider=eq.groq&enabled=eq.true&or=(exhausted_until.is.null,exhausted_until.lt." + encodeURIComponent(new Date().toISOString()) + ")&order=priority.asc,last_used.asc.nullsfirst&limit=12", {
        headers: headers(serviceKey), signal: AbortSignal.timeout(7000)
      });
      if (response.ok) {
        for (const item of await response.json()) {
          if (item.key && !seen.has(item.key)) { keys.push(item); seen.add(item.key); }
        }
      }
    } catch (error) { console.warn("Groq key pool lookup failed:", error?.message || String(error)); }
  }
  const envKey = env.GROQ_API_KEY || "";
  if (envKey && !seen.has(envKey)) keys.push({ id: null, label: "Worker secret fallback", key: envKey, uses: 0 });
  cache.set(cacheKey, { keys, until: Date.now() + 20000 });
  return keys;
}
async function updateKey(env, url, key, patch) {
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!serviceKey || !key?.id) return;
  try {
    await fetch(url + "/rest/v1/api_keys?id=eq." + encodeURIComponent(key.id), {
      method: "PATCH", headers: { ...headers(serviceKey), "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(patch), signal: AbortSignal.timeout(5000)
    });
    if (patch.exhausted_until || patch.enabled === false) cache.clear();
  } catch { /* key health bookkeeping must not break a student response */ }
}
async function markLimited(env, url, key, response, data) {
  const retry = Number(response.headers.get("retry-after") || 0);
  const seconds = Math.min(3600, Math.max(60, retry || 60));
  await updateKey(env, url, key, {
    exhausted_until: new Date(Date.now() + seconds * 1000).toISOString(),
    last_error: "[Groq 429] " + String(data?.error?.message || "Rate limited").slice(0, 180)
  });
}
export async function groqChatDetailed(env, url, messages, options = {}) {
  if (Date.now() < groqRateLimitCooldownUntil) {
    return { response: null, error: { code: "groq_tpm_cooldown", status: 429, message: "Groq is temporarily rate-limited; using another configured AI provider." } };
  }
  const keys = await getKeys(env, url);
  if (!keys.length) return { response: null, error: { code: "missing_groq_key", status: 503, message: "No GROQ_API_KEY Worker secret or enabled Groq key was found by the Worker." } };
  const model = options.model || env.GROQ_MODEL || DEFAULT_MODEL;
  let lastError = null;
  for (const key of keys.slice(0, 8)) {
    let response;
    try {
      response = await fetch(GROQ_URL, {
        method: "POST",
        headers: { Authorization: "Bearer " + key.key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, messages, temperature: options.temperature ?? 0.3,
          max_completion_tokens: options.maxTokens || 3000,
          ...(options.reasoningEffort || (model === "openai/gpt-oss-120b" || model === "openai/gpt-oss-20b" ? "high" : null) ? { reasoning_effort: options.reasoningEffort || "high" } : {}),
          ...(options.responseFormat ? { response_format: options.responseFormat } : {}),
          ...(Array.isArray(options.tools) && options.tools.length ? { tools: options.tools } : {}),
          ...(options.stream ? { stream: true } : {})
        }),
        signal: AbortSignal.timeout(options.timeoutMs || 45000)
      });
    } catch (error) {
      lastError = { code: "groq_network_error", status: 502, message: String(error?.message || "Network request failed").slice(0, 180) };
      console.warn("Groq request failed:", lastError.message);
      continue;
    }
    if (response.ok) {
      await updateKey(env, url, key, { last_used: new Date().toISOString(), uses: (Number(key.uses) || 0) + 1, last_error: null });
      return { response, error: null };
    }
    const data = await response.clone().json().catch(() => ({}));
    const message = String(data?.error?.message || data?.message || "Groq rejected the request").slice(0, 220);
    lastError = { status: response.status, code: response.status === 401 ? "invalid_groq_api_key" : response.status === 403 ? "groq_access_denied" : response.status === 429 ? "groq_rate_limited" : response.status === 400 ? "groq_bad_request" : "groq_request_failed", message, model };
    if (response.status === 429) {
      await markLimited(env, url, key, response, data);
      if (/tokens per minute|\\bTPM\\b/i.test(message)) {
        // API keys from the same Groq organisation share the organisation TPM cap.
        // Do not serially retry sibling keys against the same exhausted bucket.
        groqRateLimitCooldownUntil = Date.now() + 45000;
        break;
      }
      continue;
    }
    if (response.status === 401) {
      await updateKey(env, url, key, { enabled: false, last_error: "[Groq 401] Invalid or revoked key" });
      continue;
    }
    if (response.status === 403 || response.status >= 500) {
      console.warn("Groq access/server error; preserving key and trying next key:", response.status, message);
      continue;
    }
    console.warn("Groq rejected request:", response.status, message);
    break;
  }
  return { response: null, error: lastError || { code: "groq_unavailable", status: 503, message: "No Groq key could complete the request." } };
}
export async function groqChat(env, url, messages, options = {}) {
  return (await groqChatDetailed(env, url, messages, options)).response;
}

async function fallbackKeys(env, url, provider) {
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
  const cacheKey = url + "|" + provider + "|" + (serviceKey ? serviceKey.slice(-8) : "none");
  const cached = fallbackKeyCache.get(cacheKey);
  if (cached && cached.until > Date.now()) return cached.keys;
  const keys = [];
  if (serviceKey) {
    try {
      const now = encodeURIComponent(new Date().toISOString());
      const endpoint = url + "/rest/v1/api_keys?select=id,label,key,exhausted_until,last_error,priority&provider=eq." + encodeURIComponent(provider) +
        "&enabled=eq.true&or=(exhausted_until.is.null,exhausted_until.lt." + now + ")&order=priority.asc,last_used.asc.nullsfirst&limit=12";
      const response = await fetch(endpoint, { headers: headers(serviceKey), signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        for (const item of await response.json()) {
          const error = String(item.last_error || "").toLowerCase();
          // Skip known hard quota failures instead of waiting on keys that cannot serve this request.
          if (!item.key || /no credits remaining|free-models-per-day|invalid or revoked|\[.*401\]/i.test(error)) continue;
          if (item.exhausted_until && Date.parse(item.exhausted_until) > Date.now()) continue;
          keys.push(item);
        }
      }
    } catch (error) {
      console.warn("PRIME " + provider + " fallback key lookup failed:", error?.message || String(error));
    }
  }
  const envKey = provider === "openrouter" ? env.OPENROUTER_API_KEY
    : provider === "openai" ? env.OPENAI_API_KEY
    : env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
  if (envKey && !keys.some(item => item.key === envKey)) keys.push({ id: null, label: "Worker secret fallback", key: envKey });
  fallbackKeyCache.set(cacheKey, { keys, until: Date.now() + 15000 });
  return keys;
}
async function coolFallbackKey(env, url, provider, key, response, detail) {
  if (!key?.id) return;
  const status = response?.status || 0;
  const message = String(detail || "");
  if (status === 401) {
    await updateKey(env, url, key, { enabled: false, last_error: "[" + provider + " 401] Invalid or revoked key" });
    fallbackKeyCache.clear();
    return;
  }
  const daily = /free-models-per-day|no credits remaining|per[_ ]?day|daily quota/i.test(message);
  const seconds = daily ? 12 * 60 * 60 : status === 429 ? 60 : 30;
  await updateKey(env, url, key, {
    exhausted_until: new Date(Date.now() + seconds * 1000).toISOString(),
    last_error: "[" + provider + " " + status + "] " + message.slice(0, 180)
  });
  fallbackKeyCache.clear();
}
async function fallbackText(env, url, messages, options = {}) {
  const requestTimeout = Math.min(20000, Math.max(8000, Number(options.timeoutMs) || 18000));
  const maxTokens = options.maxTokens || 1800;
  const temperature = options.temperature ?? 0.25;
  const responseFormat = options.responseFormat;

  // OpenRouter is tried first because this workspace has a separate pool of keys.
  const openRouterKeys = await fallbackKeys(env, url, "openrouter");
  for (const key of openRouterKeys.slice(0, 2)) {
    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + key.key, "Content-Type": "application/json", "HTTP-Referer": "https://prime-cbt.name.ng", "X-Title": "PRIME CBT" },
        body: JSON.stringify({
          model: env.OPENROUTER_MODEL || "openrouter/free", messages, max_tokens: maxTokens, temperature,
          ...(responseFormat ? { response_format: responseFormat } : {})
        }),
        signal: AbortSignal.timeout(requestTimeout)
      });
      const data = await response.json().catch(() => ({}));
      const answer = data?.choices?.[0]?.message?.content;
      if (response.ok && typeof answer === "string" && answer.trim()) {
        await updateKey(env, url, key, { last_used: new Date().toISOString(), last_error: null });
        options.onProvider?.("openrouter", "success", { status: response.status });
        return answer.trim();
      }
      const detail = data?.error?.message || data?.message || "Provider rejected the request";
      await coolFallbackKey(env, url, "openrouter", key, response, detail);
      options.onProvider?.("openrouter", "fallback", { status: response.status });
      console.warn("PRIME OpenRouter fallback failed:", response.status, String(detail).slice(0, 180));
    } catch (error) {
      console.warn("PRIME OpenRouter fallback unavailable:", error?.message || String(error));
    }
  }

  const openAiKeys = await fallbackKeys(env, url, "openai");
  for (const key of openAiKeys.slice(0, 2)) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + key.key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: env.OPENAI_STUDY_MODEL || env.OPENAI_ASSISTANT_MODEL || "gpt-4o-mini",
          messages, max_tokens: maxTokens, temperature,
          ...(responseFormat ? { response_format: responseFormat } : {})
        }),
        signal: AbortSignal.timeout(requestTimeout)
      });
      const data = await response.json().catch(() => ({}));
      const answer = data?.choices?.[0]?.message?.content;
      if (response.ok && typeof answer === "string" && answer.trim()) {
        await updateKey(env, url, key, { last_used: new Date().toISOString(), last_error: null });
        options.onProvider?.("openai", "success", { status: response.status });
        return answer.trim();
      }
      const detail = data?.error?.message || data?.message || "Provider rejected the request";
      await coolFallbackKey(env, url, "openai", key, response, detail);
      options.onProvider?.("openai", "fallback", { status: response.status });
      console.warn("PRIME OpenAI fallback failed:", response.status, String(detail).slice(0, 180));
    } catch (error) {
      console.warn("PRIME OpenAI fallback unavailable:", error?.message || String(error));
    }
  }

  const geminiKeys = await fallbackKeys(env, url, "gemini");
  const configuredModel = env.GEMINI_MODEL || "gemini-2.5-flash";
  const geminiAttempts = [
    { key: geminiKeys[0], model: configuredModel },
    { key: geminiKeys[1] || geminiKeys[0], model: configuredModel === "gemini-2.5-flash" ? "gemini-2.0-flash" : "gemini-2.5-flash" }
  ].filter((item, index, all) => item.key && all.findIndex(other => other.key.key === item.key.key && other.model === item.model) === index);
  for (const item of geminiAttempts) {
    try {
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(item.model) + ":generateContent", {
        method: "POST",
        headers: { "x-goog-api-key": item.key.key, "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: messages.find(message => message.role === "system")?.content || "" }] },
          contents: [{ role: "user", parts: [{ text: messages.filter(message => message.role !== "system").map(message => message.content).join("\n\n") }] }],
          generationConfig: {
            temperature, maxOutputTokens: maxTokens,
            ...(responseFormat ? { responseMimeType: "application/json" } : {})
          }
        }),
        signal: AbortSignal.timeout(requestTimeout)
      });
      const data = await response.json().catch(() => ({}));
      const answer = (data?.candidates?.[0]?.content?.parts || []).map(part => part.text || "").join("");
      if (response.ok && answer.trim()) {
        await updateKey(env, url, item.key, { last_used: new Date().toISOString(), last_error: null });
        options.onProvider?.("gemini", "success", { status: response.status, model: item.model });
        return answer.trim();
      }
      const detail = data?.error?.message || data?.error?.status || "Provider rejected the request";
      await coolFallbackKey(env, url, "gemini", item.key, response, detail);
      options.onProvider?.("gemini", "fallback", { status: response.status, model: item.model });
      console.warn("PRIME Gemini fallback failed:", response.status, String(detail).slice(0, 180));
    } catch (error) {
      console.warn("PRIME Gemini fallback unavailable:", error?.message || String(error));
    }
  }

  if (env.AI && typeof env.AI.run === "function") {
    try {
      const system = messages.find(message => message.role === "system")?.content || "";
      const prompt = messages.filter(message => message.role !== "system").map(message => message.content).join("\n\n");
      const result = await env.AI.run(env.PRIME_AI_FALLBACK_MODEL || "@cf/meta/llama-3.3-70b-instruct", {
        messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        max_tokens: maxTokens, temperature
      });
      const answer = result?.response || result?.output_text || result?.choices?.[0]?.message?.content;
      if (typeof answer === "string" && answer.trim()) { options.onProvider?.("cloudflare_workers_ai", "success"); return answer.trim(); }
    } catch (error) {
      console.warn("PRIME Workers AI fallback unavailable:", error?.message || String(error));
    }
  }
  return "";
}
export async function groqText(env, url, system, prompt, options = {}) {
  const messages = [{ role: "system", content: system }, { role: "user", content: prompt }];
  const primary = await groqChatDetailed(env, url, messages, options);
  if (primary.response) {
    const data = await primary.response.json().catch(() => ({}));
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim()) { options.onProvider?.("groq", "success", { status: primary.response.status }); return content.trim(); }
  }
  options.onProvider?.("groq", "fallback", { code: primary.error?.code || "empty_response", status: primary.error?.status || null });
  console.warn("PRIME Groq primary unavailable; trying configured fallback providers:", primary.error?.code || "empty_response");
  return fallbackText(env, url, messages, options);
}


const GROQ_SPEECH_URL = "https://api.groq.com/openai/v1/audio/speech";
export async function groqSpeech(env, url, input, options = {}) {
  // Recover keys incorrectly disabled by the legacy TTS 403 handler. A TTS
  // access denial must never disable a key that still works for Groq chat.
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (serviceKey) {
    try {
      const marker = "[Groq TTS 403] Invalid or revoked key";
      const lookup = await fetch(url + "/rest/v1/api_keys?select=id&provider=eq.groq&enabled=eq.false&last_error=eq." + encodeURIComponent(marker) + "&limit=12", {
        headers: headers(serviceKey), signal: AbortSignal.timeout(5000)
      });
      if (lookup.ok) {
        const stale = await lookup.json();
        for (const item of stale) {
          await fetch(url + "/rest/v1/api_keys?id=eq." + encodeURIComponent(item.id), {
            method: "PATCH",
            headers: { ...headers(serviceKey), "Content-Type": "application/json", Prefer: "return=minimal" },
            body: JSON.stringify({ enabled: true, last_error: null }),
            signal: AbortSignal.timeout(5000)
          });
        }
        if (stale.length) cache.clear();
      }
    } catch (error) {
      console.warn("Could not recover previously misclassified Groq TTS keys:", error?.message || String(error));
    }
  }

  const keys = await getKeys(env, url);
  if (!keys.length) return { ok: false, status: 503, code: "no_enabled_groq_keys" };
  const model = options.model || env.GROQ_TTS_MODEL || "canopylabs/orpheus-v1-english";
  const preferredVoice = options.voice || "hannah";
  const voices = [preferredVoice, ...["hannah", "autumn", "diana", "austin", "daniel", "troy"].filter(v => v !== preferredVoice)];
  let lastFailure = null;

  for (const key of keys.slice(0, 8)) {
    for (const voice of voices) {
      let response;
      try {
        response = await fetch(GROQ_SPEECH_URL, {
          method: "POST",
          headers: { Authorization: "Bearer " + key.key, "Content-Type": "application/json", Accept: "audio/wav" },
          body: JSON.stringify({ model, voice, input: String(input).trim(), response_format: "wav" }),
          signal: AbortSignal.timeout(30000)
        });
      } catch (error) {
        lastFailure = { status: 502, code: "network_error", message: String(error?.message || "Network request failed").slice(0, 180) };
        console.warn("Groq speech request failed:", error?.message || String(error));
        break;
      }

      if (response.ok) {
        await updateKey(env, url, key, { last_used: new Date().toISOString(), uses: (Number(key.uses) || 0) + 1, last_error: null });
        return { ok: true, status: 200, body: response.body, contentType: response.headers.get("content-type") || "audio/wav", voice };
      }

      const data = await response.clone().json().catch(() => ({}));
      const message = String(data?.error?.message || data?.message || "").slice(0, 240);
      lastFailure = { status: response.status, code: "groq_tts_error", message, voice, model };
      if (response.status === 429) {
        await markLimited(env, url, key, response, data);
        break;
      }
      if (response.status === 401) {
        await updateKey(env, url, key, { enabled: false, last_error: "[Groq TTS 401] Invalid or revoked key" });
        break;
      }
      if (response.status === 403 || response.status >= 500) {
        console.warn("Groq TTS key unavailable:", response.status, message);
        break;
      }
      // Groq can reject a voice independently of the model. Try each documented
      // Orpheus voice before declaring the shared model configuration unusable.
      if (response.status === 400 && /voice/i.test(message)) continue;
      // Other 400/404 responses concern the model/request itself; further voices
      // cannot fix them, so retain the precise provider response for diagnostics.
      console.warn("Groq TTS rejected request:", response.status, message);
      return { ok: false, ...lastFailure };
    }
    if (lastFailure?.status === 400 && /voice/i.test(lastFailure.message || "")) continue;
    if (lastFailure?.status === 403 || lastFailure?.status >= 500 || lastFailure?.status === 429 || lastFailure?.status === 401) continue;
    if (lastFailure?.status === 502) continue;
  }
  return { ok: false, ...(lastFailure || { status: 503, code: "groq_tts_unavailable" }) };
}


/** OpenAI-only text generation for PRIME AI Intelligence; no provider fallback. */
export async function openaiText(env, url, system, prompt, options = {}) {
  const key = env.OPENAI_API_KEY;
  if (!key) return "";
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.OPENAI_ASSISTANT_MODEL || "gpt-4o-mini",
        messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        max_tokens: options.maxTokens || 1800, temperature: options.temperature ?? 0.25,
        ...(options.responseFormat ? { response_format: options.responseFormat } : {})
      }),
      signal: AbortSignal.timeout(options.timeoutMs || 45000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { console.error("PRIME OpenAI Intelligence failed:", response.status, data?.error?.message || "unknown error"); return ""; }
    const answer = data?.choices?.[0]?.message?.content;
    return typeof answer === "string" ? answer.trim() : "";
  } catch (error) { console.error("PRIME OpenAI Intelligence unavailable:", error?.message || String(error)); return ""; }
}
