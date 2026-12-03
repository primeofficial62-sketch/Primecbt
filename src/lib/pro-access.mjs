// Server-side PRIME-CBT Pro entitlement check shared by AI endpoints.
// Paid access is determined only by the verified Supabase profile and its expiry.
// Do not hard-code staff/test email exemptions here: the admin's test-email list is
// a UI/rollout allowlist, not a substitute for a paid entitlement.
export async function hasPrimeProAccess({ url, publicKey, token, user }) {
  if (!user?.id) return false;

  const response = await fetch(
    url.replace(/\/$/, "") + "/rest/v1/profiles?select=plan,plan_code,plan_expires_at&id=eq." +
      encodeURIComponent(user.id) + "&limit=1",
    { headers: { apikey: publicKey, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(7000) }
  );
  if (!response.ok) throw new Error("Could not verify PRIME-CBT Pro access (" + response.status + ").");
  const rows = await response.json();
  const profile = rows?.[0];
  const plan = String(profile?.plan || "").trim().toLowerCase();
  const planCode = String(profile?.plan_code || "").trim().toLowerCase();
  if (!["pro", "premium", "elite"].includes(plan) && !["pro_1m", "premium_3m", "elite_3m"].includes(planCode)) return false;
  if (!profile.plan_expires_at) return true;
  const expires = Date.parse(profile.plan_expires_at);
  return Number.isFinite(expires) && expires > Date.now();
}
