// Authenticated, server-verified staged theme rollout for the PRIME CBT student site.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "Authorization" }
});

export async function handleThemeRollout(request, env) {
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const url = String(env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "");
  const token = String(request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!url || !serviceKey) return json({ error: "Theme preview is temporarily unavailable." }, 503);
  if (!token) return json({ enabled: false, mode: "test" }, 200);

  try {
    const authResponse = await fetch(url + "/auth/v1/user", {
      headers: { apikey: serviceKey, Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(10000)
    });
    if (!authResponse.ok) return json({ enabled: false, mode: "test" }, 200);
    const user = await authResponse.json();
    if (!user || !user.id || !user.email) return json({ enabled: false, mode: "test" }, 200);

    const settingsResponse = await fetch(url + "/rest/v1/admin_settings?select=value&key=eq.theme_rollout_mode&limit=1", {
      headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey },
      signal: AbortSignal.timeout(10000)
    });
    if (!settingsResponse.ok) throw new Error("Could not read theme rollout setting.");
    const rows = await settingsResponse.json();
    const storedMode = rows && rows[0] ? String(rows[0].value || "").toLowerCase() : "test";
    const mode = ["off", "test", "live"].includes(storedMode) ? storedMode : "test";
    const email = String(user.email).trim().toLowerCase();
    const enabled = mode === "live" || (mode === "test" && email === "imodumicheal519@gmail.com");
    return json({ enabled, mode }, 200);
  } catch (error) {
    console.error("Theme rollout check failed:", error);
    return json({ enabled: false, mode: "test" }, 200);
  }
}
