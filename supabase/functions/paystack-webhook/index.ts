import { createClient } from "npm:@supabase/supabase-js@2";
import { sendProPaymentReceipt } from "../_shared/pro-payment-receipt.ts";

const enc = new TextEncoder();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function safeEq(a: string, b: string) {
  if (!/^[0-9a-f]{128}$/.test(a) || !/^[0-9a-f]{128}$/.test(b)) return false;
  let diff = 0;
  for (let i = 0; i < 128; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function hmacHex(secret: string, bytes: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function joinBytes(a: Uint8Array<ArrayBuffer>, b: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0); out.set(b, a.length);
  return out;
}
async function verifyModern(raw: Uint8Array<ArrayBuffer>, header: string, secrets: string[]) {
  const parts = header.split(",").map((x) => x.trim());
  const timestamp = parts.find((x) => x.startsWith("t="))?.slice(2) ?? "";
  if (!/^\d{9,12}$/.test(timestamp)) return false;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(Math.floor(Date.now() / 1000) - seconds) > 300) return false;
  const signatures = parts.filter((x) => x.startsWith("v1=")).map((x) => {
    const value = x.slice(3), split = value.indexOf(":");
    return split > 0 ? value.slice(split + 1).toLowerCase() : "";
  }).filter((x) => /^[0-9a-f]{128}$/.test(x));
  if (!signatures.length || !secrets.length) return false;
  const signed = joinBytes(enc.encode(timestamp + "."), raw);
  for (const secret of secrets) {
    const expected = await hmacHex(secret, signed);
    if (signatures.some((sig) => safeEq(sig, expected))) return true;
  }
  return false;
}

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: modeRow } = await admin.from("admin_settings").select("value").eq("key", "pro_mode").maybeSingle();
  const modeValue = modeRow?.value;
  const configuredMode = typeof modeValue === "string" ? modeValue : String(modeValue ?? "").replace(/^"|"$/g, "");

  if (req.method === "GET") {
    const PSK = configuredMode === "test" ? Deno.env.get("PAYSTACK_TEST_SECRET_KEY") ?? ""
      : configuredMode === "live" ? Deno.env.get("PAYSTACK_SECRET_KEY") ?? "" : "";
    const signingSecrets = (configuredMode === "test"
      ? [Deno.env.get("PAYSTACK_TEST_WEBHOOK_SECRET") ?? "", Deno.env.get("PAYSTACK_TEST_WEBHOOK_SECRET_OLD") ?? ""]
      : [Deno.env.get("PAYSTACK_WEBHOOK_SECRET") ?? "", Deno.env.get("PAYSTACK_WEBHOOK_SECRET_OLD") ?? ""]).filter(Boolean);
    return json({
      ok: true, gateway: "paystack",
      environment: (configuredMode === "test" && PSK.startsWith("sk_test_")) || (configuredMode === "live" && PSK.startsWith("sk_live_")) ? configuredMode : "unconfigured",
      api_key_configured: !!PSK, webhook_signing_secret_configured: signingSecrets.length > 0,
      legacy_signature_fallback: !!PSK,
    });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  const raw = new Uint8Array(await req.arrayBuffer());
  let evt: any;
  try { evt = JSON.parse(new TextDecoder().decode(raw)); }
  catch { return new Response("bad json", { status: 400 }); }
  if (!evt || typeof evt.event !== "string" || !evt.event) return new Response("bad event", { status: 400 });
  const d = evt.data ?? {};
  const ref = d.reference ?? d.transaction_reference ?? d.transaction?.reference ?? null;

  // Prefer the environment recorded with this payment. This lets an older pending
  // live transaction finish safely even after the admin switches checkout to test.
  let paymentMode = configuredMode;
  if (typeof ref === "string") {
    const { data: payment } = await admin.from("pro_payments").select("raw").eq("reference", ref).maybeSingle();
    if (payment?.raw?.gateway_environment === "test" || payment?.raw?.gateway_environment === "live") {
      paymentMode = payment.raw.gateway_environment;
    } else if (payment?.raw?.verify?.domain === "test") {
      paymentMode = "test";
    }
  }
  const PSK = paymentMode === "test" ? Deno.env.get("PAYSTACK_TEST_SECRET_KEY") ?? ""
    : paymentMode === "live" ? Deno.env.get("PAYSTACK_SECRET_KEY") ?? "" : "";
  const signingSecrets = (paymentMode === "test"
    ? [Deno.env.get("PAYSTACK_TEST_WEBHOOK_SECRET") ?? "", Deno.env.get("PAYSTACK_TEST_WEBHOOK_SECRET_OLD") ?? ""]
    : [Deno.env.get("PAYSTACK_WEBHOOK_SECRET") ?? "", Deno.env.get("PAYSTACK_WEBHOOK_SECRET_OLD") ?? ""]).filter(Boolean);
  if (!PSK) return new Response("not configured", { status: 503 });
  if ((paymentMode === "test" && !PSK.startsWith("sk_test_")) || (paymentMode === "live" && !PSK.startsWith("sk_live_"))) {
    return new Response("Paystack key does not match configured mode", { status: 503 });
  }
  const modernHeader = req.headers.get("paystack-signature");
  let signatureValid = false;
  if (modernHeader && signingSecrets.length) {
    signatureValid = await verifyModern(raw, modernHeader, signingSecrets);
  } else {
    // Paystack's legacy signature is an HMAC-SHA512 of the raw request body
    // using the API secret. Keep this fallback until modern signing is enabled.
    const legacyHeader = req.headers.get("x-paystack-signature") ?? "";
    if (legacyHeader) {
      const expected = await hmacHex(PSK, raw);
      signatureValid = safeEq(legacyHeader.toLowerCase(), expected);
    }
  }
  if (!signatureValid) return new Response("invalid signature", { status: 401 });
  const stableId = d.id ?? ref;
  const digest = await crypto.subtle.digest("SHA-256", raw);
  const digestHex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const eventId = `${evt.event}:${stableId ?? digestHex}`;

  const { error: insertError } = await admin.from("payment_webhook_events").insert({
    id: eventId, event: evt.event, reference: ref, payload: evt,
  });
  if (insertError) {
    if (insertError.code !== "23505") return new Response("could not record event", { status: 500 });
    const { data: previous, error: readError } = await admin.from("payment_webhook_events")
      .select("processed_at").eq("id", eventId).maybeSingle();
    if (readError) return new Response("could not inspect event", { status: 500 });
    if (previous?.processed_at) return new Response("duplicate", { status: 200 });
  }

  let eventError: string | null = null;
  try {
    if (evt.event === "charge.success" && ref) {
      const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, {
        headers: { Authorization: `Bearer ${PSK}` },
      });
      const verification = await response.json().catch(() => ({}));
      const verified = verification?.data;
      if (!response.ok || !verification?.status || !verified) throw new Error("paystack_verification_unavailable");
      if (verified.reference !== ref || verified.status !== "success") {
        eventError = "verified_transaction_mismatch";
      } else {
        const { data: finalized, error } = await admin.rpc("finalize_pro_payment", {
          p_reference: ref, p_amount_kobo: verified.amount, p_currency: verified.currency,
          p_channel: verified.channel, p_gateway_response: verified.gateway_response,
          p_raw: { verify: verified, gateway_environment: paymentMode },
        });
        if (error) throw new Error(error.message);
        if (!finalized?.ok) eventError = String(finalized?.reason ?? "payment_not_finalized");
        else await sendProPaymentReceipt(admin, ref, { BREVO_API_KEY: Deno.env.get("BREVO_API_KEY") ?? "", BREVO_SENDER_EMAIL: Deno.env.get("BREVO_SENDER_EMAIL") ?? "", BREVO_SENDER_NAME: Deno.env.get("BREVO_SENDER_NAME") ?? "", SITE_URL: Deno.env.get("SITE_URL") ?? "" });
      }
    } else if (evt.event === "refund.processed" && ref) {
      const { error } = await admin.rpc("record_pro_refund", {
        p_reference: ref, p_refund_id: String(d.id ?? d.refund_reference ?? eventId),
        p_amount_kobo: d.amount ?? 0, p_raw: d,
      });
      if (error) throw new Error(error.message);
    }
  } catch (error) {
    const message = String((error as Error).message ?? error).slice(0, 300);
    await admin.from("payment_webhook_events").update({ error: message }).eq("id", eventId);
    return new Response("processing failed; retry", { status: 500 });
  }

  await admin.from("payment_webhook_events").update({
    processed_at: new Date().toISOString(), error: eventError,
  }).eq("id", eventId);
  return new Response("ok", { status: 200 });
});
