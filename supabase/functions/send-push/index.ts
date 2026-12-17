// send-push: trusted server-side Web Push (VAPID) delivery. No Firebase.
// Not callable by end users: requires the x-push-secret header (sent only by DB triggers / trusted jobs).
// The caller passes only {kind, id}; title/body/recipient are loaded from the database here.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const PUSH_SECRET = Deno.env.get('PUSH_WEBHOOK_SECRET')
const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC_KEY')
const VAPID_PRIVATE = Deno.env.get('VAPID_PRIVATE_KEY')
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com'
const MAX_PER_HOUR = 30

const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } })

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

const clip = (s: unknown, n: number) => String(s ?? '').slice(0, n)

function notificationCategory(type: string, kind: 'notification' | 'message') {
  if (kind === 'message' || type === 'connect_group') return 'community'
  if (type === 'exam' || type === 'exam_reminder' || type === 'reminder') return 'exams'
  if (type === 'announcement' || type === 'announcements') return 'announcements'
  return 'study'
}

function isQuietNow(prefs: Record<string, unknown>) {
  if (prefs.quiet_enabled !== true) return false
  const start = typeof prefs.quiet_start === 'string' ? prefs.quiet_start : '22:00'
  const end = typeof prefs.quiet_end === 'string' ? prefs.quiet_end : '07:00'
  const zone = typeof prefs.quiet_timezone === 'string' ? prefs.quiet_timezone : 'UTC'
  if (!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(start) || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(end) || start === end) return false
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())
    const now = parts.find(x => x.type === 'hour')!.value + ':' + parts.find(x => x.type === 'minute')!.value
    return start < end ? now >= start && now < end : now >= start || now < end
  } catch { return false }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const given = req.headers.get('x-push-secret') ?? ''
  if (!PUSH_SECRET || !safeEqual(given, PUSH_SECRET)) return json({ error: 'unauthorized' }, 401)
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return json({ error: 'webpush_not_configured' }, 503)

  try { webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE) } catch {
    return json({ error: 'webpush_config_invalid' }, 503)
  }

  let input: { kind?: string; id?: string }
  try { input = await req.json() } catch { return json({ error: 'bad_json' }, 400) }
  const { kind, id } = input
  if ((kind !== 'notification' && kind !== 'message') || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
    return json({ error: 'bad_request' }, 400)
  }

  // Resolve recipient + content from the database (never from the caller)
  let userId: string, title: string, body: string, url: string, tag: string, notificationType = 'info'
  if (kind === 'notification') {
    const { data } = await sb.from('notifications').select('user_id,title,body,type').eq('id', id).maybeSingle()
    if (!data) return json({ error: 'not_found' }, 404)
    userId = data.user_id; title = clip(data.title, 100); body = clip(data.body, 200); notificationType = data.type || 'info'; url = '/'; tag = `notif-${id}`
  } else {
    const { data } = await sb.from('messages').select('sender_id,receiver_id,content').eq('id', id).maybeSingle()
    if (!data) return json({ error: 'not_found' }, 404)
    const { data: p } = await sb.from('profiles').select('full_name').eq('id', data.sender_id).maybeSingle()
    userId = data.receiver_id
    title = p?.full_name ? clip(`New message from ${p.full_name}`, 100) : 'New message'
    body = clip(data.content, 140)
    url = `/?push=message&from=${data.sender_id}`
    tag = `msg-${data.sender_id}`
  }

  // Dedupe: one push per source row, even if the trigger/webhook retries
  const dedupeKey = `${kind}:${id}`
  const ins = await sb.from('push_log').insert({ dedupe_key: dedupeKey, user_id: userId, kind, status: 'pending' }).select('id').single()
  if (ins.error) {
    return ins.error.code === '23505' ? json({ skipped: 'duplicate' }) : json({ error: 'log_failed' }, 500)
  }
  const logId = ins.data.id
  const finish = (patch: Record<string, unknown>) => sb.from('push_log').update(patch).eq('id', logId)

  // Abuse protection: per-user hourly cap
  const since = new Date(Date.now() - 3600_000).toISOString()
  const { count } = await sb.from('push_log').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).gte('created_at', since).neq('id', logId)
  if ((count ?? 0) >= MAX_PER_HOUR) { await finish({ status: 'rate_limited' }); return json({ skipped: 'rate_limited' }) }

  // Apply the user's category and local quiet-hour preferences. In-app inbox entries remain untouched.
  const { data: profile } = await sb.from('profiles').select('settings').eq('id', userId).maybeSingle()
  const notificationPrefs = (profile?.settings?.community_notifications ?? {}) as Record<string, unknown>
  const category = notificationCategory(notificationType, kind)
  if (notificationPrefs[category] === false) {
    await finish({ status: 'category_opted_out' })
    return json({ skipped: 'category_opted_out', category })
  }
  if (isQuietNow(notificationPrefs)) {
    await finish({ status: 'quiet_hours' })
    return json({ skipped: 'quiet_hours' })
  }

  // Respect push preference (independent of email_prefs)
  const { data: pref } = await sb.from('push_prefs').select('enabled').eq('user_id', userId).maybeSingle()
  if (pref && pref.enabled === false) { await finish({ status: 'opted_out' }); return json({ skipped: 'opted_out' }) }

  const { data: subs } = await sb.from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('user_id', userId)
  if (!subs?.length) { await finish({ status: 'no_devices' }); return json({ skipped: 'no_devices' }) }

  const payload = JSON.stringify({ title, body, url, tag })
  let sent = 0, failed = 0
  const dead: string[] = []
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
        { TTL: 86400, urgency: 'high' },
      )
      sent++
    } catch (e) {
      failed++
      const code = (e as { statusCode?: number }).statusCode
      // 404/410 = subscription expired or revoked: remove it
      if (code === 404 || code === 410) dead.push(s.id)
    }
  }))

  if (dead.length) await sb.from('push_subscriptions').delete().in('id', dead)
  await finish({ status: sent > 0 ? 'sent' : 'failed', sent, failed, removed: dead.length })
  return json({ sent, failed, removed: dead.length })
})
