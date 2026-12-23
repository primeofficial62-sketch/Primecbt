import adminHandler from "../api/admin.js";

function createResponseBridge() {
  let statusCode = 200;
  const headers = new Headers();
  let payload = null;
  return {
    res: {
      setHeader(name, value) {
        if (Array.isArray(value)) {
          headers.delete(name);
          for (const item of value) headers.append(name, item);
        } else {
          headers.set(name, String(value));
        }
      },
      status(code) {
        statusCode = Number(code) || 200;
        return {
          json(value) {
            payload = value;
          },
        };
      },
      json(value) {
        payload = value;
      },
    },
    response() {
      headers.set("Content-Type", "application/json; charset=utf-8");
      return new Response(JSON.stringify(payload), { status: statusCode, headers });
    },
  };
}

async function handleAdmin(request, env, executionCtx, internalCron = false) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const bridge = createResponseBridge();
  const req = {
    method: request.method,
    headers: Object.fromEntries(request.headers.entries()),
    body,
    internalCron,
  };

  await adminHandler(req, bridge.res, executionCtx, env);
  return bridge.response();
}

export default {
  async fetch(request, env, executionCtx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/admin" || url.pathname === "/api/admin/") {
      return handleAdmin(request, env, executionCtx, false);
    }

    // Do not silently proxy API traffic to an obsolete upstream. Only routes
    // implemented by this Worker are served; unknown API paths fail explicitly.
    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "API route not found." }, { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, executionCtx) {
    const request = new Request("https://prime-cbt.name.ng/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "run_jobs" }),
    });
    const response = await handleAdmin(request, env, executionCtx, true);
    if (!response.ok) {
      console.error("Scheduled question-generation run failed:", response.status, await response.text());
    }
  },
};
