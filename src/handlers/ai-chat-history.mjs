const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const iso = () => new Date().toISOString();
const parseJson = (value, fallback = {}) => { try { return JSON.parse(value || ""); } catch { return fallback; } };
const safeTitle = value => String(value || "New chat").replace(/\s+/g, " ").trim().slice(0, 64) || "New chat";

async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return { error: json({ error: "Please sign in to access AI Tutor history." }, 401) };
  const url = String(env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";
  if (!url || !key) return { error: json({ error: "Authentication service is not configured." }, 503) };
  const response = await fetch(url + "/auth/v1/user", {
    headers: { apikey: key, authorization: "Bearer " + token },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) return { error: json({ error: "Your session has expired. Please sign in again." }, 401) };
  const user = await response.json();
  return user?.id ? { user } : { error: json({ error: "Your session could not be verified." }, 401) };
}
function conversationRow(row) {
  return { ...row, is_archived: !!row.is_archived, metadata: parseJson(row.metadata_json, {}) };
}

export async function handleAIChatHistory(request, env) {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!env.DB || typeof env.DB.prepare !== "function") return json({ error: "D1 AI Tutor history is not configured." }, 503);
  let auth;
  try { auth = await authenticate(request, env); }
  catch (error) {
    console.error("AI Tutor history authentication failed:", error?.message || String(error));
    return json({ error: "Could not verify your account." }, 503);
  }
  if (auth.error) return auth.error;
  const userId = auth.user.id;
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  try {
    if (action === "create") {
      const id = crypto.randomUUID(), now = iso();
      const metadata = body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata) ? body.metadata : {};
      await env.DB.prepare("INSERT INTO ai_conversations (id,user_id,title,metadata_json,created_at,updated_at,last_message_at) VALUES (?,?,?,?,?,?,?)")
        .bind(id, userId, safeTitle(body.title), JSON.stringify(metadata), now, now, now).run();
      return json({ id });
    }
    if (action === "save_message") {
      const conversationId = String(body.conversation_id || "");
      const role = String(body.role || "");
      const content = String(body.content || "");
      if (!/^[0-9a-f-]{36}$/i.test(conversationId) || !["user","assistant","system"].includes(role) || content.length > 60000) {
        return json({ error: "Invalid chat message." }, 400);
      }
      const conversation = await env.DB.prepare("SELECT id FROM ai_conversations WHERE id=? AND user_id=? LIMIT 1").bind(conversationId,userId).first();
      if (!conversation) return json({ error: "Conversation not found." }, 404);
      const id = crypto.randomUUID(), now = iso();
      await env.DB.prepare("INSERT INTO ai_messages (id,user_id,conversation_id,role,content,created_at) VALUES (?,?,?,?,?,?)")
        .bind(id,userId,conversationId,role,content,now).run();
      await env.DB.prepare("UPDATE ai_conversations SET updated_at=?,last_message_at=? WHERE id=? AND user_id=?")
        .bind(now,now,conversationId,userId).run();
      return json({ id });
    }
    if (action === "list") {
      const archived = body.archived === true ? 1 : 0;
      const result = await env.DB.prepare("SELECT id,title,is_archived,created_at,updated_at,last_message_at,metadata_json FROM ai_conversations WHERE user_id=? AND is_archived=? ORDER BY last_message_at DESC LIMIT 100")
        .bind(userId,archived).all();
      return json({ conversations: (result.results || []).map(conversationRow) });
    }
    if (action === "search") {
      const term = String(body.term || "").trim().slice(0,120);
      const archived = body.archived === true ? 1 : 0;
      if (!term) {
        const result = await env.DB.prepare("SELECT id,title,is_archived,created_at,updated_at,last_message_at,metadata_json FROM ai_conversations WHERE user_id=? AND is_archived=? ORDER BY last_message_at DESC LIMIT 100").bind(userId,archived).all();
        return json({ conversations: (result.results || []).map(conversationRow) });
      }
      const pattern = "%" + term.replace(/[\\%_]/g, "\\$&") + "%";
      const result = await env.DB.prepare("SELECT DISTINCT c.id,c.title,c.is_archived,c.created_at,c.updated_at,c.last_message_at,c.metadata_json FROM ai_conversations c LEFT JOIN ai_messages m ON m.conversation_id=c.id AND m.user_id=c.user_id WHERE c.user_id=? AND c.is_archived=? AND (c.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\') ORDER BY c.last_message_at DESC LIMIT 100")
        .bind(userId,archived,pattern,pattern).all();
      return json({ conversations: (result.results || []).map(conversationRow) });
    }
    if (action === "load") {
      const id = String(body.id || "");
      const conversation = await env.DB.prepare("SELECT id,title,is_archived,created_at,updated_at,last_message_at,metadata_json FROM ai_conversations WHERE id=? AND user_id=? LIMIT 1").bind(id,userId).first();
      if (!conversation) return json({ error: "Conversation not found." },404);
      const messageResult = await env.DB.prepare("SELECT id,role,content,created_at FROM ai_messages WHERE conversation_id=? AND user_id=? ORDER BY created_at DESC,id DESC LIMIT 100").bind(id,userId).all();
      const messages = (messageResult.results || []).reverse();
      let attachments = [];
      if (messages.length) {
        const ids = messages.map(item => item.id);
        const placeholders = ids.map(() => "?").join(",");
        const found = await env.DB.prepare("SELECT id,message_id,file_name,mime_type,size_bytes FROM ai_message_attachments WHERE user_id=? AND conversation_id=? AND message_id IN (" + placeholders + ") ORDER BY created_at ASC")
          .bind(userId,id,...ids).all();
        attachments = found.results || [];
      }
      return json({ conversation: conversationRow(conversation), messages, attachments });
    }
    if (action === "pin") {
      const id = String(body.id || "");
      const current = await env.DB.prepare("SELECT metadata_json FROM ai_conversations WHERE id=? AND user_id=? LIMIT 1").bind(id,userId).first();
      if (!current) return json({ error: "Conversation not found." },404);
      const metadata = { ...parseJson(current.metadata_json,{}), pinned: body.pinned === true };
      await env.DB.prepare("UPDATE ai_conversations SET metadata_json=?,updated_at=? WHERE id=? AND user_id=?")
        .bind(JSON.stringify(metadata),iso(),id,userId).run();
      return json({ ok:true });
    }
    if (action === "rename") {
      const id = String(body.id || "");
      const result = await env.DB.prepare("UPDATE ai_conversations SET title=?,updated_at=? WHERE id=? AND user_id=?")
        .bind(safeTitle(body.title),iso(),id,userId).run();
      return json({ ok:true, changes: result.meta?.changes ?? result.changes ?? 0 });
    }
    if (action === "archive" || action === "restore") {
      const id = String(body.id || "");
      await env.DB.prepare("UPDATE ai_conversations SET is_archived=?,updated_at=? WHERE id=? AND user_id=?")
        .bind(action === "archive" ? 1 : 0,iso(),id,userId).run();
      return json({ ok:true });
    }
    if (action === "delete") {
      const id = String(body.id || "");
      await env.DB.prepare("DELETE FROM ai_conversations WHERE id=? AND user_id=?").bind(id,userId).run();
      return json({ ok:true });
    }
    if (action === "edit_message") {
      const id = String(body.id || ""), content = String(body.content || "");
      if (content.length > 60000) return json({ error:"Message is too long." },400);
      await env.DB.prepare("UPDATE ai_messages SET content=? WHERE id=? AND user_id=?").bind(content,id,userId).run();
      return json({ ok:true });
    }
    if (action === "delete_message") {
      const id = String(body.id || "");
      await env.DB.prepare("DELETE FROM ai_messages WHERE id=? AND user_id=?").bind(id,userId).run();
      return json({ ok:true });
    }
    return json({ error:"Unknown AI Tutor history action." },400);
  } catch (error) {
    console.error("AI Tutor D1 history request failed:", error?.message || String(error));
    return json({ error:"AI Tutor history is temporarily unavailable." },502);
  }
}
