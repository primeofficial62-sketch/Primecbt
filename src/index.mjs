import createAssistantHandler from "../api/assistant.js";
import createLessonImageHandler from "../api/lesson-image.js";
import { handleDailyNudge } from "./handlers/daily-nudge.mjs";
import { handleEmail } from "./handlers/email.mjs";
import { handleExplain } from "./handlers/explain.mjs";
import { handleStudyTools } from "./handlers/study-tools.mjs";
import { handleChallenges, processEndedChallenges } from "./handlers/challenges.mjs";
import { handleAdmin } from "./handlers/admin.mjs";
import { handleThemeRollout } from "./handlers/theme-rollout.mjs";
import { handleR2Upload, handleR2Pdf } from "./handlers/r2-materials.mjs";

export default {
  async scheduled(controller, env, ctx) {
    const secret = env.CRON_SECRET || "";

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
    if (incomingUrl.pathname === "/api/challenges") return handleChallenges(request, env);
    if (incomingUrl.pathname === "/api/admin") return handleAdmin(request, env, ctx);
    if (incomingUrl.pathname === "/api/theme-rollout") return handleThemeRollout(request, env);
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
    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get("content-type") || "";
    if (contentType.includes("text/html") && !incomingUrl.pathname.startsWith("/admin/")) {
      return new HTMLRewriter().on("head", {
        element(element) {
          element.append('<link rel="stylesheet" href="/theme-rollout.css?v=10"><script src="/theme-rollout.js?v=10" defer></script>', { html: true });
        }
      }).transform(assetResponse);
    }
    return assetResponse;
  },
};
