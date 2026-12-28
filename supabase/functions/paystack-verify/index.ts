import { createClient } from "npm:@supabase/supabase-js@2";
import { sendProPaymentReceipt } from "../_shared/pro-payment-receipt.ts";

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
  const paymentMode = pay.raw?.gateway_environment === "test" || pay.raw?.verify?.domain === "test" ? "test" : "live";
  const PSK = paymentMode === "test" ? Deno.env.get("PAYSTACK_TEST_SECRET_KEY") : Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!PSK) return json({ error: "payments_not_configured_for_payment" }, 503);
  if ((paymentMode === "test" && !PSK.startsWith("sk_test_")) ||
      (paymentMode === "live" && !PSK.startsWith("sk_live_"))) {
    return json({ error: "paystack_key_mode_mismatch" }, 503);
  }

  const view = (p: any, extra: any = {}) => ({
    status: p.status, reference: p.reference, receipt_no: p.receipt_no ?? null, package_name: p.package_name,
    amount_kobo: p.amount_kobo, charged_amount_kobo: p.charged_amount_kobo ?? p.raw?.verify?.amount ?? p.amount_kobo,
    currency: p.currency, channel: p.channel, paid_at: p.paid_at, gateway_environment: p.raw?.gateway_environment ?? (p.raw?.verify?.domain === "test" ? "test" : "live"),
    expires_at: p.expires_at, months: p.months, plan_code: p.plan_code,
    email: user.email, customer_name: user.user_metadata?.full_name || user.user_metadata?.name || user.email,
    receipt_email_status: p.receipt_email_status || "pending", ...extra,
  });
  if (pay.status === "success") {
    let mail: any = { sent: false, status: pay.receipt_email_status || "pending" };
    try {
      mail = await sendProPaymentReceipt(admin, reference, {
        BREVO_API_KEY: Deno.env.get("BREVO_API_KEY") ?? "",
        BREVO_SENDER_EMAIL: Deno.env.get("BREVO_SENDER_EMAIL") ?? "",
        BREVO_SENDER_NAME: Deno.env.get("BREVO_SENDER_NAME") ?? "",
        SITE_URL: Deno.env.get("SITE_URL") ?? "",
      });
    } catch (error) { console.error("Receipt email pending:", (error as Error)?.message || error); }
    const [{ data: fresh }, { data: profile }] = await Promise.all([
      admin.from("pro_payments").select("*").eq("reference", reference).single(),
      admin.from("profiles").select("full_name,plan_expires_at").eq("id", user.id).maybeSingle(),
    ]);
    return json(view(fresh || pay, {
      emailed: !!mail.sent, email: user.email,
      customer_name: profile?.full_name || mail.customer_name || user.user_metadata?.full_name || user.email,
      expires_at_plan: profile?.plan_expires_at || mail.expires_at_plan || null,
      receipt_email_status: mail.receipt_email_status || fresh?.receipt_email_status || "pending",
    }));
  }
  if (pay.status === "refunded") return json(view(pay));

  if (pay.status === "initiated" || pay.status === "pending" || (pay.status === "failed" && pay.gateway_response === "amount_or_currency_mismatch")) {
    const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${PSK}` },
    });
    const j = await r.json().catch(() => ({}));
    const d = j?.data;
    if (r.ok && j.status && d && d.reference === reference) {
      if (d.status === "success") {
        const { data: fin } = await admin.rpc("finalize_pro_payment", {
          p_reference: reference, p_amount_kobo: d.amount, p_currency: d.currency,
          p_channel: d.channel, p_gateway_response: d.gateway_response, p_raw: { verify: d, gateway_environment: paymentMode },
        });
        const { data: fresh } = await admin.from("pro_payments").select("*").eq("reference", reference).single();
        let mail: any = { sent: false, status: "pending" };
        if (fin?.ok && fresh?.status === "success") {
          try {
            mail = await sendProPaymentReceipt(admin, reference, {
              BREVO_API_KEY: Deno.env.get("BREVO_API_KEY") ?? "",
              BREVO_SENDER_EMAIL: Deno.env.get("BREVO_SENDER_EMAIL") ?? "",
              BREVO_SENDER_NAME: Deno.env.get("BREVO_SENDER_NAME") ?? "",
              SITE_URL: Deno.env.get("SITE_URL") ?? "",
            });
          } catch (error) { console.error("Receipt email pending:", (error as Error)?.message || error); mail = { sent: false, status: "failed" }; }
        }
        const [{ data: latest }, { data: profile }] = await Promise.all([
          admin.from("pro_payments").select("*").eq("reference", reference).single(),
          admin.from("profiles").select("full_name,plan_expires_at").eq("id", user.id).maybeSingle(),
        ]);
        return json(view(latest || fresh, {
          activated: !!fin?.ok,
          expires_at_plan: fin?.expires_at || profile?.plan_expires_at || null,
          emailed: !!mail.sent, email: user.email,
          customer_name: profile?.full_name || mail.customer_name || user.user_metadata?.full_name || user.email,
          receipt_email_status: mail.receipt_email_status || latest?.receipt_email_status || "pending",
        }));
      }
      if (d.status === "failed") await admin.rpc("mark_pro_payment", { p_reference: reference, p_status: "failed", p_gateway_response: d.gateway_response });
      else if (d.status === "abandoned") await admin.rpc("mark_pro_payment", { p_reference: reference, p_status: "abandoned" });
      else await admin.rpc("expire_stale_pro_payments");
    }
  }
  const { data: fresh } = await admin.from("pro_payments").select("*").eq("reference", reference).single();
  return json(view(fresh));
});
