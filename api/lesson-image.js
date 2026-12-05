import { getPrimePremiumAccess } from "../src/lib/pro-access.mjs";

export default function createLessonImageHandler(env) {
  const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
  return async function handler(request) {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
    if (!token) return json({ error: "Please sign in to generate lesson illustrations." }, 401);
    const supabaseUrl = env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co";
    const supabaseKey = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
    try {
      const [who, premium] = await Promise.all([
        fetch(supabaseUrl + "/auth/v1/user", { headers: { apikey: supabaseKey, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(7000) }),
        getPrimePremiumAccess({ url: supabaseUrl, publicKey: supabaseKey, token })
      ]);
      if (!who.ok) return json({ error: "Your session has expired. Please sign in again." }, 401);
      if (premium?.launch_mode === "live" && !(premium?.has_premium_access === true && premium?.feature_flags?.learn_full_lessons === true)) {
        return json({ error: "Full lesson illustrations are available with PRIME Premium." }, 403);
      }
    } catch (error) {
      console.error("Lesson image access check:", error?.message || String(error));
      return json({ error: "We couldn't verify access to lesson illustrations. Please try again." }, 503);
    }
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt || prompt.length > 1400) return json({ error: "The illustration description is missing or too long." }, 400);
    const key = env.OPENAI_API_KEY;
    if (!key) return json({ error: "Lesson image generation is not configured on the server yet." }, 503);
    try {
      const response = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: env.OPENAI_IMAGE_MODEL || "gpt-image-1",
          prompt: "Create one scientifically accurate, high-quality university textbook illustration. Clean professional educational visual, anatomically and scientifically accurate, uncluttered composition, clear visual hierarchy, neutral light background, no watermark, no decorative text, no labels or lettering. Subject: " + prompt,
          size: "1024x1024",
          quality: "medium",
          output_format: "webp",
          n: 1
        }),
        signal: AbortSignal.timeout(90000)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        console.error("OpenAI lesson image error:", response.status, result?.error?.message || "");
        return json({ error: "The illustration service is temporarily unavailable. Please try again later." }, response.status === 429 ? 429 : 502);
      }
      const encoded = result?.data?.[0]?.b64_json;
      if (!encoded) return json({ error: "The illustration service returned no image." }, 502);
      return json({ image: "data:image/webp;base64," + encoded });
    } catch (error) {
      console.error("Lesson image generation failed:", error?.message || String(error));
      return json({ error: "The illustration took too long to generate. Please try again." }, 504);
    }
  };
}
