import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c] as string));

const naira = (kobo: number) => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

function receiptHtml(payment: any, customer: any, site: string) {
  const isTest = payment.raw?.gateway_environment === "test" || payment.raw?.verify?.domain === "test";
  const paid = payment.paid_at ? new Date(payment.paid_at) : new Date();
  const paidText = paid.toLocaleString("en-NG", {
    dateStyle: "long", timeStyle: "short", timeZone: "Africa/Lagos",
  }) + " WAT";
  const expires = customer.plan_expires_at
    ? new Date(customer.plan_expires_at).toLocaleDateString("en-NG", {
      dateStyle: "long", timeZone: "Africa/Lagos",
    })
    : "See your PRIME CBT account";
  const rows = [
    ["Customer", customer.full_name || customer.email],
    ["Email", customer.email],
    ["Plan", "PRIME CBT " + (payment.package_name || "Premium")],
    ["Duration", Number(payment.months) === 1 ? "1 month" : Number(payment.months) + " months"],
    ["Payment date", paidText],
    ["Valid until", expires],
    ["Payment method", payment.channel || "Not supplied by gateway"],
    ["Payment provider", "Paystack"],
    ["Transaction reference", payment.reference],
    ["Receipt number", payment.receipt_no],
    ["Payment status", "PAID · CONFIRMED"],
    ["Environment", isTest ? "TEST MODE · No real money charged" : "LIVE"],
    ["Plan amount", naira(payment.amount_kobo)],
    ...(Number(payment.charged_amount_kobo || payment.amount_kobo) > Number(payment.amount_kobo) ? [["Gateway fee", naira(Number(payment.charged_amount_kobo) - Number(payment.amount_kobo))]] : []),
    ["Currency", payment.currency || "NGN"],
  ];
  const trs = rows.map(([k, v]) =>
    '<tr><td style="padding:11px 8px;border-bottom:1px solid #24334a;color:#9fb0c5;font-size:13px">' +
    esc(k) + '</td><td style="padding:11px 8px;border-bottom:1px solid #24334a;color:#f4f8fc;font-size:13px;text-align:right;word-break:break-word">' +
    esc(v) + '</td></tr>'
  ).join("");
  return `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#070d1c;font-family:Arial,Helvetica,sans-serif;color:#f4f8fc">
  <div style="max-width:620px;margin:0 auto;background:#10192b;border:1px solid #263851;border-radius:20px;overflow:hidden">
    <div style="padding:28px 24px;background:linear-gradient(135deg,#31d3a2,#18a981);color:#061b18">
      <div style="font-size:12px;font-weight:800;letter-spacing:3px">PRIME CBT</div>
      <div style="font-size:26px;font-weight:800;margin-top:16px">Payment receipt</div>
      <div style="font-size:13px;margin-top:7px">${isTest ? "TEST MODE · No real money was charged." : "Your premium upgrade is confirmed."}</div>
      <div style="font-size:12px;font-weight:700;margin-top:18px">RECEIPT · ${esc(payment.receipt_no)}</div>
    </div>
    <div style="padding:22px 24px">
      <p style="margin:0 0 18px;color:#c5d1df;line-height:1.6">Hello ${esc(customer.full_name || customer.email)}, thank you for upgrading. Your PRIME CBT premium access has been activated.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse">${trs}</table>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:20px 0 4px;font-weight:800"><span style="color:#b7c5d5">TOTAL PAID</span><span style="font-size:24px;color:#31d3a2">${naira(payment.charged_amount_kobo || payment.amount_kobo)}</span></div>
      <a href="${esc(site)}" style="display:inline-block;margin-top:20px;padding:13px 20px;border-radius:10px;background:#31d3a2;color:#061b18;text-decoration:none;font-weight:800">Continue learning</a>
      <p style="margin:22px 0 0;color:#8494aa;font-size:12px;line-height:1.6">Keep this email as proof of payment. This receipt confirms a successful Paystack transaction. For help, visit PRIME CBT and contact Support &amp; Review.</p>
    </div>
  </div></body></html>`;
}

export async function sendProPaymentReceipt(
  admin: SupabaseClient,
  reference: string,
  env: Record<string, string | undefined>,
) {
  const { data: existing, error: readError } = await admin.from("pro_payments")
    .select("reference,user_id,plan_code,package_name,months,amount_kobo,charged_amount_kobo,currency,channel,paid_at,receipt_no,status,receipt_email_status,receipt_email_sent_at,verified_at,raw")
    .eq("reference", reference).maybeSingle();
  if (readError) throw readError;
  const verified = existing?.raw?.verify;
  // A database status alone is not enough to authorize an emailed receipt.
  // Require the saved Paystack verification evidence and matching requested plan amount.
  if (!existing || existing.status !== "success" || !existing.verified_at || !existing.paid_at ||
      !existing.receipt_no || verified?.status !== "success" || verified?.reference !== reference ||
      Number(verified?.requested_amount ?? verified?.amount) !== Number(existing.amount_kobo) ||
      String(verified?.currency || "").toUpperCase() !== String(existing.currency || "NGN").toUpperCase()) {
    return { sent: false, status: "not_paid" };
  }

  const customerFor = async () => {
    const [{ data: auth, error: authError }, { data: profile, error: profileError }] = await Promise.all([
      admin.auth.admin.getUserById(existing.user_id),
      admin.from("profiles").select("full_name,plan_expires_at").eq("id", existing.user_id).maybeSingle(),
    ]);
    if (authError) throw authError;
    if (profileError) throw profileError;
    return {
      email: auth?.user?.email || "",
      full_name: profile?.full_name || auth?.user?.user_metadata?.full_name ||
        auth?.user?.user_metadata?.name || auth?.user?.email?.split("@")[0] || "PRIME CBT student",
      plan_expires_at: profile?.plan_expires_at || null,
    };
  };

  if (existing.receipt_email_sent_at) {
    const customer = await customerFor();
    return { sent: true, already_sent: true, status: "sent", receipt_email_status: "sent", email: customer.email, customer_name: customer.full_name, expires_at_plan: customer.plan_expires_at };
  }

  const { data: claimed, error: claimError } = await admin.rpc("claim_pro_payment_receipt_email", {
    p_reference: reference,
  });
  if (claimError) throw new Error("Could not reserve receipt email delivery: " + claimError.message);
  const payment = Array.isArray(claimed) ? claimed[0] : claimed;
  if (!payment) {
    const [{ data: current, error }, customer] = await Promise.all([
      admin.from("pro_payments").select("receipt_email_status,receipt_email_sent_at").eq("reference", reference).maybeSingle(),
      customerFor(),
    ]);
    if (error) throw error;
    return {
      sent: !!current?.receipt_email_sent_at,
      already_sent: !!current?.receipt_email_sent_at,
      status: current?.receipt_email_status || "pending",
      email: customer.email,
      customer_name: customer.full_name,
      expires_at_plan: customer.plan_expires_at,
      receipt_email_status: current?.receipt_email_status || "pending",
    };
  }

  try {
    const brevoKey = env.BREVO_API_KEY || "";
    const senderEmail = env.BREVO_SENDER_EMAIL || "";
    const senderName = env.BREVO_SENDER_NAME || "PRIME CBT";
    if (!brevoKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
      throw new Error("PRIME CBT transactional email configuration is incomplete.");
    }
    const customer = await customerFor();
    if (!customer.email) throw new Error("Customer email address is unavailable.");

    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevoKey, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: customer.email, name: customer.full_name }],
        subject: ((existing.raw?.gateway_environment === "test" || existing.raw?.verify?.domain === "test") ? "[TEST] " : "") + "Your PRIME CBT " + (payment.package_name || "Premium") + " payment receipt · " + payment.receipt_no,
        htmlContent: receiptHtml(payment, customer, (env.SITE_URL || "https://prime-cbt.name.ng").replace(/\/$/, "")),
        tags: ["prime-cbt", "payment-receipt"],
      }),
    });
    if (!response.ok) {
      throw new Error("Brevo receipt delivery failed (" + response.status + "): " + (await response.text()).slice(0, 240));
    }
    await admin.from("pro_payments").update({
      receipt_email_status: "sent",
      receipt_email_sent_at: new Date().toISOString(),
      receipt_email_claimed_at: null,
      receipt_email_error: null,
      updated_at: new Date().toISOString(),
    }).eq("reference", reference);
    return { sent: true, status: "sent", receipt_email_status: "sent", email: customer.email, customer_name: customer.full_name, expires_at_plan: customer.plan_expires_at };
  } catch (error) {
    const message = String((error as Error)?.message || error).slice(0, 500);
    await admin.from("pro_payments").update({
      receipt_email_status: "failed",
      receipt_email_claimed_at: null,
      receipt_email_error: message,
      updated_at: new Date().toISOString(),
    }).eq("reference", reference);
    throw error;
  }
}
