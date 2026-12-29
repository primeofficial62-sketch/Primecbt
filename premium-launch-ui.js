(function () {
  "use strict";
  var path = (location.pathname || "").toLowerCase().replace(/\/$/, "");
  if (/^\/(?:practice|cbt|mock|results)(?:[-/]|\.|$)/.test(path) || path.indexOf("/admin") === 0 || /^\/(?:login|signup|auth|premium)(?:\.html)?$/.test(path)) return;
  var supabaseUrl = "https://ibuqvaqlkpcqqreybiec.supabase.co";
  var supabaseKey = "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  var client = null, launchChecked = false, launchIsLive = false, planLaunchLive = false, planTestAccess = false, checkInFlight = false, libraryLoading = false, notice = null;
  var premiumPage = /^\/(?:ai-tutor|ai-assistant|ai-learning-tools|gpa-cgpa-planner|offline|my-study-plan)(?:\.html)?$/.test(path);

  function closeNotice() { if (notice) notice.remove(); notice = null; }
  function setPlanEntryVisibility(visible) {
    if (!document.body) return;
    var label = /^(premium\s*&\s*plans|manage your plan|explore pro(?:\s*&\s*elite)?|explore premium|subscribe now|view plans|choose a plan|go pro)$/i;
    document.querySelectorAll('a,button,[role="button"],[data-premium-plan-entry],[data-premium-plans]').forEach(function (el) {
      var href = String(el.getAttribute('href') || '').toLowerCase();
      var text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      var isPlanEntry = href.indexOf('premium.html') !== -1 || href.indexOf('transactions.html') !== -1 || el.matches('[data-premium-plan-entry],[data-premium-plans]') || label.test(text);
      if (!isPlanEntry) return;
      if (!visible) {
        if (el.dataset.primePlanLaunchHidden !== '1') {
          el.dataset.primePlanOriginalHidden = String(!!el.hidden);
          el.dataset.primePlanOriginalAriaHidden = el.getAttribute('aria-hidden') || '';
          el.dataset.primePlanLaunchHidden = '1';
        }
        el.hidden = true;
        el.setAttribute('aria-hidden', 'true');
      } else if (el.dataset.primePlanLaunchHidden === '1') {
        el.hidden = el.dataset.primePlanOriginalHidden === 'true';
        if (el.dataset.primePlanOriginalAriaHidden) el.setAttribute('aria-hidden', el.dataset.primePlanOriginalAriaHidden);
        else el.removeAttribute('aria-hidden');
        delete el.dataset.primePlanOriginalHidden;
        delete el.dataset.primePlanOriginalAriaHidden;
        delete el.dataset.primePlanLaunchHidden;
      }
    });
  }
  function showNotice() {
    if (notice || !document.body) return;
    notice = document.createElement("div");
    notice.className = "prime-premium-notice-backdrop";
    var dialog = document.createElement("section");
    dialog.className = "prime-premium-notice";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "primePremiumNoticeTitle");
    var lock = document.createElement("div"); lock.className = "prime-premium-lock-icon"; lock.textContent = "🔒";
    var heading = document.createElement("h2"); heading.id = "primePremiumNoticeTitle"; heading.textContent = "Coming Soon";
    var message = document.createElement("p"); message.textContent = "This Premium feature is not available yet.";
    var close = document.createElement("button"); close.type = "button"; close.textContent = "Got it"; close.addEventListener("click", closeNotice);
    dialog.append(lock, heading, message, close); notice.appendChild(dialog);
    notice.addEventListener("click", function (event) { if (event.target === notice) closeNotice(); });
    document.body.appendChild(notice); close.focus();
  }
  function renderBlockedPage() {
    if (!premiumPage || !document.body) return;
    document.title = "Coming Soon | PRIME CBT";
    var main = document.createElement("main"); main.className = "prime-premium-blocked-page";
    var card = document.createElement("section"); card.className = "prime-premium-blocked-card";
    var lock = document.createElement("div"); lock.className = "prime-premium-lock-icon"; lock.textContent = "🔒";
    var heading = document.createElement("h1"); heading.textContent = "Coming Soon";
    var message = document.createElement("p"); message.textContent = "This Premium feature is currently locked. Please check back soon.";
    var back = document.createElement("a"); back.href = "/home.html"; back.textContent = "Back to Home";
    card.append(lock, heading, message, back); main.appendChild(card);
    document.body.replaceChildren(main); document.body.style.visibility = "visible";
  }
  function decoratePremiumEntryPoints() {
    if (!launchChecked || launchIsLive || premiumPage) return;
    var selectors = ['[data-premium-feature]', '[data-feature-key]', '[data-feature]',
      'a[href*="ai-tutor"]', 'a[href*="ai-assistant"]', 'a[href*="ai-learning-tools"]',
      'a[href*="gpa-cgpa-planner"]', 'a[href*="study-plan"]', 'a[href*="revision"]', 'a[href*="flashcard"]',
      'a[href*="insight"]', 'a[href*="offline"]', 'a[href*="audio"]', 'a', 'button', '[role="button"]'].join(",");
    var premiumText = /AI Tutor|AI Study Tools|Flashcards|Quiz Me|Mind Map|Audio Explainer|Audio Learning|PDF Explanation|Explain PDF|Explain Page|GPA Planner|CGPA Planner|Revision Planner|Performance Insights|Exam Insights|Mastery Test|Personalised Learning|Offline Downloads|Reading Progress|Video Recommendations|Image Understanding|Study Resources|Detailed Answer Explanations|Full PRIME Learn|Full Lessons/i;
    document.querySelectorAll(selectors).forEach(function (el) {
      var label = (el.textContent || "") + " " + (el.getAttribute("data-premium-feature") || "") + " " + (el.getAttribute("data-feature-key") || "") + " " + (el.getAttribute("data-feature") || "");
      var explicit = el.matches('[data-premium-feature],[data-feature-key],[data-feature],a[href*="ai-tutor"],a[href*="ai-assistant"],a[href*="ai-learning-tools"],a[href*="gpa-cgpa-planner"],a[href*="study-plan"],a[href*="revision"],a[href*="flashcard"],a[href*="insight"],a[href*="offline"],a[href*="audio"]');
      if ((!explicit && !premiumText.test(label)) || /practice|mock/i.test(label) || el.dataset.primeLaunchDecorated === "1") return;
      el.dataset.primeLaunchDecorated = "1"; el.classList.add("prime-premium-coming-soon");
      el.setAttribute("aria-disabled", "true");
      if (!el.hasAttribute("data-prime-launch-original-title")) el.setAttribute("data-prime-launch-original-title", el.getAttribute("title") || "");
      el.title = "🔒 Coming Soon";
    });
  }
  function setTestPlanAccess() { launchChecked = true; planTestAccess = true; window.__primePremiumPlanTesting = true; setPlanEntryVisibility(true); closeNotice(); decoratePremiumEntryPoints(); }
  function setLocked() { launchChecked = true; planTestAccess = false; window.__primePremiumPlanTesting = false; setPlanEntryVisibility(false); if (premiumPage) renderBlockedPage(); else decoratePremiumEntryPoints(); }
  function setLive() {
    launchChecked = true; launchIsLive = true; window.__primePremiumLaunchLive = true;
    if (document.body) document.body.style.visibility = "visible";
    closeNotice();
    setPlanEntryVisibility(planLaunchLive);
    document.querySelectorAll(".prime-premium-coming-soon").forEach(function (el) {
      el.classList.remove("prime-premium-coming-soon"); delete el.dataset.primeLaunchDecorated; el.removeAttribute("aria-disabled");
      var originalTitle = el.getAttribute("data-prime-launch-original-title");
      if (originalTitle) el.title = originalTitle; else el.removeAttribute("title");
      el.removeAttribute("data-prime-launch-original-title");
    });
  }
  function checkLaunchMode() {
    if (launchIsLive || checkInFlight) return;
    if (!window.supabase || !window.supabase.createClient) {
      if (libraryLoading) return; libraryLoading = true;
      var script = document.createElement("script"); script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
      script.onload = function () { libraryLoading = false; checkLaunchMode(); };
      script.onerror = function () { libraryLoading = false; setLocked(); };
      document.head.appendChild(script); return;
    }
    checkInFlight = true;
    try {
      client = client || window.supabase.createClient(supabaseUrl, supabaseKey);
      client.rpc("premium_access_status").then(function (result) {
        var status = result && result.data || {};
        planLaunchLive = !result.error && status.launch_mode === "live";
        var allowed = !result.error && (planLaunchLive || status.is_unlimited === true || status.has_premium_access === true || (status.launch_mode === "test" && status.is_test === true));
        if (allowed) setLive(); else if (!result.error && status.launch_mode === "test" && status.is_test === true) setTestPlanAccess(); else setLocked();
      }).catch(setLocked).finally(function () { checkInFlight = false; });
    } catch (_) { checkInFlight = false; setLocked(); }
  }
  var style = document.createElement("style");
  style.textContent = [
    ".prime-premium-coming-soon{position:relative!important;cursor:not-allowed!important;opacity:1!important;background:#142038!important;background-color:#142038!important;background-image:none!important;border:1px solid #20304E!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;box-shadow:0 12px 28px rgba(0,0,0,.24)!important}",
    ".prime-premium-coming-soon:after{content:'🔒 Coming Soon';display:inline-flex;align-items:center;gap:4px;margin-left:7px;padding:3px 8px;border:1px solid #263653;border-radius:999px;color:#31D3A2;font-size:10px;font-weight:800;line-height:1.4;vertical-align:middle;white-space:nowrap}",
    ".prime-premium-notice-backdrop{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:20px;background:#070D1C}",
    ".prime-premium-notice,.prime-premium-blocked-card{width:min(100%,420px);padding:30px 24px;border:1px solid #20304E;border-radius:22px;background:#142038;background-color:#142038;background-image:none;color:#F5F5F5;text-align:center;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none}",
    ".prime-premium-lock-icon{font-size:30px;line-height:1.2;margin-bottom:14px}",
    ".prime-premium-notice h2,.prime-premium-blocked-card h1{margin:0 0 9px;color:#31D3A2;font-size:24px;font-weight:800}",
    ".prime-premium-notice p,.prime-premium-blocked-card p{margin:0 0 22px;color:#AFC3D5;font-size:14px;line-height:1.6}",
    ".prime-premium-notice button,.prime-premium-blocked-card a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border:1px solid #31D3A2;border-radius:12px;background:#31D3A2;color:#070D1C;font:700 14px Inter,system-ui,sans-serif;text-decoration:none;cursor:pointer}",
    ".prime-premium-blocked-page{min-height:100dvh;display:grid;place-items:center;padding:24px;background:#070D1C;font-family:Inter,system-ui,sans-serif}"
  ].join("");
  document.head.appendChild(style);
  document.addEventListener("click", function (event) {
    if (launchIsLive || !launchChecked || premiumPage) return;
    var entry = event.target && event.target.closest ? event.target.closest(".prime-premium-coming-soon") : null;
    if (!entry) return;
    event.preventDefault(); event.stopPropagation(); if (event.stopImmediatePropagation) event.stopImmediatePropagation(); showNotice();
  }, true);
  if (premiumPage && document.body) document.body.style.visibility = "hidden";
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", checkLaunchMode, { once: true });
  else checkLaunchMode();
  window.setInterval(checkLaunchMode, 30000);
  if (window.MutationObserver) new MutationObserver(function () {
    if (launchChecked) { setPlanEntryVisibility(planLaunchLive || planTestAccess); if (!launchIsLive && !premiumPage) decoratePremiumEntryPoints(); }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
