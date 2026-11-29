import createAssistantHandler from "../api/assistant.js";
import { handleDailyNudge } from "./handlers/daily-nudge.mjs";
import { handleEmail } from "./handlers/email.mjs";
import { handleExplain } from "./handlers/explain.mjs";
import { handleStudyTools } from "./handlers/study-tools.mjs";

export default {
  async scheduled(controller, env, ctx) {
    const secret = env.CRON_SECRET || "";
    if (!secret) {
      console.error("Cloudflare cron skipped: CRON_SECRET is not configured.");
      return;
    }
    const jobs = [];
    if (controller.cron === "0 6 * * *") {
      jobs.push(handleEmail(new Request("https://internal/api/email?action=daily", {
        method: "GET",
        headers: { authorization: "Bearer " + secret }
      }), env));
    }
    if (controller.cron === "0 7 * * *") {
      jobs.push(handleDailyNudge(new Request("https://internal/api/daily-nudge", {
        method: "POST",
        headers: { authorization: "Bearer " + secret }
      }), env));
    }
    if (jobs.length) {
      ctx.waitUntil(Promise.all(jobs).then(async (responses) => {
        for (const response of responses) {
          if (!response.ok) {
            console.error("Cloudflare scheduled job failed:", response.status, (await response.text()).slice(0, 500));
          }
        }
      }));
    }
  },
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);

    // The AI Study Assistant now runs inside this Cloudflare Worker.
    // Other API routes remain on the existing upstream until each is migrated
    // and verified; do not remove the fallback prematurely.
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
