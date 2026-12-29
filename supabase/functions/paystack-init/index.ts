import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const SB = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(SB, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user || !user.email) return json({ error: "unauthorized" }, 401);
  const admin = createClient(SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const body = await req.json().catch(() => ({}));
  const code = String(body.package_code ?? "");
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await admin.from("pro_payments").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
  if ((count ?? 0) >= 8) return json({ error: "rate_limited" }, 429);
  const { data: st } = await userClient.rpc("pro_status");
  const [{ data: modeRow }, { data: liveAllowlistRow }] = await Promise.all([
    admin.from("admin_settings").select("value").eq("key", "pro_mode").maybeSingle(),
    admin.from("admin_settings").select("value").eq("key", "paystack_live_emails").maybeSingle(),
  ]);
  const modeValue = modeRow?.value;
  const globalPaymentMode = typeof modeValue === "string" ? modeValue : String(modeValue ?? "").replace(/^"|"$/g, "");
  const allowlistValue = liveAllowlistRow?.value;
  const liveEmails: string[] = Array.isArray(allowlistValue) ? allowlistValue.map((x) => String(x).trim().toLowerCase())
    : typeof allowlistValue === "string" ? allowlistValue.split(/[,
]/).map((x) => x.trim().toLowerCase()) : [];
  // A narrowly scoped account override can use LIVE while every other student
  // remains on the global TEST mode. The override never grants subscription access.
  const paymentMode = liveEmails.includes(user.email.trim().toLowerCase()) ? "live" : globalPaymentMode;
  const PSK = paymentMode === "test" ? Deno.env.get("PAYSTACK_TEST_SECRET_KEY")
    : paymentMode === "live" ? Deno.env.get("PAYSTACK_SECRET_KEY") : null;
  if (!PSK) return json({ error: "payments_not_configured_for_mode" }, 503);
  if ((paymentMode === "test" && !PSK.startsWith("sk_test_")) ||
      (paymentMode === "live" && !PSK.startsWith("sk_live_"))) {
    return json({ error: "paystack_key_mode_mismatch" }, 503);
  }
  const canChangePlan = !!st?.can_subscribe || (!!st?.is_pro && !st?.is_unlimited && !st?.is_preview);
  if (!canChangePlan) return json({ error: "not_available" }, 403);
  const currentCode = st?.plan_code || null;
  // A Basic account may subscribe directly to either paid tier. Existing paid
  // subscribers can switch only between Pro and Elite; Unlimited is managed
  // administratively and cannot initiate a checkout.
  const allowedNextCodes = currentCode === "pro_1m" ? ["premium_3m"]
    : currentCode === "premium_3m" ? ["pro_1m"]
    : currentCode === "unlimited" ? [] : ["pro_1m", "premium_3m"];
  if (!allowedNextCodes.includes(code)) {
    return json({ error: "invalid_plan_change", message: "Choose an available plan for your current subscription." }, 403);
  }
  const { data: pk } = await admin.from("pro_packages").select("*").eq("code", code).eq("active", true).maybeSingle();
  if (!pk) return json({ error: "invalid_package" }, 400);
  // Elite uses a personal three-month expiry from successful payment.
  await admin.rpc("expire_stale_pro_payments");
  const { data: open } = await admin.from("pro_payments").select("*").eq("user_id", user.id).eq("plan_code", pk.code).in("status", ["initiated", "pending"]).maybeSingle();
  if (open?.raw?.access_code && open.raw?.gateway_environment === paymentMode && open.amount_kobo === pk.price_kobo) {
    return json({ reused: true, reference: open.reference, access_code: open.raw.access_code, authorization_url: open.raw.authorization_url, amount_kobo: open.amount_kobo, package_name: open.package_name, expires_at: open.expires_at });
  }
  if (open) await admin.rpc("mark_pro_payment", { p_reference: open.reference, p_status: "abandoned" });
  const reference = "PCBT_" + crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  const expires_at = new Date(Date.now() + 30 * 60_000).toISOString();
  const site = Deno.env.get("SITE_URL") ?? "https://prime-cbt.name.ng";
  const { error: insErr } = await admin.from("pro_payments").insert({
    user_id: user.id, reference, plan_code: pk.code, months: pk.months, semester_id: null,
    amount_kobo: pk.price_kobo, package_name: pk.name, status: "initiated", currency: "NGN", expires_at,
  });
  if (insErr) return json({ error: "could_not_create_payment" }, 409);
  const r = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: `Bearer ${PSK}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: user.email, amount: pk.price_kobo, currency: "NGN", reference,
      channels: ["card", "bank_transfer", "ussd"],
      // Return to the authenticated Premium route, not the public welcome page.
      // The saved Supabase session remains available for server-side verification.
      callback_url: `${site}/premium.html?payment_ref=${reference}`,
      metadata: { user_id: user.id, package_code: pk.code, app: "prime-cbt" },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.status) {
    await admin.rpc("mark_pro_payment", { p_reference: reference, p_status: "failed", p_gateway_response: String(j.message ?? "init_failed").slice(0, 200) });
    return json({ error: "gateway_error" }, 502);
  }
  await admin.from("pro_payments").update({ status: "pending", raw: { access_code: j.data.access_code, authorization_url: j.data.authorization_url, gateway_environment: paymentMode } }).eq("reference", reference);
  return json({ reference, access_code: j.data.access_code, authorization_url: j.data.authorization_url, amount_kobo: pk.price_kobo, package_name: pk.name, expires_at });
});
