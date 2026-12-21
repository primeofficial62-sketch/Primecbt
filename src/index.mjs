import createAssistantHandler from "../api/assistant.js";
import createLessonImageHandler from "../api/lesson-image.js";
import { handleDailyNudge } from "./handlers/daily-nudge.mjs";
import { handleEmail } from "./handlers/email.mjs";
import { handleExplain } from "./handlers/explain.mjs";
import { handleStudyTools } from "./handlers/study-tools.mjs";
import { processPdfQuestionBankJobs, handlePdfQuestionBank } from "./handlers/pdf-question-banks.mjs";
import { handleLearningIntelligence } from "./handlers/learning-intelligence.mjs";
import { handleAIIntelligence } from "./handlers/ai-intelligence.mjs";
import { handleAIAttachments } from "./handlers/ai-attachments.mjs";
import { handleChallenges, processEndedChallenges } from "./handlers/challenges.mjs";
import { handleAdmin } from "./handlers/admin.mjs";
import { handleR2Upload, handleR2Pdf } from "./handlers/r2-materials.mjs";
import { runCommunityNewsSync, processCommunityOpportunityLifecycle, handleCommunityImage, startCommunityNewsSyncRun, finishCommunityNewsSyncRun } from "./handlers/community-news.mjs";

const AI_PROTECTED_PATHS = new Set([
  "/api/assistant", "/api/lesson-image", "/api/explain", "/api/study-tools",
  "/api/learning-intelligence", "/api/ai-intelligence", "/api/ai-attachments"
]);
async function primeAiAccessResponse(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const json = (body, status) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
  if (!token) return json({ error: "Please sign in to use PRIME AI.", code: "AUTH_REQUIRED" }, 401);
  const url = String(env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  try {
    const response = await fetch(url + "/rest/v1/rpc/prime_ai_access_allowed", {
      method: "POST",
      headers: { apikey: key, authorization: "Bearer " + token, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) {
      console.error("PRIME AI access check failed:", response.status);
      return json({ error: "PRIME AI access could not be verified. Please try again shortly.", code: "AI_ACCESS_CHECK_FAILED" }, 503);
    }
    const allowed = await response.json();
    if (allowed !== true) return json({
      error: "PRIME AI is Coming Soon. Access is currently limited to approved test accounts and users granted Unlimited access.",
      code: "AI_ACCESS_RESTRICTED"
    }, 403);
    return null;
  } catch (error) {
    console.error("PRIME AI access check unavailable:", error?.message || String(error));
    return json({ error: "PRIME AI access could not be verified. Please try again shortly.", code: "AI_ACCESS_CHECK_FAILED" }, 503);
  }
}

export default {
  async scheduled(controller, env, ctx) {
    const secret = env.CRON_SECRET || "";

    if (controller.cron === "* * * * *") {
      // Prepare permanent 100-question PDF banks before other scheduled tasks.
      // Two bounded batches per tick accelerate preparation without starving course questions.
      try {
        const pdfBanks = await processPdfQuestionBankJobs(env, 2);
        if (pdfBanks.completed || pdfBanks.retried || pdfBanks.failed) console.log("PDF question-bank processing:", pdfBanks);
      } catch (error) {
        console.error("PDF question-bank processing failed:", error?.message || String(error));
      }
      // Run the durable question queue on every minute. Previously it ran only
      // on even minutes, leaving fresh and resumed jobs idle for up to 120s.
      const response = await handleAdmin(new Request("https://internal/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "run_jobs" })
      }), env, ctx);
      if (!response.ok) {
        console.error("Question-job processing failed:", response.status, (await response.text()).slice(0, 300));
      }
      try {
        const result = await processEndedChallenges(env);
        if (result.completed || result.notifications) console.log("Quiz challenge expiry sweep:", result);
      } catch (error) {
        console.error("Quiz challenge expiry sweep failed:", error?.message || String(error));
      }
      if (secret) {
        try {
          const retryResponse = await handleEmail(new Request("https://internal/api/email?action=staff-application-retry", {
            method: "POST",
            headers: { authorization: "Bearer " + secret }
          }), env);
          if (!retryResponse.ok) {
            console.error("Staff application email retry failed:", retryResponse.status, (await retryResponse.text()).slice(0, 300));
          }
        } catch (error) {
          console.error("Staff application email retry failed:", error?.message || String(error));
        }
      }
      // Community collection stays on odd UTC minutes so it cannot compete
      // with the question-generation worker on the same invocation.
      if (new Date(controller.scheduledTime).getUTCMinutes() % 2 === 1) {
        const startedAt = new Date().toISOString();
        const runId = await startCommunityNewsSyncRun(env, startedAt);
        if (!runId) {
          console.log("PRIME Community automatic news sync skipped: another collection is already running or the database lock is unavailable.");
        } else {
          try {
            const result = await runCommunityNewsSync(env);
            await finishCommunityNewsSyncRun(env, runId, result, null);
            console.log("PRIME Community automatic news sync:", { runId, startedAt, ...result });
          } catch (error) {
            await finishCommunityNewsSyncRun(env, runId, null, error);
            console.error("PRIME Community automatic news sync failed:", error?.message || String(error));
          }
        }
        try {
          const lifecycle = await processCommunityOpportunityLifecycle(env);
          if (lifecycle.expiredJobs || lifecycle.expiredOffers || lifecycle.remindersSent) console.log("PRIME Community opportunity lifecycle:", lifecycle);
        } catch (error) {
          console.error("PRIME Community opportunity lifecycle failed:", error?.message || String(error));
        }
      }
      return;
    }

    if (controller.cron === "0 7 * * *") {
      // Record one private Supabase storage snapshot every day for long-term growth forecasting.
      try {
        const usageResponse = await handleAdmin(new Request("https://internal/api/admin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "storage_usage_snapshot" })
        }), env, ctx);
        if (!usageResponse.ok) {
          console.error("Supabase storage snapshot failed:", usageResponse.status, (await usageResponse.text()).slice(0, 300));
        }
      } catch (error) {
        console.error("Supabase storage snapshot failed:", error?.message || String(error));
      }

      if (!secret) {
        console.error("Cloudflare daily nudge skipped: CRON_SECRET is not configured.");
        return;
      }
      const response = await handleDailyNudge(new Request("https://internal/api/daily-nudge", {
        method: "POST",
        headers: { authorization: "Bearer " + secret }
      }), env);
      if (!response.ok) {
        console.error("Cloudflare daily nudge failed:", response.status, (await response.text()).slice(0, 500));
      }
    }
  },
  async fetch(request, env, ctx) {
    const incomingUrl = new URL(request.url);

    // Public invite preview: expose only group name, description and cover image for valid invite tokens.
    const inviteMatch = incomingUrl.pathname.match(/^\/community-invite\/([0-9a-f-]{36})\/?$/i);
    if (inviteMatch) {
      const token = inviteMatch[1];
      const supabaseUrl = String(env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/, "");
      const publishableKey = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
      try {
        const lookup = await fetch(supabaseUrl + "/rest/v1/rpc/connect_public_invite_preview", {
          method: "POST",
          headers: { apikey: publishableKey, "content-type": "application/json" },
          body: JSON.stringify({ p_token: token }),
          signal: AbortSignal.timeout(6500)
        });
        if (!lookup.ok) return new Response("This group invitation is unavailable.", { status: 404, headers: { "cache-control": "no-store" } });
        const group = await lookup.json();
        if (!group || !group.name) return new Response("This group invitation is invalid or has expired.", { status: 404, headers: { "cache-control": "no-store" } });
        const pageUrl = new URL("/community.html?tab=connect&invite=" + token, request.url);
        const page = await env.ASSETS.fetch(new Request(pageUrl, request));
        if (!page.ok) return page;
        const escapeMeta = (value) => String(value || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const title = escapeMeta(group.name + " | PRIME CBT Community");
        const description = escapeMeta(group.description || "Join this student community on PRIME CBT.");
        const imageUrl = /^https?:\/\//i.test(String(group.image || "")) ? String(group.image) : "";
        const imageTag = imageUrl ? '<meta property="og:image" content="' + escapeMeta(imageUrl) + '">' : "";
        const metadata = '<meta property="og:type" content="website"><meta property="og:title" content="' + title + '"><meta property="og:description" content="' + description + '"><meta property="og:url" content="' + escapeMeta(incomingUrl.href) + '">' + imageTag + '<meta name="twitter:card" content="' + (imageUrl ? "summary_large_image" : "summary") + '"><meta name="twitter:title" content="' + title + '"><meta name="twitter:description" content="' + description + '">';
        return new HTMLRewriter()
          .on("title", { element(element) { element.setInnerContent(group.name + " | PRIME CBT Community"); } })
          .on("head", { element(element) {
            element.append(metadata, { html: true });
            element.append('<script>history.replaceState({}, "", location.pathname + "?tab=connect&invite=' + token + '");</script>', { html: true });
          } })
          .transform(page);
      } catch (error) {
        console.error("Connect invite preview failed:", error?.message || String(error));
        return new Response("Group invitation preview is temporarily unavailable.", { status: 503, headers: { "cache-control": "no-store", "retry-after": "5" } });
      }
    }

    if (AI_PROTECTED_PATHS.has(incomingUrl.pathname) || incomingUrl.pathname.startsWith("/api/ai-attachments/")) {
      const denied = await primeAiAccessResponse(request, env);
      if (denied) return denied;
    }

    if (incomingUrl.pathname === "/api/ai-attachments" || incomingUrl.pathname.startsWith("/api/ai-attachments/")) return handleAIAttachments(request, env);
    if (incomingUrl.pathname === "/api/assistant") {
      return createAssistantHandler(env)(request);
    }
    if (incomingUrl.pathname === "/api/lesson-image") {
      return createLessonImageHandler(env)(request);
    }
    if (incomingUrl.pathname === "/api/daily-nudge") return handleDailyNudge(request, env);
    if (incomingUrl.pathname === "/api/email") return handleEmail(request, env);
    if (incomingUrl.pathname === "/api/explain") return handleExplain(request, env);
    if (incomingUrl.pathname === "/api/study-tools") return handleStudyTools(request, env);
    if (incomingUrl.pathname === "/api/internal/pdf-question-bank/process") {
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405, headers: { "content-type": "application/json" } });
      const expected = String(env.CRON_SECRET || env.COMMUNITY_SYNC_SECRET || "");
      const supplied = (request.headers.get("x-pdf-bank-secret") || request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
      if (!expected || supplied !== expected) return new Response(JSON.stringify({ error: "Unauthorized." }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      try {
        const result = await processPdfQuestionBankJobs(env, 2);
        return new Response(JSON.stringify({ ok: true, ...result }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      } catch (error) {
        console.error("Manual PDF question-bank processing failed:", error?.message || String(error));
        return new Response(JSON.stringify({ ok: false, error: String(error?.message || error).slice(0, 300) }), { status: 500, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      }
    }
    // Saved PDF practice is a student learning endpoint, not an on-demand AI tool.
    if (incomingUrl.pathname === "/api/pdf-question-bank") return handlePdfQuestionBank(request, env);
    if (incomingUrl.pathname === "/api/learning-intelligence") return handleLearningIntelligence(request, env);
    if (incomingUrl.pathname === "/api/ai-intelligence") return handleAIIntelligence(request, env);
    if (incomingUrl.pathname === "/api/challenges") return handleChallenges(request, env);
    if (incomingUrl.pathname === "/api/community-news-sync") {
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405, headers: { "content-type": "application/json", Allow: "POST", "cache-control": "no-store" } });
      const token = (request.headers.get("x-community-sync-secret") || request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const validSecrets = [env.COMMUNITY_SYNC_SECRET, env.CRON_SECRET].filter(Boolean);
      if (!token || !validSecrets.some(secret => token === secret)) return new Response(JSON.stringify({ error: "Unauthorized." }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      // Lightweight authenticated probe avoids starting a second feed crawl during deployment verification.
      if (incomingUrl.searchParams.get("check") === "1") return new Response(JSON.stringify({ ok: true, route: "community-news-sync", authenticated: true }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      const startedAt = new Date().toISOString();
      const runId = await startCommunityNewsSyncRun(env, startedAt);
      if (!runId) return new Response(JSON.stringify({ ok: true, skipped: true, reason: "collection_already_running" }), { status: 202, headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": "60" } });
      try {
        const result = await runCommunityNewsSync(env);
        await finishCommunityNewsSyncRun(env, runId, result, null);
        return new Response(JSON.stringify({ ok: true, runId, startedAt, ...result }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      } catch (error) {
        await finishCommunityNewsSyncRun(env, runId, null, error);
        return new Response(JSON.stringify({ ok: false, runId, error: String(error?.message || error) }), { status: 500, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      }
    }
    // Phase 7 image delivery uses the publisher source context for safe CDN-host and redirect validation.
    if (incomingUrl.pathname === "/api/community-image") return handleCommunityImage(request);
    if (incomingUrl.pathname === "/api/admin") return handleAdmin(request, env, ctx);
    if (incomingUrl.pathname.startsWith("/api/r2-upload/")) return handleR2Upload(request, env);
    if (incomingUrl.pathname.startsWith("/api/material-pdf/")) return handleR2Pdf(request, env);

    // Every application API endpoint is handled above. Unknown API paths fail locally;
    // never forward production traffic to the retired Vercel origin.
    if (incomingUrl.pathname.startsWith("/api/")) {
      return new Response(JSON.stringify({ error: "API endpoint not found." }), {
        status: 404,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
      });
    }
    // Static delivery must survive optional HTML decoration failures. Keep the
    // original asset response available as the safe fallback for every page.
    let assetResponse;
    try {
      assetResponse = await env.ASSETS.fetch(request);
    } catch (error) {
      console.error("PRIME CBT static asset fetch failed:", incomingUrl.pathname, error?.stack || error?.message || String(error));
      return new Response("PRIME CBT could not retrieve this page. Please retry shortly.", {
        status: 503,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
          "retry-after": "5"
        }
      });
    }

    const contentType = assetResponse.headers.get("content-type") || "";
    // Keep the shared PRIME brand, open student lessons, WhatsApp-only support links, and route-specific theme assets current across student and public pages.
    if (contentType.includes("text/html")) {
      try {
        const isDedicatedAuthPage = incomingUrl.pathname === "/login.html" || incomingUrl.pathname === "/signup.html";
        const isCommunityPage = incomingUrl.pathname === "/community.html" || incomingUrl.pathname === "/community";
        return new HTMLRewriter().on("head", {
          element(element) {
            // Community keeps its established deep-navy and emerald palette; all other routes keep the unified app theme.
            const themeStyles = isCommunityPage
              ? '<link rel="stylesheet" href="/nav.css?v=20261217-community-navy-emerald-2">'
              : '<link rel="stylesheet" href="/prime-unified-theme.css?v=10"><link rel="stylesheet" href="/nav.css?v=20261215-unified-nav-v1">';
            const themeScripts = (isDedicatedAuthPage || isCommunityPage) ? "" : '<script src="/prime-theme.js?v=7" defer></script>';
            const aiGateScript = '<script src="/prime-ai-access.js?v=20261216-lock" defer></script>';
            element.append('<script>(function(){document.documentElement.setAttribute("data-prime-theme","dark");try{localStorage.setItem("prime-cbt-theme","dark");}catch(e){}})();</script>' + themeStyles + themeScripts + aiGateScript, { html: true });
          }
        })
        .on('meta[name="theme-color"]', {
          element(element) { element.setAttribute("content", isCommunityPage ? "#050B1A" : "#050B1A"); }
        })
        .on('meta[name="color-scheme"]', {
          element(element) { element.setAttribute("content", "dark"); }
        })
        .on('meta[name="apple-mobile-web-app-status-bar-style"]', {
          element(element) { element.setAttribute("content", "default"); }
        })
        .transform(assetResponse.clone());
      } catch (error) {
        console.error("PRIME CBT HTML decoration failed; serving original page:", incomingUrl.pathname, error?.stack || error?.message || String(error));
        return assetResponse;
      }
    }
    return assetResponse;
  },
};
