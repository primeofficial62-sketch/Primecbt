export { PrimeCBT } from "./durable-objects/prime-cbt.mjs";
import createAssistantHandler from "../api/assistant.js";
import createLessonImageHandler from "../api/lesson-image.js";
import { handleDailyNudge } from "./handlers/daily-nudge.mjs";
import { handleTursoHealth } from "./handlers/turso-health.mjs";
import { handleD1Health } from "./handlers/d1-health.mjs";
import { handleEmail } from "./handlers/email.mjs";
import { handleExplain } from "./handlers/explain.mjs";
import { handleStudyTools } from "./handlers/study-tools.mjs";
import { handleLearningIntelligence } from "./handlers/learning-intelligence.mjs";
import { handleAIIntelligence } from "./handlers/ai-intelligence.mjs";
import { handleAIAttachments } from "./handlers/ai-attachments.mjs";
import { handleR2UserFiles } from "./handlers/r2-user-files.mjs";
import { handleChallenges, processEndedChallenges } from "./handlers/challenges.mjs";
import { handleReferrals } from "./handlers/referrals.mjs";
import { handleCheckins } from "./handlers/check-ins.mjs";
import { handleYearReview } from "./handlers/year-review.mjs";
import { handleYearReviewAdmin } from "./handlers/year-review-admin.mjs";
import { handleAdmin } from "./handlers/admin.mjs";
import { handleR2Upload, handleR2Pdf, handleR2Conversion } from "./handlers/r2-materials.mjs";
import { runCommunityNewsSync, handleCommunityImage, startCommunityNewsSyncRun, finishCommunityNewsSyncRun } from "./handlers/community-news.mjs";

function cleanInternalHtmlHref(value, baseUrl) {
  try {
    const target = new URL(value, baseUrl);
    if (target.origin !== baseUrl.origin || !/\.html$/i.test(target.pathname)) return null;
    target.pathname = target.pathname === "/index.html"
      ? "/"
      : target.pathname.replace(/\.html$/i, "");
    return target.pathname + target.search + target.hash;
  } catch (_) {
    return null;
  }
}
function rewriteInternalHtmlLinks(rewriter, baseUrl) {
  return rewriter.on("a[href]", {
    element(element) {
      const current = element.getAttribute("href");
      if (!current) return;
      const clean = cleanInternalHtmlHref(current, baseUrl);
      if (clean) element.setAttribute("href", clean);
    }
  });
}

const AI_PROTECTED_PATHS = new Set([
  "/api/assistant", "/api/lesson-image", "/api/explain", "/api/study-tools",
  "/api/learning-intelligence", "/api/ai-intelligence", "/api/ai-attachments"
]);
async function premiumFeatureForRequest(request) {
  const path = new URL(request.url).pathname;
  let body = {};
  if (request.method !== "GET" && request.method !== "HEAD") {
    try { body = await request.clone().json(); } catch (_) { body = {}; }
  }
  const action = String(body.action || "").toLowerCase();
  if (path === "/api/assistant") {
    // Reservation finalisation only settles the student's own already-created action.
    if (body.action === "finish_usage_reservation") return null;
    // Course explanations opened from Materials have their own daily feature allowance.
    if (body.course_explainer === true) return "learn_ai_summaries";
    // Voice playback reads an already-metered Tutor answer; GET only checks access.
    if (request.method === "GET" || body.action === "speech") return null;
    return body.learning_mode === true ? "learn_ai_tutor" : "ai_tutor";
  }
  if (path === "/api/lesson-image") return "ai_image_understanding";
  // PDF-reader AI uses the shared reserve/settle daily allowance in its handler.
  if (path === "/api/explain") return null;
  if (path === "/api/study-tools") {
    const map = {
      summary: "ai_summaries", flashcards: "ai_flashcards", quiz: "ai_quiz_me",
      learn_summary: "learn_ai_summaries", learn_flashcards: "learn_ai_flashcards",
      mind_map: "ai_mind_maps", mastery_test: "learn_mastery_tests",
      exam_insights: "learn_exam_insights", audio_explainer: "audio_explainer",
      video_recommendations: "ai_video_recommendations",
      personalised_plan: "learn_personalised_learning",
      compare_documents: "ai_summaries"
    };
    return map[action] || "ai_tutor";
  }
  if (path === "/api/learning-intelligence") {
    // Dashboard reads and automatic post-Tutor learning-memory extraction are part of
    // the page/Tutor interaction, not separate student-initiated AI tool uses.
    if (request.method === "GET" ||
        ["record_practice", "record_exam_outcome", "review_card", "dashboard", "record_turn"].includes(action)) return null;
    if (action === "generate_plan") return "learn_personalised_learning";
    if (action === "multi_agent_review") return "advanced_performance_insights";
    return "ai_summaries";
  }
  if (path === "/api/ai-intelligence") {
    // A Formula Library course scan is one bounded, student-initiated AI action.
    if (action === "formula_library") return "ai_summaries";
    // Calculator output and task-status polling do not start a new AI generation.
    if (action === "calculate" || action === "get_task") return null;
    if (action === "extract_visual") return "ai_image_understanding";
    if (action === "run_task") {
      if (body.task_type === "study_plan" || body.task_type === "revision_pack") return "smart_revision_planner";
      if (body.task_type === "academic_review") return "advanced_performance_insights";
    }
    return "ai_summaries";
  }
  // File upload/download is preparation for Tutor, not a separate AI inference.
  if (path.startsWith("/api/ai-attachments")) return null;
  return "ai_tutor";
}

async function primeAiAccessResponse(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const featureKey = await premiumFeatureForRequest(request);
  const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  if (!token) return { denied: json({ error: "Please sign in to use PRIME AI.", code: "AUTH_REQUIRED" }, 401) };
  if (!featureKey) return { denied: null, reservationId: null, token };
  const url = String(env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  const requestBody = request.method === "GET" || request.method === "HEAD" ? {} : await request.clone().json().catch(() => ({}));
  const courseExplainer = new URL(request.url).pathname === "/api/assistant" && requestBody.course_explainer === true;
  const suppliedReservationId = String(requestBody.usage_reservation_id || "");
  if (courseExplainer && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(suppliedReservationId)) {
    return { denied: json({ error: "The course explanation session is invalid. Please start the explanation again.", code: "INVALID_USAGE_RESERVATION" }, 400) };
  }
  const reservationId = courseExplainer ? suppliedReservationId : crypto.randomUUID();
  try {
    const response = await fetch(url + "/rest/v1/rpc/prime_reserve_ai_usage", { method: "POST", headers: { apikey: key, authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify({ p_feature_key: featureKey, p_reservation_id: reservationId }), signal: AbortSignal.timeout(7000) });
    if (!response.ok) { console.error("PRIME shared AI usage reservation failed:", featureKey, response.status); return { denied: json({ error: "AI access could not be verified. Please try again shortly.", code: "PREMIUM_ACCESS_CHECK_FAILED" }, 503) }; }
    const usage = await response.json();
    if (!usage || usage.allowed !== true) {
      const limited = usage && usage.code === "PREMIUM_USAGE_LIMIT_REACHED";
      return { denied: json({ error: limited ? "You've used all " + (usage.limit || 3) + " included uses today. Your shared daily allowance resets at midnight (Lagos time)." : "This feature is not currently available for this account.", code: usage && usage.code || "PREMIUM_FEATURE_RESTRICTED", feature: featureKey, used: usage && usage.used, limit: usage && usage.limit, remaining: usage && usage.remaining, period: usage && usage.period }, limited ? 429 : 403) };
    }
    return { denied: null, reservationId: usage.reservation_id || null, token, deferSettlement: courseExplainer };
  } catch (error) { console.error("PRIME shared AI usage reservation unavailable:", error?.message || String(error)); return { denied: json({ error: "AI access could not be verified. Please try again shortly.", code: "PREMIUM_ACCESS_CHECK_FAILED" }, 503) }; }
}
async function finishAiUsageResponse(response, access, env) {
  if (!access) return response;
  // Successful sections remain under one open reservation until the whole
  // multi-section explanation explicitly finishes. Failed sections are refunded.
  // Pro/Elite unlimited access has no reservation; expose that fact to the client
  // so it does not try to settle a reservation that was never created.
  if (access.deferSettlement && response.ok) {
    const headers = new Headers(response.headers);
    headers.set("X-Prime-AI-Usage-Tracked", access.reservationId ? "true" : "false");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  if (!access.reservationId) return response;
  const url = String(env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  try {
    const settled = await fetch(url + "/rest/v1/rpc/prime_finish_ai_usage", { method: "POST", headers: { apikey: key, authorization: "Bearer " + access.token, "content-type": "application/json" }, body: JSON.stringify({ p_reservation_id: access.reservationId, p_success: response.ok }), signal: AbortSignal.timeout(7000) });
    if (!settled.ok) console.error("PRIME AI usage settlement failed:", response.status, settled.status);
  } catch (error) { console.error("PRIME AI usage settlement unavailable:", error?.message || String(error)); }
  return response;
}
async function finishAiUsageReservation(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  if (!token) return json({ error: "Please sign in to finish this AI action.", code: "AUTH_REQUIRED" }, 401);
  let body = {};
  try { body = await request.clone().json(); } catch (_) {}
  const reservationId = String(body.usage_reservation_id || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reservationId)) return json({ error: "The AI usage reservation is invalid.", code: "INVALID_USAGE_RESERVATION" }, 400);
  const url = String(env.SUPABASE_URL || "https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  try {
    const settled = await fetch(url + "/rest/v1/rpc/prime_finish_ai_usage", {
      method: "POST",
      headers: { apikey: key, authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ p_reservation_id: reservationId, p_success: body.success === true }),
      signal: AbortSignal.timeout(7000)
    });
    if (!settled.ok) return json({ error: "Could not finalise this AI usage reservation.", code: "USAGE_SETTLEMENT_FAILED" }, 503);
    const result = await settled.json().catch(() => ({}));
    if (!result.saved) return json({ error: "The AI usage reservation could not be found for this account.", code: result.code || "RESERVATION_NOT_FOUND" }, 404);
    return json({ ok: true, status: result.status || (body.success === true ? "success" : "failed"), refunded: result.refunded === true });
  } catch (error) {
    console.error("PRIME AI course-explainer settlement unavailable:", error?.message || String(error));
    return json({ error: "Could not finalise this AI action. Please try again.", code: "USAGE_SETTLEMENT_UNAVAILABLE" }, 503);
  }
}
export default {
  async scheduled(controller, env, ctx) {
    const secret = env.CRON_SECRET || "";

    // Dedicated one-minute queue for the PDF reader's 100-question banks.
    // It runs independently of legacy course-question jobs to prevent starvation.
    if (controller.cron === "* * * * *") {
      const response = await handleAdmin(new Request("https://internal/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "run_pdf_question_banks" })
      }), env, ctx);
      let pdfProcessed = 0;
      if (!response.ok) {
        console.error("PDF practice-bank worker failed:", response.status, (await response.text()).slice(0, 500));
      } else {
        try { const data = await response.clone().json(); pdfProcessed = Number(data.processed)||0; console.log("PDF practice-bank worker:", data); }
        catch (_) { console.log("PDF practice-bank worker completed."); }
      }
      // Past-question imports have their own single-worker lane. Run it when the
      // PDF-bank lane is idle so the two extraction pipelines do not compete.
      if (pdfProcessed === 0) {
        const importResponse = await handleAdmin(new Request("https://internal/api/admin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "run_past_question_imports" })
        }), env, ctx);
        if (!importResponse.ok) console.error("Past-question import worker failed:",importResponse.status,(await importResponse.text()).slice(0,500));
        else console.log("Past-question import worker:",await importResponse.clone().text());
      }
      return;
    }

    if (controller.cron === "*/5 * * * *") {
      const startedAt = new Date().toISOString();
      const runId = await startCommunityNewsSyncRun(env, startedAt);
      try {
        const result = await runCommunityNewsSync(env);
        await finishCommunityNewsSyncRun(env, runId, result, null);
        console.log("PRIME Community automatic news sync:", { runId, startedAt, ...result });
      } catch (error) {
        await finishCommunityNewsSyncRun(env, runId, null, error);
        console.error("PRIME Community automatic news sync failed:", error?.message || String(error));
      }
      return;
    }

    // This private Worker call processes queued PDF/course question jobs and saves progress between runs.
    if (controller.cron !== "0 7 * * *") {
      const response = await handleAdmin(new Request("https://internal/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "run_jobs" })
      }), env, ctx);
      if (!response.ok) {
        console.error("Question-job cancellation failed:", response.status, (await response.text()).slice(0, 300));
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

    if (incomingUrl.pathname === "/api/assistant" && request.method === "POST") {
      const actionBody = await request.clone().json().catch(() => ({}));
      if (actionBody.action === "finish_usage_reservation") return finishAiUsageReservation(request, env);
    }

    let aiAccess = null;
    if (AI_PROTECTED_PATHS.has(incomingUrl.pathname) || incomingUrl.pathname.startsWith("/api/ai-attachments/")) {
      aiAccess = await primeAiAccessResponse(request, env);
      if (aiAccess && aiAccess.denied) return aiAccess.denied;
    }

    if (incomingUrl.pathname === "/api/ai-attachments" || incomingUrl.pathname.startsWith("/api/ai-attachments/")) return handleAIAttachments(request, env);
    if (incomingUrl.pathname === "/api/connect-attachments" || incomingUrl.pathname === "/api/avatar-upload" || incomingUrl.pathname.startsWith("/api/avatar/")) return handleR2UserFiles(request, env);
    if (incomingUrl.pathname === "/api/assistant") {
      return finishAiUsageResponse(await createAssistantHandler(env)(request), aiAccess, env);
    }
    if (incomingUrl.pathname === "/api/lesson-image") {
      return finishAiUsageResponse(await createLessonImageHandler(env)(request), aiAccess, env);
    }
    if (incomingUrl.pathname === "/api/internal/turso-health") return handleTursoHealth(request, env);
    if (incomingUrl.pathname === "/api/internal/d1-health") return handleD1Health(request, env);
    if (incomingUrl.pathname === "/api/internal/r2-health") {
      if (request.method !== "GET") return new Response(JSON.stringify({ error: "Method not allowed." }), {
        status: 405,
        headers: { "content-type": "application/json; charset=utf-8", Allow: "GET", "cache-control": "no-store" }
      });
      try {
        if (!env.PDF_BUCKET) throw new Error("PDF_BUCKET binding is not configured.");
        // List at most one key without returning object names or metadata.
        await env.PDF_BUCKET.list({ limit: 1 });
        return new Response(JSON.stringify({
          ok: true,
          service: "primecbt-r2",
          status: "connected",
          check: "list",
          readOnly: true
        }), {
          status: 200,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
        });
      } catch (error) {
        console.error("PRIME CBT R2 health check failed:", error?.message || String(error));
        return new Response(JSON.stringify({ ok: false, service: "primecbt-r2", status: "unavailable" }), {
          status: 503,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
        });
      }
    }
    if (incomingUrl.pathname === "/api/internal/durable-object-health") {
      if (request.method !== "GET") return new Response(JSON.stringify({ error: "Method not allowed." }), {
        status: 405,
        headers: { "content-type": "application/json; charset=utf-8", Allow: "GET", "cache-control": "no-store" }
      });
      try {
        if (!env.PRIME_CBT) throw new Error("PRIME_CBT binding is not configured.");
        const id = env.PRIME_CBT.idFromName("primecbt-health-check");
        const stub = env.PRIME_CBT.get(id);
        return await stub.fetch("https://primecbt-durable-object/health");
      } catch (error) {
        console.error("PRIME CBT Durable Object binding check failed:", error?.message || String(error));
        return new Response(JSON.stringify({ ok: false, service: "primecbt-durable-object", status: "unavailable" }), {
          status: 503,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
        });
      }
    }
    if (incomingUrl.pathname === "/api/daily-nudge") return handleDailyNudge(request, env);
    if (incomingUrl.pathname === "/api/email") return handleEmail(request, env);
    if (incomingUrl.pathname === "/api/explain") return handleExplain(request, env, ctx);
    if (incomingUrl.pathname === "/api/study-tools") return finishAiUsageResponse(await handleStudyTools(request, env), aiAccess, env);
    if (incomingUrl.pathname === "/api/learning-intelligence") return finishAiUsageResponse(await handleLearningIntelligence(request, env), aiAccess, env);
    if (incomingUrl.pathname === "/api/ai-intelligence") return finishAiUsageResponse(await handleAIIntelligence(request, env), aiAccess, env);
    if (incomingUrl.pathname === "/api/challenges") return handleChallenges(request, env);
    if (incomingUrl.pathname === "/api/referrals") return handleReferrals(request, env);
    if (incomingUrl.pathname === "/api/check-ins") return handleCheckins(request, env);
    if (incomingUrl.pathname === "/api/year-in-review") return handleYearReview(request, env);
    if (incomingUrl.pathname === "/api/year-review-admin") return handleYearReviewAdmin(request, env, ctx);
    if (incomingUrl.pathname === "/api/community-news-sync") {
      if (request.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405, headers: { "content-type": "application/json", Allow: "POST", "cache-control": "no-store" } });
      const secret = env.COMMUNITY_SYNC_SECRET || env.CRON_SECRET || "";
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!secret || token !== secret) return new Response(JSON.stringify({ error: "Unauthorized." }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      const startedAt = new Date().toISOString();
      const runId = await startCommunityNewsSyncRun(env, startedAt);
      try {
        const result = await runCommunityNewsSync(env);
        await finishCommunityNewsSyncRun(env, runId, result, null);
        return new Response(JSON.stringify({ ok: true, runId, startedAt, ...result }), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      } catch (error) {
        await finishCommunityNewsSyncRun(env, runId, null, error);
        return new Response(JSON.stringify({ ok: false, runId, error: String(error?.message || error) }), { status: 500, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      }
    }
    if (incomingUrl.pathname === "/api/community-image") return handleCommunityImage(request);
    if (incomingUrl.pathname === "/api/admin") return handleAdmin(request, env, ctx);
    if (incomingUrl.pathname.startsWith("/api/r2-upload/")) return handleR2Upload(request, env);
    if (incomingUrl.pathname.startsWith("/api/r2-conversion/")) return handleR2Conversion(request, env);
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
      // Let Cloudflare Assets resolve clean URLs itself; rewriting the clean AI Tools route
      // back to its .html filename can create an Assets redirect loop.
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

    // The service worker script must never be served from a stale browser/edge cache.
    // This is especially important after a deploy that fixes offline/navigation behavior.
    if (incomingUrl.pathname === "/sw.js") {
      const headers = new Headers(assetResponse.headers);
      headers.set("cache-control", "no-store, no-cache, must-revalidate, max-age=0");
      headers.set("pragma", "no-cache");
      headers.set("expires", "0");
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers
      });
    }

    const contentType = assetResponse.headers.get("content-type") || "";
    // The public marketing landing page has its own intentional black/green design.
    // Do not inject the in-app theme over it; only app routes receive the app theme.
    const isPublicLandingPage = incomingUrl.pathname === "/" || incomingUrl.pathname === "/index.html";
    if (contentType.includes("text/html") && isPublicLandingPage) {
      return rewriteInternalHtmlLinks(new HTMLRewriter(), incomingUrl).transform(assetResponse);
    }

    // Keep the shared PRIME brand and route-specific theme assets current across app pages.
    if (contentType.includes("text/html")) {
      try {
        const isDedicatedAuthPage = incomingUrl.pathname === "/login.html" || incomingUrl.pathname === "/signup.html";
        const isCommunityPage = incomingUrl.pathname === "/community.html" || incomingUrl.pathname === "/community";
        const isResultsPage = incomingUrl.pathname === "/results.html" || incomingUrl.pathname === "/results";
        return rewriteInternalHtmlLinks(new HTMLRewriter(), incomingUrl).on("head", {
          element(element) {
            // Results has its own complete page theme; do not inject the global navy theme over it.
            const themeStyles = isCommunityPage
              ? '<link rel="stylesheet" href="/nav.css?v=20261224-desktop-nav">'
              : isResultsPage
                ? ""
                : '<link rel="stylesheet" href="/prime-unified-theme.css?v=12"><link rel="stylesheet" href="/nav.css?v=20261224-desktop-nav">';
            const themeScripts = (isDedicatedAuthPage || isCommunityPage || isResultsPage) ? "" : '<script src="/prime-theme.js?v=8" defer></script>';
            const aiGateScript = '<script src="/prime-ai-access.js?v=20261216-lock" defer></script><script src="/premium-launch-ui.js?v=20261229-test-plan-only-access-v2" defer></script>';
            element.append('<script>(function(){document.documentElement.setAttribute("data-prime-theme","dark");try{localStorage.setItem("prime-cbt-theme","dark");}catch(e){}})();</script>' + themeStyles + themeScripts + aiGateScript, { html: true });
          }
        })
        .on('meta[name="theme-color"]', {
          element(element) { element.setAttribute("content", isResultsPage ? "#10182B" : "#070D1C"); }
        })
        .on('meta[name="color-scheme"]', {
          element(element) { element.setAttribute("content", "dark"); }
        })
        .on('meta[name="apple-mobile-web-app-status-bar-style"]', {
          element(element) { element.setAttribute("content", "default"); }
        })
        .on("body", {
          element(element) {
            if (!["/admin/admin.html","/admin","/admin/year-review.html","/year-in-review.html","/login.html","/signup.html"].includes(incomingUrl.pathname)) {
              element.append('<script src="/year-review-prompt.js?v=phase4-1" defer></script>', { html: true });
            }
            if (incomingUrl.pathname.toLowerCase().includes("admin") && !incomingUrl.pathname.toLowerCase().includes("year-review")) {
              element.append('<a href="/admin/year-review.html" style="position:fixed;right:18px;bottom:18px;z-index:99999;background:#31D3A2;color:#071321;border:1px solid #273852;border-radius:13px;padding:12px 16px;font:800 13px Manrope,Arial,sans-serif;text-decoration:none;box-shadow:0 10px 30px rgba(0,0,0,.35)">Student Awards &amp; Year Review</a>', { html: true });
            }
          }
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
