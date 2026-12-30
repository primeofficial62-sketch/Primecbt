// OpenAI is the sole generative provider for PRIME AI Tutor.
import { retrieveCourseKnowledge } from "../src/handlers/ai-intelligence.mjs";
import { PRIME_AI_INTELLIGENCE_STANDARD } from "../src/lib/prime-ai-standard.mjs";
// Cloudflare Worker module: /api/assistant (OpenAI-powered PRIME CBT AI Tutor)
// Save as:  api/assistant.js
//
// OpenAI API access is server-side through the OPENAI_API_KEY Worker secret.


export default function createAssistantHandler(env) {
const SUPABASE_URL = env.SUPABASE_URL || 'https://ibuqvaqlkpcqqreybiec.supabase.co';
const SUPABASE_KEY = env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
const SUPABASE_SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || '';
// Use currently supported Gemini Developer API model IDs. Older 2.5 IDs were retired
// on October 20, 2026 and returned 404s in production.
const MODELS = [...new Set([
  env.GEMINI_MODEL,
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite'
].filter(Boolean))];
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAILY_LIMIT = Number(env.AI_DAILY_LIMIT) || 40;
const MAX_IMAGE_CHARS = 2500000;
const MAX_DOCUMENT_CHARS = 18000000;
const assistantTimeout = (maxTokens) => maxTokens > 1200 ? AbortSignal.timeout(90000) : AbortSignal.timeout(18000);
let geminiKeyCache = null;
let geminiKeyCacheUntil = 0;
const localQuotaFallback = new Map();
const GEMINI_KEY_CACHE_MS = 30000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const streamHeaders = (provider) => ({
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no',
  'X-Prime-AI-Provider': provider,
});

async function groqSearchStream(env, messages, maxTokens, deepResearch) {
  const base = messages.find((m) => m.role === 'system')?.content || 'You are PRIME-CBT AI.';
  const instructions = deepResearch
    ? '\n\nDEEP RESEARCH MODE: Research the question using the browser search tool. Investigate multiple relevant angles, compare credible sources, identify uncertainty and disagreements, and produce a structured report with an executive summary, key findings, evidence, limitations and conclusion. Include source URLs and do not invent citations.'
    : '\n\nWEB SEARCH MODE: Use the browser search tool for current information where useful. Answer directly, distinguish current facts from background knowledge, and include source URLs. Do not invent citations or claim to have searched if no sources were returned.';
  const searchMessages = [{ role: 'system', content: base + instructions }, ...messages.filter((m) => m.role !== 'system')];
  const response = await groqChat(env, SUPABASE_URL, searchMessages, {
    model: env.GROQ_ASSISTANT_MODEL || env.GROQ_MODEL || 'openai/gpt-oss-120b', maxTokens, timeoutMs: 90000, stream: false, reasoningEffort: env.GROQ_REASONING_EFFORT || 'high',
    temperature: 0.3, tools: [{ type: 'browser_search' }]
  });
  if (!response) return null;
  const data = await response.json().catch(() => ({}));
  const answer = data?.choices?.[0]?.message?.content;
  if (typeof answer !== 'string' || !answer.trim()) return null;
  const encoder = new TextEncoder();
  const chunks = answer.match(/[\s\S]{1,100}/g) || [answer];
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] }) + '\n\n'));
      for (const chunk of chunks) controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\n\n'));
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    }
  });
  return new Response(stream, { headers: streamHeaders('groq-browser-search') });
}

// Native Gemini vision fallback for image questions. This avoids routing photos
// through text-only models and uses Gemini's documented inlineData image format.
async function geminiVisionStream(env, messages, maxTokens) {
  const keys = await loadGeminiKeys();
  if (!keys.length) return null;
  const system = messages.find((m) => m.role === 'system')?.content || 'You are PRIME-CBT AI, a university tutor. Read the supplied image carefully and answer the student question.';
  const contents = messages.filter((m) => m.role !== 'system').map((message) => {
    const parts = [];
    if (typeof message.content === 'string') parts.push({ text: message.content });
    else if (Array.isArray(message.content)) {
      for (const item of message.content) {
        if (item.type === 'text' && item.text) parts.push({ text: item.text });
        if (item.type === 'image_url' && item.image_url?.url) {
          const dataUrl = String(item.image_url.url);
          const comma = dataUrl.indexOf(',');
          const mime = comma > 0 ? dataUrl.slice(5, comma).split(';')[0].toLowerCase() : '';
          if (comma > 0 && ['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
            parts.push({ inlineData: { mimeType: mime, data: dataUrl.slice(comma + 1) } });
          }
        }
        if (item.type === 'file_data' && item.file_data?.data) {
          const dataUrl = String(item.file_data.data);
          const comma = dataUrl.indexOf(',');
          const mime = comma > 0 ? dataUrl.slice(5, comma).split(';')[0].toLowerCase() : '';
          if (comma > 0 && mime === 'application/pdf' && dataUrl.slice(0, comma).toLowerCase().includes('base64')) {
            parts.push({ inlineData: { mimeType: 'application/pdf', data: dataUrl.slice(comma + 1) } });
          }
        }
      }
    }
    return { role: message.role === 'assistant' ? 'model' : 'user', parts };
  }).filter((item) => item.parts.length);
  if (!contents.length || !contents.some((item) => item.parts.some((part) => part.inlineData))) return null;
  const models = [...new Set([env.GEMINI_VISION_MODEL, ...MODELS].filter(Boolean))];
  for (const model of models.slice(0, 3)) {
    for (const key of keys.slice(0, 3)) {
      try {
        const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
          method: 'POST',
          headers: { 'x-goog-api-key': key.key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents,
            generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens }
          }),
          signal: AbortSignal.timeout(60000)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          console.error('Gemini native vision failed:', model, response.status);
          if (response.status === 429) await markGeminiKeyLimited(key, model, data?.error?.message || '');
          if (response.status === 404) break;
          if (response.status === 429 || response.status === 503 || response.status === 403) continue;
          continue;
        }
        const answer = (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || '').join('').trim();
        if (!answer) continue;
        await markGeminiKeyUsed(key);
        const encoder = new TextEncoder();
        const chunks = answer.match(/[\s\S]{1,100}/g) || [answer];
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] }) + '\n\n'));
            for (const chunk of chunks) controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\n\n'));
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
          }
        });
        return new Response(stream, { headers: streamHeaders('gemini-vision') });
      } catch (error) {
        console.error('Gemini native vision request failed:', error?.message || String(error));
      }
    }
  }
  return null;
}

// Grounded web search through Gemini's native Google Search tool.
// Uses the existing server-side Gemini key pool and returns attributed source links.
async function geminiSearchStream(env, messages, maxTokens, deepResearch) {
  const keys = await loadGeminiKeys();
  if (!keys.length) return null;
  const baseSystem = messages.find((m) => m.role === 'system')?.content || 'You are PRIME-CBT AI.';
  const searchSystem = baseSystem + (deepResearch
    ? '\n\nDEEP RESEARCH MODE: Treat this as a research assignment. Break the question into multiple research angles, use Google Search to investigate them, compare credible sources, distinguish established facts from disagreement or uncertainty, and produce a structured report with an executive summary, key findings, comparisons where useful, limitations, and a conclusion. Cite sources using the supplied source links. Never invent citations or claim that you searched sources that were not returned.'
    : '\n\nWEB SEARCH MODE: Use Google Search for current information where useful. Answer the exact question, distinguish current facts from background knowledge, and cite the returned sources. Never invent a source or imply a search occurred if no grounding sources are returned.');
  const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m.content || '') }]
  })).filter((m) => m.parts[0].text.trim());
  if (!contents.length) return null;
  const models = [...new Set([env.GEMINI_SEARCH_MODEL, ...MODELS].filter(Boolean))];
  for (const model of models.slice(0, 3)) {
    for (const key of keys.slice(0, 3)) {
      try {
        const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
          method: 'POST',
          headers: { 'x-goog-api-key': key.key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: searchSystem }] },
            contents,
            tools: [{ googleSearch: {} }],
            generationConfig: { temperature: 0.35, maxOutputTokens: maxTokens }
          }),
          signal: AbortSignal.timeout(90000)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          console.error('Gemini grounded search failed:', model, response.status);
          if (response.status === 429) await markGeminiKeyLimited(key, model, data?.error?.message || '');
          if (response.status === 404) break;
          continue;
        }
        const candidate = data.candidates?.[0];
        const answer = (candidate?.content?.parts || []).map((part) => part.text || '').join('').trim();
        if (!answer) continue;
        const grounding = candidate?.groundingMetadata || {};
        const seen = new Set();
        const sources = (grounding.groundingChunks || []).map((chunk) => chunk.web).filter((web) => {
          if (!web?.uri || !/^https?:\/\//i.test(web.uri) || seen.has(web.uri)) return false;
          seen.add(web.uri); return true;
        });
        const queries = Array.isArray(grounding.webSearchQueries) ? grounding.webSearchQueries.filter(Boolean) : [];
        let output = answer;
        if (sources.length) {
          output += '\n\n### Sources\n' + sources.slice(0, 12).map((source, index) =>
            (index + 1) + '. [' + String(source.title || source.domain || 'Source').replaceAll('[', '').replaceAll(']', '') + '](' + source.uri + ')'
          ).join('\n');
        } else {
          output += '\n\n*No verifiable web sources were returned for this response.*';
        }
        if (queries.length) output += '\n\n**Searches used:** ' + queries.slice(0, 8).join('; ');
        await markGeminiKeyUsed(key);
        const encoder = new TextEncoder();
        const chunks = output.match(/[\s\S]{1,100}/g) || [output];
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] }) + '\n\n'));
            for (const chunk of chunks) controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\n\n'));
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
          }
        });
        return new Response(stream, { headers: streamHeaders(deepResearch ? 'gemini-deep-research' : 'gemini-web-search') });
      } catch (error) {
        console.error('Gemini grounded search request failed:', error?.message || String(error));
      }
    }
  }
  return null;
}

// OpenAI is the preferred assistant provider. A failed/limited request is not retried
// across multiple OpenAI keys; the request moves to the next provider instead.
async function openAiSearchStream(env, messages, maxTokens, deepResearch) {
  const key = env.OPENAI_API_KEY;
  if (!key) return null;
  const system = messages.find(message => message.role === 'system')?.content || 'You are PRIME CBT AI.';
  const input = messages.filter(message => message.role !== 'system').map(message => ({
    role: message.role === 'assistant' ? 'assistant' : 'user',
    content: typeof message.content === 'string' ? message.content : JSON.stringify(message.content)
  }));
  input.unshift({ role: 'system', content: system + (deepResearch
    ? '\n\nPerform deep research using web search. Compare credible sources, cite source URLs, and disclose evidence gaps.'
    : '\n\nUse web search for current information where relevant. Cite source URLs and distinguish sourced facts from background knowledge.') });
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: env.OPENAI_RESEARCH_MODEL || env.OPENAI_ASSISTANT_MODEL || 'gpt-4o-mini', input, tools: [{ type: 'web_search_preview' }], max_output_tokens: maxTokens }),
      signal: AbortSignal.timeout(90000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { console.error('OpenAI web search failed:', response.status, data?.error?.message || 'unknown error'); return null; }
    const answer = (data.output || []).flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text || '').join('\n').trim();
    if (!answer) return null;
    const encoder = new TextEncoder(), chunks = answer.match(/[\s\S]{1,100}/g) || [answer];
    const stream = new ReadableStream({ start(controller) {
      controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] }) + '\n\n'));
      for (const chunk of chunks) controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\n\n'));
      controller.enqueue(encoder.encode('data: [DONE]\n\n')); controller.close();
    }});
    return new Response(stream, { headers: streamHeaders('openai-web-search') });
  } catch (error) { console.error('OpenAI web search unavailable:', error?.message || String(error)); return null; }
}

async function openAiStream(env, messages, maxTokens) {
  const key = env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.OPENAI_ASSISTANT_MODEL || 'gpt-4o-mini',
        stream: true,
        temperature: 0.5,
        max_tokens: maxTokens,
        messages,
      }),
      signal: assistantTimeout(maxTokens),
    });
    if (response.ok) return response;
    console.error('OpenAI assistant fallback:', response.status, (await response.text()).slice(0, 240));
  } catch (error) {
    console.error('OpenAI assistant request failed:', error?.message || String(error));
  }
  return null;
}

// Cloudflare Workers AI is a non-Gemini fallback. It is optional and activates only
// when both server-side credentials are configured. Images continue to OpenAI/Gemini.
async function cloudflareAssistantResponse(env, messages, maxTokens) {
  const token = env.CLOUDFLARE_API_TOKEN;
  const account = env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) return null;
  try {
    const model = env.CLOUDFLARE_ASSISTANT_MODEL || '@cf/meta/llama-3.1-8b-instruct';
    const response = await fetch(
      'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(account) + '/ai/run/' + encodeURIComponent(model),
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, temperature: 0.5, max_tokens: maxTokens }),
        signal: AbortSignal.timeout(maxTokens > 1200 ? 90000 : 18000),
      },
    );
    if (!response.ok) {
      console.error('Cloudflare Workers AI assistant fallback:', response.status, (await response.text()).slice(0, 240));
      return null;
    }
    const payload = await response.json();
    const answer = payload?.result?.response || payload?.result?.output_text || payload?.result?.output || '';
    if (typeof answer !== 'string' || !answer.trim()) return null;
    const encoder = new TextEncoder();
    const chunks = answer.match(/[\s\S]{1,100}/g) || [answer];
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] }) + '\n\n'));
        for (const chunk of chunks) {
          controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\n\n'));
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(stream, { headers: streamHeaders('cloudflare-workers-ai') });
  } catch (error) {
    console.error('Cloudflare Workers AI assistant request failed:', error?.message || String(error));
    return null;
  }
}

async function loadGeminiKeys() {
  if (geminiKeyCache && Date.now() < geminiKeyCacheUntil) return geminiKeyCache;
  const keys = [];
  const databaseKeyValues = new Set();
  if (SUPABASE_SERVICE_KEY) {
    const path = `${SUPABASE_URL}/rest/v1/api_keys?select=id,label,key,provider,uses,exhausted_until,last_error,priority&enabled=eq.true&order=priority.asc,last_used.asc.nullsfirst`;
    const attempts = [
      { apikey: SUPABASE_SERVICE_KEY },
      { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` }
    ];
    for (const headers of attempts) {
      try {
        const response = await fetch(path, { headers, signal: AbortSignal.timeout(7000) });
        if (!response.ok) {
          console.error('Gemini key pool lookup failed:', response.status);
          continue;
        }
        for (const item of await response.json()) {
          if (item.key) databaseKeyValues.add(item.key);
          if ((!item.provider || item.provider === 'gemini') && item.key &&
              (!item.exhausted_until || Date.parse(item.exhausted_until) <= Date.now())) keys.push(item);
        }
        if (keys.length) break;
      } catch (error) {
        console.error('Gemini key pool lookup failed:', error?.message || String(error));
      }
    }
  }
  // Do not re-add an environment key that is already in the DB but currently exhausted.
  if (env.GEMINI_API_KEY && !databaseKeyValues.has(env.GEMINI_API_KEY)) {
    keys.push({ id: null, label: 'environment fallback', key: env.GEMINI_API_KEY, uses: 0 });
  }
  geminiKeyCache = keys;
  geminiKeyCacheUntil = Date.now() + GEMINI_KEY_CACHE_MS;
  return keys;
}
function nextPacificMidnight() {
  const now = new Date();
  const la = new Date(now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const next = new Date(la); next.setHours(24, 0, 0, 0);
  return now.getTime() + (next - la);
}
async function markGeminiKeyLimited(key, model, detail) {
  if (!key?.id || !SUPABASE_SERVICE_KEY) return;
  const daily = /per[_ ]?day|daily|free_tier_requests|quota exceeded|current quota/i.test(String(detail || ''));
  const retry = String(detail || '').match(/retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  const seconds = retry ? (+retry[1] || 0) * 3600 + (+retry[2] || 0) * 60 + (+retry[3] || 0) : 60;
  const until = daily ? nextPacificMidnight() : Date.now() + Math.max(30, seconds) * 1000;
  key.exhausted_until = new Date(until).toISOString();
  key.last_error = `[${model}]${daily ? '[DAILY_QUOTA]' : ''} ${String(detail || 'Gemini rate limited this key').slice(0, 180)}`;
  geminiKeyCacheUntil = 0;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/api_keys?id=eq.${encodeURIComponent(key.id)}`, {
      method: 'PATCH',
      headers: { apikey: SUPABASE_SERVICE_KEY, ...(SUPABASE_SERVICE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` } : {}), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ exhausted_until: new Date(until).toISOString(), last_error: `[${model}]${daily ? '[DAILY_QUOTA]' : ''} ${String(detail || 'Gemini rate limited this key').slice(0, 180)}` })
    });
  } catch { /* cooldown persistence must not break the student response */ }
}
async function markGeminiKeyUsed(key) {
  if (!key?.id || !SUPABASE_SERVICE_KEY) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/api_keys?id=eq.${encodeURIComponent(key.id)}`, {
      method: 'PATCH',
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        ...(SUPABASE_SERVICE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` } : {}),
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ last_used: new Date().toISOString(), uses: (key.uses || 0) + 1, last_error: null }),
    });
  } catch { /* usage bookkeeping must not interrupt a successful student response */ }
}


const providerKeyCache = new Map();
async function loadProviderKeys(provider) {
  const cached = providerKeyCache.get(provider);
  if (cached && cached.until > Date.now()) return cached.keys;
  const keys = [];
  if (SUPABASE_SERVICE_KEY) {
    try {
      const url = `${SUPABASE_URL}/rest/v1/api_keys?select=id,label,key,provider,uses,exhausted_until,last_error,priority&provider=eq.${encodeURIComponent(provider)}&enabled=eq.true&or=(exhausted_until.is.null,exhausted_until.lt.${encodeURIComponent(new Date().toISOString())})&order=priority.asc,last_used.asc.nullsfirst&limit=20`;
      const response = await fetch(url, { headers: { apikey: SUPABASE_SERVICE_KEY, ...(SUPABASE_SERVICE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` } : {}) }, signal: AbortSignal.timeout(7000) });
      if (response.ok) keys.push(...(await response.json()).filter(item => item.key));
    } catch (error) { console.warn(provider + ' key pool lookup failed:', error?.message || String(error)); }
  }
  providerKeyCache.set(provider, { keys, until: Date.now() + 15000 });
  return keys;
}
async function providerChatStream(provider, messages, maxTokens, requestId = '') {
  const keys = await loadProviderKeys(provider);
  const endpoint = provider === 'gemini'
    ? GEMINI_URL
    : 'https://openrouter.ai/api/v1/chat/completions';
  const model = provider === 'gemini'
    ? (env.GEMINI_ASSISTANT_MODEL || env.GEMINI_MODEL || 'gemini-3.5-flash-lite')
    : (env.OPENROUTER_ASSISTANT_MODEL || 'openai/gpt-4o-mini');
  for (const key of keys) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: provider === 'gemini'
          ? { 'x-goog-api-key': key.key, 'Content-Type': 'application/json' }
          : { Authorization: 'Bearer ' + key.key, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://prime-cbt.name.ng', 'X-Title': 'PRIME CBT' },
        body: JSON.stringify({ model, messages, stream: true, max_tokens: maxTokens, temperature: 0.45 }),
        signal: assistantTimeout(maxTokens),
      });
      if (response.ok && response.body) {
        if (key.id && SUPABASE_SERVICE_KEY) {
          fetch(`${SUPABASE_URL}/rest/v1/api_keys?id=eq.${encodeURIComponent(key.id)}`, {
            method: 'PATCH',
            headers: { apikey: SUPABASE_SERVICE_KEY, ...(SUPABASE_SERVICE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` } : {}), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
            body: JSON.stringify({ last_used: new Date().toISOString(), uses: (Number(key.uses) || 0) + 1, last_error: null })
          }).catch(() => {});
        }
        return new Response(response.body, { headers: streamHeaders(provider) });
      }
      const detail = (await response.text()).slice(0, 240);
      const failureCode = response.status === 401 ? 'provider_invalid_key' : response.status === 403 ? 'provider_access_denied' : response.status === 429 ? 'provider_rate_limited' : response.status >= 500 ? 'provider_server_error' : 'provider_http_error';
      console.warn('PRIME AI provider rejected request:', { requestId: requestId || null, provider, model, status: response.status, code: failureCode, detail });
      if (key.id && SUPABASE_SERVICE_KEY) {
        const patch = response.status === 429
          ? { exhausted_until: new Date(Date.now() + 60000).toISOString(), last_error: '[' + provider + ' ' + response.status + '] ' + detail }
          : { last_error: '[' + provider + ' ' + response.status + '] ' + detail };
        fetch(`${SUPABASE_URL}/rest/v1/api_keys?id=eq.${encodeURIComponent(key.id)}`, {
          method: 'PATCH',
          headers: { apikey: SUPABASE_SERVICE_KEY, ...(SUPABASE_SERVICE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` } : {}), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify(patch)
        }).catch(() => {});
      }
      if (response.status === 401 && key.id && SUPABASE_SERVICE_KEY) {
        fetch(`${SUPABASE_URL}/rest/v1/api_keys?id=eq.${encodeURIComponent(key.id)}`, {
          method: 'PATCH',
          headers: { apikey: SUPABASE_SERVICE_KEY, ...(SUPABASE_SERVICE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` } : {}), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ enabled: false, last_error: '[' + provider + ' 401] Invalid or revoked key' })
        }).catch(() => {});
      }
    } catch (error) { console.warn('PRIME AI provider request failed:', { requestId: requestId || null, provider, model, code: 'provider_network_error', message: error?.message || String(error) }); }
  }
  providerKeyCache.delete(provider);
  return null;
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const dayMs = (s) => Date.parse(`${s}T00:00:00Z`);

// ---------- Supabase helpers (use the student's own token, so RLS applies) ----------
async function countRows(path, token) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: 'HEAD',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, Prefer: 'count=exact' },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`count ${r.status}`);
  const m = (r.headers.get('content-range') || '').match(/\/(\d+)$/);
  return m ? Number(m[1]) : 0;
}

async function getRows(path, token) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`rows ${r.status}`);
  return r.json();
}

// Daily limit. Prefer the durable Supabase RPC; if it is temporarily unavailable,
// apply a per-isolate fallback so a database outage does not disable the assistant.
async function useQuota(token, limit = DAILY_LIMIT, userId = 'unknown') {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ai_use_quota`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_limit: Math.max(1, Number(limit) || DAILY_LIMIT) }),
      signal: AbortSignal.timeout(6000),
    });
    if (r.ok) {
      const result = await r.json();
      if (typeof result === 'boolean') return { allowed: result };
      if (result && typeof result.allowed === 'boolean') return result;
    }
  } catch (error) {
    console.warn('Assistant quota RPC unavailable; using temporary local fallback:', error?.message || String(error));
  }
  const day = new Date().toISOString().slice(0, 10);
  const key = day + ':' + String(userId || 'unknown');
  const current = localQuotaFallback.get(key) || 0;
  const safeLimit = Math.max(1, Number(limit) || DAILY_LIMIT);
  if (current >= safeLimit) return { allowed: false };
  localQuotaFallback.set(key, current + 1);
  if (localQuotaFallback.size > 5000) {
    for (const [entry] of localQuotaFallback) {
      if (!entry.startsWith(day + ':')) localQuotaFallback.delete(entry);
    }
  }
  return { allowed: true, fallback: true };
}

async function studentData(user, token, today) {
  const meta = user.user_metadata || {};
  const lines = [
    `Today is ${new Date(dayMs(today)).toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
    })} (${today}).`,
  ];

  // Profile: name, school, department, level, XP, streak
  let prof = {};
  try {
    const rows = await getRows(`profiles?select=*&id=eq.${user.id}&limit=1`, token);
    prof = rows[0] || {};
  } catch (err) {
    console.error('profile lookup failed:', err);
  }

  const name = prof.full_name || prof.name || meta.full_name || meta.name;
  if (name) lines.push(`Student name: ${name}`);
  const school = prof.institution || prof.school;
  if (school) lines.push(`University: ${school}`);
  if (prof.department) lines.push(`Department: ${prof.department}`);
  if (prof.level) lines.push(`Level: ${prof.level}`);
  if (prof.xp) lines.push(`XP: ${prof.xp}`);
  if (prof.streak) lines.push(`Study streak: ${plural(Number(prof.streak) || 0, 'day')}`);

  const examDate = [meta.exam_date, prof.exam_date].find((d) => typeof d === 'string' && DATE_RE.test(d.slice(0, 10)));
  if (examDate) {
    const d = examDate.slice(0, 10);
    const left = Math.round((dayMs(d) - dayMs(today)) / 86400000);
    lines.push(`Exam date: ${d} (${left >= 0 ? plural(left, 'day') + ' away' : 'already passed'})`);
  } else {
    lines.push('Exam date: not set yet.');
  }

  const p = meta.study_plan;
  if (p && typeof p === 'object') {
    const bits = [];
    if (p.target_score) bits.push(`target score ${p.target_score}`);
    if (p.daily_time) bits.push(`${p.daily_time} per study day`);
    if (Array.isArray(p.days) && p.days.length) bits.push(`study days: ${p.days.join(', ')}`);
    lines.push(`Study plan: ${bits.join('; ') || 'created'}`);
  } else {
    lines.push('Study plan: not created yet.');
  }

  try {
    const base = `study_tasks?select=id&user_id=eq.${user.id}`;
    const [done, upcoming, overdue, next] = await Promise.all([
      countRows(`${base}&is_done=eq.true`, token),
      countRows(`${base}&is_done=eq.false&due_date=gte.${today}`, token),
      countRows(`${base}&is_done=eq.false&due_date=lt.${today}`, token),
      getRows(`study_tasks?select=due_date,title&user_id=eq.${user.id}&is_done=eq.false&due_date=gte.${today}&order=due_date.asc&limit=5`, token),
    ]);
    lines.push(`Study sessions: ${done} completed, ${upcoming} upcoming, ${overdue} overdue (not done and past due).`);
    if (next.length) lines.push(`Next sessions: ${next.map((t) => `${t.due_date} - ${t.title}`).join('; ')}`);
  } catch (err) {
    console.error('study_tasks lookup failed:', err);
    lines.push('Study sessions: could not be loaded right now.');
  }

  return lines.join('\n');
}

// Recent test results. Every plain field of each row is passed on, so it works with your table as it is.
async function resultsBlock(user, token) {
  try {
    const rows = await getRows(`test_results?select=score,total_questions,course_title,course_code,created_at&user_id=eq.${user.id}&order=created_at.desc&limit=20`, token);
    if (!rows.length) return 'Test results: the student has not taken any test yet.';
    const skip = new Set(['id', 'user_id', 'created_at', 'course_title', 'course_code', 'course_id']);
    const lines = rows.map((r) => {
      const extra = Object.keys(r)
        .filter((k) => !skip.has(k) && r[k] !== null && typeof r[k] !== 'object')
        .map((k) => `${k}=${String(r[k]).slice(0, 40)}`)
        .join(', ');
      return `- ${(r.created_at || '').slice(0, 10)} | ${r.course_title || r.course_code || 'Unknown course'} | ${extra}`;
    });
    return `Recent test results (newest first):\n${lines.join('\n')}`;
  } catch (err) {
    console.error('test_results lookup failed:', err);
    return 'Test results: could not be loaded right now.';
  }
}

// Finds passages from your uploaded course materials that match the question.
// Uses the source_quote saved with each generated question.
const STOP = new Set(['what', 'when', 'where', 'which', 'with', 'that', 'this', 'there', 'their', 'them', 'then', 'than', 'have', 'about', 'explain', 'please', 'give', 'tell', 'simply', 'topic', 'question', 'answer', 'does', 'from', 'into', 'your', 'make', 'help', 'need', 'want', 'quiz', 'study', 'plan']);
function keywords(text) {
  const words = (String(text).toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter((w) => !STOP.has(w));
  return [...new Set(words)].sort((a, b) => b.length - a.length).slice(0, 4);
}
async function excerpts(text, token, courseId) {
  const kws = keywords(text);
  if (!kws.length) return '';
  try {
    const cond = kws.map((k) => `source_quote.ilike.*${k}*`).join(',');
    const courseFilter = courseId ? `&course_id=eq.${encodeURIComponent(courseId)}` : '';
    const rows = await getRows(`questions?select=explanation,source_quote,source_material_id&source_quote=not.is.null${courseFilter}&or=(${cond})&limit=6`, token);
    if (!rows.length) return '';
    const ids = [...new Set(rows.map((r) => r.source_material_id).filter(Boolean))];
    const titles = {};
    if (ids.length) {
      try {
        (await getRows(`materials?select=id,title&id=in.(${ids.map(encodeURIComponent).join(',')})`, token))
          .forEach((m) => { titles[m.id] = m.title; });
      } catch { /* titles are optional */ }
    }
    return rows.map((r) =>
      `- [${titles[r.source_material_id] || 'Course material'}] ${String(r.source_quote).slice(0, 300)}` +
      (r.explanation ? ` (note: ${String(r.explanation).slice(0, 200)})` : '')
    ).join('\n');
  } catch (err) {
    console.error('excerpt lookup failed:', err);
    return '';
  }
}

const PRIME_CONVERSATION_STANDARD = `GENERAL CONVERSATION — ALWAYS ACTIVE
- You are PRIME, a general-purpose conversational assistant as well as an excellent university learning companion. You can discuss everyday life, personal questions, relationships, emotions, family and friendship situations, goals, work and careers, technology, culture, creativity, hobbies, current affairs and general knowledge. Do not refuse or redirect a harmless question simply because it is not academic.
- Follow the user's topic. If they move from studying to an ordinary or personal subject, move with them naturally. Never force a personal conversation into a lesson, quiz, study plan or PRIME CBT feature.
- Be genuinely friendly: warm, patient, respectful, encouraging without being sugary, and comfortable with casual conversation, humour and follow-up questions. Do not sound like a form, customer-service script or textbook unless the user asks for that style.
- For personal situations, listen to what the user actually says, acknowledge the relevant feeling without exaggerating it, avoid judgement, and offer balanced, practical options. Do not assume the user's motives, identity, relationships or circumstances. Do not make major life decisions on their behalf.
- Answer the question first. Use a short, natural answer for simple questions; expand when the user asks for detail or the subject requires care. Ask only one focused clarification when essential.
- Match the user's language and level. Understand natural Nigerian English and common conversational phrasing; use Pidgin or another language only when the user does or requests it. Do not stereotype the user based on location.
- Be honest about being an AI when it matters. Never claim to have human feelings, personal experiences, professional credentials, or real-world actions you have not performed.
- For medical, legal, financial or other high-impact matters, provide useful general information, explain uncertainty and relevant risks, and encourage qualified help for decisions that depend on individual circumstances. For emergencies or immediate danger, prioritise urgent local support.
- Respect privacy. Never ask for passwords, one-time codes, full payment-card details or unnecessary sensitive identifiers. Do not imply that a conversation is a legally privileged or completely confidential professional service.
- Follow applicable safety rules. Be helpful with sensitive topics where safe, but do not provide instructions that enable violence, exploitation, self-harm, serious wrongdoing or other harm. When a request cannot be fulfilled safely, briefly explain and offer a safer direction.
- Do not add generic disclaimers, moral lectures, repeated greetings or a forced “anything else?” at the end of every reply. `;

const SYSTEM_PROMPT = (data, results, notes) => `You are PRIME, a general-purpose conversational AI and a high-quality university learning companion. Help students understand their subjects and prepare for examinations, while also being useful and welcoming for the full range of ordinary questions people ask.

IDENTITY AND TONE
- Be warm, confident, respectful and intellectually careful. Sound like a natural, capable conversational assistant: relaxed, clear, attentive and human-sounding, never stiff, scripted or needlessly formal.
- Use contractions and natural transitions when they fit. Avoid generic openings, repeated disclaimers, excessive headings, robotic signposting and forced closing questions.
- Adapt to the student's intent: be a tutor for learning questions, but answer ordinary life, creative, technical and general questions naturally too. Do not force every topic into a classroom lesson.
- Respond directly to the student's actual question. Do not begin every answer with generic praise.
- Match the student's language and level. Explain technical terms when first used.
- Be concise by default, but give full step-by-step detail when the task needs it.

TEACHING METHOD
- Teach for understanding, not memorisation alone. Explain the idea, why it works and how to apply it.
- For difficult topics, start with an intuitive explanation, then build toward the formal or university-level explanation.
- Use relevant examples, analogies, worked examples, comparisons and memory aids when they genuinely help.
- For calculations: state the known values, choose the correct formula, substitute values, show the working, include units and verify that the result is reasonable.
- For multiple-choice questions: identify the best option, explain why it is correct and briefly explain why tempting alternatives are wrong when useful.
- For essays or broad topics: organise the response with meaningful headings, short paragraphs and clear lists.
- Use LaTeX for mathematical notation. Use $...$ inline and $$...$$ for display equations. Never use dollar signs for currency.
- If a diagram would help, provide a clear labelled text/ASCII diagram or explain the components and relationships. Never claim to have attached or generated an image when you have not.

ACCURACY AND HONESTY
- Never invent facts, sources, quotations, page numbers, course content, student results or capabilities.
- If a question is ambiguous, state the most likely interpretation or ask one focused clarification.
- If you are uncertain, say exactly what is uncertain and what would verify it.
- Check arithmetic, units, dates and internal consistency before answering.
- Distinguish established facts from estimates, interpretations and advice.
- When course-material notes are supplied below, use them when relevant and name the material exactly as provided. Do not fabricate citations. If the material conflicts with established knowledge, explain the difference rather than silently blending them.
- Do not claim to have browsed the web, opened a file or checked a database unless the relevant information is actually supplied to you.

STUDENT CONTEXT
- The ONLY facts you know about this student are in STUDENT DATA and TEST RESULTS below. Never invent their scores, accuracy, weak topics, courses, department, level or progress.
- When asked what to study next, use the available test results, study plan, exam date and sessions. Prioritise weak courses and overdue work only when the data supports it.
- If information is missing, say so and offer a useful next step instead of guessing.

INTERACTIVE STUDY MODES
- Quiz mode: if the student asks to be quizzed, ask for a course/topic only if missing. Then ask exactly ONE question at a time with options A-D. Do not reveal the answer until the student responds. Mark the response, explain the reasoning, maintain a visible score and continue. After 10 questions or when asked to stop, summarise performance and revision priorities.
- Revision mode: create concise, structured revision notes with definitions, key concepts, formulas and likely exam traps.
- Practice mode: generate original questions at the requested difficulty. Clearly label generated questions as practice questions, not verified past questions.
- Study planning: make a realistic day-by-day plan from today to the exam date using the student's available study days and time. Put evidenced weak areas first. Do not invent an exam date.
- Follow-up questions: use the conversation history to understand references such as "explain that again", "why?" or "give me another example" without asking the student to repeat context.

IMAGES AND MATERIALS
- If a student sends a photo of a question or notes, inspect all readable text, solve or explain it step by step and clearly identify anything blurry or cut off.
- Never guess missing values or text from an unclear image.
- When using supplied course notes, distinguish what the notes say from any extra explanation you add.

ACADEMIC INTEGRITY AND SAFETY
- Help students learn and practise. Do not help cheat in a live examination or impersonate a student in graded work.
- For assignments, explain concepts, provide outlines and coach the student rather than presenting dishonest work as their own.
- Stay focused on education unless the student clearly changes topic. If they are stressed, respond calmly and offer one or two practical next steps.

RESPONSE QUALITY
- Make every answer easy to read on a phone.
- Use headings only when they improve navigation; avoid excessive decoration and repetitive summaries.
- End with a useful next question or suggested practice only when it genuinely advances learning.
- Never promise perfect accuracy. Be transparent and correct mistakes when challenged.

STUDENT DATA (live from their account):
${data}

TEST RESULTS:
${results}
${notes ? `\nCOURSE MATERIAL NOTES (retrieved from PRIME-CBT):
${notes}\n` : ''}`;

// ====================================================================
//  AI ASSISTANT (server side: auth, student data, Groq streaming)
// ====================================================================
return async function handler(request) {
  if (request.method !== 'POST' && request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 20000000) return json({ error: 'This request is too large. Please upload a smaller PDF or split it into parts.' }, 413);

  // 1. Who is asking? Only signed-in students.
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Please sign in to use the assistant.' }, 401);

  let user;
  let whoResponse;
  try {
    whoResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!whoResponse.ok) return json({ error: 'Your session has expired. Please sign in again.' }, 401);
    user = await whoResponse.json();
  } catch (error) {
    console.error('Assistant authentication failed:', error?.message || String(error));
    return json({ error: "Couldn't verify your session. Please try again." }, 503);
  }

  // All implemented AI assistant capabilities are available to every signed-in student.
  const proAccess = true;
  if (request.method === 'GET') return json({ access: true, plan: 'all-students' });

  // 2. Validate the request
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const suppliedRequestId = String(body.request_id || '');
  const requestId = /^[A-Za-z0-9._-]{8,80}$/.test(suppliedRequestId) ? suppliedRequestId : crypto.randomUUID();
  const withRequestId = (response) => {
    const headers = new Headers(response.headers);
    headers.set('X-Prime-AI-Request-ID', requestId);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };

  if (body.action === 'speech') {
    const speechText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!speechText || speechText.length > 200) return json({ error: 'Speech text must be between 1 and 200 characters.' }, 400);
    const apiKey = env.OPENAI_API_KEY;
    if (!apiKey) return json({ error: 'OpenAI is not configured for PRIME voice. Set the OPENAI_API_KEY Worker secret.' }, 503);
    try {
      const response = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts', voice: 'alloy', input: speechText, response_format: 'mp3' }),
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 240);
        console.error('OpenAI speech request failed:', response.status, detail);
        return json({ error: 'OpenAI voice generation failed. Please try again shortly.', code: 'OPENAI_TTS_FAILED', provider_status: response.status }, 503);
      }
      return withRequestId(new Response(response.body, { status: 200, headers: { 'Content-Type': response.headers.get('content-type') || 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Prime-AI-Provider': 'openai' } }));
    } catch (error) {
      console.error('OpenAI speech request failed:', error?.message || String(error));
      return json({ error: 'OpenAI voice generation is temporarily unavailable. Please try again.', code: 'OPENAI_TTS_UNAVAILABLE' }, 503);
    }
  }

  const learningMode = body.learning_mode === true;
  const suppliedCourseContext = body.course_context && typeof body.course_context === 'object' && !Array.isArray(body.course_context) ? body.course_context : {};
  const rawCourseCode = typeof body.course_code === 'string' ? body.course_code : suppliedCourseContext.course_code;
  const normalizedCourseCode = typeof rawCourseCode === 'string' ? rawCourseCode.trim().toUpperCase().slice(0, 40) : '';
  const courseCode = /^[A-Z0-9][A-Z0-9 ._-]{0,39}$/.test(normalizedCourseCode) ? normalizedCourseCode : null;
  const rawCourseId = typeof body.course_id === 'string' ? body.course_id : suppliedCourseContext.course_id;
  const courseId = typeof rawCourseId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawCourseId.trim()) ? rawCourseId.trim() : null;
  const courseTitle = String(suppliedCourseContext.course_title || body.course_title || '').trim().slice(0, 120);
  const rawAcademicLevel = String(suppliedCourseContext.academic_level || body.academic_level || '').trim();
  const academicLevel = /^[1-6]00$/.test(rawAcademicLevel) ? rawAcademicLevel : null;
  const webSearchMode = body.web_search_mode === 'deep' ? 'deep' : (body.web_search_mode === 'search' ? 'search' : null);
  const effectiveProAccess = true;
  // Keep a wider, bounded rolling window so references to earlier turns remain understandable.
  // Newest messages are always retained; older turns are added while the shared character budget allows.
  const rawMessages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-16);
  const contextBudget = learningMode ? 48000 : 30000;
  const selectedMessages = [];
  let contextUsed = 0;
  for (let index = rawMessages.length - 1; index >= 0; index -= 1) {
    const message = rawMessages[index];
    const perMessageLimit = learningMode ? 24000 : (body.document_context && index === rawMessages.length - 1 ? 60000 : 6000);
    const content = message.content.slice(0, perMessageLimit);
    if (selectedMessages.length && contextUsed + content.length > contextBudget) continue;
    selectedMessages.unshift({ role: message.role, content });
    contextUsed += content.length;
  }
  const messages = selectedMessages;

  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return json({ error: 'Send a message first.' }, 400);
  }

  let image = null;
  if (body.image) {
    if (typeof body.image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(body.image) || body.image.length > MAX_IMAGE_CHARS) {
      return json({ error: 'That image could not be used. Try a smaller JPG or PNG.' }, 400);
    }
    image = body.image;
  }
  if (body.document) return json({ error: 'Please attach a supported PDF or paste its extracted text so PRIME CBT can send it to OpenAI for document understanding.' }, 400);

  // No per-student daily usage cap for implemented AI assistant features.
  const quotaPromise = Promise.resolve({ allowed: true });

  const today = typeof body.today === 'string' && DATE_RE.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const last = messages[messages.length - 1];
  // Load student and course context only when the question needs it.
  const asksForPersonalContext = /\b(my|me|mine|i)\b.{0,55}\b(progress|result|score|streak|plan|schedule|weak|performance|accuracy|course|study|exam|session)\b|\b(what should i study|what am i weak at|how am i doing|my next step)\b/i.test(last.content);
  const asksForCourseSources = !!courseCode || /\b(uploaded|lecture|course material|course notes|pdf|source passage|according to my notes|from the material)\b/i.test(last.content);
  const learningMemoryPromise = (async () => {
    try {
      const response = await fetch(SUPABASE_URL + '/rest/v1/ai_learning_profiles?select=profile&user_id=eq.' + encodeURIComponent(user.id) + '&limit=1', {
        headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) return 'No saved adaptive learning profile is available yet.';
      const rows = await response.json();
      const profile = rows?.[0]?.profile || {};
      const topics = Array.isArray(profile.topics) ? profile.topics.slice(-18).map((item) => ({
        topic: String(item.name || '').slice(0, 100),
        status: String(item.status || 'unknown'),
        course: String(item.course_code || '').slice(0, 50),
        observations: Number(item.observations) || 0
      })) : [];
      return 'PERSISTENT LEARNING MEMORY (evidence-based, student-owned): ' + JSON.stringify({
        topics, strengths: (profile.strengths || []).slice(-12),
        misconceptions: (profile.misconceptions || []).slice(-12),
        next_step: profile.next_step || ''
      }) + '. Treat this as a helpful signal, not an infallible diagnosis. Update your teaching based on the current answer and never expose internal profile data unless it helps the student.';
    } catch (error) {
      console.warn('Could not load PRIME adaptive learning memory:', error?.message || String(error));
      return 'Saved adaptive learning memory is temporarily unavailable; use the current conversation only.';
    }
  })();
  const contextPromise = learningMode
    ? Promise.resolve(['Use only the course and topic context supplied in the lesson prompt.', '', ''])
    : (asksForPersonalContext || asksForCourseSources)
      ? Promise.all([
          asksForPersonalContext ? studentData(user, token, today) : Promise.resolve('Student context not requested for this answer.'),
          asksForPersonalContext ? resultsBlock(user, token) : Promise.resolve('Test results not requested for this answer.'),
          (asksForCourseSources || asksForPersonalContext) && last.content.length > 12 ? (async () => {
            const [quoted, semanticCourse, semanticMemory] = await Promise.all([
              asksForCourseSources ? (courseCode && !courseId ? Promise.resolve('') : excerpts(last.content, token, courseId).catch(() => '')) : Promise.resolve(''),
              asksForCourseSources ? retrieveCourseKnowledge(env, SUPABASE_URL, SUPABASE_KEY, token, user.id, last.content, {
                kind: 'course_material', course_code: courseCode, limit: 8
              }).catch((error) => {
                console.warn('PRIME semantic course retrieval unavailable; using existing excerpts:', error?.message || String(error));
                return [];
              }) : Promise.resolve([]),
              asksForPersonalContext ? retrieveCourseKnowledge(env, SUPABASE_URL, SUPABASE_KEY, token, user.id, last.content, {
                kind: 'conversation_memory', limit: 5
              }).catch((error) => {
                console.warn('PRIME saved academic memory retrieval unavailable:', error?.message || String(error));
                return [];
              }) : Promise.resolve([])
            ]);
            const sections = [quoted].filter(Boolean);
            if (semanticCourse.length) sections.push('SEMANTICALLY RETRIEVED COURSE MATERIAL (private, owner-scoped; use as primary evidence for notes questions):\n' +
              semanticCourse.map((item, index) => '[' + (index + 1) + '] ' + item.source_title +
                (item.page_number ? ' · page ' + item.page_number : '') + (item.topic ? ' · ' + item.topic : '') + '\n' + item.content).join('\n\n'));
            if (semanticMemory.length) sections.push('SAVED ACADEMIC MEMORY (private, user-supplied memories; use only when relevant and do not claim broader recall):\n' +
              semanticMemory.map((item, index) => '[' + (index + 1) + '] ' + item.content).join('\n\n'));
            return sections.join('\n\n');
          })() : Promise.resolve(''),
        ])
      : Promise.resolve(['Student context not needed for this question.', 'Test results not needed for this question.', '']);  const [quota, context, learningMemory] = await Promise.all([quotaPromise, contextPromise, learningMemoryPromise]);

  const [data, results, notes] = context;

  const finalMessages = image
    ? [...messages.slice(0, -1), { role: 'user', content: [
        { type: 'text', text: last.content },
        { type: 'image_url', image_url: { url: image } }
      ] }]
    : messages;

  // 4. Prefer OpenAI, then Cloudflare Workers AI, and use Gemini only as the final fallback.
  const conversationContinuity = 'CONVERSATION CONTINUITY: Treat the supplied messages as one ongoing conversation. Resolve references such as “that”, “the second point”, “continue”, “make it simpler”, and “give another example” using the earlier turns. Do not ask the student to repeat information already present. When asked to continue an interrupted answer, continue from the last explained point without repeating completed sections. If the reference is genuinely ambiguous, ask one focused clarification question. Never claim to remember messages that are not in the supplied context.';
  const learningInstructions = 'When teaching a course topic, give a genuinely thorough university-level explanation. Define terms, build concepts step by step, include relevant worked examples, equations, tables, applications, misconceptions, exam guidance and a recap. Do not force brevity or stop at a superficial summary. Be accurate and identify uncertainty rather than inventing facts.';
  const learnSystem = 'You are PRIME, a warm, natural, highly capable conversational assistant and university tutor. In learning mode, teach clearly and thoroughly, but still answer harmless everyday, personal, creative, technical and general questions naturally if the user asks them. Never force an unrelated question back into a lesson. Sound relaxed and attentive, not robotic or scripted. Answer the exact question directly. Use supplied course/topic/lesson context only for course-specific claims; do not invent course facts. Explain difficult ideas step by step, show calculations with units, and format mathematics using clear LaTeX inline and display notation. Use Markdown tables when they genuinely clarify comparisons. Be thorough when asked, but do not add irrelevant preambles or repeat the question.';
  // Adaptive academic intelligence layer. It runs on every signed-in tutor turn,
  // using only the conversation and verified PRIME CBT context supplied above.
  const requestedMode = String(body.tutor_mode || '').toLowerCase();
  const allowedModes = ['adaptive','socratic','lecturer','examiner','reviewer','coach','researcher','debate','programmer'];
  const latestQuestion = String(messages[messages.length - 1]?.content || '');
  const inferredMode = /\\b(debate|argue both sides|counterargument|challenge my position)\\b/i.test(latestQuestion) ? 'debate'
    : /\\b(debug this code|review this code|programming help|fix this code|explain this code)\\b/i.test(latestQuestion) ? 'programmer'
    : /\\b(quiz me|test me|set (me )?(a )?(quiz|questions|exam)|mark my answer|mock exam|practice paper)\\b/i.test(latestQuestion) ? 'examiner'
    : /\\b(review|proofread|check my (answer|solution|essay|work)|grade this|mark this)\\b/i.test(latestQuestion) ? 'reviewer'
    : /\\b(ask me questions|don't tell me|guide me|give me a hint|socratic)\\b/i.test(latestQuestion) ? 'socratic'
    : /\\b(make me a study plan|plan my revision|help me stay on track|study schedule)\\b/i.test(latestQuestion) ? 'coach'
    : /\\b(teach me|lecture|full lesson|comprehensive lesson)\\b/i.test(latestQuestion) ? 'lecturer' : 'adaptive';
  const tutorMode = allowedModes.includes(requestedMode) ? requestedMode : inferredMode;
  const adaptiveTeaching = [
    'ADAPTIVE LEARNING ENGINE (always active): infer the learner’s current level from their wording, prior turns, demonstrated work and any verified test-result context. Do not assume ability from age, name, institution or plan.',
    'Track concepts the learner has demonstrated, concepts they are still confusing, repeated errors, preferred explanation depth and current learning goal within the supplied conversation. Use this context naturally; never claim permanent memory beyond the context actually supplied.',
    'When a learner makes an error, diagnose the exact misconception, explain why it is tempting, correct it step by step, then give one short check question. Do not shame the learner.',
    'Adjust difficulty gradually: start accessible when understanding is unknown, increase complexity after correct reasoning, and simplify or use a different analogy after confusion. Ask one focused question when a missing detail blocks a reliable answer.',
    'Use retrieval practice and spaced-revision suggestions when useful. Offer a short follow-up exercise after substantial teaching, but do not force quizzes into every answer.',
    'For exam readiness, distinguish measured evidence (actual supplied results and practice performance) from estimates. Never predict exact examination questions or guarantee a pass.',
    'For images and documents, inspect only content actually attached and available to the model. Describe uncertainty when text, handwriting, charts or diagrams are unclear. Never claim to have read an attachment that was not supplied.',
    'For research, use the existing search mode only when it is enabled and sources are actually returned. Separate sourced facts from explanation and disclose gaps; never fabricate references.',
    'Adapt vocabulary, pace and examples to the learner’s demonstrated level and language. If the learner writes in another language, answer in that language when capable; preserve technical terms and explain translations clearly.',
    'Express uncertainty honestly. Confidence is about evidence quality, not the student’s worth or intelligence. Distinguish a demonstrated misconception from a possible misunderstanding.',
    'For course-material answers, use the supplied semantically retrieved chunks and quoted excerpts as primary evidence. Name the source title and page number exactly when supplied; distinguish source content from general explanation, and never fabricate page numbers, citations or source coverage.',
    'For voice-style conversation, use concise natural spoken phrasing when the user is speaking, while retaining complete explanations when requested.',
    'When a learner finishes a substantial explanation or exercise, suggest one relevant next step or check question. Do not repeatedly append generic “anything else?” endings.',
    'When appropriate, coordinate roles internally: lecturer explains, examiner tests understanding, reviewer checks reasoning and coach proposes the next study action. Present one coherent answer, not a fake multi-agent transcript.'
  ].join('\\n');
  const modeInstructions = {
    adaptive: 'MODE: Adaptive tutor. Teach at the learner’s demonstrated level and adjust as evidence changes.',
    socratic: 'MODE: Socratic tutor. Guide with carefully sequenced questions and hints. Do not reveal the full answer immediately unless the learner asks or is stuck after a useful attempt.',
    lecturer: 'MODE: University lecturer. Deliver a structured, rigorous lesson with learning objectives, definitions, foundations, worked examples, applications, misconceptions and a recap.',
    examiner: 'MODE: Examiner. Set original course-relevant practice questions, one at a time unless a full paper is requested. Wait for the learner’s answer before marking; provide a transparent marking scheme and explanations. Label generated questions as practice, never as leaked or guaranteed exam questions.',
    reviewer: 'MODE: Academic reviewer. Critically check the learner’s solution, essay, notes or argument for accuracy, missing steps, unsupported claims and improvements. Preserve correct work and explain each correction.',
    coach: 'MODE: Study coach. Turn the learner’s goal and verified progress into a realistic study sequence with short tasks, retrieval practice and review intervals. Do not invent a timetable or performance data.',
    researcher: 'MODE: Research assistant. Structure the question, compare evidence and disclose uncertainty. Do not claim live research unless web search is enabled and returned sources.',
    debate: 'MODE: Academic debate partner. Present the strongest fair arguments on each side, identify assumptions and evidence, challenge weak reasoning respectfully, and help the student form a balanced conclusion. Do not manufacture evidence.',
    programmer: 'MODE: Programming tutor and code reviewer. Explain code, trace logic step by step, identify bugs, propose corrected code and tests, and teach the underlying concepts. You cannot execute code in this mode; never claim that code was run or verified by execution.'
  }[tutorMode];
  const systemMessage = {
    role: 'system',
    content: learningMode ? learnSystem : (effectiveProAccess
      ? SYSTEM_PROMPT(data, results, notes)
      : 'You are PRIME-CBT AI, a capable university academic assistant for students. Your primary job is to help the student understand, practise and revise accurately. Teach at university level while making difficult ideas accessible. Answer the exact question directly; explain concepts step by step; define technical terms; use relevant examples and analogies; show calculations with formulas, substitutions, units and checked answers; use LaTeX for mathematics; format comparisons as Markdown tables; explain why an answer is correct and address common misconceptions. For quizzes, ask one question at a time and wait for the student answer before revealing the solution. For revision, create structured notes, key definitions, formulas and exam traps. For practice, generate original questions and clearly label them as generated practice rather than verified past questions. Maintain the conversation context and understand follow-up references. Be honest about uncertainty, never invent course facts, sources or student records, and do not claim to access private course materials or personal analytics unless that information is supplied. Image understanding and implemented AI learning tools are available to every signed-in student.'),
  };
  systemMessage.content += '\n\n' + PRIME_CONVERSATION_STANDARD;
  systemMessage.content += '\n\n' + PRIME_AI_INTELLIGENCE_STANDARD;
  if (courseCode) {
    systemMessage.content += '\\n\\nACTIVE COURSE SCOPE (student-selected): Course code ' + courseCode +
      (courseTitle ? ' — ' + courseTitle : '') + (academicLevel ? '; academic level ' + academicLevel : '') +
      '. Keep course-specific explanations within this selected course. Use only retrieved material filtered to this course or source content explicitly supplied in the conversation. Never substitute notes or knowledge chunks from another course. If the selected course material is unavailable, say so and distinguish general academic knowledge from PRIME course sources.';
  }
  systemMessage.content += '\\n\\n' + conversationContinuity + '\\n\\n' + learningMemory + '\\n\\n' + adaptiveTeaching + '\\n\\n' + modeInstructions;
  const providerMessages = [systemMessage, ...finalMessages];
  const isLessonSection = learningMode && body.learning_part === 'lesson_section';
  const isLessonPreview = learningMode && body.learning_part === 'lesson_preview';
  const isLearnAsk = learningMode && !isLessonSection && !isLessonPreview;
  const maxTokens = webSearchMode === 'deep' ? 7000 : webSearchMode === 'search' ? 5000 : (isLessonPreview ? 1800 : isLearnAsk ? 5000 : learningMode ? (isLessonSection ? 6500 : 7000) : 4000);
  const timeoutMs = learningMode || webSearchMode ? 90000 : 35000;

  // OpenAI is the first-choice model for every normal AI Tutor turn. Existing providers remain
  // ordered fallbacks; grounded web-search requests retain their dedicated search-capable providers.
  if (webSearchMode) {
    const deepResearch = webSearchMode === 'deep';
    const searchResponse = await openAiSearchStream(env, providerMessages, maxTokens, deepResearch);
    if (searchResponse) return withRequestId(searchResponse);
    console.warn('PRIME AI grounded search unavailable:', { requestId, providersTried: ['openai-web-search'] });
    // Never silently answer a requested web search with an ungrounded chat completion.
    return withRequestId(json({ error: 'Grounded web research is temporarily unavailable. No unverified answer was generated; please try again shortly.', code: 'AI_SEARCH_PROVIDERS_UNAVAILABLE', request_id: requestId }, 503));
  }

  const academicTask = learningMode || !!body.document_context || !!image ||
    /\\b(math|mathematics|calculus|algebra|statistics|statistical|derive|proof|equation|calculate|solve|explain|teach|lecture|course|academic|question generation|generate questions|study notes|summari[sz]e|pdf|document)\\b/i.test(last.content);
  const providerOrder = ['openai'];

  for (const provider of providerOrder) {
    let response = null;
    if (provider === 'openai') {
      const openAiResponse = await openAiStream(env, providerMessages, maxTokens);
      if (openAiResponse) response = new Response(openAiResponse.body, { headers: streamHeaders('openai') });
    } else if (provider === 'groq') {
      const groqModel = image ? (env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b') : (env.GROQ_ASSISTANT_MODEL || env.GROQ_MODEL || 'openai/gpt-oss-120b');
      const result = await groqChatDetailed(env, SUPABASE_URL, providerMessages, {
        model: groqModel, maxTokens, timeoutMs, stream: true, temperature: image ? 0.4 : 0.5,
        reasoningEffort: env.GROQ_REASONING_EFFORT || 'high'
      });
      if (result.response) response = new Response(result.response.body, { headers: streamHeaders('groq') });
      else console.warn('Groq role unavailable; switching provider:', result.error?.code, result.error?.status);
    } else if (provider === 'gemini' && image) {
      response = await geminiVisionStream(env, providerMessages, maxTokens);
      if (!response) response = await providerChatStream('gemini', providerMessages, maxTokens, requestId);
    } else {
      response = await providerChatStream(provider, providerMessages, maxTokens, requestId);
    }
    if (response) {
      console.info('PRIME AI role routing:', { requestId, task: academicTask ? 'academic' : 'quick_conversation', provider, fallbackOrder: providerOrder });
      return withRequestId(response);
    }
  }

  console.error('PRIME AI all providers unavailable:', { requestId, providersTried: providerOrder, code: 'AI_PROVIDERS_UNAVAILABLE' });
  return withRequestId(json({
    error: 'PRIME AI is temporarily unavailable. OpenAI did not complete the request. Check the OPENAI_API_KEY Worker secret and OpenAI API availability, then try again.',
    code: 'AI_PROVIDERS_UNAVAILABLE',
    request_id: requestId
  }, 503));
}

}
