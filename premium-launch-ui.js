(function () {
  "use strict";
  var path = (location.pathname || "").toLowerCase();
  // Practice and Mock Practice are deliberately excluded from all launch UI.
  if (/^\/(?:practice|cbt|mock|results)(?:[-/]|\.|$)/.test(path) ||
      path.indexOf("/admin") === 0 || /^\/(?:login|signup|auth)(?:\.html)?$/.test(path)) return;

  var launchAt = Date.parse("2026-12-29T21:00:00+01:00");
  var supabaseUrl = "https://ibuqvaqlkpcqqreybiec.supabase.co";
  var supabaseKey = "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  var banner = null;
  var client = null;
  var launchChecked = false;
  var launchIsLive = false;
  var checkInFlight = false;
  var clockStarted = false;
  var libraryLoading = false;

  function makeBanner() {
    if (banner || !document.body) return;
    banner = document.createElement("aside");
    banner.id = "primePremiumLaunchCountdown";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    banner.style.cssText = "position:relative;z-index:1000;width:100%;padding:10px 14px;background:#10192B;border-bottom:1px solid #263653;color:#F4F8FC;text-align:center;font:600 12px/1.5 Inter,system-ui,sans-serif;box-sizing:border-box";
    var label = document.createElement("div");
    label.textContent = "🔒 PRIME CBT PREMIUM · COMING SOON";
    label.style.cssText = "color:#31D3A2;font-weight:800;letter-spacing:.06em;margin-bottom:3px";
    var timer = document.createElement("div");
    timer.id = "primePremiumCountdownValue";
    timer.style.cssText = "font-variant-numeric:tabular-nums;font-size:14px";
    banner.append(label, timer);
    document.body.insertBefore(banner, document.body.firstChild);
    tick();
  }

  function tick() {
    var el = document.getElementById("primePremiumCountdownValue");
    if (!el) return;
    var remaining = Math.max(0, launchAt - Date.now());
    var days = Math.floor(remaining / 86400000);
    var hours = Math.floor((remaining % 86400000) / 3600000);
    var minutes = Math.floor((remaining % 3600000) / 60000);
    var seconds = Math.floor((remaining % 60000) / 1000);
    el.textContent = remaining
      ? "Launches in " + (days ? days + "d " : "") + String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0") + " · 9:00 p.m. WAT, 29 December"
      : "Launch time reached · Waiting for PRIME CBT to go LIVE";
  }

  function startClock() {
    if (clockStarted) return;
    clockStarted = true;
    tick();
    window.setInterval(tick, 1000);
  }

  function hideBanner() {
    if (banner) banner.remove();
    banner = null;
  }

  function decoratePremiumEntryPoints() {
    if (!launchChecked || launchIsLive) return;
    var selectors = 'a[href*="ai-tutor"],a[href*="ai-learning-tools"],a[href*="premium.html"],a[href*="gpa"],a[href*="study-plan"],a[href*="revision"],a[href*="flashcard"],a[href*="insight"],a[href*="offline"],a[href*="audio"],[data-premium-feature],[data-feature-key],a,button,[role="button"],[data-feature]';
    var premiumText = /AI Tutor|AI Study Tools|Flashcards|Quiz Me|Mind Map|Audio Explainer|Audio Learning|PDF Explanation|Explain PDF|Explain Page|GPA Planner|CGPA Planner|Revision Planner|Performance Insights|Exam Insights|Mastery Test|Personalised Learning|Offline Downloads|Reading Progress|Video Recommendations|Image Understanding|Study Resources|Detailed Answer Explanations|Full PRIME Learn|Full Lessons/i;
    document.querySelectorAll(selectors).forEach(function (el) {
      var label = (el.textContent || "") + " " + (el.getAttribute("data-premium-feature") || "") + " " + (el.getAttribute("data-feature-key") || "") + " " + (el.getAttribute("data-feature") || "");
      var explicit = el.matches('[data-premium-feature],[data-feature-key],[data-feature],a[href*="ai-tutor"],a[href*="ai-learning-tools"],a[href*="premium.html"],a[href*="gpa"],a[href*="study-plan"],a[href*="revision"],a[href*="flashcard"],a[href*="insight"],a[href*="offline"],a[href*="audio"]');
      if ((!explicit && !premiumText.test(label)) || /practice|mock/i.test(label)) return;
      if (el.dataset.primeLaunchDecorated === "1") return;
      el.dataset.primeLaunchDecorated = "1";
      el.classList.add("prime-premium-coming-soon");
      if (el.tagName === "A") {
        el.title = "🔒 Coming Soon — PRIME CBT Premium launches 29 December at 9:00 p.m. WAT";
      } else if (el.tagName === "BUTTON") {
        el.dataset.primeLaunchWasDisabled = el.disabled ? "1" : "0";
        el.disabled = true;
        el.title = "🔒 Coming Soon — PRIME CBT Premium launches 29 December at 9:00 p.m. WAT";
      }
    });
  }

  function setLocked() {
    launchChecked = true;
    makeBanner();
    startClock();
    decoratePremiumEntryPoints();
  }

  function setLive() {
    launchChecked = true;
    launchIsLive = true;
    window.__primePremiumLaunchLive = true;
    hideBanner();
    document.querySelectorAll(".prime-premium-coming-soon").forEach(function (el) {
      el.classList.remove("prime-premium-coming-soon");
      if (el.dataset.primeLaunchDecorated === "1") {
        delete el.dataset.primeLaunchDecorated;
        if (el.tagName === "BUTTON") {
          el.disabled = el.dataset.primeLaunchWasDisabled === "1";
          delete el.dataset.primeLaunchWasDisabled;
        }
        el.removeAttribute("title");
      }
    });

    // Clear AI overlays and restore their navigation labels as soon as the
    // administrator switches LIVE. Reload only surfaces whose lock replaced
    // their original controls, so the now-enabled UI is rebuilt from the server.
    var aiNotice = document.getElementById("primeAiAccessNotice");
    if (aiNotice) aiNotice.remove();
    document.querySelectorAll('a[href*="ai-tutor.html"],a[href*="ai-learning-tools.html"]').forEach(function (link) {
      if (/Coming Soon/i.test(link.textContent || "")) {
        link.textContent = (link.textContent || "").replace(/^🔒\s*/, "").replace(/\s*[·—]\s*Coming Soon$/i, "");
        link.removeAttribute("aria-label");
        link.removeAttribute("title");
      }
    });
    var explainFab = document.getElementById("explainFab");
    var learnHeading = document.querySelector(".learn-ai-panel h2");
    if ((explainFab && explainFab.disabled && /Coming Soon/i.test(explainFab.textContent || "")) ||
        (learnHeading && /Coming Soon/i.test(learnHeading.textContent || ""))) {
      window.location.reload();
    }
  }

  function checkLaunchMode() {
    if (launchIsLive || checkInFlight) return;
    if (!window.supabase || !window.supabase.createClient) {
      if (libraryLoading) return;
      libraryLoading = true;
      var script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
      script.onload = function () { libraryLoading = false; checkLaunchMode(); };
      script.onerror = function () { libraryLoading = false; setLocked(); };
      document.head.appendChild(script);
      return;
    }
    checkInFlight = true;
    try {
      client = client || window.supabase.createClient(supabaseUrl, supabaseKey);
      client.rpc("premium_access_status").then(function (result) {
        if (!result.error && result.data && result.data.launch_mode === "live") setLive();
        else setLocked();
      }).catch(setLocked).finally(function () { checkInFlight = false; });
    } catch (_) {
      checkInFlight = false;
      setLocked();
    }
  }

  var style = document.createElement("style");
  style.textContent = ".prime-premium-coming-soon{position:relative!important}.prime-premium-coming-soon:after{content:'🔒 Coming Soon';display:inline-block;margin-left:7px;padding:2px 6px;border:1px solid #263653;border-radius:999px;color:#31D3A2;font-size:10px;font-weight:800;line-height:1.4;vertical-align:middle}";
  document.head.appendChild(style);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", checkLaunchMode, { once: true });
  else checkLaunchMode();
  window.setInterval(checkLaunchMode, 30000);
  if (window.MutationObserver) {
    new MutationObserver(function () {
      if (launchChecked && !launchIsLive) decoratePremiumEntryPoints();
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
})();