import { listD1ProviderKeys } from "../lib/d1-provider-keys.mjs";
import { groqText } from "../lib/ai-provider.mjs";
import { PRIME_AI_INTELLIGENCE_STANDARD } from "../lib/prime-ai-standard.mjs";

const learningProviderCache = new Map();
const safeText = (value, max = 5000) => String(value ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

async function learningProviderKeys(env, url, provider) {
  const keys = [], seen = new Set();
  const cacheKey = "d1|" + provider;
  const cached = learningProviderCache.get(cacheKey);
  if (cached && cached.until > Date.now()) return cached.keys;
  try {
    const rows = await listD1ProviderKeys(env, provider, { limit: 12 });
    for (const item of rows) {
      if (item.key && (!item.exhausted_until || Date.parse(item.exhausted_until) <= Date.now()) && !seen.has(item.key)) {
        keys.push({ key: item.key, id: item.id }); seen.add(item.key);
      }
    }
  } catch (error) {
    console.warn("Learning Intelligence " + provider + " D1 key-pool lookup failed:", error?.message || String(error));
  }
  learningProviderCache.set(cacheKey, { keys, until: Date.now() + 20000 });
  const fallback = provider === "openai" ? env.OPENAI_API_KEY : env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
  if (fallback && !seen.has(fallback)) keys.push({ key: fallback, id: null });
  return keys;
}

export async function learningText(env, url, system, prompt, options = {}) {
  const requestId = String(options.requestId || (globalThis.crypto?.randomUUID?.() || "learning-" + Date.now().toString(36)));
  const trace = (provider, outcome, details = {}) => {
    console.info("[PRIME AI provider]", JSON.stringify({
      request_id: requestId, feature: "learning_intelligence", provider, outcome,
      status: details.status || null, code: details.code || null
    }));
  };
  const answer = await groqText(env, url, PRIME_AI_INTELLIGENCE_STANDARD + "\n\n" + system, prompt, {
    ...options,
    onProvider: (provider, outcome, details) => trace(provider, outcome, details)
  });
  if (!answer) trace("none", "failed");
  return answer;
}
function parseObject(value) {
  const raw = String(value || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}
async function supa(env, url, key, token, path, options = {}) {
  if (path.startsWith("/rest/v1/")) {
    const db = env.DB;
    if (!db || typeof db.prepare !== "function") return { ok:false, status:503, data:{ message:"Learning database is unavailable." } };
    const parsed = new URL(path, "https://d1.local");
    const table = parsed.pathname.split("/").pop();
    const params = parsed.searchParams;
    const method = options.method || "GET";
    const now = new Date().toISOString();
    const json = value => JSON.stringify(value ?? {});
    const decode = row => row ? {
      ...row,
      ...(typeof row.profile === "string" ? { profile: JSON.parse(row.profile || "{}") } : {}),
      ...(typeof row.details === "string" ? { details: JSON.parse(row.details || "{}") } : {}),
      ...(typeof row.plan === "string" ? { plan: JSON.parse(row.plan || "[]") } : {})
    } : row;
    try {
      if (table === "ai_learning_events" && method === "POST") {
        const rows = Array.isArray(options.body) ? options.body : [options.body || {}];
        for (const row of rows) await db.prepare("INSERT INTO ai_learning_events (id,user_id,event_type,course_code,topic,details,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), row.user_id, row.event_type, row.course_code || null, row.topic || null, json(row.details), row.created_at || now).run();
        return { ok:true, status:201, data:null };
      }
      if (table === "ai_learning_profiles" && method === "GET") {
        const row = await db.prepare("SELECT profile,updated_at FROM ai_learning_profiles WHERE user_id=? LIMIT 1").bind(params.get("user_id")?.replace(/^eq\./,"") || "").first();
        return { ok:true, status:200, data:row ? [decode(row)] : [] };
      }
      if (table === "ai_learning_profiles" && method === "POST") {
        const row = options.body || {};
        await db.prepare("INSERT INTO ai_learning_profiles (user_id,profile,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET profile=excluded.profile,updated_at=excluded.updated_at")
          .bind(row.user_id, json(row.profile), row.updated_at || now).run();
        return { ok:true, status:201, data:null };
      }
      if (table === "ai_learning_events" && method === "GET") {
        const userId = params.get("user_id")?.replace(/^eq\./,"") || "";
        const eventType = params.get("event_type")?.replace(/^eq\./,"");
        const limit = Math.max(1, Math.min(250, Number(params.get("limit")) || 100));
        const order = params.get("order") === "created_at.asc" ? "ASC" : "DESC";
        const sql = "SELECT event_type,course_code,topic,details,created_at FROM ai_learning_events WHERE user_id=?" + (eventType ? " AND event_type=?" : "") + " ORDER BY created_at " + order + " LIMIT " + limit;
        const result = eventType ? await db.prepare(sql).bind(userId,eventType).all() : await db.prepare(sql).bind(userId).all();
        return { ok:true, status:200, data:(result.results || []).map(decode) };
      }
      if (table === "ai_revision_cards" && method === "POST") {
        const rows = Array.isArray(options.body) ? options.body : [options.body || {}];
        for (const row of rows) await db.prepare("INSERT INTO ai_revision_cards (id,user_id,course_code,topic,front,back,due_at,interval_days,ease_factor,repetitions,last_reviewed_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),row.user_id,row.course_code || null,row.topic || null,row.front,row.back,row.due_at || now,Number(row.interval_days)||0,Number(row.ease_factor)||2.5,Number(row.repetitions)||0,row.last_reviewed_at || null,row.created_at || now).run();
        return { ok:true, status:201, data:null };
      }
      if (table === "ai_revision_cards" && method === "GET") {
        const userId=params.get("user_id")?.replace(/^eq\./,"") || "";
        const id=params.get("id")?.replace(/^eq\./,"");
        const due=params.get("due_at")?.replace(/^lte\./,"");
        const limit=Math.max(1,Math.min(100,Number(params.get("limit"))||30));
        const order=params.get("order")==="due_at.asc"?"ASC":"DESC";
        let sql="SELECT id,course_code,topic,front,back,due_at,interval_days,ease_factor,repetitions FROM ai_revision_cards WHERE user_id=?";
        const binds=[userId];
        if(id){sql+=" AND id=?";binds.push(id);}
        if(due){sql+=" AND due_at<=?";binds.push(due);}
        sql+=" ORDER BY due_at "+order+" LIMIT "+limit;
        const result=await db.prepare(sql).bind(...binds).all();
        return {ok:true,status:200,data:result.results||[]};
      }
      if (table === "ai_revision_cards" && method === "PATCH") {
        const id=params.get("id")?.replace(/^eq\./,"") || "";
        const userId=params.get("user_id")?.replace(/^eq\./,"") || "";
        const row=options.body||{};
        await db.prepare("UPDATE ai_revision_cards SET interval_days=?,ease_factor=?,repetitions=?,due_at=?,last_reviewed_at=? WHERE id=? AND user_id=?")
          .bind(row.interval_days,row.ease_factor,row.repetitions,row.due_at,row.last_reviewed_at,id,userId).run();
        return {ok:true,status:200,data:null};
      }
      if (table === "ai_study_plans" && method === "POST") {
        const row=options.body||{}, id=crypto.randomUUID();
        await db.prepare("INSERT INTO ai_study_plans (id,user_id,title,goal,plan,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
          .bind(id,row.user_id,row.title,row.goal,json(row.plan),row.status||"active",now,now).run();
        return {ok:true,status:201,data:[{id,title:row.title,goal:row.goal,plan:row.plan,status:row.status||"active",updated_at:now}]};
      }
      if (table === "ai_study_plans" && method === "GET") {
        const userId=params.get("user_id")?.replace(/^eq\./,"") || "";
        const status=params.get("status")?.replace(/^eq\./,"");
        const limit=Math.max(1,Math.min(30,Number(params.get("limit"))||5));
        const result=status
          ? await db.prepare("SELECT id,title,goal,plan,status,updated_at FROM ai_study_plans WHERE user_id=? AND status=? ORDER BY updated_at DESC LIMIT "+limit).bind(userId,status).all()
          : await db.prepare("SELECT id,title,goal,plan,status,updated_at FROM ai_study_plans WHERE user_id=? ORDER BY updated_at DESC LIMIT "+limit).bind(userId).all();
        return {ok:true,status:200,data:(result.results||[]).map(decode)};
      }
      return {ok:false,status:400,data:{message:"Unsupported D1 learning-data operation: "+method+" "+table}};
    } catch (error) {
      console.error("PRIME learning D1 operation failed:", error?.message || String(error));
      return {ok:false,status:500,data:{message:"Could not save or load learning data."}};
    }
  }
  const response = await fetch(url + path, {
    method: options.method || "GET",
    headers: {
      apikey: key, authorization: "Bearer " + token, "content-type": "application/json",
      ...(options.prefer ? { Prefer: options.prefer } : {})
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(12000)
  });
  const body = await response.text();
  let data = null; try { data = body ? JSON.parse(body) : null; } catch {}
  return { ok: response.ok, status: response.status, data };
}
function errorMessage(result, fallback) {
  return result?.data?.message || result?.data?.details || result?.data?.hint || fallback;
}

export function buildWeaknessAnalysis(events = []) {
  const groups = new Map();
  for (const event of Array.isArray(events) ? events : []) {
    if (event?.event_type !== "practice_result" || !event.details) continue;
    const total = Math.max(0, Math.min(500, Number(event.details.total) || 0));
    if (!total) continue;
    const correct = Math.max(0, Math.min(total, Number(event.details.correct) || 0));
    const topic = safeText(event.topic, 140) || "General practice";
    const course = safeText(event.course_code, 80);
    const key = (course + "::" + topic).toLowerCase();
    if (!groups.has(key)) groups.set(key, { topic, course_code: course || null, attempts: [] });
    groups.get(key).attempts.push({
      total, correct,
      created_at: event.created_at || null
    });
  }
  const topics = [...groups.values()].map(group => {
    const attempts = group.attempts.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    const questions = attempts.reduce((sum, item) => sum + item.total, 0);
    const correct = attempts.reduce((sum, item) => sum + item.correct, 0);
    const accuracy = questions ? Math.round(correct / questions * 100) : 0;
    const recent = attempts.slice(0, 3);
    const previous = attempts.slice(3, 6);
    const rate = list => {
      const total = list.reduce((sum, item) => sum + item.total, 0);
      return total ? Math.round(list.reduce((sum, item) => sum + item.correct, 0) / total * 100) : null;
    };
    const recent_accuracy = rate(recent);
    const previous_accuracy = rate(previous);
    const trend = previous_accuracy === null ? "new"
      : recent_accuracy - previous_accuracy >= 8 ? "improving"
      : previous_accuracy - recent_accuracy >= 8 ? "declining" : "steady";
    const evidence = attempts.length >= 3 && questions >= 10;
    const status = !evidence ? "monitor"
      : accuracy < 60 ? "needs_attention"
      : accuracy < 75 ? "developing"
      : accuracy >= 80 ? "strength" : "steady";
    const recommendation = status === "needs_attention"
      ? "Revisit the core lesson, then practise a short set of questions on this topic."
      : status === "developing"
        ? "Review the questions you missed and complete another focused practice set."
        : status === "strength"
          ? "Maintain this topic with spaced revision and occasional mixed questions."
          : "Collect a little more practice evidence before assigning a mastery level.";
    return {
      topic: group.topic, course_code: group.course_code, attempts: attempts.length,
      questions, correct, accuracy, recent_accuracy, previous_accuracy, trend,
      status, confidence: evidence ? "moderate" : "limited", recommendation
    };
  }).sort((a, b) => {
    const rank = { needs_attention: 0, developing: 1, monitor: 2, steady: 3, strength: 4 };
    return rank[a.status] - rank[b.status] || a.accuracy - b.accuracy;
  });
  return {
    topics,
    needs_attention: topics.filter(item => item.status === "needs_attention").slice(0, 8),
    developing: topics.filter(item => item.status === "developing").slice(0, 8),
    strengths: topics.filter(item => item.status === "strength").slice(0, 5),
    total_topics: topics.length,
    total_attempts: topics.reduce((sum, item) => sum + item.attempts, 0),
    total_questions: topics.reduce((sum, item) => sum + item.questions, 0)
  };
}

export async function handleLearningIntelligence(request, env) {
  if (request.method !== "POST" && request.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 50000) return json({ error: "Learning request is too large." }, 413);
  const url = String(env.SUPABASE_AUTH_URL || "https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in to use learning intelligence." }, 401);
  const auth = await supa(env, url, key, token, "/auth/v1/user");
  if (!auth.ok || !auth.data?.id) return json({ error: "Your session has expired. Please sign in again." }, 401);
  let body = {};
  if (request.method === "POST") {
    try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  }
  const userId = auth.data.id;
  const action = request.method === "GET" ? "dashboard" : safeText(body.action, 40);
  try {
    if (action === "record_exam_outcome") {
      const actual = Number(body.actual_score), predicted = Number(body.predicted_score);
      if (!Number.isFinite(actual) || actual < 0 || actual > 100 || !Number.isFinite(predicted) || predicted < 0 || predicted > 100) return json({error:"Enter an actual exam score and the estimate shown by PRIME (0–100)."},400);
      const saved = await supa(env,url,key,token,"/rest/v1/ai_learning_events",{method:"POST",prefer:"return=minimal",body:{user_id:userId,event_type:"exam_outcome",course_code:safeText(body.course_code,80)||null,topic:safeText(body.exam_label,140)||"Exam outcome",details:{actual_score:actual,predicted_score:predicted,error:actual-predicted}}});
      if(!saved.ok) return json({error:errorMessage(saved,"Could not save your exam outcome.")},saved.status);
      return json({saved:true,absolute_error:Math.abs(actual-predicted)});
    }
    if (action === "multi_agent_review") {
      const question = safeText(body.question, 3000);
      const context = safeText(body.context, 9000);
      if (!question) return json({ error: "Enter a question or answer for the agents to review." }, 400);
      const input = JSON.stringify({ question, supplied_context: context || "No additional course material supplied." });
      const agents = [
        { role: "Lecturer", prompt: "Act as an independent university lecturer. Explain the core concepts accurately, identify prerequisite knowledge, and give a clear teaching response." },
        { role: "Examiner", prompt: "Act as an independent university examiner. Identify what a strong answer must contain, likely assessment criteria, gaps, and two challenging follow-up questions. Do not invent an official marking scheme." },
        { role: "Reviewer", prompt: "Act as an independent academic reviewer. Check factual consistency, reasoning, omissions, ambiguous claims and unsupported assertions. Give corrections and a quality judgement." }
      ];
      const outputs = await Promise.all(agents.map(async agent => ({
        role: agent.role,
        response: await learningText(env, url, agent.prompt + " Use only supplied context for claims about the student's material; clearly label general knowledge. Return concise structured Markdown.", input, { maxTokens: 1200, timeoutMs: 35000, temperature: 0.25 })
      })));
      if (outputs.some(item => !item.response)) return json({ error: "One of the independent AI agents did not return a response. Please try again." }, 502);
      const synthesis = await learningText(env, url,
        "You are the synthesis coordinator for three independent academic agents. Reconcile disagreements transparently, retain distinct insights, correct unsupported statements, and produce one actionable student response. Do not pretend the agents agreed when they did not. Return JSON only: {\"synthesis\":\"\",\"disagreements\":[\"\"],\"next_steps\":[\"\"]}.",
        JSON.stringify({ question, agents: outputs }), { maxTokens: 1800, timeoutMs: 35000, temperature: 0.2, responseFormat: { type: "json_object" } });
      const result = parseObject(synthesis);
      if (!result?.synthesis) return json({ error: "The agent coordinator could not reconcile the responses. Please try again." }, 502);
      await supa(env,url,key,token,"/rest/v1/ai_learning_events",{method:"POST",prefer:"return=minimal",body:{user_id:userId,event_type:"tutor_turn",topic:"Multi-agent academic review",details:{agent_count:3,roles:outputs.map(x=>x.role)}}});
      return json({ completed:true, agents:outputs, synthesis:result.synthesis, disagreements:Array.isArray(result.disagreements)?result.disagreements.slice(0,6):[], next_steps:Array.isArray(result.next_steps)?result.next_steps.slice(0,6):[] });
    }
    if (action === "dashboard") {
      const [profile, events, practiceEvents, cards, plans] = await Promise.all([
        supa(env,url,key,token,"/rest/v1/ai_learning_profiles?select=profile,updated_at&user_id=eq."+userId+"&limit=1"),
        supa(env,url,key,token,"/rest/v1/ai_learning_events?select=event_type,course_code,topic,details,created_at&user_id=eq."+userId+"&order=created_at.desc&limit=100"),
        supa(env,url,key,token,"/rest/v1/ai_learning_events?select=event_type,course_code,topic,details,created_at&user_id=eq."+userId+"&event_type=eq.practice_result&order=created_at.desc&limit=200"),
        supa(env,url,key,token,"/rest/v1/ai_revision_cards?select=id,course_code,topic,front,back,due_at,interval_days,repetitions&user_id=eq."+userId+"&due_at=lte."+encodeURIComponent(new Date().toISOString())+"&order=due_at.asc&limit=30"),
        supa(env,url,key,token,"/rest/v1/ai_study_plans?select=id,title,goal,plan,status,updated_at&user_id=eq."+userId+"&status=eq.active&order=updated_at.desc&limit=5")
      ]);
      for (const result of [profile,events,practiceEvents,cards,plans]) if (!result.ok) return json({ error: errorMessage(result,"Could not load your learning dashboard.") }, result.status);
      const practice = (practiceEvents.data || []).filter(e => e.details && Number.isFinite(Number(e.details.total)) && Number(e.details.total) > 0).slice(0, 100);
      const attempts = practice.length;
      const questions = practice.reduce((sum,e)=>sum+Math.max(0,Number(e.details.total)||0),0);
      const correct = practice.reduce((sum,e)=>sum+Math.max(0,Math.min(Number(e.details.total)||0,Number(e.details.correct)||0)),0);
      const posteriorMean = (correct + 2) / (questions + 4);
      const z = 1.96, n = questions + 4, p = posteriorMean;
      const denom = 1 + z*z/n, centre = (p + z*z/(2*n))/denom;
      const margin = z*Math.sqrt((p*(1-p)/n)+(z*z/(4*n*n)))/denom;
      const recent = practice.slice(0, 8);
      const recentQuestions = recent.reduce((sum,e)=>sum+(Number(e.details.total)||0),0);
      const recentCorrect = recent.reduce((sum,e)=>sum+(Number(e.details.correct)||0),0);
      const recentMean = recentQuestions ? recentCorrect/recentQuestions : posteriorMean;
      const estimate = Math.round(Math.max(0,Math.min(1,(posteriorMean*0.65+recentMean*0.35)))*100);
      const outcomes=(events.data||[]).filter(e=>e.event_type==="exam_outcome"&&Number.isFinite(Number(e.details?.actual_score))&&Number.isFinite(Number(e.details?.predicted_score)));
      let calibratedEstimate=estimate, calibration={status:"provisional",outcomes:outcomes.length,method:"Bayesian practice estimate; personal calibration begins after five recorded exam outcomes."};
      let calibrationRmse=0;
      if(outcomes.length>=5){
        const pairs=outcomes.map(e=>({x:Number(e.details.predicted_score),y:Number(e.details.actual_score)}));
        const mx=pairs.reduce((a,p)=>a+p.x,0)/pairs.length,my=pairs.reduce((a,p)=>a+p.y,0)/pairs.length;
        const variance=pairs.reduce((a,p)=>a+(p.x-mx)**2,0);
        const covariance=pairs.reduce((a,p)=>a+(p.x-mx)*(p.y-my),0);
        const slope=variance>1?Math.max(0.25,Math.min(2,covariance/variance)):1;
        const intercept=variance>1?my-slope*mx:my-mx;
        calibratedEstimate=Math.round(Math.max(0,Math.min(100,intercept+slope*estimate)));
        calibrationRmse=Math.sqrt(pairs.reduce((a,p)=>a+(p.y-(intercept+slope*p.x))**2,0)/pairs.length);
        calibration={status:"personalised_empirical",outcomes:outcomes.length,method:variance>1?"Linear calibration fitted to your recorded exam outcomes":"Average personal score adjustment",mean_absolute_error:Math.round(pairs.reduce((a,p)=>a+Math.abs(p.y-p.x),0)/pairs.length),average_bias:Math.round(pairs.reduce((a,p)=>a+p.y-p.x,0)/pairs.length),model_error:Math.round(calibrationRmse)};
      }
      const reliability = questions >= 100 && attempts >= 8 && outcomes.length>=5 ? "higher" : questions >= 30 && attempts >= 3 ? "moderate" : "low";
      const readiness = attempts ? {
        estimated_score:calibratedEstimate, lower_bound:Math.max(0,Math.round(calibratedEstimate-(margin*100)-calibrationRmse)), upper_bound:Math.min(100,Math.round(calibratedEstimate+(margin*100)+calibrationRmse)),
        attempts, questions, correct, reliability, calibration,
        label:estimate>=80?"Strong current practice performance":estimate>=60?"Developing practice performance":"More revision recommended",
        caveat:calibration.status==="personalised_empirical"?"Adjusted using "+calibration.outcomes+" actual exam outcomes you recorded. This is personal historical calibration, not a guarantee; different exams and difficulty levels can still change results.":"This is a provisional practice-based estimate, not yet personally calibrated. Record at least five actual exam outcomes to let PRIME learn how your practice scores relate to your real results."
      } : null;
      const weakness_analysis = buildWeaknessAnalysis(practiceEvents.data || []);
      return json({ profile: profile.data?.[0]?.profile || {}, recent_events: events.data || [], due_cards: cards.data || [], plans: plans.data || [], readiness, weakness_analysis });
    }
    if (action === "record_turn") {
      const userMessage = safeText(body.user_message, 5000), assistantMessage = safeText(body.assistant_message, 9000);
      if (!userMessage || !assistantMessage) return json({ error: "A learner question and tutor response are required." }, 400);
      const courseCode = safeText(body.course_code, 80) || null;
      const recent = Array.isArray(body.recent_context) ? body.recent_context.slice(-6).map(x => ({ role: safeText(x.role,12), content: safeText(x.content,1200) })) : [];
      const extraction = await learningText(env,url,
        "You are an academic learning analyst. Extract only evidence demonstrated in the supplied student-tutor exchange. Do not infer personal traits. Return valid JSON only.",
        JSON.stringify({ course_code: courseCode, recent_context: recent, student_question: userMessage, tutor_answer: assistantMessage }) +
        "\nReturn {\"topics\":[{\"name\":\"\",\"status\":\"understood|developing|struggling|unknown\",\"evidence\":\"\",\"confidence\":0.0}],\"misconceptions\":[\"\"],\"strengths\":[\"\"],\"next_step\":\"\",\"flashcards\":[{\"front\":\"\",\"back\":\"\"}]}. Use empty arrays when evidence is insufficient.",
        { maxTokens: 1400, temperature: 0.1, timeoutMs: 30000 });
      const insight = parseObject(extraction) || { topics: [], misconceptions: [], strengths: [], next_step: "", flashcards: [] };
      const event = await supa(env,url,key,token,"/rest/v1/ai_learning_events",{
        method:"POST",prefer:"return=minimal",
        body:{ user_id:userId,event_type:"tutor_turn",course_code:courseCode,topic:(insight.topics||[]).slice(0,1).map(x=>safeText(x.name,120))[0]||null,
          details:{ question:userMessage, topics:(insight.topics||[]).slice(0,12), misconceptions:(insight.misconceptions||[]).slice(0,8), strengths:(insight.strengths||[]).slice(0,8), next_step:safeText(insight.next_step,500) } }
      });
      if (!event.ok) return json({ error:errorMessage(event,"Could not save learning progress.") },event.status);
      const existing = await supa(env,url,key,token,"/rest/v1/ai_learning_profiles?select=profile&user_id=eq."+userId+"&limit=1");
      const previous = existing.data?.[0]?.profile || {};
      const topicMap = new Map((Array.isArray(previous.topics)?previous.topics:[]).map(t=>[String(t.name||"").toLowerCase(),t]));
      for (const topic of (insight.topics||[]).slice(0,12)) {
        const name=safeText(topic.name,120); if(!name) continue;
        const id=name.toLowerCase(), old=topicMap.get(id)||{name,observations:0,history:[]};
        old.observations=(Number(old.observations)||0)+1; old.status=safeText(topic.status,24)||"unknown";
        old.last_evidence=safeText(topic.evidence,400); old.confidence=Math.max(0,Math.min(1,Number(topic.confidence)||0));
        old.course_code=courseCode; old.history=[...(old.history||[]).slice(-4),{status:old.status,at:new Date().toISOString()}];
        topicMap.set(id,old);
      }
      const profile = {
        ...previous, topics:[...topicMap.values()].slice(-150),
        strengths:[...new Set([...(previous.strengths||[]),...(insight.strengths||[]).map(x=>safeText(x,180)).filter(Boolean)])].slice(-40),
        misconceptions:[...new Set([...(previous.misconceptions||[]),...(insight.misconceptions||[]).map(x=>safeText(x,220)).filter(Boolean)])].slice(-40),
        next_step:safeText(insight.next_step,500), last_active_at:new Date().toISOString()
      };
      const saved = await supa(env,url,key,token,"/rest/v1/ai_learning_profiles?on_conflict=user_id",{
        method:"POST",prefer:"resolution=merge-duplicates,return=minimal",body:{user_id:userId,profile,updated_at:new Date().toISOString()}
      });
      if (!saved.ok) return json({ error:errorMessage(saved,"Could not update your learning profile.") },saved.status);
      const cards=(insight.flashcards||[]).filter(c=>c?.front&&c?.back).slice(0,4).map(c=>({
        user_id:userId,course_code:courseCode,topic:safeText((insight.topics||[])[0]?.name,120)||"General revision",
        front:safeText(c.front,400),back:safeText(c.back,800)
      }));
      if(cards.length) await supa(env,url,key,token,"/rest/v1/ai_revision_cards",{method:"POST",prefer:"return=minimal",body:cards});
      return json({ saved:true, insight:{topics:insight.topics||[],next_step:insight.next_step||"",misconceptions:insight.misconceptions||[]} });
    }
    if (action === "record_practice") {
      const courseCode=safeText(body.course_code,80)||null, topic=safeText(body.topic,140)||"General practice";
      const score=Math.max(0,Math.min(100,Number(body.score)||0)), total=Math.max(0,Math.min(500,Number(body.total)||0));
      const correct=Math.max(0,Math.min(total,Number(body.correct)||0));
      const saved=await supa(env,url,key,token,"/rest/v1/ai_learning_events",{
        method:"POST",prefer:"return=minimal",
        body:{user_id:userId,event_type:"practice_result",course_code:courseCode,topic,details:{score,total,correct,source:safeText(body.source,40)||"AI Learning Tools"}}
      });
      if(!saved.ok) return json({error:errorMessage(saved,"Could not save practice performance.")},saved.status);
      const existing=await supa(env,url,key,token,"/rest/v1/ai_learning_profiles?select=profile&user_id=eq."+userId+"&limit=1");
      const profile=existing.data?.[0]?.profile||{}, rows=Array.isArray(profile.topics)?profile.topics.slice():[];
      const keyName=topic.toLowerCase(), index=rows.findIndex(x=>String(x.name||"").toLowerCase()===keyName);
      const previous=index>=0?rows[index]:{name:topic,observations:0,history:[]};
      previous.observations=(Number(previous.observations)||0)+1;
      previous.status=score>=80?"understood":score>=50?"developing":"struggling";
      previous.last_score=score; previous.course_code=courseCode;
      previous.history=[...(previous.history||[]).slice(-4),{status:previous.status,score,at:new Date().toISOString()}];
      if(index>=0) rows[index]=previous; else rows.push(previous);
      profile.topics=rows.slice(-150); profile.last_active_at=new Date().toISOString();
      const update=await supa(env,url,key,token,"/rest/v1/ai_learning_profiles?on_conflict=user_id",{
        method:"POST",prefer:"resolution=merge-duplicates,return=minimal",body:{user_id:userId,profile,updated_at:new Date().toISOString()}
      });
      if(!update.ok) return json({error:errorMessage(update,"Could not update mastery progress.")},update.status);
      return json({saved:true,topic_status:previous.status,score});
    }
    if (action === "review_card") {
      const id=safeText(body.id,64), grade=Math.max(0,Math.min(5,Number(body.grade)||0));
      if(!id) return json({error:"Revision card is missing."},400);
      const current=await supa(env,url,key,token,"/rest/v1/ai_revision_cards?select=id,interval_days,ease_factor,repetitions&user_id=eq."+userId+"&id=eq."+encodeURIComponent(id)+"&limit=1");
      const card=current.data?.[0]; if(!current.ok||!card) return json({error:"Revision card not found."},404);
      const repetitions=grade<3?0:(Number(card.repetitions)||0)+1;
      const ease=Math.max(1.3,Math.min(3,(Number(card.ease_factor)||2.5)+(0.1-(5-grade)*(0.08+(5-grade)*0.02))));
      const interval=grade<3?1:repetitions===1?1:repetitions===2?6:Math.max(1,Math.round((Number(card.interval_days)||6)*ease));
      const due=new Date(Date.now()+interval*86400000).toISOString();
      const updated=await supa(env,url,key,token,"/rest/v1/ai_revision_cards?id=eq."+encodeURIComponent(id)+"&user_id=eq."+userId,{
        method:"PATCH",prefer:"return=minimal",body:{interval_days:interval,ease_factor:Number(ease.toFixed(2)),repetitions,due_at:due,last_reviewed_at:new Date().toISOString()}
      });
      if(!updated.ok) return json({error:"Could not update revision schedule."},updated.status);
      return json({saved:true,due_at:due,interval_days:interval});
    }
    if (action === "generate_plan") {
      const goal=safeText(body.goal,700), availability=safeText(body.availability,300), topics=Array.isArray(body.weak_topics)?body.weak_topics.slice(0,20).map(x=>safeText(x,120)): [];
      if(!goal) return json({error:"Tell PRIME what you want to achieve."},400);
      const raw=await learningText(env,url,"You are a practical university study coach. Return valid JSON only. Never invent course results or dates.",
        JSON.stringify({goal,availability,weak_topics:topics,profile:body.profile||{}})+"\nCreate a realistic 7-day revision plan. Return {\"days\":[{\"day\":1,\"focus\":\"\",\"tasks\":[\"\"],\"minutes\":30,\"retrieval_check\":\"\"}]}",
        {maxTokens:1600,temperature:0.2,timeoutMs:30000});
      const plan=parseObject(raw);
      if(!Array.isArray(plan?.days)||!plan.days.length) return json({error:"The study plan could not be generated. Try again."},502);
      const saved=await supa(env,url,key,token,"/rest/v1/ai_study_plans",{
        method:"POST",prefer:"return=representation",body:{user_id:userId,title:safeText(body.title,100)||"My 7-day revision plan",goal,plan:plan.days.slice(0,7),status:"active"}
      });
      if(!saved.ok) return json({error:errorMessage(saved,"Could not save your plan.")},saved.status);
      return json({saved:true,plan:saved.data?.[0]||{goal,plan:plan.days}});
    }
    return json({error:"Unknown learning-intelligence action."},400);
  } catch(error) {
    console.error("PRIME learning intelligence failed:",error?.stack||error?.message||String(error));
    return json({error:"Learning intelligence is temporarily unavailable. Please try again."},500);
  }
}
