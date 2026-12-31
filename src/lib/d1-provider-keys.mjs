// Shared D1-backed provider-key pool. API keys never pass through Supabase PostgREST.
const ALLOWED_PROVIDERS = new Set(["gemini","nvidia","xkiro","groq","openai","openrouter","sambanova","cohere","cloudflare"]);
const PATCH_FIELDS = new Set(["enabled","uses","exhausted_until","last_error","last_used"]);
export async function listD1ProviderKeys(env, provider, options = {}) {
  if (!ALLOWED_PROVIDERS.has(String(provider))) throw new Error("Unsupported AI provider key pool.");
  const db = env.DB;
  if (!db || typeof db.prepare !== "function") return [];
  const limit = Math.max(1, Math.min(100, Number(options.limit) || 12));
  const now = new Date().toISOString();
  const cooldown = options.includeCooldown === true ? "" : " AND (exhausted_until IS NULL OR exhausted_until<=?2)";
  const sql = "SELECT id,label,key,provider,uses,exhausted_until,last_error,priority,last_used FROM api_keys WHERE provider=?1 AND enabled=1" + cooldown +
    " ORDER BY priority ASC,(last_used IS NOT NULL) ASC,last_used ASC LIMIT " + limit;
  const result = options.includeCooldown === true
    ? await db.prepare(sql).bind(provider).all()
    : await db.prepare(sql).bind(provider, now).all();
  return result.results || [];
}
export async function updateD1ProviderKey(env, key, patch = {}) {
  if (!key?.id || !env.DB || typeof env.DB.prepare !== "function") return false;
  const entries = Object.entries(patch).filter(([name]) => PATCH_FIELDS.has(name));
  if (!entries.length) return false;
  await env.DB.prepare("UPDATE api_keys SET " + entries.map(([name]) => name + "=?").join(",") + " WHERE id=?")
    .bind(...entries.map(([, value]) => value), key.id).run();
  return true;
}
