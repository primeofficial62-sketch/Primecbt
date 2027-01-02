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
    publicKey: env.SUPABASE_AUTH_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "",
    DB: env.DB,
    site: (env.SITE_URL || "https://prime-cbt.name.ng").replace(/\/$/, ""),
    from: "PRIME CBT <primeofficial62@gmail.com>",
    cronSecret: env.CRON_SECRET || "",
    brevoKey: env.BREVO_API_KEY || "",
    staffNotifyEmail: env.STAFF_APPLICATION_NOTIFY_EMAIL || ""
  };
}

async function d1Fetch(cfg,path,init={}) {
  const [resource,query=""]=String(path||"").split("?");
  const params=new URLSearchParams(query),method=String(init.method||"GET").toUpperCase(),body=init.body||{};
  const db=cfg.DB;
  if(!db||typeof db.prepare!=="function")throw new Error("D1 email storage is not configured.");
  if(resource==="/d1/email_prefs"){
    const userId=params.get("user_id")?.replace(/^eq\./,"");
    if(method==="GET"){
      if(userId){const row=await db.prepare("SELECT user_id,opted_out,welcomed,last_seen FROM email_prefs WHERE user_id=? LIMIT 1").bind(userId).first();return row?[row]:[];}
      const limit=Math.min(1000,Math.max(1,Number(params.get("limit"))||1000)),offset=Math.max(0,Number(params.get("offset"))||0);
      const rows=await db.prepare("SELECT user_id,opted_out,welcomed,last_seen FROM email_prefs ORDER BY last_seen DESC LIMIT ? OFFSET ?").bind(limit,offset).all();
      return rows.results||[];
    }
    if(method==="POST"){
      const id=String(body.user_id||"");if(!id)throw new Error("Email preference owner is required.");
      const current=await db.prepare("SELECT opted_out,welcomed,last_seen FROM email_prefs WHERE user_id=? LIMIT 1").bind(id).first();
      const optedOut=body.opted_out===undefined?Number(current?.opted_out||0):Number(!!body.opted_out);
      const welcomed=body.welcomed===undefined?Number(current?.welcomed||0):Number(!!body.welcomed);
      const lastSeen=body.last_seen===undefined?(current?.last_seen||null):body.last_seen;
      await db.prepare("INSERT INTO email_prefs (user_id,opted_out,welcomed,last_seen,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET opted_out=excluded.opted_out,welcomed=excluded.welcomed,last_seen=excluded.last_seen,updated_at=excluded.updated_at")
        .bind(id,optedOut,welcomed,lastSeen,new Date().toISOString()).run();
      return [];
    }
  }
  if(resource==="/d1/staff_role_applications"){
    const id=params.get("id")?.replace(/^eq\./,"");
    if(method==="GET"){
      if(id){const row=await db.prepare("SELECT * FROM staff_role_applications WHERE id=? LIMIT 1").bind(id).first();if(!row)return[];return[{...row,requested_course_ids:parseJsonField(row.requested_course_ids_json,[]),requested_course_names:parseJsonField(row.requested_course_names_json,[])}];}
      const pending=params.get("status")==="eq.pending"&&params.get("notification_sent_at")==="is.null";
      if(pending){
        const created=params.get("created_at")?.replace(/^lt\./,""),updated=params.get("updated_at")?.replace(/^lt\./,"");
        const rows=await db.prepare("SELECT id,user_id,notification_error FROM staff_role_applications WHERE status='pending' AND notification_sent_at IS NULL AND created_at<? AND updated_at<? ORDER BY created_at ASC LIMIT 10").bind(created,updated).all();
        return rows.results||[];
      }
    }
    if(method==="PATCH"&&id){
      const allowed=["notification_sent_at","notification_error","updated_at"];
      const sets=[],values=[];
      for(const key of allowed)if(Object.prototype.hasOwnProperty.call(body,key)){sets.push(key+"=?");values.push(body[key]);}
      if(sets.length)await db.prepare("UPDATE staff_role_applications SET "+sets.join(",")+" WHERE id=?").bind(...values,id).run();
      return [];
    }
  }
  if(resource==="/d1/profiles"&&method==="GET"){
    const id=params.get("id")?.replace(/^eq\./,"");
    if(!id)return[];
    const row=await db.prepare("SELECT phone_number,matriculation_number,department_id,institution_id,metadata_json FROM student_profiles WHERE auth_user_id=? LIMIT 1").bind(id).first();
    if(!row)return[];
    const meta=parseJsonField(row.metadata_json,{});
    const [department,institution]=await Promise.all([
      row.department_id?db.prepare("SELECT name FROM departments WHERE id=? LIMIT 1").bind(row.department_id).first():null,
      row.institution_id?db.prepare("SELECT name FROM institutions WHERE id=? LIMIT 1").bind(row.institution_id).first():null
    ]);
    return[{phone:row.phone_number,whatsapp:meta.whatsapp||null,student_id:row.matriculation_number,department:department?.name||null,college:institution?.name||null}];
  }
  if(resource==="/d1/department_courses"&&method==="GET"){
    const raw=params.get("id")||"",ids=raw.startsWith("in.(")?raw.slice(3,-1).split(",").map(decodeURIComponent):[];
    if(!ids.length)return[];
    const rows=await db.prepare("SELECT id,course_code,title FROM courses WHERE id IN ("+ids.map(()=>"?").join(",")+")").bind(...ids).all();
    return(rows.results||[]).map(row=>({id:row.id,course_code:row.course_code,course_title:row.title,level:null,semester:null}));
  }
  throw new Error("Unsupported D1 email data operation: "+resource);
}
function parseJsonField(value,fallback){try{return value==null?fallback:JSON.parse(value);}catch{return fallback;}}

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

async function sendStaffApplicationNotice(cfg, applicationId, expectedUserId) {
  const rows = await d1Fetch(cfg,
    "/d1/staff_role_applications?select=id,user_id,requested_role,applicant_name,applicant_email,applicant_student_id,department,requested_course_ids,requested_course_names,status,created_at,notification_sent_at&id=eq." +
    encodeURIComponent(applicationId) + "&limit=1"
  );
  const application = rows && rows[0];
  if (!application || application.status !== "pending" || (expectedUserId && application.user_id !== expectedUserId)) {
    throw new Error("Pending staff application not found.");
  }
  if (application.notification_sent_at) return { already_sent: true };
  if (!cfg.staffNotifyEmail || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(cfg.staffNotifyEmail)) {
    throw new Error("STAFF_APPLICATION_NOTIFY_EMAIL is not configured.");
  }
  if (!cfg.brevoKey || !brevoSender(cfg.from)) throw new Error("Brevo transactional email is not configured.");

  const escHtml = (value) => esc(value == null || value === "" ? "Not provided" : value);
  const profileRows = await d1Fetch(cfg,
    "/d1/profiles?select=phone,whatsapp,student_id,department,college&id=eq." + encodeURIComponent(application.user_id) + "&limit=1"
  );
  const profile = profileRows && profileRows[0] || {};
  const courseIds = Array.isArray(application.requested_course_ids) ? application.requested_course_ids : [];
  const courseNames = Array.isArray(application.requested_course_names) ? application.requested_course_names : [];
  let courseDetails = courseNames.map(escHtml);
  if (courseIds.length) {
    const courseRows = await d1Fetch(cfg,
      "/d1/department_courses?select=course_code,course_title,level,semester&id=in.(" +
      courseIds.map(encodeURIComponent).join(",") + ")"
    );
    courseDetails = courseDetails.concat((courseRows || []).map((course) =>
      [course.course_code, course.course_title, course.level, course.semester].filter(Boolean).map(escHtml).join(" · ")
    ));
  }
  const details = [
    ["Applicant", application.applicant_name || "Not provided"],
    ["Email", application.applicant_email || "Not provided"],
    ["Role", String(application.requested_role || "").toUpperCase()],
    ["Phone", profile.phone || profile.whatsapp || "Not provided"],
    ["Student ID", application.applicant_student_id || profile.student_id || "Not applicable"],
    ["College", application.college_id ? (profile.college || "Selected by applicant") : "To be assigned by administrator"],
    ["Department", application.department || profile.department || "To be assigned by administrator"],
    ["Courses", courseDetails.length ? courseDetails.join("<br>") : "No courses supplied"],
    ["Application reference", application.id],
    ["Submitted", new Date(application.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })]
  ];
  const table = details.map(([label, value]) =>
    '<tr><td style="padding:9px;border-bottom:1px solid #26364c;color:#9fb0c7;vertical-align:top">' + escHtml(label) +
    '</td><td style="padding:9px;border-bottom:1px solid #26364c;color:#f1f5f9">' + (label === "Courses" ? value : escHtml(value)) + '</td></tr>'
  ).join("");
  const htmlContent = '<!doctype html><html><body style="margin:0;background:#070d1c;font-family:Arial,sans-serif;color:#f1f5f9"><div style="max-width:620px;margin:24px auto;padding:24px;background:#10192b;border:1px solid #2a3850;border-radius:16px"><div style="color:#31d3a2;font-weight:700;letter-spacing:2px">PRIME CBT · STAFF VERIFICATION</div><h2 style="margin:18px 0 8px">New application awaiting review</h2><p style="color:#9ba8be;line-height:1.5">A new staff application has been submitted. Review the details below and make the approval decision in the secure admin panel.</p><table style="width:100%;border-collapse:collapse;margin:18px 0">' + table + '</table><a href="' + cfg.site + '/admin/admin.html" style="display:inline-block;padding:12px 18px;background:#31d3a2;color:#07111d;text-decoration:none;border-radius:9px;font-weight:700">Open Admin Panel</a></div></body></html>';
  await sendBatch(cfg, [{ to: [cfg.staffNotifyEmail], subject: "PRIME CBT: " + String(application.requested_role || "staff").toUpperCase() + " application awaiting verification", html: htmlContent }]);
  await d1Fetch(cfg, "/d1/staff_role_applications?id=eq." + encodeURIComponent(applicationId), {
    method: "PATCH", body: { notification_sent_at: new Date().toISOString(), notification_error: null, updated_at: new Date().toISOString() }
  });
  return { notified: true };
}

async function recordStaffApplicationNotificationFailure(cfg, applicationId, message, attemptOverride) {
  const rows = await d1Fetch(cfg,
    "/d1/staff_role_applications?select=notification_error&id=eq." + encodeURIComponent(applicationId) + "&limit=1"
  );
  const previous = rows && rows[0] ? String(rows[0].notification_error || "") : "";
  const match = previous.match(/^ATTEMPT (\d+):/);
  const attempt = Number.isFinite(attemptOverride) ? attemptOverride : (match ? Number(match[1]) + 1 : 1);
  await d1Fetch(cfg, "/d1/staff_role_applications?id=eq." + encodeURIComponent(applicationId), {
    method: "PATCH",
    body: { notification_error: ("ATTEMPT " + attempt + ": " + String(message || "Email delivery failed.")).slice(0, 1000), updated_at: new Date().toISOString() }
  });
  return attempt;
}

async function listAllUsers(cfg) {
  const users = [];
  for (let page = 1; ; page++) {
    const result = await d1Fetch(cfg, "/auth/v1/admin/users?page=" + page + "&per_page=1000");
    const batch = result && Array.isArray(result.users) ? result.users : [];
    users.push(...batch);
    if (batch.length < 1000) break;
  }
  return users;
}

async function listAllPrefs(cfg) {
  const prefs = [];
  for (let offset = 0; ; offset += 1000) {
    const batch = await d1Fetch(cfg,
      "/d1/email_prefs?select=user_id,opted_out,last_seen&limit=1000&offset=" + offset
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

  if (!cfg.url || !cfg.publicKey || !cfg.DB || typeof cfg.DB.prepare !== "function") return json({ error: "Email service is not configured." }, 503);
  if (!cfg.cronSecret) return json({ error: "Email service is not configured." }, 500);

  try {
    if (action === "ping" && request.method === "POST") {
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "unauthorized" }, 401);
      const authResponse = await fetch(cfg.url + "/auth/v1/user", {
        headers: { apikey: cfg.publicKey, Authorization: "Bearer " + token }
      });
      const authData = await authResponse.json().catch(() => ({}));
      if (!authResponse.ok || !authData.id) return json({ error: "unauthorized" }, 401);
      const user = authData;

      const existing = await d1Fetch(cfg,
        "/d1/email_prefs?select=*&user_id=eq." + encodeURIComponent(user.id) + "&limit=1"
      );
      const pref = existing && existing[0] || null;
      const firstTime = !pref || !pref.welcomed;

      const lastSeen = new Date().toISOString();
      if (firstTime && user.email && !(pref && pref.opted_out)) {
        // Mark welcome as sent only after Brevo confirms delivery.
        if (!cfg.brevoKey || !brevoSender(cfg.from)) {
          await d1Fetch(cfg, "/d1/email_prefs?on_conflict=user_id", {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
            body: { user_id: user.id, last_seen: lastSeen }
          });
          return json({ ok: true, welcomed: false, email_pending: true });
        }
        const mail = await welcomeMail(cfg, user);
        await sendBatch(cfg, [{ to: [user.email], subject: mail.subject, html: mail.html }]);
        await d1Fetch(cfg, "/d1/email_prefs?on_conflict=user_id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: { user_id: user.id, welcomed: true, last_seen: lastSeen }
        });
        return json({ ok: true, welcomed: true });
      }

      await d1Fetch(cfg, "/d1/email_prefs?on_conflict=user_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: { user_id: user.id, welcomed: true, last_seen: lastSeen }
      });
      return json({ ok: true, welcomed: false });
    }

    if (action === "staff-application" && request.method === "POST") {
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "unauthorized" }, 401);
      const authResponse = await fetch(cfg.url + "/auth/v1/user", {
        headers: { apikey: cfg.publicKey, Authorization: "Bearer " + token }
      });
      const authData = await authResponse.json().catch(() => ({}));
      if (!authResponse.ok || !authData.id) return json({ error: "unauthorized" }, 401);
      const body = await request.json().catch(() => ({}));
      const applicationId = String(body.application_id || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(applicationId)) {
        return json({ error: "A valid application reference is required." }, 400);
      }
      try {
        const result = await sendStaffApplicationNotice(cfg, applicationId, authData.id);
        return json({ ok: true, ...result });
      } catch (error) {
        await recordStaffApplicationNotificationFailure(cfg, applicationId, error?.message || String(error));
        return json({ error: "Application saved, but email delivery is pending. PRIME CBT will retry automatically. " + (error?.message || ""), retry_scheduled: true }, 503);
      }
    }

    if (action === "staff-application-retry" && request.method === "POST") {
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token || token !== cfg.cronSecret) return json({ error: "unauthorized" }, 401);
      if (!cfg.staffNotifyEmail || !cfg.brevoKey || !brevoSender(cfg.from)) {
        return json({ ok: true, skipped: true, reason: "Staff verification email configuration is incomplete." });
      }
      const cutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const pending = await d1Fetch(cfg,
        "/d1/staff_role_applications?select=id,user_id,notification_error&status=eq.pending&notification_sent_at=is.null&created_at=lt." +
        encodeURIComponent(cutoff) + "&updated_at=lt." + encodeURIComponent(cutoff) + "&order=created_at.asc&limit=10"
      ) || [];
      let sent = 0, failed = 0, exhausted = 0;
      for (const application of pending) {
        const previous = String(application.notification_error || "");
        const match = previous.match(/^ATTEMPT (\d+):/);
        const attempts = match ? Number(match[1]) : 0;
        if (attempts >= 8) { exhausted++; continue; }
        try {
          await sendStaffApplicationNotice(cfg, application.id, application.user_id);
          sent++;
        } catch (error) {
          await recordStaffApplicationNotificationFailure(cfg, application.id, error?.message || String(error), attempts + 1);
          failed++;
        }
      }
      return json({ ok: true, checked: pending.length, sent, failed, exhausted });
    }

    if (action === "unsubscribe" && request.method === "GET") {
      const uid = url.searchParams.get("u");
      const token = url.searchParams.get("t");
      if (!uid || !token || !constantTimeEqual(token, await hmac(uid, cfg.cronSecret))) {
        return html("Invalid link", 400);
      }
      await d1Fetch(cfg, "/d1/email_prefs?on_conflict=user_id", {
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
