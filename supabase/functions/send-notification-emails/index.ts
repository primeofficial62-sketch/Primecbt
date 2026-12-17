// send-notification-emails: emails every in-app notification (admin mass messages, greetings, etc.) through Brevo.
// A DB trigger puts each notification in notification_email_queue; a cron job calls this function every minute.
// Auth: x-cron-secret header (same vault secret as send-daily-email). Respects email_prefs.opted_in / unsubscribe.
import { createClient } from 'npm:@supabase/supabase-js@2'

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const BREVO_KEY = Deno.env.get('BREVO_API_KEY') ?? ''
const SENDER_EMAIL = Deno.env.get('BREVO_SENDER_EMAIL') ?? ''
const SENDER_NAME = Deno.env.get('BREVO_SENDER_NAME') ?? 'PRIME-CBT'
const SITE_URL = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '')

const CONCURRENCY = 8
const BATCH = 120
const TIME_LIMIT_MS = 100_000

const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } })

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

const esc = (s: string) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const P = 'margin:0 0 16px;font-size:16px;color:#111827;line-height:1.6'

function notificationCategory(type: string) {
  if (type === 'connect_group') return 'community'
  if (type === 'exam' || type === 'exam_reminder' || type === 'reminder') return 'exams'
  if (type === 'announcement' || type === 'announcements') return 'announcements'
  return 'study'
}

function buildEmail(title: string, body: string, unsubUrl: string) {
  const paras = String(body ?? '')
    .split(/\n{2,}/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => `<p style="${P}">${esc(t).replace(/\n/g, '<br>')}</p>`)
    .join('\n')
  const btn = SITE_URL
    ? `<p style="margin:24px 0"><a href="${esc(SITE_URL)}" style="background:#1d4ed8;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;display:inline-block">Open PRIME-CBT</a></p>`
    : ''
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f3f4f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;padding:28px;font-family:Arial,Helvetica,sans-serif">
<tr><td>
<p style="margin:0 0 4px;font-size:13px;color:#6b7280;letter-spacing:1px">PRIME-CBT</p>
<h1 style="margin:0 0 16px;font-size:22px;color:#111827;line-height:1.3">${esc(title)}</h1>
${paras}
${btn}
<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px">
<p style="margin:0;font-size:12px;color:#9ca3af;line-height:1.5">You get this email because you joined PRIME-CBT. <a href="${esc(unsubUrl)}" style="color:#9ca3af">Unsubscribe</a></p>
</td></tr></table>
</td></tr></table></body></html>`
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const given = req.headers.get('x-cron-secret') ?? ''
  const { data: secret } = await sb.rpc('get_email_cron_secret')
  if (!secret || !safeEqual(given, String(secret))) return json({ error: 'unauthorized' }, 401)
  if (!BREVO_KEY || !SENDER_EMAIL) return json({ error: 'brevo_not_configured' }, 503)

  const started = Date.now()
  let sent = 0, failed = 0, skipped = 0, claimed = 0
  let lastError = ''

  while (Date.now() - started < TIME_LIMIT_MS) {
    const { data: rows, error } = await sb.rpc('claim_notification_emails', { p_limit: BATCH })
    if (error) return json({ error: 'db_error', detail: error.message, sent, failed, skipped }, 500)
    if (!rows || rows.length === 0) break
    claimed += rows.length

    let next = 0
    const worker = async () => {
      while (next < rows.length) {
        const r = rows[next++]
        // Respect category preferences. This only suppresses outbound email; the in-app inbox is preserved.
        const prefs = r.settings?.community_notifications ?? {}
        const category = notificationCategory(String(r.type || 'info'))
        if (prefs[category] === false) {
          skipped++
          await sb.from('notification_email_queue').update({ status: 'skipped', error: 'category_opted_out' }).eq('id', r.queue_id)
          continue
        }
        // opted out / no email: nothing to send
        if (!r.email) {
          skipped++
          await sb.from('notification_email_queue').update({ status: 'skipped', error: 'no_email_or_unsubscribed' }).eq('id', r.queue_id)
          continue
        }
        const unsubUrl = `${SB_URL}/functions/v1/unsubscribe?t=${r.token}`
        try {
          const res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: { 'api-key': BREVO_KEY, 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({
              sender: { name: SENDER_NAME, email: SENDER_EMAIL },
              to: [{ email: r.email, name: r.full_name || undefined }],
              subject: String(r.title || 'PRIME-CBT').slice(0, 200),
              htmlContent: buildEmail(r.title, r.body, unsubUrl),
              headers: { 'List-Unsubscribe': `<${unsubUrl}>` },
              tags: ['notification', String(r.type || 'info')],
            }),
            signal: AbortSignal.timeout(20000),
          })
          if (!res.ok) throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 200)}`)
          sent++
          await sb.from('notification_email_queue').update({ status: 'sent', sent_at: new Date().toISOString(), error: null }).eq('id', r.queue_id)
        } catch (e) {
          failed++
          lastError = (e as Error).message
          // retry up to 3 attempts, then leave as failed
          await sb.from('notification_email_queue').update({ status: r.attempts >= 3 ? 'failed' : 'pending', error: lastError.slice(0, 300) }).eq('id', r.queue_id)
        }
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker))
    if (rows.length < BATCH) break
  }

  return json({ claimed, sent, failed, skipped, last_error: lastError || undefined })
})
