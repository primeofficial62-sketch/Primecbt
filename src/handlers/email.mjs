// Cloudflare Worker handler for /api/email.
// Uses Supabase Auth/PostgREST HTTP APIs and Brevo; no Vercel or Node runtime.
const INACTIVE_DAYS = 2;
const REASONS = [
  "Practice with real CBT-style questions so exam hall interface feels familiar, not scary.",
  "Instant scoring and corrections show you exactly what to fix before the real exam.",
  "Your leaderboard rank and achievements keep you motivated to study every day.",
  "Past questions and study materials for your courses are all in one place.",
  "The AI Study Assistant explains hard topics in simple terms, any time you need it.",
  "Just 20 minutes of daily practice beats one all-night cram session.",
  "Download your results as PDF and track your improvement over time."
];

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

const html = (body, status = 200) => new Response(body, {
  status,
  headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
});

const esc = (value) => String(value).replace(/[&<>"]/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
}[c]));

function config(env) {
  return {
    url: (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, ""),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || "",
    site: (env.SITE_URL || "https://prime-cbt.name.ng").replace(/\/$/, ""),
    from: "PRIME CBT <primeofficial62@gmail.com>",
    cronSecret: env.CRON_SECRET || "",
    brevoKey: env.BREVO_API_KEY || ""
  };
}

async function sbFetch(cfg, path, init = {}) {
  const response = await fetch(cfg.url + path, {
    method: init.method || "GET",
    headers: {
      apikey: cfg.serviceKey,
      Authorization: "Bearer " + cfg.serviceKey,
      "Content-Type": "application/json",
      ...(init.headers || {})
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    throw new Error((data && (data.message || data.msg)) || ("Supabase request failed (" + response.status + ")"));
  }
  return data;
}

async function hmac(uid, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(uid)));
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

const nameOf = (user) =>
  (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) ||
  (user.email ? user.email.split("@")[0] : "Champ");

function layout(cfg, secret, { title, intro, bullets, cta, ctaUrl, uid }) {
  const unsub = cfg.site + "/api/email?action=unsubscribe&u=" +
    encodeURIComponent(uid) + "&t=" + encodeURIComponent(secret);
  const list = bullets && bullets.length
    ? '<ul style="padding-left:18px;margin:16px 0;color:#cbd5e1;line-height:1.6">' +
      bullets.map((item) => "<li>" + esc(item) + "</li>").join("") + "</ul>"
    : "";
  return `<!doctype html><html><body style="margin:0;background:#060b1a;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:28px 20px">
  <div style="background:#0f172a;border:1px solid #334155;border-radius:16px;padding:28px">
    <div style="font-size:13px;letter-spacing:2px;color:#34d399;font-weight:bold">PRIME CBT</div>
    <h1 style="color:#f1f5f9;font-size:22px;margin:14px 0 10px">${esc(title)}</h1>
    <p style="color:#cbd5e1;line-height:1.6;margin:0">${intro}</p>
    ${list}
    <a href="${ctaUrl}" style="display:inline-block;margin-top:12px;background:#10b981;color:#052e1b;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">${esc(cta)}</a>
  </div>
  <p style="color:#64748b;font-size:12px;text-align:center;margin-top:18px">
    You get this because you have a PRIME CBT account.
    <a href="${unsub}" style="color:#64748b">Unsubscribe</a>
  </p>
</div></body></html>`;
}

async function welcomeMail(cfg, user) {
  const secret = await hmac(user.id, cfg.cronSecret);
  return {
    subject: "Welcome to PRIME CBT, " + nameOf(user) + "!",
    html: layout(cfg, secret, {
      uid: user.id,
      title: "Welcome aboard, " + nameOf(user) + "!",
      intro: "You just joined the smartest way to prepare for your exams. Here is what you can do right now:",
      bullets: [
        "Take timed CBT practice tests for your courses",
        "Get instant results with corrections",
        "Use the AI Study Assistant when you are stuck",
        "Climb the leaderboard and unlock achievements"
      ],
      cta: "Start your first practice",
      ctaUrl: cfg.site
    })
  };
}

async function dailyMail(cfg, user, daysAway) {
  const day = Math.floor(Date.now() / 86400000);
  const reason = REASONS[day % REASONS.length];
  const name = nameOf(user);
  const secret = await hmac(user.id, cfg.cronSecret);
  if (daysAway >= INACTIVE_DAYS) {
    return {
      subject: name + ", your exams are not waiting. Come practice!",
      html: layout(cfg, secret, {
        uid: user.id,
        title: "We miss you, " + name,
        intro: "You have not practised on PRIME CBT for " + daysAway +
          " days. A short session today keeps your momentum alive.<br><br><b style=\"color:#f1f5f9\">Why PRIME CBT?</b> " + esc(reason),
        cta: "Practice for 10 minutes",
        ctaUrl: cfg.site
      })
    };
  }
  return {
    subject: "Good morning " + name + "! Ready to ace it today?",
    html: layout(cfg, secret, {
      uid: user.id,
      title: "Good morning, " + name + "!",
      intro: "A new day, a new chance to level up.<br><br><b style=\"color:#f1f5f9\">Why PRIME CBT?</b> " + esc(reason),
      cta: "Start today's practice",
      ctaUrl: cfg.site
    })
  };
}

function brevoSender(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/^(.*?)\s*<([^<>]+)>$/);
  const email = match ? match[2].trim() : raw;
  const name = match ? match[1].trim() : "PRIME CBT";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { name: name || "PRIME CBT", email };
}

async function sendBatch(cfg, messages) {
  const sender = brevoSender(cfg.from);
  if (!cfg.brevoKey || !sender) throw new Error("Brevo transactional email is not configured");

  // Brevo's transactional endpoint accepts one message per request.
  // Daily bulk student email is disabled, so this is normally a single welcome email.
  for (const message of messages) {
    const recipients = (Array.isArray(message.to) ? message.to : [message.to])
      .map((item) => typeof item === "string" ? { email: item } : item)
      .filter((item) => item && item.email);
    if (!recipients.length) continue;
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": cfg.brevoKey,
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        sender,
        to: recipients,
        subject: message.subject,
        htmlContent: message.html
      })
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      console.error("Brevo transactional email failed:", response.status, detail);
      throw new Error("Brevo could not send the transactional email.");
    }
  }
}

async function listAllUsers(cfg) {
  const users = [];
  for (let page = 1; ; page++) {
    const result = await sbFetch(cfg, "/auth/v1/admin/users?page=" + page + "&per_page=1000");
    const batch = result && Array.isArray(result.users) ? result.users : [];
    users.push(...batch);
    if (batch.length < 1000) break;
  }
  return users;
}

async function listAllPrefs(cfg) {
  const prefs = [];
  for (let offset = 0; ; offset += 1000) {
    const batch = await sbFetch(cfg,
      "/rest/v1/email_prefs?select=user_id,opted_out,last_seen&limit=1000&offset=" + offset
    ) || [];
    prefs.push(...batch);
    if (batch.length < 1000) break;
  }
  return prefs;
}

export async function handleEmail(request, env) {
  const cfg = config(env);
  const url = new URL(request.url);
  const action = url.searchParams.get("action");

  if (!cfg.url || !cfg.serviceKey) return json({ error: "Email service is not configured." }, 500);
  if (!cfg.cronSecret) return json({ error: "Email service is not configured." }, 500);

  try {
    if (action === "ping" && request.method === "POST") {
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "unauthorized" }, 401);
      const authResponse = await fetch(cfg.url + "/auth/v1/user", {
        headers: { apikey: cfg.serviceKey, Authorization: "Bearer " + token }
      });
      const authData = await authResponse.json().catch(() => ({}));
      if (!authResponse.ok || !authData.id) return json({ error: "unauthorized" }, 401);
      const user = authData;

      const existing = await sbFetch(cfg,
        "/rest/v1/email_prefs?select=*&user_id=eq." + encodeURIComponent(user.id) + "&limit=1"
      );
      const pref = existing && existing[0] || null;
      const firstTime = !pref || !pref.welcomed;

      const lastSeen = new Date().toISOString();
      if (firstTime && user.email && !(pref && pref.opted_out)) {
        // Mark welcome as sent only after Brevo confirms delivery.
        if (!cfg.brevoKey || !brevoSender(cfg.from)) {
          await sbFetch(cfg, "/rest/v1/email_prefs?on_conflict=user_id", {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
            body: { user_id: user.id, last_seen: lastSeen }
          });
          return json({ ok: true, welcomed: false, email_pending: true });
        }
        const mail = await welcomeMail(cfg, user);
        await sendBatch(cfg, [{ to: [user.email], subject: mail.subject, html: mail.html }]);
        await sbFetch(cfg, "/rest/v1/email_prefs?on_conflict=user_id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: { user_id: user.id, welcomed: true, last_seen: lastSeen }
        });
        return json({ ok: true, welcomed: true });
      }

      await sbFetch(cfg, "/rest/v1/email_prefs?on_conflict=user_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: { user_id: user.id, welcomed: true, last_seen: lastSeen }
      });
      return json({ ok: true, welcomed: false });
    }

    if (action === "unsubscribe" && request.method === "GET") {
      const uid = url.searchParams.get("u");
      const token = url.searchParams.get("t");
      if (!uid || !token || !constantTimeEqual(token, await hmac(uid, cfg.cronSecret))) {
        return html("Invalid link", 400);
      }
      await sbFetch(cfg, "/rest/v1/email_prefs?on_conflict=user_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: { user_id: uid, opted_out: true }
      });
      return html('<body style="font-family:Arial;text-align:center;padding:60px;background:#060b1a;color:#f1f5f9"><h2>You are unsubscribed</h2><p>You will no longer get daily emails from PRIME CBT.</p></body>');
    }

    if (action === "daily" && request.method === "GET") {
      if (request.headers.get("authorization") !== "Bearer " + cfg.cronSecret) {
        return json({ error: "unauthorized" }, 401);
      }
      // Daily student email is intentionally disabled to conserve provider quota.
      // Daily study tips are delivered as in-site notifications by /api/daily-nudge.
      return json({ ok: true, disabled: true, channel: "in_app" });
      /* Legacy batch sender retained temporarily for rollback reference.
      const users = await listAllUsers(cfg);
      const prefs = await listAllPrefs(cfg);
      const prefMap = new Map(prefs.map((pref) => [pref.user_id, pref]));
      const now = Date.now();
      const messages = [];
      for (const user of users) {
        if (!user.email || (!user.email_confirmed_at && !user.confirmed_at)) continue;
        const pref = prefMap.get(user.id);
        if (pref && pref.opted_out) continue;
        const lastActive = new Date(
          (pref && pref.last_seen) || user.last_sign_in_at || user.created_at
        ).getTime();
        const daysAway = Math.floor((now - lastActive) / 86400000);
        const mail = await dailyMail(cfg, user, daysAway);
        messages.push({ from: cfg.from, to: [user.email], subject: mail.subject, html: mail.html });
      }
      await sendBatch(cfg, messages);
      return json({ ok: true, sent: messages.length });
      */
    }

    return json({ error: "unknown action" }, 400);
  } catch (error) {
    console.error("email handler failed:", error?.message || String(error));
    return json({ error: "server error" }, 500);
  }
}
