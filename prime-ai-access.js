(function () {
  "use strict";
  var path = (location.pathname || "").toLowerCase();
  var tutorPage = path.endsWith("/ai-tutor.html") || path === "/ai-tutor.html";
  var toolsPage = path.endsWith("/ai-learning-tools.html") || path === "/ai-learning-tools.html";
  var readerPage = path.endsWith("/pdf-reader.html") || path === "/pdf-reader.html";
  var materialsPage = path.endsWith("/materials.html") || path === "/materials.html";
  var hasTutorLink = !!document.querySelector('a[href*="ai-tutor.html"]');
  if (!tutorPage && !toolsPage && !readerPage && !materialsPage && !hasTutorLink) return;

  var URL = "https://ibuqvaqlkpcqqreybiec.supabase.co";
  var KEY = "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  function loadSupabase() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    return new Promise(function (resolve, reject) {
      var urls = [
        "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js",
        "https://unpkg.com/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"
      ];
      function next() {
        if (window.supabase && window.supabase.createClient) return resolve(window.supabase);
        var src = urls.shift();
        if (!src) return reject(new Error("Supabase client unavailable"));
        var tag = document.createElement("script");
        tag.src = src;
        tag.onload = function () { window.supabase && window.supabase.createClient ? resolve(window.supabase) : next(); };
        tag.onerror = next;
        document.head.appendChild(tag);
      }
      next();
    });
  }
  function comingSoon(title) {
    document.body.innerHTML = "";
    document.body.style.cssText = "margin:0;min-height:100vh;background:#050B1A;color:#F5F7FB;font-family:Inter,system-ui,sans-serif;display:grid;place-items:center;padding:24px;box-sizing:border-box";
    var card = document.createElement("main");
    card.style.cssText = "width:min(100%,460px);padding:32px 24px;border:1px solid #263653;border-radius:22px;background:#0B1530;text-align:center;box-sizing:border-box;box-shadow:0 22px 70px #0008";
    var mark = document.createElement("div");
    mark.textContent = "PRIME CBT";
    mark.style.cssText = "font-size:12px;font-weight:800;letter-spacing:.18em;color:#C75B12;margin-bottom:22px";
    var heading = document.createElement("h1");
    heading.textContent = "Coming Soon";
    heading.style.cssText = "font-size:30px;line-height:1.2;margin:0 0 12px";
    var name = document.createElement("p");
    name.textContent = title + " is being prepared for wider access.";
    name.style.cssText = "font-size:15px;color:#D5DFEE;margin:0 0 10px";
    var copy = document.createElement("p");
    copy.textContent = "Access is currently limited to approved test accounts and users who have been granted an Unlimited subscription.";
    copy.style.cssText = "font-size:13px;line-height:1.7;color:#9AAAC2;margin:0 0 24px";
    var back = document.createElement("a");
    back.href = "/home.html";
    back.textContent = "Back to PRIME CBT";
    back.style.cssText = "display:inline-flex;justify-content:center;align-items:center;min-height:46px;padding:0 20px;border-radius:12px;background:#C75B12;color:#fff;text-decoration:none;font-weight:750";
    card.append(mark, heading, name, copy, back);
    document.body.appendChild(card);
  }
  function lockNav() {
    document.querySelectorAll('a[href*="ai-tutor.html"],a[href*="ai-learning-tools.html"]').forEach(function (link) {
      var isTutor = link.href.indexOf("ai-tutor.html") >= 0;
      link.textContent = isTutor ? "AI Tutor · Coming Soon" : "AI Study Tools · Coming Soon";
      link.setAttribute("aria-label", link.textContent);
      link.title = "Coming Soon — available to approved test accounts and Unlimited users";
    });
  }
  function lockInlineTools() {
    if (readerPage) {
      ["explainFab", "explainSheet"].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.hidden = true;
      });
    }
    if (materialsPage) {
      var panel = document.querySelector(".learn-ai-panel");
      if (panel) {
        panel.innerHTML = "";
        var heading = document.createElement("h2");
        heading.textContent = "AI Tutor — Coming Soon";
        var copy = document.createElement("p");
        copy.textContent = "AI-powered lesson assistance is currently limited to approved test accounts and Unlimited subscribers.";
        panel.append(heading, copy);
      }
    }
    lockNav();
  }
  async function check() {
    try {
      var clientLib = await loadSupabase();
      var client = clientLib.createClient(URL, KEY);
      var sessionResult = await client.auth.getSession();
      var session = sessionResult && sessionResult.data && sessionResult.data.session;
      if (!session) {
        if (tutorPage || toolsPage) comingSoon(tutorPage ? "PRIME AI Tutor" : "PRIME AI Study Tools");
        else lockInlineTools();
        return;
      }
      var result = await client.rpc("prime_ai_access_allowed");
      if (!result || result.error || result.data !== true) {
        if (tutorPage || toolsPage) comingSoon(tutorPage ? "PRIME AI Tutor" : "PRIME AI Study Tools");
        else lockInlineTools();
        return;
      }
    } catch (error) {
      console.warn("PRIME AI access check failed closed:", error && error.message || error);
      if (tutorPage || toolsPage) comingSoon(tutorPage ? "PRIME AI Tutor" : "PRIME AI Study Tools");
      else lockInlineTools();
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", check, { once: true });
  else check();
})();
