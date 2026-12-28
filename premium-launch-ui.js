(function () {
  "use strict";
  var path = (location.pathname || "").toLowerCase();
  if (/\/(practice|cbt|mock-exam|mock-exam-setup)(\.html)?$/.test(path) ||
      path.indexOf("/admin") === 0 || /\/(login|signup|auth)(\.html)?$/.test(path)) return;
  var launchAt = Date.parse("2026-12-29T21:00:00+01:00");
  var supabaseUrl = "https://ibuqvaqlkpcqqreybiec.supabase.co";
  var supabaseKey = "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  var banner;\n  var launchIsLive = false;\n  var clockStarted = false;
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
    banner.append(label,timer);
    document.body.insertBefore(banner,document.body.firstChild);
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
      ? "Launches in " + (days ? days + "d " : "") + String(hours).padStart(2,"0") + ":" + String(minutes).padStart(2,"0") + ":" + String(seconds).padStart(2,"0") + " · 9:00 p.m. WAT, 29 December"
      : "Launch time reached · Waiting for PRIME CBT to go LIVE";
  }
  function hideBanner() {
    if (banner) banner.remove();
    banner = null;
  }
  function decoratePremiumEntryPoints() {
    document.querySelectorAll('a[href*="ai-tutor"],a[href*="ai-learning-tools"],a[href*="premium.html"],a[href*="gpa"],a[href*="study-plan"],a[href*="revision"],a[href*="flashcard"],a[href*="insight"],a[href*="offline"],a[href*="audio"],[data-premium-feature],[data-feature-key]').forEach(function (el) {
      if (el.dataset.primeLaunchDecorated === "1") return;
      el.dataset.primeLaunchDecorated = "1";
      el.classList.add("prime-premium-coming-soon");
      if (el.tagName === "A" && !/premium\.html/i.test(el.getAttribute("href") || "")) {
        el.setAttribute("aria-label",(el.getAttribute("aria-label") || el.textContent.trim()) + " — locked, Coming Soon");
        el.title = "🔒 Coming Soon — PRIME CBT Premium launches 29 December at 9:00 p.m. WAT";
      }
    });
  }
  function startClock() {
    tick();
    window.setInterval(tick,1000);
  }
  function checkLaunchMode() {
    makeBanner();
    startClock();
    if (!window.supabase || !window.supabase.createClient) {
      var script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
      script.onload = checkLaunchMode;
      document.head.appendChild(script);
      return;
    }
    try {
      var client = window.supabase.createClient(supabaseUrl,supabaseKey);
      client.rpc("premium_access_status").then(function(result) {
        if (!result.error && result.data && result.data.launch_mode === "live") hideBanner();
        else makeBanner();
      }).catch(function(){ makeBanner(); });
    } catch (_) { makeBanner(); }
  }
  var style = document.createElement("style");
  style.textContent = ".prime-premium-coming-soon{position:relative!important}.prime-premium-coming-soon:after{content:'🔒 Coming Soon';display:inline-block;margin-left:7px;padding:2px 6px;border:1px solid #263653;border-radius:999px;color:#31D3A2;font-size:10px;font-weight:800;line-height:1.4;vertical-align:middle}";
  document.head.appendChild(style);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",checkLaunchMode,{once:true});
  else checkLaunchMode();
  decoratePremiumEntryPoints();
  if (window.MutationObserver) new MutationObserver(decoratePremiumEntryPoints).observe(document.documentElement,{childList:true,subtree:true});
})();