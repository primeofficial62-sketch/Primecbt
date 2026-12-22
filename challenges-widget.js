(function () {
  "use strict";
  const SUPABASE_URL = "https://ibuqvaqlkpcqqreybiec.supabase.co";
  const SUPABASE_KEY = "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const style = `
    .pc-challenge-section{margin:18px 0 22px;min-width:0}
    .pc-challenge-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:11px}
    .pc-challenge-heading h3{font-size:15px;font-weight:700;color:var(--tx,#F5F5F5)}
    .pc-challenge-heading p{font-size:11px;color:var(--mut,#A3A3A3);margin-top:3px}
    .pc-challenge-list{display:grid;gap:10px}
    .pc-challenge-card{padding:15px;border-radius:17px;border:1px solid rgba(0,229,176,.24);background:linear-gradient(145deg,rgba(0,229,176,.10),rgba(16,24,43,.96) 65%);min-width:0}
    .pc-challenge-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
    .pc-challenge-kicker{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#00E5B0;font-weight:800}
    .pc-challenge-card h4{font-size:15px;line-height:1.35;margin-top:5px;color:#F5F5F5;overflow-wrap:anywhere}
    .pc-challenge-course{font-size:12px;color:#A3A3A3;margin-top:3px}
    .pc-challenge-status{font-size:10px;font-weight:700;padding:6px 8px;border-radius:999px;background:rgba(0,229,176,.12);color:#00E5B0;white-space:nowrap}
    .pc-challenge-meta{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0}
    .pc-challenge-meta span{font-size:10px;color:#B8B8B8;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.07);padding:6px 8px;border-radius:999px}
    .pc-challenge-footer{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .pc-challenge-count{font-size:11px;color:#A3A3A3}
    .pc-challenge-join{border:0;border-radius:11px;padding:10px 13px;background:linear-gradient(135deg,#00E5B0,#00B98F);color:#FFFFFF;font-size:12px;font-weight:800;white-space:nowrap}
    .pc-challenge-join:disabled{opacity:.62;cursor:default}
    .pc-challenge-empty{padding:14px;border:1px dashed rgba(148,163,184,.24);border-radius:15px;color:#A3A3A3;font-size:12px;line-height:1.5;background:rgba(16,24,43,.55)}
    .pc-challenge-error{color:#ff9b9b}
    @media(min-width:820px){.pc-challenge-list{grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}}
    .pc-room-backdrop{position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,.88);backdrop-filter:blur(12px);display:none;align-items:center;justify-content:center;padding:12px}
    .pc-room-backdrop.open{display:flex}
    .pc-room-panel{width:min(920px,100%);max-height:94dvh;overflow:auto;background:#080808;border:1px solid rgba(148,163,184,.18);border-radius:22px;color:#F5F5F5;box-shadow:0 25px 90px rgba(0,0,0,.5)}
    .pc-room-head{position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 18px;background:rgba(11,18,34,.96);border-bottom:1px solid rgba(148,163,184,.13);backdrop-filter:blur(12px)}
    .pc-room-head small{display:block;color:#00E5B0;font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
    .pc-room-head strong{display:block;margin-top:4px;font-size:15px}
    .pc-room-home{display:none;border:1px solid rgba(0,229,176,.35);border-radius:10px;padding:9px 12px;background:rgba(0,229,176,.1);color:#00E5B0;font-size:11px;font-weight:800;white-space:nowrap}
    html body.pc-challenge-open[data-nav="bottom-only"].pn-has-bottom nav.pn-bottom,
    html body.pc-challenge-open.pn-has-bottom nav.pn-bottom,
    body.pc-challenge-open .bottom-nav,body.pc-challenge-open .mobile-bottom-nav{display:none!important;visibility:hidden!important;pointer-events:none!important}
    .pc-room-close{width:36px;height:36px;border:1px solid rgba(255,255,255,.13);border-radius:11px;background:#171717;color:#fff;font-size:20px}
    .pc-room-content{padding:18px}
    .pc-room-hero{padding:20px;border-radius:18px;background:linear-gradient(140deg,rgba(0,229,176,.15),rgba(16,25,45,.8));border:1px solid rgba(0,229,176,.22);text-align:center}
    .pc-room-eyebrow{font-size:10px;color:#00E5B0;text-transform:uppercase;letter-spacing:.12em;font-weight:800}
    .pc-room-hero h2{font-size:22px;margin:8px 0;color:#fff}
    .pc-room-sub{font-size:12px;color:#aebbd5;line-height:1.6}
    .pc-room-countdown{font-size:34px;font-weight:850;letter-spacing:.03em;margin:12px 0;color:#fff;font-variant-numeric:tabular-nums}
    .pc-room-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:14px 0}
    .pc-room-stat{padding:12px 8px;border-radius:13px;background:#111d32;border:1px solid rgba(255,255,255,.07);text-align:center}
    .pc-room-stat strong{display:block;font-size:18px;color:#fff}
    .pc-room-stat span{display:block;margin-top:4px;font-size:10px;color:#A3A3A3}
    .pc-room-section-title{font-size:13px;font-weight:800;margin:18px 0 10px}
    .pc-room-people{display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,1fr));gap:8px}
    .pc-room-person{display:flex;align-items:center;gap:9px;padding:9px;border-radius:12px;background:#0A0A0A;border:1px solid rgba(255,255,255,.06);min-width:0}
    .pc-room-avatar{width:34px;height:34px;flex:0 0 34px;border-radius:50%;object-fit:cover;background:#171717;display:grid;place-items:center;color:#F5F5F5;font-weight:800;font-size:12px}
    .pc-room-person-name{font-size:11px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .pc-room-person-meta{font-size:9px;color:#A3A3A3;margin-top:3px}
    .pc-room-online{width:7px;height:7px;border-radius:50%;background:#00E5B0;display:inline-block;margin-right:4px}
    .pc-room-offline{background:#66758e}
    .pc-room-primary{border:0;border-radius:13px;background:linear-gradient(135deg,#00E5B0,#00B98F);color:#FFFFFF;padding:13px 18px;font-weight:850;font-size:13px;width:100%;margin-top:16px}
    .pc-room-primary:disabled{opacity:.55}
    .pc-room-note{font-size:11px;line-height:1.6;color:#A3A3A3;text-align:center;margin-top:10px}
    .pc-host-announcements{padding:12px 14px;margin:12px 0;border:1px solid rgba(0,229,176,.35);border-radius:13px;background:rgba(0,229,176,.09)}
    .pc-host-announcements h4{font-size:11px;color:#00E5B0;text-transform:uppercase;letter-spacing:.08em;margin:0 0 7px}
    .pc-host-announcement{font-size:12px;line-height:1.55;color:#F5F5F5;white-space:pre-wrap;overflow-wrap:anywhere}
    .pc-host-announcement+.pc-host-announcement{border-top:1px solid rgba(0,229,176,.16);padding-top:8px;margin-top:8px}
    .pc-host-announcement time{display:block;font-size:9px;color:#A3A3A3;margin-top:4px}
    .pc-exam-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
    .pc-exam-timer{font-variant-numeric:tabular-nums;font-size:18px;font-weight:900;color:#00E5B0;background:rgba(0,229,176,.10);padding:9px 12px;border-radius:12px}
    .pc-exam-progress{height:6px;background:#292929;border-radius:99px;overflow:hidden;margin:12px 0 16px}
    .pc-exam-progress span{display:block;height:100%;background:#00E5B0}
    .pc-exam-question{padding:17px;border:1px solid rgba(148,163,184,.17);border-radius:16px;background:#151515}
    .pc-exam-question-label{font-size:10px;color:#00E5B0;font-weight:800;text-transform:uppercase;letter-spacing:.1em}
    .pc-exam-question h3{font-size:16px;line-height:1.6;color:#f5f7ff;margin:10px 0 16px;white-space:pre-wrap}
    .pc-exam-question img{max-width:100%;max-height:230px;object-fit:contain;display:block;margin:10px auto;border-radius:10px}
    .pc-exam-options{display:grid;gap:9px;margin-top:15px}
    .pc-exam-option{display:flex;align-items:flex-start;gap:10px;text-align:left;padding:13px;border-radius:12px;border:1px solid rgba(148,163,184,.18);background:#142139;color:#e8eefb;font-size:12px;line-height:1.5}
    .pc-exam-option.selected{border-color:#00E5B0;background:rgba(0,229,176,.13)}
    .pc-exam-option:disabled{opacity:.75}
    .pc-exam-option-key{width:23px;height:23px;flex:0 0 23px;border-radius:7px;display:grid;place-items:center;background:#263650;font-weight:800}
    .pc-exam-nav{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0}
    .pc-exam-nav button{width:32px;height:32px;border-radius:9px;background:#142139;color:#c8d3e8;border:1px solid rgba(255,255,255,.08);font-size:10px}
    .pc-exam-nav button.answered{background:rgba(0,229,176,.18);border-color:#00E5B0;color:#72e6c1}
    .pc-exam-nav button.current{outline:2px solid #00E5B0;outline-offset:1px}
    .pc-exam-controls{display:flex;gap:9px;margin-top:14px}
    .pc-exam-controls button{flex:1;padding:12px;border-radius:11px;border:1px solid rgba(255,255,255,.12);background:#182640;color:#eef4ff;font-size:12px;font-weight:750}
    .pc-exam-controls .submit{background:#00B98F;border-color:#00B98F;color:#fff}
    .pc-room-leader{display:flex;align-items:center;gap:10px;padding:10px;border-bottom:1px solid rgba(255,255,255,.06)}
    .pc-room-rank{width:25px;font-weight:900;color:#00E5B0;font-size:12px}
    .pc-room-score{margin-left:auto;font-weight:850;font-size:12px}
    .pc-review-item{padding:14px;margin-top:10px;border-radius:13px;background:#111d32;border:1px solid rgba(255,255,255,.07)}
    .pc-review-item h4{font-size:12px;line-height:1.5;margin-bottom:8px}
    .pc-review-answer{font-size:11px;line-height:1.6;margin-top:6px;color:#aebbd5}
    .pc-review-correct{color:#5ee0ae}.pc-review-wrong{color:#ff9c9c}
    .pc-podium-celebration{margin:18px 0;padding:22px 16px;border:1px solid rgba(0,229,176,.45);border-radius:18px;background:linear-gradient(135deg,rgba(0,229,176,.14),rgba(0,229,176,.08));animation:pcCelebrateIn .65s cubic-bezier(.2,.8,.2,1) both}
    .pc-podium-title{text-align:center;font-size:20px;font-weight:950;color:#00E5B0;margin-bottom:14px}
    .pc-podium-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
    .pc-podium-person{text-align:center;padding:13px 7px;border:1px solid rgba(255,255,255,.13);border-radius:13px;background:rgba(8,15,29,.58);animation:pcMedalPop .7s both}
    .pc-podium-person:nth-child(2){animation-delay:.12s}.pc-podium-person:nth-child(3){animation-delay:.24s}
    .pc-podium-medal{font-size:30px;line-height:1.3}.pc-podium-place{font-size:11px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;color:#00E5B0}
    .pc-podium-name{font-weight:850;font-size:13px;overflow-wrap:anywhere;margin:5px 0}.pc-podium-congrats{font-size:11px;color:#B8B8B8}
    @keyframes pcCelebrateIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}
    @keyframes pcMedalPop{0%{opacity:0;transform:translateY(15px) scale(.75)}75%{transform:translateY(-3px) scale(1.04)}100%{opacity:1;transform:none}}
    @media(max-width:420px){.pc-podium-grid{gap:5px}.pc-podium-person{padding:10px 4px}.pc-podium-name{font-size:11px}}
    @media(prefers-reduced-motion:reduce){.pc-podium-celebration,.pc-podium-person{animation:none}}
    @media(max-width:520px){.pc-room-backdrop{padding:0;align-items:stretch}.pc-room-panel{max-height:100dvh;border-radius:0;border-left:0;border-right:0}.pc-room-content{padding:13px}.pc-room-people{grid-template-columns:repeat(2,minmax(0,1fr))}.pc-room-hero h2{font-size:19px}}
    /* PRIME CBT unified deep-navy and emerald quiz theme */
    .pc-room-panel,.pc-room-panel *{accent-color:#00E5B0}
    .pc-challenge-card{border-color:rgba(0,229,176,.22)!important}
    .pc-room-hero,.pc-host-announcements,.pc-podium-celebration{border-color:rgba(0,229,176,.25)!important}
    .pc-room-home{display:none}
    .pc-challenge-card{background:linear-gradient(145deg,rgba(0,229,176,.08),#0f172a 68%)!important;border-color:rgba(0,229,176,.22)!important;color:#f1f5f9!important}
    .pc-room-panel{background:#060b1a!important;border-color:#334155!important;color:#f1f5f9!important}
    .pc-room-head{background:rgba(6,11,26,.97)!important;border-color:rgba(148,163,184,.16)!important}
    .pc-room-hero{background:linear-gradient(140deg,rgba(0,229,176,.14),#0f172a 78%)!important;border-color:rgba(0,229,176,.24)!important}
    .pc-room-stat,.pc-room-person,.pc-exam-question,.pc-review-item,.pc-podium-person{background:#0f172a!important;border-color:rgba(148,163,184,.18)!important;color:#f1f5f9!important}
    .pc-exam-option,.pc-exam-nav button,.pc-exam-controls button{background:#142139!important;border-color:rgba(148,163,184,.2)!important;color:#e8eefb!important}
    .pc-challenge-empty{background:rgba(15,23,42,.72)!important;border-color:rgba(148,163,184,.24)!important;color:#94a3b8!important}
    .pc-challenge-heading h3,.pc-challenge-card h4,.pc-room-hero h2,.pc-exam-question h3,.pc-room-person-name,.pc-review-item h4{color:#f1f5f9!important}
    .pc-challenge-heading p,.pc-challenge-course,.pc-challenge-count,.pc-room-sub,.pc-room-stat span,.pc-room-person-meta,.pc-review-answer,.pc-podium-congrats{color:#94a3b8!important}
    .pc-challenge-kicker,.pc-room-head small,.pc-room-eyebrow,.pc-exam-question-label,.pc-room-rank,.pc-podium-place{color:#00E5B0!important}
    .pc-challenge-status{background:rgba(0,229,176,.12)!important;color:#00E5B0!important}
    .pc-challenge-meta span{background:rgba(255,255,255,.045)!important;border-color:rgba(148,163,184,.16)!important;color:#cbd5e1!important}
    .pc-challenge-join,.pc-room-primary,.pc-exam-controls .submit{background:linear-gradient(135deg,#00E5B0,#00B98F)!important;border-color:#00E5B0!important;color:#04130d!important}
    .pc-room-close{background:#162238!important;border-color:rgba(148,163,184,.2)!important;color:#f1f5f9!important}
    .pc-exam-progress{background:#263650!important}.pc-exam-progress span{background:#00E5B0!important}
    .pc-exam-option.selected,.pc-exam-nav button.answered{background:rgba(0,229,176,.13)!important;border-color:#00E5B0!important;color:#f1f5f9!important}
    .pc-exam-nav button.current{outline-color:#00E5B0!important}
    .pc-exam-option-key{background:#263650!important;color:#f1f5f9!important}
    .pc-room-online{background:#00E5B0!important}
    .pc-room-offline{background:#64748b!important}
    .pc-review-correct{color:#00E5B0!important}.pc-review-wrong{color:#ff9c9c!important}
    .pc-podium-celebration{background:linear-gradient(135deg,rgba(0,229,176,.12),rgba(15,23,42,.9))!important;border-color:rgba(0,229,176,.3)!important}
    .pc-podium-title{color:#00E5B0!important}
    .pc-room-countdown,.pc-exam-timer{color:#00E5B0!important}
    .pc-exam-timer{background:rgba(0,229,176,.10)!important}
    .pc-host-announcements{background:rgba(0,229,176,.07)!important;border-color:rgba(0,229,176,.25)!important}
    .pc-host-announcements h4{color:#00E5B0!important}
    .pc-host-announcement+.pc-host-announcement{border-color:rgba(0,229,176,.16)!important}
    .pc-exam-nav button.answered{color:#00E5B0!important}
  `;
  if (!document.getElementById("pcChallengeStyles")) {
    const node = document.createElement("style"); node.id = "pcChallengeStyles"; node.textContent = style; document.head.appendChild(node);
  }
  function getSupabase() { return window.supabase?.createClient?.(SUPABASE_URL, SUPABASE_KEY); }
  function createModal() {
    let modal = document.getElementById("pcChallengeRoom");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "pcChallengeRoom";
    modal.className = "pc-room-backdrop";
    modal.innerHTML = '<section class="pc-room-panel" role="dialog" aria-modal="true" aria-label="PRIME Quiz Challenge"><header class="pc-room-head"><div><small>PRIME-CBT • LIVE CHALLENGE</small><strong id="pcRoomTitle">Quiz Challenge</strong></div><div style="display:flex;align-items:center;gap:8px"><button class="pc-room-home" type="button" data-room-action="home">Back to Home</button><button class="pc-room-close" type="button" data-room-action="close" aria-label="Close">×</button></div></header><div class="pc-room-content" id="pcRoomContent"><div class="pc-challenge-empty">Loading challenge room…</div></div></section>';
    document.body.appendChild(modal);
    return modal;
  }
  function avatar(person) {
    const initials = esc((person.name || "P").split(/\s+/).slice(0,2).map(x => x[0]).join("").toUpperCase());
    return person.avatar_url
      ? '<img class="pc-room-avatar" src="' + esc(person.avatar_url) + '" alt="">'
      : '<span class="pc-room-avatar">' + initials + '</span>';
  }
  function personCard(person) {
    const meta = [person.level, person.department].filter(Boolean).join(" · ");
    return '<div class="pc-room-person">' + avatar(person) + '<div style="min-width:0"><div class="pc-room-person-name">' + esc(person.name) + '</div><div class="pc-room-person-meta"><i class="pc-room-online ' + (person.online ? '' : 'pc-room-offline') + '"></i>' + (person.online ? 'Online now' : 'Registered') + (meta ? ' · ' + esc(meta) : '') + '</div></div></div>';
  }
  function initRoom(supabase) {
    const modal = createModal(), content = modal.querySelector("#pcRoomContent"), title = modal.querySelector("#pcRoomTitle"), homeButton = modal.querySelector(".pc-room-home");
    let challengeId = "", room = null, currentIndex = 0, serverOffset = 0, refreshTimer = null, clockTimer = null, busy = false, closed = true;
    const nowServer = () => Date.now() + serverOffset;
    const fmt = (ms) => {
      const total = Math.max(0, Math.ceil(ms / 1000));
      return String(Math.floor(total / 60)).padStart(2,"0") + ":" + String(total % 60).padStart(2,"0");
    };
    async function api(method, body) {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) throw new Error("Your sign-in session could not be verified. Please sign in again.");
      const url = "/api/challenges" + (challengeId ? "?challenge_id=" + encodeURIComponent(challengeId) : "");
      let lastError;
      for (let attempt = 0; attempt < (method === "GET" ? 2 : 1); attempt++) {
        try {
          const response = await fetch(url, {
            method,
            headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
            body: body ? JSON.stringify(body) : undefined,
            cache: "no-store",
            signal: AbortSignal.timeout(18000)
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.error || "The challenge service is temporarily unavailable.");
          return payload;
        } catch (error) {
          lastError = error;
          if (method !== "GET" || attempt > 0) break;
          await new Promise(resolve => setTimeout(resolve, 650));
        }
      }
      throw lastError || new Error("The challenge service is temporarily unavailable.");
    }
    function peopleHtml(people) {
      if (!people.length) return '<div class="pc-challenge-empty">Students who have registered will appear here.</div>';
      return '<div class="pc-room-people">' + people.map(personCard).join("") + '</div>';
    }
    function announcementPanel(items) {
      if (!Array.isArray(items) || !items.length) return '<div id="pcHostAnnouncements"></div>';
      return '<section class="pc-host-announcements" id="pcHostAnnouncements"><h4>Announcement from PRIME-CBT host</h4>' +
        items.slice(-3).reverse().map(function(item) {
          const when = item.created_at ? new Date(item.created_at).toLocaleString() : "";
          return '<div class="pc-host-announcement">' + esc(item.message) + (when ? '<time>' + esc(when) + '</time>' : '') + '</div>';
        }).join("") + '</section>';
    }
    function renderWaiting() {
      const c = room.challenge, left = Date.parse(c.starts_at) - nowServer();
      const ready = left <= 0;
      const hasAttempt = room.attempt?.status === "started";
      content.innerHTML =
        '<div class="pc-room-hero"><div class="pc-room-eyebrow">Official group CBT challenge</div><h2>' + esc(c.title) + '</h2>' +
        '<div class="pc-room-sub">' + esc([c.course_code,c.course_title].filter(Boolean).join(" · ")) + '</div>' +
        '<div class="pc-room-countdown" id="pcRoomCountdown">' + (ready ? '00:00' : fmt(left)) + '</div>' +
        '<div class="pc-room-sub">' + (ready ? 'The scheduled start time has arrived.' : 'Time remaining before the synchronized start') + '</div></div>' +
        '<div class="pc-room-stats"><div class="pc-room-stat"><strong>' + room.participant_count + '</strong><span>Registered</span></div>' +
        '<div class="pc-room-stat"><strong>' + room.active_count + '</strong><span>Online now</span></div>' +
        '<div class="pc-room-stat"><strong>' + c.question_count + '</strong><span>Hard questions</span></div></div>' +
        announcementPanel(room.announcements) +
        '<div class="pc-room-section-title">Students in this challenge</div>' + peopleHtml(room.participants || []) +
        '<div class="pc-room-section-title">Challenge rules</div><div class="pc-challenge-empty">One attempt per student. Your timer ends at the official deadline, even if you join late or refresh. Your answers save as you go. Correct answers and rankings stay hidden until the challenge closes.</div>' +
        '<button class="pc-room-primary" type="button" data-room-action="start" ' + (!ready || busy ? 'disabled' : '') + '>' + (hasAttempt ? 'Resume challenge' : ready ? 'Start challenge' : 'Waiting for official start') + '</button>' +
        '<div class="pc-room-note">Keep this page open. We will update the room and participant list automatically.</div>';
    }
    function renderLive() {
      if (room.attempt?.status === "submitted" || room.attempt?.status === "expired") {
        content.innerHTML = announcementPanel(room.announcements) + '<div class="pc-room-hero"><div class="pc-room-eyebrow">Submission received</div><h2>Your answers are saved</h2><div class="pc-room-sub">Your score and the official leaderboard will unlock when the challenge timer ends.</div><div class="pc-room-countdown" id="pcUnlockTimer">' + fmt(Date.parse(room.challenge.deadline_at) - nowServer()) + '</div></div><div class="pc-room-note">You can safely close this window. Your submission is recorded.</div>';
        return;
      }
      if (room.attempt?.status !== "started") {
        content.innerHTML = announcementPanel(room.announcements) + '<div class="pc-room-hero"><div class="pc-room-eyebrow">Challenge in progress</div><h2>You are registered</h2><div class="pc-room-sub">The challenge has started. You can still enter while the official timer is running.</div></div><button class="pc-room-primary" data-room-action="start" type="button">Start challenge</button>';
        return;
      }
      const questions = room.questions || [];
      if (!questions.length) {
        content.innerHTML = '<div class="pc-challenge-empty">Restoring your attempt…</div>';
        return;
      }
      currentIndex = Math.min(currentIndex, questions.length - 1);
      const q = questions[currentIndex], answered = questions.filter(item => Number.isInteger(item.selected_option)).length;
      const remaining = Date.parse(room.challenge.deadline_at) - nowServer();
      const options = q.options.map((option, index) =>
        '<button type="button" class="pc-exam-option ' + (q.selected_option === index ? 'selected' : '') + '" data-room-action="choose" data-option="' + index + '" ' + (busy ? 'disabled' : '') + '><span class="pc-exam-option-key">' + String.fromCharCode(65+index) + '</span><span>' + esc(option) + '</span></button>'
      ).join("");
      const nav = questions.map((item,index) => '<button type="button" data-room-action="goto" data-index="' + index + '" class="' + (index===currentIndex?'current ':'') + (Number.isInteger(item.selected_option)?'answered':'') + '">' + (index+1) + '</button>').join("");
      content.innerHTML =
        announcementPanel(room.announcements) +
        '<div class="pc-exam-top"><div><div class="pc-room-eyebrow">' + esc(room.challenge.course_code || 'PRIME CBT') + '</div><div class="pc-room-sub">Question ' + (currentIndex+1) + ' of ' + questions.length + ' · ' + answered + ' answered</div></div><div class="pc-exam-timer" id="pcExamTimer">' + fmt(remaining) + '</div></div>' +
        '<div class="pc-exam-progress"><span style="width:' + (answered/questions.length*100) + '%"></span></div>' +
        '<article class="pc-exam-question"><div class="pc-exam-question-label">Question ' + (currentIndex+1) + '</div><h3>' + esc(q.question) + '</h3>' +
        (q.image_url ? '<img src="' + esc(q.image_url) + '" alt="Question illustration">' : '') +
        '<div class="pc-exam-options">' + options + '</div></article>' +
        '<div class="pc-room-section-title">Question navigation</div><div class="pc-exam-nav">' + nav + '</div>' +
        '<div class="pc-exam-controls"><button type="button" data-room-action="prev" ' + (currentIndex===0?'disabled':'') + '>Previous</button><button type="button" data-room-action="next" ' + (currentIndex===questions.length-1?'disabled':'') + '>Next</button><button type="button" class="submit" data-room-action="submit">Submit</button></div>' +
        '<div class="pc-room-note" id="pcSaveStatus">' + (busy ? 'Saving your answer…' : 'Your selected answers are saved automatically.') + '</div>';
    }
    function renderResults() {
      const c = room.challenge, mine = room.my_result;
      const leaders = room.leaderboard || [];
      const leaderboard = leaders.length ? leaders.slice(0,30).map(person => '<div class="pc-room-leader"><span class="pc-room-rank">#' + person.rank + '</span>' + avatar(person) + '<div style="min-width:0"><div class="pc-room-person-name">' + esc(person.name) + '</div><div class="pc-room-person-meta">' + esc([person.level,person.department].filter(Boolean).join(" · ")) + '</div></div><span class="pc-room-score">' + person.score + '/' + person.total_questions + '</span></div>').join("") : '<div class="pc-challenge-empty">No completed attempts were recorded for this challenge.</div>';
      let celebration = '';
      try {
        const celebrateKey = 'primecbt:challenge-podium:' + c.id;
        if (leaders.length && !sessionStorage.getItem(celebrateKey)) {
          sessionStorage.setItem(celebrateKey, '1');
          const medals = {1:'🥇',2:'🥈',3:'🥉'}, places = {1:'1st place',2:'2nd place',3:'3rd place'};
          const winners = leaders.filter(person => Number(person.rank) <= 3);
          celebration = '<section class="pc-podium-celebration" role="status"><div class="pc-podium-title">🎉 Congratulations to our winners!</div><div class="pc-podium-grid">' +
            winners.map(person => '<div class="pc-podium-person"><div class="pc-podium-medal">' + (medals[person.rank] || '🏅') + '</div><div class="pc-podium-place">' + (places[person.rank] || ('Joint place #' + person.rank)) + '</div><div class="pc-podium-name">' + esc(person.name) + '</div><div class="pc-podium-congrats">Well done! ' + person.score + '/' + person.total_questions + '</div></div>').join('') +
            '</div></section>';
        }
      } catch (_) {}
      const review = (room.review || []).map((q,index) => '<article class="pc-review-item"><h4>' + (index+1) + '. ' + esc(q.question) + '</h4><div class="pc-review-answer ' + (q.is_correct?'pc-review-correct':'pc-review-wrong') + '">Your answer: ' + (q.selected_option === null ? 'Not answered' : esc(q.options[q.selected_option])) + (q.is_correct ? ' · Correct' : ' · Incorrect') + '</div><div class="pc-review-answer pc-review-correct">Correct answer: ' + esc(q.options[q.correct_option]) + '</div>' + (q.explanation ? '<div class="pc-review-answer">' + esc(q.explanation) + '</div>' : '') + '</article>').join("");
      content.innerHTML =
        announcementPanel(room.announcements) + '<div class="pc-room-hero"><div class="pc-room-eyebrow">Challenge completed</div><h2>' + esc(c.title) + '</h2>' +
        '<div class="pc-room-sub">The official timer has ended. Results and correct answers are now unlocked.</div>' +
        (mine ? '<div class="pc-room-countdown">' + mine.score + '/' + mine.total_questions + '</div><div class="pc-room-sub">Your final score' + (mine.rank ? ' · Rank #' + mine.rank : '') + '</div>' : '<div class="pc-room-countdown">—</div><div class="pc-room-sub">You did not start an attempt.</div>') + '</div>' +
        celebration + '<div class="pc-room-section-title">Official leaderboard</div><div>' + leaderboard + '</div>' +
        (review ? '<div class="pc-room-section-title">Answer review</div>' + review : '') +
        '<button type="button" class="pc-room-primary" data-room-action="home">Back to Home</button>';
    }
    function render() {
      if (!room) return;
      title.textContent = room.challenge.title;
      homeButton.style.display = room.state === "results" ? "inline-flex" : "none";
      if (room.state === "waiting") renderWaiting();
      else if (room.state === "live") renderLive();
      else renderResults();
    }
    async function refresh() {
      if (closed || busy) return;
      try {
        const previousLiveAttempt = room?.state === "live" && room?.attempt?.status === "started";
        // Load the room first. Presence updates are secondary and must never
        // prevent a student from opening or recovering their challenge.
        const nextRoom = await api("GET");
        serverOffset = Date.parse(nextRoom.server_time) - Date.now();
        room = nextRoom;
        if (room.state !== "results") {
          api("POST", { action: "heartbeat" }).catch(error => console.warn("Challenge presence update failed:", error));
        }
        content.querySelector(".pc-room-error")?.remove();
        if (room.state === "results") {
          clearInterval(refreshTimer);
          clearInterval(clockTimer);
        }
        if (previousLiveAttempt && room.state === "live" && room.attempt?.status === "started") {
          const timer = content.querySelector("#pcExamTimer");
          if (timer) timer.textContent = fmt(Date.parse(room.challenge.deadline_at) - nowServer());
          const hostBox = content.querySelector("#pcHostAnnouncements");
          if (hostBox) hostBox.outerHTML = announcementPanel(room.announcements) || '<div id="pcHostAnnouncements"></div>';
        } else {
          render();
        }
      } catch (error) {
        clearInterval(refreshTimer); clearInterval(clockTimer);
        if (!closed) {
          const old = content.querySelector(".pc-room-error");
          if (old) old.remove();
          const notice = document.createElement("div");
          notice.className = "pc-challenge-empty pc-challenge-error pc-room-error";
          notice.innerHTML = '<div>' + esc(error.message || "Connection interrupted. Your saved answers are safe.") + '</div><button class="pc-room-primary" type="button" data-room-action="refresh">Retry connection</button>';
          content.prepend(notice);
        }
      }
    }
    async function start() {
      if (busy) return;
      busy = true;
      try {
        await api("POST", { action: "start" });
        room = await api("GET");
        serverOffset = Date.parse(room.server_time) - Date.now();
        currentIndex = 0;
      } catch (error) {
        content.innerHTML = '<div class="pc-challenge-empty pc-challenge-error">' + esc(error.message) + '</div><button class="pc-room-primary" data-room-action="refresh">Refresh room</button>';
      } finally { busy = false; render(); }
    }
    async function choose(optionIndex) {
      if (busy || room?.state !== "live") return;
      const q = room.questions?.[currentIndex];
      if (!q) return;
      const previousOption = q.selected_option;
      busy = true; q.selected_option = optionIndex; render();
      try {
        await api("POST", { action: "save", question_id: q.id, option_index: optionIndex });
      } catch (error) {
        q.selected_option = previousOption;
        const status = content.querySelector("#pcSaveStatus");
        if (status) status.textContent = error.message;
      } finally { busy = false; render(); }
    }
    async function submit() {
      if (busy || !confirm("Submit your challenge attempt now? You cannot change your answers after submission.")) return;
      busy = true;
      try {
        await api("POST", { action: "submit" });
        if (room?.attempt) room.attempt.status = "submitted";
        render();
      } catch (error) {
        content.innerHTML = '<div class="pc-challenge-empty pc-challenge-error">' + esc(error.message) + '</div>';
      } finally { busy = false; }
    }
    async function open(id) {
      challengeId = id; closed = false; room = null; currentIndex = 0; busy = false;
      modal.classList.add("open"); document.body.style.overflow = "hidden";
      content.innerHTML = '<div class="pc-challenge-empty">Connecting to the challenge room…</div>';
      document.body.classList.add("pc-challenge-open");
      await refresh();
      clearInterval(refreshTimer); clearInterval(clockTimer);
      if (room && room.state !== "results") {
      refreshTimer = setInterval(refresh, 15000);
      clockTimer = setInterval(() => {
        if (!room || closed) return;
        const node = content.querySelector("#pcRoomCountdown");
        if (node) {
          const left = Date.parse(room.challenge.starts_at) - nowServer();
          node.textContent = fmt(left);
          if (left <= 0) {
            const startButton = content.querySelector('[data-room-action="start"]');
            if (startButton && !room.attempt) { startButton.disabled = false; startButton.textContent = "Start challenge"; }
            else if (startButton && room.attempt?.status === "started") { startButton.disabled = false; startButton.textContent = "Resume challenge"; }
          }
        }
        const unlock = content.querySelector("#pcUnlockTimer");
        if (unlock) unlock.textContent = fmt(Date.parse(room.challenge.deadline_at) - nowServer());
        const timer = content.querySelector("#pcExamTimer");
        if (timer) {
          const remaining = Date.parse(room.challenge.deadline_at) - nowServer();
          timer.textContent = fmt(remaining);
          if (remaining <= 0) { clearInterval(clockTimer); refresh(); }
        }
      }, 1000);
      }
    }
    function close() {
      closed = true; clearInterval(refreshTimer); clearInterval(clockTimer);
      modal.classList.remove("open"); document.body.classList.remove("pc-challenge-open"); document.body.style.overflow = "";
    }
    modal.addEventListener("click", async (event) => {
      if (event.target === modal) return;
      const button = event.target.closest("[data-room-action]");
      if (!button) return;
      const action = button.dataset.roomAction;
      if (action === "close") return close();
      if (action === "home") { close(); window.location.assign("/"); return; }
      if (action === "refresh") { await refresh(); if (room && room.state !== "results" && !closed) { clearInterval(refreshTimer); clearInterval(clockTimer); refreshTimer=setInterval(refresh,15000); } return; }
      if (action === "start") return start();
      if (action === "prev") { currentIndex = Math.max(0,currentIndex-1); return render(); }
      if (action === "next") { currentIndex = Math.min((room.questions||[]).length-1,currentIndex+1); return render(); }
      if (action === "goto") { currentIndex = Number(button.dataset.index)||0; return render(); }
      if (action === "choose") return choose(Number(button.dataset.option));
      if (action === "submit") return submit();
    });
    return open;
  }
  function mount(container) {
    if (!container || container.dataset.loaded === "true") return;
    container.dataset.loaded = "true";
    const supabase = getSupabase();
    if (!supabase) { container.innerHTML = '<div class="pc-challenge-empty">Challenges could not load right now.</div>'; return; }
    const openRoom = initRoom(supabase);
    let challengeLoadInProgress = false;
    const statusText = (date) => {
      const delta = new Date(date).getTime() - Date.now();
      if (delta <= 0) return "Starting now";
      if (delta < 60 * 60 * 1000) return "Starts in " + Math.max(1, Math.ceil(delta / 60000)) + " min";
      return "Upcoming";
    };
    const dateText = (date) => new Date(date).toLocaleString(undefined, { weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit" });
    const render = (items) => {
      items = (items || []).filter((item) => !item.ended && item.status !== "completed");
      if (!items.length) {
        container.innerHTML = '<div class="pc-challenge-empty">No official Quiz Challenges have been published yet. New challenges created by PRIME-CBT will appear here.</div>';
        return;
      }
      container.innerHTML = items.map((item) => {
        const joined = item.has_joined;
        return '<article class="pc-challenge-card" data-challenge="' + esc(item.id) + '">' +
          '<div class="pc-challenge-top"><div><div class="pc-challenge-kicker">Official PRIME Challenge</div>' +
          '<h4>' + esc(item.title) + '</h4><div class="pc-challenge-course">' + esc([item.course_code,item.course_title].filter(Boolean).join(" · ")) + '</div></div>' +
          '<span class="pc-challenge-status">' + esc(item.ended ? "Challenge ended" : (item.registration_open ? statusText(item.starts_at) : "Registration closed")) + '</span></div>' +
          '<div class="pc-challenge-meta"><span>' + Number(item.question_count) + ' hard questions</span><span>' + Number(item.duration_minutes) + ' min</span>' +
          '<span>' + esc(dateText(item.starts_at)) + '</span></div>' +
          '<div class="pc-challenge-footer"><span class="pc-challenge-count">' + Number(item.participant_count) + ' registered</span>' +
          '<button type="button" class="pc-challenge-join" data-' + (joined ? 'enter' : 'join') + '="' + esc(item.id) + '"' + (!joined && !item.registration_open ? ' disabled' : '') + '>' +
          (joined ? (item.ended ? 'View results' : 'Enter waiting room') : (item.registration_open ? 'Join challenge' : (item.ended ? 'Challenge ended' : 'Registration closed'))) + '</button></div></article>';
      }).join("");
    };
    async function load() {
      if (challengeLoadInProgress) return;
      challengeLoadInProgress = true;
      try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      const uid = data?.session?.user?.id;
      if (!token || !uid) { container.innerHTML = '<div class="pc-challenge-empty">Sign in to view and join official challenges.</div>'; return; }
      const cacheKey = "pcbt_challenge_cards_" + uid;
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
        if (Array.isArray(cached)) render(cached);
        else container.innerHTML = '<div class="pc-challenge-empty">Loading official challenges…</div>';
      } catch (_) { container.innerHTML = '<div class="pc-challenge-empty">Loading official challenges…</div>'; }
      const response = await fetch("/api/challenges", { headers:{Authorization:"Bearer "+token},cache:"no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Challenges could not load.");
      const items = (payload.challenges || []).filter((item) => !item.ended && item.status !== "completed");
      try { localStorage.setItem(cacheKey, JSON.stringify(items)); } catch (_) {}
      render(items);
      } finally { challengeLoadInProgress = false; }
    }
    container.addEventListener("click", async (event) => {
      const enter = event.target.closest("[data-enter]");
      if (enter) { openRoom(enter.dataset.enter); return; }
      const button = event.target.closest("[data-join]");
      if (!button || button.disabled) return;
      button.disabled = true; button.textContent = "Joining…";
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token) throw new Error("Please sign in again to join.");
        const response = await fetch("/api/challenges", {
          method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
          body:JSON.stringify({action:"join",challenge_id:button.dataset.join})
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Could not join this challenge.");
        button.removeAttribute("data-join"); button.dataset.enter = button.closest("[data-challenge]").dataset.challenge;
        button.disabled = false; button.textContent = "Enter waiting room";
        load().catch(() => {});
        const card = button.closest(".pc-challenge-card");
        const count = card?.querySelector(".pc-challenge-count");
        if (count) count.textContent = (Number((count.textContent.match(/\d+/) || [0])[0]) + 1) + " registered";
      } catch (error) {
        button.disabled = false; button.textContent = "Join challenge";
        load().catch(() => {});
        const alertNode = document.createElement("div"); alertNode.className = "pc-challenge-empty pc-challenge-error"; alertNode.textContent = error.message;
        button.closest(".pc-challenge-card")?.appendChild(alertNode);
      }
    });
    load().catch((error) => { if (!container.querySelector(".pc-challenge-card")) container.innerHTML = '<div class="pc-challenge-empty pc-challenge-error">' + esc(error?.message || "Challenges could not load.") + '</div>'; });
    // Keep the Home challenge list fresh so newly published challenges
    // appear promptly, including short scheduled challenges.
    const refreshHomeChallenges = () => {
      if (document.visibilityState === "visible" && !document.body.classList.contains("pc-challenge-open")) {
        load().catch(error => console.warn("Challenge list refresh failed:", error));
      }
    };
    // Refresh on focus immediately; poll in the background at a modest interval
    // to avoid sending a database request every five seconds per active student.
    const liveRefresh = setInterval(refreshHomeChallenges, 30000);
    window.addEventListener("focus", refreshHomeChallenges);
    document.addEventListener("visibilitychange", refreshHomeChallenges);
    window.addEventListener("pagehide", () => {
      clearInterval(liveRefresh);
      window.removeEventListener("focus", refreshHomeChallenges);
      document.removeEventListener("visibilitychange", refreshHomeChallenges);
    }, { once: true });
  }
  function start() {
    const containers = document.querySelectorAll("[data-prime-challenges]");
    if (!containers.length) return;
    // Challenge cards sit below the first dashboard sections. Avoid creating
    // the challenge client, styles, modal and API requests until the user is
    // close to that section. Browsers without IntersectionObserver fall back
    // to the original eager mount so the feature remains available.
    if (!("IntersectionObserver" in window)) {
      containers.forEach(mount);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        mount(entry.target);
      });
      if (containers.length && [...containers].every((container) => container.dataset.loaded === "true")) {
        observer.disconnect();
      }
    }, { root: null, rootMargin: "320px 0px", threshold: 0 });
    containers.forEach((container) => observer.observe(container));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();