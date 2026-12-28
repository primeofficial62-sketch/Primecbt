const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const cache = new Map();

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
    if (response.status === 429) { await markLimited(env, url, key, response, data); continue; }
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

export async function groqText(env, url, system, prompt, options = {}) {
  const response = await groqChat(env, url, [
    { role: "system", content: system },
    { role: "user", content: prompt }
  ], options);
  if (!response) return "";
  const data = await response.json().catch(() => ({}));
  const content = data?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content.trim() : "";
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
