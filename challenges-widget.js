(function () {
  "use strict";
  const SUPABASE_URL = "https://xuofkjjhupgmrphzgyun.supabase.co";
  const SUPABASE_KEY = "sb_publishable_GThKt7BvR1D81U939_EQkw_yCnTQ3xh";
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const style = `
    .pc-challenge-section{margin:18px 0 22px;min-width:0}
    .pc-challenge-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:11px}
    .pc-challenge-heading h3{font-size:15px;font-weight:700;color:var(--tx,#f1f5ff)}
    .pc-challenge-heading p{font-size:11px;color:var(--mut,#97a6cf);margin-top:3px}
    .pc-challenge-list{display:grid;gap:10px}
    .pc-challenge-card{padding:15px;border-radius:17px;border:1px solid rgba(49,211,162,.24);background:linear-gradient(145deg,rgba(49,211,162,.10),rgba(16,24,43,.96) 65%);min-width:0}
    .pc-challenge-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
    .pc-challenge-kicker{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#31d3a2;font-weight:800}
    .pc-challenge-card h4{font-size:15px;line-height:1.35;margin-top:5px;color:#f1f5ff;overflow-wrap:anywhere}
    .pc-challenge-course{font-size:12px;color:#a8b6d4;margin-top:3px}
    .pc-challenge-status{font-size:10px;font-weight:700;padding:6px 8px;border-radius:999px;background:rgba(49,211,162,.12);color:#55e0b4;white-space:nowrap}
    .pc-challenge-meta{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0}
    .pc-challenge-meta span{font-size:10px;color:#cbd5e1;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.07);padding:6px 8px;border-radius:999px}
    .pc-challenge-footer{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .pc-challenge-count{font-size:11px;color:#a8b6d4}
    .pc-challenge-join{border:0;border-radius:11px;padding:10px 13px;background:linear-gradient(135deg,#31d3a2,#27b58a);color:#061a13;font-size:12px;font-weight:800;white-space:nowrap}
    .pc-challenge-join:disabled{opacity:.62;cursor:default}
    .pc-challenge-empty{padding:14px;border:1px dashed rgba(148,163,184,.24);border-radius:15px;color:#97a6cf;font-size:12px;line-height:1.5;background:rgba(16,24,43,.55)}
    .pc-challenge-error{color:#ff9b9b}
    @media(min-width:820px){.pc-challenge-list{grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}}
  `;
  if (!document.getElementById("pcChallengeStyles")) {
    const node = document.createElement("style"); node.id = "pcChallengeStyles"; node.textContent = style; document.head.appendChild(node);
  }

  function mount(container) {
    if (!container || container.dataset.loaded === "true") return;
    container.dataset.loaded = "true";
    const supabase = window.supabase?.createClient?.(SUPABASE_URL, SUPABASE_KEY);
    if (!supabase) { container.innerHTML = '<div class="pc-challenge-empty">Challenges could not load right now.</div>'; return; }
    const statusText = (date) => {
      const start = new Date(date);
      const delta = start.getTime() - Date.now();
      if (delta <= 0) return "Starting now";
      if (delta < 60 * 60 * 1000) return "Starts in " + Math.max(1, Math.ceil(delta / 60000)) + " min";
      return "Upcoming";
    };
    const dateText = (date) => new Date(date).toLocaleString(undefined, {
      weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
    });
    const render = (items) => {
      if (!items.length) {
        container.innerHTML = '<div class="pc-challenge-empty">No official Quiz Challenges have been published yet. New challenges created by PRIME-CBT will appear here.</div>';
        return;
      }
      container.innerHTML = items.map((item) => {
        const joined = item.has_joined;
        return '<article class="pc-challenge-card" data-challenge="' + esc(item.id) + '">' +
          '<div class="pc-challenge-top"><div><div class="pc-challenge-kicker">Official PRIME Challenge</div>' +
          '<h4>' + esc(item.title) + '</h4><div class="pc-challenge-course">' + esc([item.course_code, item.course_title].filter(Boolean).join(" · ")) + '</div></div>' +
          '<span class="pc-challenge-status">' + esc(item.registration_open ? statusText(item.starts_at) : "Registration closed") + '</span></div>' +
          '<div class="pc-challenge-meta"><span>' + Number(item.question_count) + ' hard questions</span><span>' + Number(item.duration_minutes) + ' min</span>' +
          '<span>' + esc(dateText(item.starts_at)) + '</span></div>' +
          '<div class="pc-challenge-footer"><span class="pc-challenge-count">' + Number(item.participant_count) + ' registered</span>' +
          '<button type="button" class="pc-challenge-join" data-join="' + esc(item.id) + '"' + (joined || !item.registration_open ? ' disabled' : '') + '>' +
          (joined ? "You're registered" : (item.registration_open ? "Join challenge" : "Registration closed")) + '</button></div></article>';
      }).join("");
    };
    async function load() {
      container.innerHTML = '<div class="pc-challenge-empty">Loading official challenges…</div>';
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) { container.innerHTML = '<div class="pc-challenge-empty">Sign in to view and join official challenges.</div>'; return; }
      const response = await fetch("/api/challenges", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Challenges could not load.");
      render(payload.challenges || []);
    }
    container.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-join]");
      if (!button || button.disabled) return;
      button.disabled = true; button.textContent = "Joining…";
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token) throw new Error("Please sign in again to join.");
        const response = await fetch("/api/challenges", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify({ action: "join", challenge_id: button.dataset.join })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Could not join this challenge.");
        button.textContent = "You're registered";
        const card = button.closest(".pc-challenge-card");
        const count = card?.querySelector(".pc-challenge-count");
        if (count) count.textContent = (Number((count.textContent.match(/\\d+/) || [0])[0]) + 1) + " registered";
      } catch (error) {
        button.disabled = false; button.textContent = "Join challenge";
        const message = error?.message || "Could not join this challenge.";
        const alertNode = document.createElement("div");
        alertNode.className = "pc-challenge-empty pc-challenge-error";
        alertNode.textContent = message;
        button.closest(".pc-challenge-card")?.appendChild(alertNode);
      }
    });
    load().catch((error) => {
      container.innerHTML = '<div class="pc-challenge-empty pc-challenge-error">' + esc(error?.message || "Challenges could not load.") + '</div>';
    });
  }

  function start() {
    document.querySelectorAll("[data-prime-challenges]").forEach(mount);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();