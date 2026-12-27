import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

// Student-triggered "check payment status" / callback return. Never trusts the client:
// it asks Paystack server-side, and activation happens only inside finalize_pro_payment.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const SB = Deno.env.get("SUPABASE_URL")!;
  const PSK = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!PSK) return json({ error: "payments_not_configured" }, 503);
  if (!PSK.startsWith("sk_live_")) return json({ error: "live_payments_key_required" }, 503);

  const userClient = createClient(SB, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const admin = createClient(SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { reference } = await req.json().catch(() => ({}));
  if (typeof reference !== "string" || !/^PCBT_[A-Za-z0-9]{10,40}$/.test(reference)) return json({ error: "bad_reference" }, 400);

  const { data: pay } = await admin.from("pro_payments").select("*").eq("reference", reference).eq("user_id", user.id).maybeSingle();
  if (!pay) return json({ error: "not_found" }, 404);

  const view = (p: any, extra: any = {}) => ({
    status: p.status, reference: p.reference, receipt_no: p.receipt_no ?? null, package_name: p.package_name,
    amount_kobo: p.amount_kobo, channel: p.channel, paid_at: p.paid_at, expires_at: p.expires_at, ...extra,
  });
  if (pay.status === "success" || pay.status === "refunded") return json(view(pay));

  if (pay.status === "initiated" || pay.status === "pending") {
    const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${PSK}` },
    });
    const j = await r.json().catch(() => ({}));
    const d = j?.data;
    if (r.ok && j.status && d && d.reference === reference) {
      if (d.status === "success") {
        const { data: fin } = await admin.rpc("finalize_pro_payment", {
          p_reference: reference, p_amount_kobo: d.amount, p_currency: d.currency,
          p_channel: d.channel, p_gateway_response: d.gateway_response, p_raw: { verify: d },
        });
        const { data: fresh } = await admin.from("pro_payments").select("*").eq("reference", reference).single();
        return json(view(fresh, { activated: !!fin?.ok, expires_at_plan: fin?.expires_at ?? null }));
      }
      if (d.status === "failed") await admin.rpc("mark_pro_payment", { p_reference: reference, p_status: "failed", p_gateway_response: d.gateway_response });
      else if (d.status === "abandoned") await admin.rpc("mark_pro_payment", { p_reference: reference, p_status: "abandoned" });
      else await admin.rpc("expire_stale_pro_payments");
    }
  }
  const { data: fresh } = await admin.from("pro_payments").select("*").eq("reference", reference).single();
  return json(view(fresh));
});
