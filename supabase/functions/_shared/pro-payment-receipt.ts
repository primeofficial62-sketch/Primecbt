import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c] as string));

const naira = (kobo: number) => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

function receiptHtml(payment: any, user: any, site: string) {
  const fullName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split("@")[0] || "PRIME CBT student";
  const paid = payment.paid_at ? new Date(payment.paid_at) : new Date();
  const paidText = paid.toLocaleString("en-NG", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Lagos" });
  const expires = payment.expires_at
    ? new Date(payment.expires_at).toLocaleDateString("en-NG", { dateStyle: "long", timeZone: "Africa/Lagos" })
    : "As defined by the active Elite semester";
  const rows = [
    ["Customer", fullName], ["Email", user?.email || "Not available"],
    ["Plan", "PRIME CBT " + (payment.package_name || "Premium")],
    ["Duration", Number(payment.months) === 1 ? "1 month" : Number(payment.months) + " months"],
    ["Payment date", paidText], ["Valid until", expires],
    ["Payment method", payment.channel || "Paystack"], ["Payment provider", "Paystack"],
    ["Transaction reference", payment.reference], ["Receipt number", payment.receipt_no],
    ["Payment status", "PAID · CONFIRMED"], ["Currency", payment.currency || "NGN"],
  ];
  const trs = rows.map(([k,v]) => '<tr><td style="padding:11px 8px;border-bottom:1px solid #24334a;color:#9fb0c5;font-size:13px">'+esc(k)+'</td><td style="padding:11px 8px;border-bottom:1px solid #24334a;color:#f4f8fc;font-size:13px;text-align:right;word-break:break-word">'+esc(v)+'</td></tr>').join("");
  return `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#070d1c;font-family:Arial,Helvetica,sans-serif;color:#f4f8fc">
  <div style="max-width:620px;margin:0 auto;background:#10192b;border:1px solid #263851;border-radius:20px;overflow:hidden">
    <div style="padding:28px 24px;background:linear-gradient(135deg,#31d3a2,#18a981);color:#061b18">
      <div style="font-size:12px;font-weight:800;letter-spacing:3px">PRIME CBT</div>
      <div style="font-size:26px;font-weight:800;margin-top:16px">Payment receipt</div>
      <div style="font-size:13px;margin-top:7px">Your premium upgrade is confirmed.</div>
      <div style="font-size:12px;font-weight:700;margin-top:18px">RECEIPT · ${esc(payment.receipt_no)}</div>
    </div>
    <div style="padding:22px 24px">
      <p style="margin:0 0 18px;color:#c5d1df;line-height:1.6">Hello ${esc(fullName)}, thank you for upgrading. Your PRIME CBT premium access has been activated.</p>
      <table role="presentation" style="width:100%;border-collapse:collapse">${trs}</table>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:20px 0 4px;font-weight:800"><span style="color:#b7c5d5">TOTAL PAID</span><span style="font-size:24px;color:#31d3a2">${naira(payment.amount_kobo)}</span></div>
      <a href="${esc(site)}" style="display:inline-block;margin-top:20px;padding:13px 20px;border-radius:10px;background:#31d3a2;color:#061b18;text-decoration:none;font-weight:800">Continue learning</a>
      <p style="margin:22px 0 0;color:#8494aa;font-size:12px;line-height:1.6">Keep this email as proof of payment. This receipt confirms a successful Paystack transaction. For help, visit PRIME CBT and contact Support &amp; Review.</p>
    </div>
  </div></body></html>`;
}

export async function sendProPaymentReceipt(admin: SupabaseClient, reference: string, env: Record<string, string | undefined>) {
  const { data: claimed, error: claimError } = await admin.rpc("claim_pro_payment_receipt_email", { p_reference: reference });
  if (claimError) throw new Error("Could not reserve receipt email delivery: " + claimError.message);
  const payment = Array.isArray(claimed) ? claimed[0] : claimed;
  if (!payment) {
    const { data: current, error } = await admin.from("pro_payments")
      .select("receipt_email_status,receipt_email_sent_at,status").eq("reference", reference).maybeSingle();
    if (error) throw error;
    return { sent: current?.receipt_email_status === "sent", already_sent: !!current?.receipt_email_sent_at, status: current?.receipt_email_status || "pending" };
  }

  try {
    const brevoKey = env.BREVO_API_KEY || "";
    const senderEmail = env.BREVO_SENDER_EMAIL || "";
    const senderName = env.BREVO_SENDER_NAME || "PRIME CBT";
    if (!brevoKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
      throw new Error("PRIME CBT transactional email configuration is incomplete.");
    }
    const { data: auth, error: authError } = await admin.auth.admin.getUserById(payment.user_id);
    if (authError || !auth?.user?.email) throw new Error("Customer email address is unavailable.");
    const user = auth.user;
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevoKey, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: user.email, name: user.user_metadata?.full_name || user.user_metadata?.name || user.email }],
        subject: "Your PRIME CBT " + (payment.package_name || "Premium") + " payment receipt · " + payment.receipt_no,
        htmlContent: receiptHtml(payment, user, (env.SITE_URL || "https://prime-cbt.name.ng").replace(/\/$/, "")),
      }),
    });
    if (!response.ok) throw new Error("Brevo receipt delivery failed (" + response.status + "): " + (await response.text()).slice(0, 240));
    await admin.from("pro_payments").update({
      receipt_email_status: "sent", receipt_email_sent_at: new Date().toISOString(),
      receipt_email_claimed_at: null, receipt_email_error: null, updated_at: new Date().toISOString(),
    }).eq("reference", reference);
    return { sent: true, status: "sent", email: user.email };
  } catch (error) {
    const message = String((error as Error)?.message || error).slice(0, 500);
    await admin.from("pro_payments").update({
      receipt_email_status: "failed", receipt_email_claimed_at: null,
      receipt_email_error: message, updated_at: new Date().toISOString(),
    }).eq("reference", reference);
    throw error;
  }
}
