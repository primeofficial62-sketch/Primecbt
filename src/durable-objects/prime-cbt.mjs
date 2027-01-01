/**
 * PRIME CBT Durable Object — live examination session coordinator.
 *
 * One Durable Object instance is addressed per immutable attempt ID.
 * The Worker must authenticate the student and supply trusted owner/attempt
 * metadata. Browser clients must never call this class directly.
 *
 * Live answers and navigation are temporary session state. The Worker must
 * persist the final result to D1 before calling the finalise operation.
 */
const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "no-store" }
});
const now = () => new Date().toISOString();
const safeInt = (value, min, max, label) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(label + " is invalid.");
  }
  return n;
};

export class PrimeCBT {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.ready = this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS exam_session (
          attempt_id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('active','submitting','submitted','expired','cancelled')),
          started_at TEXT NOT NULL,
          ends_at TEXT NOT NULL,
          submitted_at TEXT,
          duration_seconds INTEGER NOT NULL,
          question_count INTEGER NOT NULL,
          current_position INTEGER NOT NULL DEFAULT 0,
          answers_json TEXT NOT NULL DEFAULT '{}',
          navigation_json TEXT NOT NULL DEFAULT '{}',
          submission_key TEXT,
          result_persisted INTEGER NOT NULL DEFAULT 0,
          version INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS exam_session_owner_status
          ON exam_session(owner_id,status);
      `);
    });
  }

  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      try {
        const rows = [...this.ctx.storage.sql.exec("SELECT 1 AS connection_ok")];
        if (rows[0]?.connection_ok !== 1) throw new Error("SQLite probe failed.");
        return json({
          ok: true,
          service: "primecbt-durable-object",
          status: "connected",
          integration: "session-core-ready",
          readOnly: true
        });
      } catch (error) {
        console.error("PRIME CBT Durable Object health check failed:", error?.message || String(error));
        return json({ ok: false, service: "primecbt-durable-object", status: "unavailable" }, 503);
      }
    }

    // This is an internal Worker-to-DO protocol. Never expose the DO binding
    // directly to a browser or accept owner identity from an untrusted client.
    // Durable Objects are reached only through the Worker binding; the browser
    // has no direct binding. If an internal secret is configured, enforce it too.
    const expected = String(this.env.EXAM_SESSION_INTERNAL_SECRET || "");
    const supplied = String(request.headers.get("x-prime-internal-secret") || "");
    if (expected && supplied !== expected) return json({ error: "Unauthorized." }, 401);
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

    let body;
    try { body = await request.json(); }
    catch (_) { return json({ error: "A valid JSON body is required." }, 400); }

    const ownerId = String(body.owner_id || "").trim();
    const attemptId = String(body.attempt_id || "").trim();
    if (!ownerId || ownerId.length > 128 || !attemptId || attemptId.length > 128) {
      return json({ error: "A valid owner and attempt are required." }, 400);
    }

    try {
      switch (url.pathname) {
        case "/session/start": return await this.start(ownerId, attemptId, body);
        case "/session/get": return await this.get(ownerId, attemptId);
        case "/session/answer": return await this.answer(ownerId, attemptId, body);
        case "/session/navigate": return await this.navigate(ownerId, attemptId, body);
        case "/session/lock-submission": return await this.lockSubmission(ownerId, attemptId, body);
        case "/session/finalise": return await this.finalise(ownerId, attemptId, body);
        default: return json({ error: "Unknown examination session operation." }, 404);
      }
    } catch (error) {
      const message = String(error?.message || error);
      const status = message === "Session not found." ? 404 :
        message === "Session is locked." || message === "Session has ended." ? 409 : 400;
      return json({ error: message }, status);
    }
  }

  read(ownerId, attemptId) {
    const rows = [...this.ctx.storage.sql.exec(
      "SELECT * FROM exam_session WHERE attempt_id=? AND owner_id=? LIMIT 1",
      attemptId, ownerId
    )];
    if (!rows.length) throw new Error("Session not found.");
    const row = rows[0];
    return {
      attempt_id: row.attempt_id,
      status: row.status,
      started_at: row.started_at,
      ends_at: row.ends_at,
      submitted_at: row.submitted_at,
      duration_seconds: row.duration_seconds,
      question_count: row.question_count,
      current_position: row.current_position,
      answers: JSON.parse(row.answers_json || "{}"),
      navigation: JSON.parse(row.navigation_json || "{}"),
      submission_key: row.submission_key,
      result_persisted: Boolean(row.result_persisted),
      version: row.version,
      server_time: now()
    };
  }

  async start(ownerId, attemptId, body) {
    const existing = [...this.ctx.storage.sql.exec(
      "SELECT attempt_id FROM exam_session WHERE attempt_id=? LIMIT 1", attemptId
    )];
    if (existing.length) {
      const session = this.read(ownerId, attemptId);
      return json({ ok: true, resumed: true, session });
    }
    const duration = safeInt(body.duration_seconds, 1, 86400, "Duration");
    const count = safeInt(body.question_count, 1, 1000, "Question count");
    // Recovery supplies the original D1 timestamps. A normal new session
    // omits them and receives a fresh server-generated window.
    const suppliedStart = body.started_at == null ? null : Date.parse(String(body.started_at));
    const suppliedEnd = body.ends_at == null ? null : Date.parse(String(body.ends_at));
    if ((suppliedStart === null) !== (suppliedEnd === null) ||
        (suppliedStart !== null && (!Number.isFinite(suppliedStart) ||
          !Number.isFinite(suppliedEnd) || suppliedEnd <= suppliedStart ||
          Math.floor((suppliedEnd - suppliedStart) / 1000) !== duration))) {
      throw new Error("Original examination timestamps are invalid.");
    }
    const started = suppliedStart === null ? now() : new Date(suppliedStart).toISOString();
    const ends = suppliedEnd === null
      ? new Date(Date.parse(started) + duration * 1000).toISOString()
      : new Date(suppliedEnd).toISOString();
    this.ctx.storage.sql.exec(
      `INSERT INTO exam_session
       (attempt_id,owner_id,status,started_at,ends_at,duration_seconds,question_count,
        current_position,answers_json,navigation_json,version,updated_at)
       VALUES(?,?, 'active', ?, ?, ?, ?, 0, '{}', '{}', 1, ?)`,
      attemptId, ownerId, started, ends, duration, count, started
    );
    return json({ ok: true, resumed: false, session: this.read(ownerId, attemptId) }, 201);
  }

  async get(ownerId, attemptId) {
    const session = this.read(ownerId, attemptId);
    // Keep the session submittable after the countdown reaches zero. The Worker
    // rejects further student answers, then synchronises the final snapshot and
    // locks submission before persisting the permanent D1 result.
    return json({ ok: true, session, time_expired: Date.now() >= Date.parse(session.ends_at) });
  }

  async answer(ownerId, attemptId, body) {
    const session = this.read(ownerId, attemptId);
    const finalSync = body.final_submission === true && (session.status === "active" || session.status === "submitting");
    if (session.status !== "active" && !finalSync) throw new Error("Session is locked.");
    if (Date.now() >= Date.parse(session.ends_at) && body.final_submission !== true) throw new Error("Session has ended.");
    const index = safeInt(body.question_index, 0, session.question_count - 1, "Question index");
    if (typeof body.answer !== "string" && typeof body.answer !== "number" && body.answer !== null) {
      throw new Error("Answer must be a string, number or null.");
    }
    const answers = session.answers;
    if (body.answer === null || body.answer === "") delete answers[String(index)];
    else answers[String(index)] = body.answer;
    const stamp = now();
    this.ctx.storage.sql.exec(
      "UPDATE exam_session SET answers_json=?,version=version+1,updated_at=? WHERE attempt_id=? AND owner_id=? AND status IN ('active','submitting')",
      JSON.stringify(answers), stamp, attemptId, ownerId
    );
    return json({ ok: true, saved: true, version: session.version + 1, server_time: stamp });
  }

  async navigate(ownerId, attemptId, body) {
    const session = this.read(ownerId, attemptId);
    if (session.status !== "active") throw new Error("Session is locked.");
    if (Date.now() >= Date.parse(session.ends_at)) throw new Error("Session has ended.");
    const position = safeInt(body.current_position, 0, session.question_count - 1, "Current position");
    const navigation = session.navigation;
    navigation[String(position)] = now();
    const stamp = now();
    this.ctx.storage.sql.exec(
      "UPDATE exam_session SET current_position=?,navigation_json=?,version=version+1,updated_at=? WHERE attempt_id=? AND owner_id=? AND status='active'",
      position, JSON.stringify(navigation), stamp, attemptId, ownerId
    );
    return json({ ok: true, current_position: position, version: session.version + 1, server_time: stamp });
  }

  async lockSubmission(ownerId, attemptId, body) {
    const key = String(body.submission_key || "").trim();
    if (!key || key.length > 160) throw new Error("A valid submission key is required.");
    const session = this.read(ownerId, attemptId);
    if (session.status === "submitted") return json({ ok: true, duplicate: true, session });
    if (session.status === "submitting") {
      if (session.submission_key !== key) throw new Error("Session is locked.");
      return json({ ok: true, duplicate: true, session });
    }
    if (session.status !== "active") throw new Error("Session is locked.");
    const stamp = now();
    this.ctx.storage.sql.exec(
      "UPDATE exam_session SET status='submitting',submission_key=?,version=version+1,updated_at=? WHERE attempt_id=? AND owner_id=? AND status='active'",
      key, stamp, attemptId, ownerId
    );
    return json({ ok: true, duplicate: false, session: this.read(ownerId, attemptId) });
  }

  async finalise(ownerId, attemptId, body) {
    const key = String(body.submission_key || "").trim();
    if (!key) throw new Error("A submission key is required.");
    const session = this.read(ownerId, attemptId);
    if (session.status === "submitted" && session.result_persisted) {
      return json({ ok: true, duplicate: true, session });
    }
    if (session.status !== "submitting" || session.submission_key !== key) {
      throw new Error("Submission has not been safely locked.");
    }
    // The Worker calls this only after its D1 result transaction has committed.
    if (body.result_persisted !== true) {
      return json({ ok: false, requires_d1_commit: true, message: "Persist the permanent result in D1 before finalising the live session." }, 409);
    }
    const stamp = now();
    this.ctx.storage.sql.exec(
      "UPDATE exam_session SET status='submitted',submitted_at=?,result_persisted=1,version=version+1,updated_at=? WHERE attempt_id=? AND owner_id=? AND status='submitting' AND submission_key=?",
      stamp, stamp, attemptId, ownerId, key
    );
    return json({ ok: true, duplicate: false, session: this.read(ownerId, attemptId) });
  }
}
