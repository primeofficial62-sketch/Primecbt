import createAssistantHandler from "../api/assistant.js";
import { handleDailyNudge } from "./handlers/daily-nudge.mjs";
import { handleEmail } from "./handlers/email.mjs";
import { handleExplain } from "./handlers/explain.mjs";
import { handleStudyTools } from "./handlers/study-tools.mjs";
import { handleAdmin } from "./handlers/admin.mjs";

export default {
  async scheduled(controller, env, ctx) {
    const secret = env.CRON_SECRET || "";
    if (!secret) {
      console.error("Cloudflare cron skipped: CRON_SECRET is not configured.");
      return;
    }

    // Run the question queue inside the Scheduled invocation, not via waitUntil().
    // HTTP waitUntil work is limited to 30 seconds after the response; the queue
    // processor checkpoints its work and may need up to 150 seconds per invocation.
    if (controller.cron === "* * * * *") {
      const response = await handleAdmin(new Request("https://internal/api/admin", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-cron-secret": secret
        },
        body: JSON.stringify({ action: "run_jobs" })
      }), env);
      if (!response.ok) {
        console.error("Cloudflare question queue failed:", response.status, (await response.text()).slice(0, 500));
      }
      return;
    }

    if (controller.cron === "0 6 * * *") {
      const response = await handleEmail(new Request("https://internal/api/email?action=daily", {
        method: "GET",
        headers: { authorization: "Bearer " + secret }
      }), env);
      if (!response.ok) {
        console.error("Cloudflare scheduled email failed:", response.status, (await response.text()).slice(0, 500));
      }
    }
  },
  async fetch(request, env, ctx) {
    const incomingUrl = new URL(request.url);

    // Keep the upstream fallback temporarily as a rollback guard until live Cloudflare
    // smoke tests pass and the production cutover is approved.
    if (incomingUrl.pathname === "/api/assistant") {
      return createAssistantHandler(env)(request);
    }

    if (incomingUrl.pathname === "/api/daily-nudge") {
      return handleDailyNudge(request, env);
    }

    if (incomingUrl.pathname === "/api/email") {
      return handleEmail(request, env);
    }

    if (incomingUrl.pathname === "/api/explain") {
      return handleExplain(request, env);
    }

    if (incomingUrl.pathname === "/api/study-tools") {
      return handleStudyTools(request, env);
    }

    if (incomingUrl.pathname === "/api/admin") {
      return handleAdmin(request, env, ctx);
    }

    if (incomingUrl.pathname.startsWith("/api/")) {
      const upstreamUrl = new URL(
        incomingUrl.pathname + incomingUrl.search,
        "https://prime-cbt.vercel.app"
      );
      return fetch(new Request(upstreamUrl, request));
    }

    return env.ASSETS.fetch(request);
  },
};
