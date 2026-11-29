// Server-side PRIME-CBT Pro entitlement check shared by AI endpoints.
const EXEMPT_EMAIL = "imodumicheal519@gmail.com";

export async function hasPrimeProAccess({ url, publicKey, token, user }) {
  const email = String(user?.email || "").trim().toLowerCase();
  if (email === EXEMPT_EMAIL) return true;

  const response = await fetch(
    url.replace(/\/$/, "") + "/rest/v1/profiles?select=plan,plan_expires_at&id=eq." +
      encodeURIComponent(user.id) + "&limit=1",
    { headers: { apikey: publicKey, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(7000) }
  );
  if (!response.ok) throw new Error("Could not verify PRIME-CBT Pro access (" + response.status + ").");
  const rows = await response.json();
  const profile = rows?.[0];
  const plan = String(profile?.plan || "").trim().toLowerCase();
  if (!["pro", "premium"].includes(plan)) return false;
  if (!profile.plan_expires_at) return true;
  const expires = Date.parse(profile.plan_expires_at);
  return Number.isFinite(expires) && expires > Date.now();
}
