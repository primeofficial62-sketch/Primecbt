import createAssistantHandler from "../api/assistant.js";
import { handleDailyNudge } from "./handlers/daily-nudge.mjs";
import { handleEmail } from "./handlers/email.mjs";
import { handleExplain } from "./handlers/explain.mjs";
import { handleStudyTools } from "./handlers/study-tools.mjs";
import { handleAdmin } from "./handlers/admin.mjs";

export default {
  async scheduled(controller, env, ctx) {
    const secret = env.CRON_SECRET || "";

    // This is a private in-process Worker call, not a public HTTP endpoint.
    // The adapter marks this exact internal origin as trusted for run_jobs.
    if (controller.cron === "* * * * *") {
      const response = await handleAdmin(new Request("https://internal/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "run_jobs" })
      }), env, ctx);
      if (!response.ok) {
        console.error("Cloudflare question queue failed:", response.status, (await response.text()).slice(0, 500));
      }
      return;
    }

    if (controller.cron === "0 7 * * *") {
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

    // The Engine 2.0 preview is restricted to admin login and the isolated dry-run API.
    // Do not expose the live app APIs through the preview Worker.
    if (env.PRIME_CBT_PREVIEW_READ_ONLY === "true" && incomingUrl.pathname.startsWith("/api/") && incomingUrl.pathname !== "/api/admin") {
      return new Response(JSON.stringify({ error: "This preview is restricted to the question-engine pilot." }), {
        status: 403,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (incomingUrl.pathname === "/api/assistant") {
      return createAssistantHandler(env)(request);
    }
    if (incomingUrl.pathname === "/api/daily-nudge") return handleDailyNudge(request, env);
    if (incomingUrl.pathname === "/api/email") return handleEmail(request, env);
    if (incomingUrl.pathname === "/api/explain") return handleExplain(request, env);
    if (incomingUrl.pathname === "/api/study-tools") return handleStudyTools(request, env);
    if (incomingUrl.pathname === "/api/admin") return handleAdmin(request, env, ctx);

    // Every application API endpoint is handled above. Unknown API paths fail locally;
    // never forward production traffic to the retired Vercel origin.
    if (incomingUrl.pathname.startsWith("/api/")) {
      return new Response(JSON.stringify({ error: "API endpoint not found." }), {
        status: 404,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
      });
    }
    return env.ASSETS.fetch(request);
  },
};
