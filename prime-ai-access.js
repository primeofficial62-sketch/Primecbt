(function () {
  "use strict";
  var path = (location.pathname || "").toLowerCase();
  var tutorPage = path.endsWith("/ai-tutor.html") || path === "/ai-tutor.html";
  var toolsPage = path.endsWith("/ai-learning-tools.html") || path === "/ai-learning-tools.html";
  var readerPage = path.endsWith("/pdf-reader.html") || path === "/pdf-reader.html";
  var materialsPage = path.endsWith("/materials.html") || path === "/materials.html";
  var hasTutorLink = !!document.querySelector('a[href*="ai-tutor.html"],a[href*="ai-learning-tools.html"]');
  var activeFlags = {};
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
    // Keep the page DOM intact. Replacing body.innerHTML here destroyed the
    // AI Learning Tools screen whenever the access RPC failed or returned no flags.
    var existing = document.getElementById("primeAiAccessNotice");
    if (existing) existing.remove();
    var overlay = document.createElement("div");
    overlay.id = "primeAiAccessNotice";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "primeAiAccessTitle");
    overlay.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:#070D1C;color:#F5F7FB;font-family:Inter,system-ui,sans-serif;overflow:auto";
    var card = document.createElement("main");
    card.style.cssText = "width:min(100%,460px);padding:32px 24px;border:1px solid #263653;border-radius:22px;background:#10192B;text-align:center;box-sizing:border-box;box-shadow:0 22px 70px #0008";
    var mark = document.createElement("div");
    mark.textContent = "PRIME CBT";
    mark.style.cssText = "font-size:12px;font-weight:800;letter-spacing:.18em;color:#31D3A2;margin-bottom:22px";
    var heading = document.createElement("h1");
    heading.id = "primeAiAccessTitle";
    heading.textContent = "Coming Soon";
    heading.style.cssText = "font-size:30px;line-height:1.2;margin:0 0 12px";
    var name = document.createElement("p");
    name.textContent = title + " is being prepared for wider access.";
    name.style.cssText = "font-size:15px;color:#D5DFEE;margin:0 0 10px";
    var copy = document.createElement("p");
    copy.textContent = "This premium feature unlocks at 9:00 p.m. WAT on 29 December 2026 when PRIME CBT Premium goes LIVE.";
    copy.style.cssText = "font-size:13px;line-height:1.7;color:#9AAAC2;margin:0 0 24px";
    var back = document.createElement("a");
    back.href = "/home.html";
    back.textContent = "Back to PRIME CBT";
    back.style.cssText = "display:inline-flex;justify-content:center;align-items:center;min-height:46px;padding:0 20px;border-radius:12px;background:#31D3A2;color:#070D1C;text-decoration:none;font-weight:750";
    card.append(mark, heading, name, copy, back);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }
  function lockNav(flags) {
    flags = flags || activeFlags;
    var toolsEnabled = ["ai_summaries","ai_flashcards","ai_quiz_me","ai_mind_maps","audio_explainer","ai_video_recommendations","learn_mastery_tests","learn_exam_insights","learn_personalised_learning","smart_revision_planner"].some(function (key) { return flags[key] === true; });
    document.querySelectorAll('a[href*="ai-tutor.html"]').forEach(function (link) {
      if (flags.ai_tutor === true) return;
      link.textContent = "🔒 AI Tutor · Coming Soon";
      link.setAttribute("aria-label", link.textContent);
      link.title = "Coming Soon — available when enabled for your PRIME CBT plan";
    });
    document.querySelectorAll('a[href*="ai-learning-tools.html"]').forEach(function (link) {
      if (toolsEnabled) return;
      link.textContent = "🔒 AI Study Tools · Coming Soon";
      link.setAttribute("aria-label", link.textContent);
      link.title = "Coming Soon — available when enabled for your PRIME CBT plan";
    });
  }
  function lockInlineTools() {
    if (readerPage) {
      var explainFab = document.getElementById("explainFab");
      if (explainFab) {
        explainFab.hidden = false;
        explainFab.disabled = true;
        explainFab.textContent = "🔒 Coming Soon";
        explainFab.setAttribute("aria-label", "PDF AI explanation — Coming Soon");
        explainFab.title = "Unlocks at 9:00 p.m. WAT on 29 December 2026";
      }
      var explainSheet = document.getElementById("explainSheet");
      if (explainSheet) explainSheet.hidden = true;
    }
    if (materialsPage) {
      var panel = document.querySelector(".learn-ai-panel");
      if (panel) {
        panel.innerHTML = "";
        var heading = document.createElement("h2");
        heading.textContent = "🔒 AI Tutor — Coming Soon";
        var copy = document.createElement("p");
        copy.textContent = "AI-powered lesson assistance unlocks at 9:00 p.m. WAT on 29 December 2026 when Premium goes LIVE.";
        panel.append(heading, copy);
      }
    }
    lockNav(activeFlags);
  }
  async function check() {
    try {
      var clientLib = await loadSupabase();
      var client = clientLib.createClient(URL, KEY);
      var sessionResult = await client.auth.getSession();
      var session = sessionResult && sessionResult.data && sessionResult.data.session;
      if (!session) {
        location.replace("/auth.html?mode=login");
        return;
      }
      var statusResult = await client.rpc("premium_access_status");
      if (window.__primePremiumLaunchLive === true) return;
      var flags = statusResult && statusResult.data && statusResult.data.feature_flags || {};
      activeFlags = flags;
      var toolFeatures = ["ai_summaries","ai_flashcards","ai_quiz_me","ai_mind_maps","audio_explainer","ai_video_recommendations","learn_mastery_tests","learn_exam_insights","learn_personalised_learning","smart_revision_planner"];
      var pageFeatures = tutorPage ? ["ai_tutor"]
        : toolsPage ? toolFeatures
        : readerPage ? ["ai_pdf_explanations"]
        : materialsPage ? ["learn_ai_tutor"]
        : toolFeatures.concat(["ai_tutor"]);
      var allowed = !!statusResult && !statusResult.error && pageFeatures.some(function (key) { return flags[key] === true; });
      lockNav(flags);
      if (!allowed) {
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
