// Server-side PRIME-CBT Premium access check shared by premium endpoints.
// Public subscribers are checked against their verified profile entitlement.
// Private preview access is granted only by the server-side allowlist and only
// while Premium Launch is in PRIVATE mode. User-editable metadata is never trusted.
export async function getPrimePremiumAccess({ url, publicKey, token }) {
  const response = await fetch(
    url.replace(/\/$/, "") + "/rest/v1/rpc/premium_access_status",
    {
      method: "POST",
      headers: {
        apikey: publicKey,
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: "{}",
      signal: AbortSignal.timeout(7000)
    }
  );
  if (!response.ok) {
    throw new Error("Could not verify PRIME-CBT Premium access (" + response.status + ").");
  }
  return await response.json();
}

export async function hasPrimeProAccess({ url, publicKey, token, user, feature }) {
  if (!user?.id) return false;
  const status = await getPrimePremiumAccess({ url, publicKey, token });
  if (status?.has_premium_access !== true) return false;
  if (feature && status?.feature_flags?.[feature] !== true) return false;
  return true;
}
