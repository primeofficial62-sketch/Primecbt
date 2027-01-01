import { createClient } from "@libsql/client/web";

const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const safeId = value => /^[a-zA-Z0-9_-]{8,100}$/.test(String(value || ""));
async function authenticate(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "Sign in to access Practice.");
  const url = String(env.SUPABASE_AUTH_URL || AUTH_URL).replace(/\/$/, "");
  if (url !== AUTH_URL) throw new HttpError(503, "Authentication is not configured for the current PRIME CBT project.");
  const key = String(env.SUPABASE_AUTH_PUBLISHABLE_KEY || AUTH_KEY);
  const response = await fetch(url + "/auth/v1/user", { headers: { apikey: key, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(9000) });
  const user = await response.json().catch(() => null);
  if (!response.ok || !user?.id) throw new HttpError(401, "Your sign-in session could not be verified.");
  return user;
}
const parse = (value, fallback = {}) => { try { return JSON.parse(String(value || "")); } catch { return fallback; } };

async function durableSession(env, attemptId, path, body) {
  if (!env.PRIME_CBT?.idFromName || !env.PRIME_CBT?.get) throw new HttpError(503, "The live examination session service is unavailable.");
  const stub = env.PRIME_CBT.get(env.PRIME_CBT.idFromName(String(attemptId)));
  const headers = { "content-type": "application/json" };
  if (env.EXAM_SESSION_INTERNAL_SECRET) headers["x-prime-internal-secret"] = String(env.EXAM_SESSION_INTERNAL_SECRET);
  const response = await stub.fetch("https://primecbt-session" + path, { method: "POST", headers, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new HttpError(response.status, data.error || "The live examination session could not be synchronised.");
  return data;
}
async function ensureDurableSession(env, row, user) {
  try {
    return await durableSession(env, row.id, "/session/get", { owner_id: user.id, attempt_id: row.id });
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 404) throw error;
    // Recreate a lost Durable Object from the immutable D1 timestamps.
    // Never calculate a fresh duration from "now": doing so would extend an
    // examination after a restart or reconnect.
    const startedAt = Date.parse(row.started_at);
    const endsAt = Date.parse(row.expires_at);
    const originalDuration = Math.floor((endsAt - startedAt) / 1000);
    if (!Number.isFinite(startedAt) || !Number.isFinite(endsAt) || originalDuration < 1 || originalDuration > 86400) {
      throw new HttpError(409, "The original examination timing is invalid and cannot be recovered safely.");
    }
    await durableSession(env, row.id, "/session/start", {
      owner_id: user.id, attempt_id: row.id,
      duration_seconds: originalDuration,
      started_at: new Date(startedAt).toISOString(),
      ends_at: new Date(endsAt).toISOString(),
      question_count: parse(row.snapshot_json, []).length
    });
    const snapshot=parse(row.snapshot_json,[]), answers=parse(row.answers_json,{});
    for (let position=0; position<snapshot.length; position++) {
      const selected=answers[snapshot[position].id]?.selected_index;
      if (Number.isInteger(selected)) await durableSession(env,row.id,"/session/answer",{owner_id:user.id,attempt_id:row.id,question_index:position,answer:selected});
    }
    if (Number(row.current_position)>0) await durableSession(env,row.id,"/session/navigate",{owner_id:user.id,attempt_id:row.id,current_position:Number(row.current_position)});
    return durableSession(env,row.id,"/session/get",{owner_id:user.id,attempt_id:row.id});
  }
}
function answersFromLive(snapshot, liveAnswers) {
  const answers = {};
  for (const [position, selected] of Object.entries(liveAnswers || {})) {
    const question = snapshot[Number(position)];
    if (question && Number.isInteger(Number(selected))) {
      answers[question.id] = { selected_index:Number(selected), answered_at:new Date().toISOString() };
    }
  }
  return answers;
}
async function mirrorLiveState(db, row, user, live) {
  const snapshot=parse(row.snapshot_json,[]);
  const answers=answersFromLive(snapshot,live?.session?.answers);
  const position=Number(live?.session?.current_position||0);
  await db.prepare("UPDATE practice_attempt_sessions SET answers_json=?1,current_position=?2 WHERE id=?3 AND auth_user_id=?4 AND status='in_progress'")
    .bind(JSON.stringify(answers),position,row.id,user.id).run();
  return answers;
}

async function studentAccess(db, user) {
  const profile = await db.prepare("SELECT sp.auth_user_id,sp.institution_id,sp.programme_id,sp.department_id,sp.academic_level_id,sp.profile_status,sp.deleted_at,i.slug AS institution_slug,al.name AS academic_level_name,al.sort_order AS academic_level_sort_order FROM student_profiles sp LEFT JOIN institutions i ON i.id=sp.institution_id LEFT JOIN academic_levels al ON al.id=sp.academic_level_id WHERE sp.auth_user_id=?1 LIMIT 1").bind(user.id).first();
  if (!profile || profile.profile_status !== "active" || profile.deleted_at) throw new HttpError(403, "Complete an active student profile before starting Practice.");
  const levelMatch = String(profile.academic_level_name || "").match(/(100|200|300|400|500|600)/) || String(profile.academic_level_sort_order || "").match(/(100|200|300|400|500|600)/);
  profile.level_code = levelMatch?.[1] || null;
  if (!profile.institution_id || !profile.level_code) throw new HttpError(403, "Complete your institution and academic level before starting Practice.");
  const now = new Date().toISOString();
  const subscription = await db.prepare("SELECT plan_code FROM subscriptions WHERE auth_user_id=?1 AND status='active' AND (starts_at IS NULL OR starts_at<=?2) AND (ends_at IS NULL OR ends_at>?2) ORDER BY COALESCE(ends_at,'9999-12-31T23:59:59.999Z') DESC,created_at DESC LIMIT 1").bind(user.id, now).first();
  const unlimited = await db.prepare("SELECT user_id FROM premium_unlimited_users WHERE user_id=?1 OR (?2<>'' AND lower(email)=lower(?2)) LIMIT 1").bind(user.id, String(user.email || "")).first().catch(() => null);
  const tier = ["basic","pro","elite"].includes(String(subscription?.plan_code || "").toLowerCase()) ? String(subscription.plan_code).toLowerCase() : "basic";
  return { profile, tier, unlimited: Boolean(unlimited) };
}
function optionIndex(correct, options) {
  const raw = String(correct ?? "").trim();
  if (!raw) return -1;
  const normalized = raw.toLowerCase().replace(/[.)：:]$/, "").trim();
  let index = options.findIndex(o => String(o.option_key).toLowerCase() === normalized);
  if (index < 0) index = options.findIndex(o => String(o.option_key).toLowerCase() === normalized.toUpperCase().toLowerCase());
  if (index < 0) index = options.findIndex(o => String(o.option_text).trim().toLowerCase() === raw.toLowerCase());
  if (index < 0 && /^[1-9]$/.test(raw)) index = Number(raw) - 1;
  return index >= 0 && index < options.length ? index : -1;
}
async function getCourse(client, courseId, profile) {
  const result = await client.execute({
    sql: "SELECT c.id,c.course_code,c.title,c.status,c.institution_id,i.slug AS institution_slug,i.status AS institution_status FROM courses c JOIN institutions i ON i.id=c.institution_id WHERE c.id=? LIMIT 1",
    args: [courseId]
  });
  const row = result.rows[0];
  if (!row || row.institution_status !== "active") throw new HttpError(404, "This course is not available in the academic catalogue.");
  if (!profile?.institution_id || String(row.institution_id) !== String(profile.institution_id)) throw new HttpError(403, "This course does not belong to your registered institution.");
  if (row.status !== "active") throw new HttpError(409, "This course is awaiting academic review.");
  if (!profile.level_code) throw new HttpError(403, "Complete your academic level before starting Practice.");
  const offering = await client.execute({
    sql: "SELECT co.id FROM course_offerings co JOIN academic_levels al ON al.id=co.academic_level_id WHERE co.course_id=? AND al.level_code=? AND (co.programme_id IS NULL OR co.programme_id=?) LIMIT 1",
    args: [courseId, String(profile.level_code), String(profile.programme_id || "")]
  });
  if (!offering.rows.length) throw new HttpError(403, "This course is not offered to your registered programme and academic level.");
  return row;
}
async function loadPublishedQuestions(client, courseId, mode, requestedLimit, requestedQuestionIds = [], topicId = '', subtopicId = '') {
  const types = mode === "mock" ? ["mock_exam","practice","past_questions"] : ["practice","quiz","revision","past_questions","mock_exam"];
  const placeholders = types.map(() => "?").join(",");
  const sets = await client.execute({sql:"SELECT qs.id FROM question_sets qs WHERE qs.course_id=? AND qs.status='published' AND qs.set_type IN ("+placeholders+") ORDER BY qs.created_at,qs.id",args:[courseId,...types]});
  if (!sets.rows.length) return [];
  const setIds = sets.rows.map(x => String(x.id));
  const setInList = setIds.map(() => "?").join(",");
  const requested = Array.isArray(requestedQuestionIds)
    ? [...new Set(requestedQuestionIds.map(value => String(value).trim()).filter(Boolean))]
    : [];
  if (requested.length > 500) throw new HttpError(400,"A maximum of 500 exact question IDs can be requested.");
  const topic=String(topicId||'').trim(),subtopic=String(subtopicId||'').trim();
  if(subtopic&&!topic)throw new HttpError(400,"A topic is required when selecting a subtopic.");
  const topicFilter=topic?" AND EXISTS (SELECT 1 FROM course_topics t WHERE t.id=? AND t.course_id=q.course_id AND t.status='published') AND (q.topic_id=? OR qs.topic_id=?)":"";
  const subtopicFilter=subtopic?" AND EXISTS (SELECT 1 FROM topic_subtopics s JOIN course_topics t ON t.id=s.topic_id WHERE s.id=? AND s.topic_id=? AND s.status='published' AND t.status='published') AND q.subtopic_id=?":"";
  const idFilter = requested.length ? " AND q.id IN ("+requested.map(() => "?").join(",")+")" : "";
  const rows = await client.execute({
    sql:"SELECT DISTINCT q.id,q.question_text,q.correct_answer,q.explanation,q.marks,q.metadata_json FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.course_id=? AND q.status='published' AND qs.status='published' AND qs.id IN ("+setInList+")"+topicFilter+subtopicFilter+idFilter+" ORDER BY q.id",
    args:[courseId,...setIds,...(topic?[topic,topic,topic]:[]),...(subtopic?[subtopic,topic,subtopic]:[]),...requested]
  });
  const eligibleById = new Map(rows.rows.map(row => [String(row.id),row]));
  // Exact-ID modes fail closed: never replace missing or out-of-course mapped IDs
  // with random questions from the wider course bank.
  if (requested.length && requested.some(id => !eligibleById.has(id))) return [];
  const selected = requested.length
    ? requested.map(id => eligibleById.get(id))
    : rows.rows.slice(0, Math.max(1,Math.min(500,requestedLimit)));
  if (!selected.length) return [];
  const questionIds = selected.map(row=>String(row.id));
  const optionRows = await client.execute({
    sql:"SELECT question_id,option_key,option_text FROM question_options WHERE question_id IN ("+questionIds.map(()=>"?").join(",")+") ORDER BY question_id,sort_order,option_key",
    args:questionIds
  });
  const optionsByQuestion = new Map();
  for (const option of optionRows.rows) {
    const key=String(option.question_id);
    if(!optionsByQuestion.has(key)) optionsByQuestion.set(key,[]);
    optionsByQuestion.get(key).push({option_key:String(option.option_key),option_text:String(option.option_text)});
  }
  const questions = [];
  for (const row of selected) {
    const options = optionsByQuestion.get(String(row.id)) || [];
    const correctIndex = optionIndex(row.correct_answer,options);
    if (options.length < 2 || correctIndex < 0) continue;
    const metadata = parse(row.metadata_json,{});
    questions.push({
      id:String(row.id),question:String(row.question_text || ""),options,
      correct_index:correctIndex,correct_answer:String(options[correctIndex].option_key),
      explanation:String(row.explanation || ""),marks:Number(row.marks || 1),
      image_url:typeof metadata.image_url==="string" ? metadata.image_url : null,
      svg:typeof metadata.svg==="string" ? metadata.svg : null
    });
  }
  if (requested.length && questions.length !== requested.length) return [];
  return questions;
}
function publicQuestion(q) {
  return { id:q.id, question:q.question, options:q.options.map(o=>o.option_text), image_url:q.image_url || null, svg:q.svg || null };
}
async function startAttempt(request, env, user, body) {
  const db=env.DB;
  if(!db?.prepare) throw new HttpError(503,"The D1 examination service is unavailable.");
  const courseId=String(body.course_id||"").trim(), attemptId=String(body.attempt_id||"");
  if(!courseId||!safeId(attemptId)) throw new HttpError(400,"A valid course and attempt ID are required.");
  const mode=body.mode==="mock"?"mock":"practice";
  const access=await studentAccess(db,user);
  const requestedIds=Array.isArray(body.question_ids)?[...new Set(body.question_ids.map(value=>String(value).trim()).filter(Boolean))]:[];
  const sessionLimit=access.tier==="basic"&&!access.unlimited?10:500;
  if(requestedIds.length>sessionLimit)throw new HttpError(403,access.tier==="basic"&&!access.unlimited?"Basic sessions are limited to 10 questions.":"A maximum of 500 questions can be loaded in one session.");
  const prior=await db.prepare("SELECT id,course_id,exam_mode,status,snapshot_json,answers_json,started_at,expires_at,result_id,lock_answers,current_position FROM practice_attempt_sessions WHERE id=?1 AND auth_user_id=?2 LIMIT 1").bind(attemptId,user.id).first();
  if(prior){
    if(prior.course_id!==courseId||prior.exam_mode!==mode) throw new HttpError(409,"This attempt ID is already assigned to another session.");
    if(prior.status!=="in_progress") throw new HttpError(409,"This examination session has already ended.");
    if(Date.parse(prior.expires_at)<=Date.now()) throw new HttpError(409,"This examination session has expired.");
    const snap=parse(prior.snapshot_json,[]);
    const live=await ensureDurableSession(env, prior, user);
    const answers=await mirrorLiveState(db,prior,user,live);
    return {ok:true,session_id:prior.id,started_at:prior.started_at,expires_at:prior.expires_at,questions:snap.map(publicQuestion),answers,live_session:live.session||null,lock_answers:Boolean(prior.lock_answers),resumed:true,plan_tier:access.tier};
  }
  let client;
  try{
    const url=String(env.TURSO_DATABASE_URL||""),token=String(env.TURSO_AUTH_TOKEN||"");
    if(!url.startsWith("libsql://")||!token) throw new HttpError(503,"The academic question bank is not configured.");
    client=createClient({url,authToken:token});
    const course=await getCourse(client,courseId,access.profile);
    const requested=access.tier==="basic"&&!access.unlimited?10:Math.max(1,Math.min(500,Number(body.limit)||50));
    const questions=await loadPublishedQuestions(client,courseId,mode,requested,body.question_ids,body.topic_id,body.subtopic_id);
    if(!questions.length) throw new HttpError(409,"There are no reviewed and published questions with verified answer keys for this course yet.");
    const now=new Date(),startedAt=now.toISOString(),durationSeconds=Math.max(60,Math.min(10800,Number(body.duration_seconds)||10800)),expiresAt=new Date(now.getTime()+durationSeconds*1000).toISOString();
    const snapshot=JSON.stringify(questions);
    await db.prepare("INSERT INTO practice_attempt_sessions(id,auth_user_id,course_id,course_code,exam_mode,status,snapshot_json,answers_json,started_at,expires_at,lock_answers) VALUES(?1,?2,?3,?4,?5,'in_progress',?6,'{}',?7,?8,?9)")
      .bind(attemptId,user.id,courseId,String(course.course_code||""),mode,snapshot,startedAt,expiresAt,body.lock_answers===true?1:0).run();
    const live=await durableSession(env, attemptId, "/session/start", { owner_id:user.id, attempt_id:attemptId, duration_seconds:durationSeconds, started_at:startedAt, ends_at:expiresAt, question_count:questions.length });
    return {ok:true,session_id:attemptId,started_at:startedAt,expires_at:expiresAt,questions:questions.map(publicQuestion),answers:{},live_session:live.session||null,lock_answers:body.lock_answers===true,plan_tier:access.tier};
  }finally{if(client)try{await client.close()}catch{}}
}
async function answerAttempt(db,env,user,body){
  const id=String(body.attempt_id||""),questionId=String(body.question_id||""),selected=body.selected_index===null?null:Number(body.selected_index);
  if(!safeId(id)||!questionId||(selected!==null&&(!Number.isInteger(selected)||selected<0||selected>9))) throw new HttpError(400,"The answer selection is invalid.");
  const row=await db.prepare("SELECT snapshot_json,answers_json,status,expires_at,lock_answers FROM practice_attempt_sessions WHERE id=?1 AND auth_user_id=?2 LIMIT 1").bind(id,user.id).first();
  if(!row) throw new HttpError(404,"Examination session not found.");
  if(row.status!=="in_progress"||Date.parse(row.expires_at)<=Date.now()) throw new HttpError(409,"This examination session is no longer active.");
  const snapshot=parse(row.snapshot_json,[]),position=snapshot.findIndex(q=>q.id===questionId),question=snapshot[position];
  if(!question) throw new HttpError(404,"Question does not belong to this examination.");
  if(selected!==null&&selected>=question.options.length) throw new HttpError(400,"The selected option is invalid.");
  const answers=parse(row.answers_json,{});
  if(Number(row.lock_answers)===1&&answers[questionId]&&Number(answers[questionId].selected_index)!==selected) throw new HttpError(409,"This answer has already been locked.");
  await durableSession(env,id,"/session/answer",{owner_id:user.id,attempt_id:id,question_index:position,answer:selected});
  if(selected===null) delete answers[questionId]; else answers[questionId]={selected_index:selected,answered_at:new Date().toISOString()};
  const saved=await db.prepare("UPDATE practice_attempt_sessions SET answers_json=?1 WHERE id=?2 AND auth_user_id=?3 AND status='in_progress' AND answers_json=?4")
    .bind(JSON.stringify(answers),id,user.id,String(row.answers_json||"{}")).run();
  if(Number(saved.meta?.changes||0)!==1) throw new HttpError(409,"Your answer changed elsewhere. Refresh to synchronise this session.");
  return {ok:true,correct_index:question.correct_index,explanation:question.explanation||"",is_correct:selected===question.correct_index,locked:true};
}
async function saveAnswer(db,env,user,body){
  const id=String(body.attempt_id||""),questionId=String(body.question_id||""),selected=body.selected_index===null?null:Number(body.selected_index);
  if(!safeId(id)||!questionId||(selected!==null&&(!Number.isInteger(selected)||selected<0||selected>9))) throw new HttpError(400,"The answer selection is invalid.");
  const row=await db.prepare("SELECT snapshot_json,answers_json,status,expires_at,lock_answers FROM practice_attempt_sessions WHERE id=?1 AND auth_user_id=?2 LIMIT 1").bind(id,user.id).first();
  if(!row) throw new HttpError(404,"Examination session not found.");
  if(row.status!=="in_progress"||Date.parse(row.expires_at)<=Date.now()) throw new HttpError(409,"This examination session is no longer active.");
  const snapshot=parse(row.snapshot_json,[]),position=snapshot.findIndex(q=>q.id===questionId);
  if(position<0||(selected!==null&&selected>=snapshot[position].options.length)) throw new HttpError(400,"The selected answer is invalid.");
  const answers=parse(row.answers_json,{});
  if(Number(row.lock_answers)===1&&answers[questionId]&&Number(answers[questionId].selected_index)!==selected) throw new HttpError(409,"This answer has already been locked.");
  await durableSession(env,id,"/session/answer",{owner_id:user.id,attempt_id:id,question_index:position,answer:selected});
  if(selected===null) delete answers[questionId]; else answers[questionId]={selected_index:selected,answered_at:new Date().toISOString()};
  const saved=await db.prepare("UPDATE practice_attempt_sessions SET answers_json=?1 WHERE id=?2 AND auth_user_id=?3 AND status='in_progress' AND answers_json=?4")
    .bind(JSON.stringify(answers),id,user.id,String(row.answers_json||"{}")).run();
  if(Number(saved.meta?.changes||0)!==1) throw new HttpError(409,"Your answer changed in another session. Refresh to synchronise.");
  return {ok:true,saved:true};
}
async function navigateAttempt(db,env,user,body) {
  const id=String(body.attempt_id||""), position=Number(body.current_position);
  if(!safeId(id)||!Number.isInteger(position)) throw new HttpError(400,"The examination position is invalid.");
  const row=await db.prepare("SELECT id,snapshot_json,answers_json,current_position,expires_at FROM practice_attempt_sessions WHERE id=?1 AND auth_user_id=?2 AND status='in_progress' LIMIT 1").bind(id,user.id).first();
  if(!row) throw new HttpError(404,"Examination session not found.");
  const count=parse(row.snapshot_json,[]).length;
  if(position<0||position>=count) throw new HttpError(400,"The examination position is outside this session.");
  await ensureDurableSession(env,row,user);
  const live=await durableSession(env,id,"/session/navigate",{owner_id:user.id,attempt_id:id,current_position:position});
  await db.prepare("UPDATE practice_attempt_sessions SET current_position=?1 WHERE id=?2 AND auth_user_id=?3 AND status='in_progress'").bind(position,id,user.id).run();
  return live;
}
async function submitAttempt(db,env,user,body){
  const id=String(body.attempt_id||"");
  if(!safeId(id)) throw new HttpError(400,"A valid attempt ID is required.");
  const row=await db.prepare("SELECT * FROM practice_attempt_sessions WHERE id=?1 AND auth_user_id=?2 LIMIT 1").bind(id,user.id).first();
  if(!row) throw new HttpError(404,"Examination session not found.");
  if(row.status==="submitted"&&row.result_id) {
    try { await durableSession(env,id,"/session/finalise",{owner_id:user.id,attempt_id:id,submission_key:id,result_persisted:true}); } catch (_) {}
    return {ok:true,result_id:row.result_id,already_submitted:true};
  }
  if(row.status!=="in_progress") throw new HttpError(409,"This examination session cannot be submitted.");
  // Lock the live session first. This serialises submission against further
  // student answer/navigation writes while still allowing an idempotent retry
  // with the same submission key after a Worker interruption.
  const submissionKey=id;
  await ensureDurableSession(env, row, user);
  await durableSession(env, id, "/session/lock-submission", {
    owner_id:user.id, attempt_id:id, submission_key:submissionKey
  });

  // Durable Objects are authoritative for the last live answer state. Never
  // score from the potentially stale D1 mirror captured before the lock.
  const live=await durableSession(env, id, "/session/get", {
    owner_id:user.id, attempt_id:id
  });
  const snapshot=parse(row.snapshot_json,[]);
  const answers=answersFromLive(snapshot, live?.session?.answers || {});

  // A legacy client may include answers in the submit request. Accept these
  // only when they do not contradict an answer already committed to the
  // locked live session; never let a stale client payload overwrite newer
  // server-side answers.
  if(Array.isArray(body.answers)){
    for(const item of body.answers){
      const question=snapshot.find(q=>q.id===String(item.question_id||""));
      if(!question) throw new HttpError(400,"An answer does not belong to this examination.");
      const selected=item.selected_index===null||item.selected_index===undefined?null:Number(item.selected_index);
      if(selected!==null&&(!Number.isInteger(selected)||selected<0||selected>=question.options.length)) throw new HttpError(400,"An answer selection is invalid.");
      const liveSelected=answers[question.id]?.selected_index;
      if(Number.isInteger(liveSelected) && selected!==liveSelected) {
        throw new HttpError(409,"The submitted answers differ from the latest saved examination state. Please retry.");
      }
      if(!Number.isInteger(liveSelected) && selected!==null) {
        // Do not import client-only answers after the session has been locked.
        throw new HttpError(409,"An answer was not saved to the live examination session. Please retry.");
      }
    }
  }
  const now=new Date(),endedAt=now.toISOString(),duration=Math.max(1,Math.floor((now-Date.parse(row.started_at))/1000));
  let correct=0,answered=0;
  const scored=snapshot.map((q,index)=>{const selected=answers[q.id]?.selected_index;const has=Number.isInteger(selected);if(has)answered++;const ok=has&&selected===q.correct_index;if(ok)correct++;return {q,index,selected:has?selected:null,ok};});
  const resultId=id;
  const statements=[
    db.prepare("UPDATE practice_attempt_sessions SET answers_json=?1 WHERE id=?2 AND auth_user_id=?3 AND status='in_progress'").bind(JSON.stringify(answers),id,user.id),
    db.prepare("INSERT INTO permanent_exam_attempts(id,auth_user_id,course_id,course_code,exam_mode,status,started_at,ended_at,duration_seconds,question_count,answered_count,correct_count,score_percent,submission_key) VALUES(?1,?2,?3,?4,?5,'submitted',?6,?7,?8,?9,?10,?11,?12,?1) ON CONFLICT(auth_user_id,submission_key) DO NOTHING")
      .bind(resultId,user.id,row.course_id,row.course_code,row.exam_mode,row.started_at,endedAt,duration,snapshot.length,answered,correct,snapshot.length?correct/snapshot.length*100:0),
    ...scored.map(({q,index,selected,ok})=>db.prepare("INSERT OR IGNORE INTO permanent_exam_attempt_answers(id,attempt_id,question_id,question_position,selected_answer,correct_answer,is_correct,explanation) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)")
      .bind(crypto.randomUUID(),resultId,q.id,index,selected===null?null:String(q.options[selected]?.option_key||selected),String(q.correct_answer||""),ok?1:0,String(q.explanation||""))),
    db.prepare("UPDATE practice_attempt_sessions SET status='submitted',submitted_at=?1,result_id=?2 WHERE id=?3 AND auth_user_id=?4 AND status='in_progress'")
      .bind(endedAt,resultId,id,user.id)
  ];
  await db.batch(statements);
  const final=await db.prepare("SELECT result_id,status FROM practice_attempt_sessions WHERE id=?1 AND auth_user_id=?2").bind(id,user.id).first();
  if(!final?.result_id) throw new HttpError(503,"Your answers could not be permanently recorded. Please retry submission.");
  await durableSession(env, id, "/session/finalise", { owner_id:user.id, attempt_id:id, submission_key:submissionKey, result_persisted:true });
  return {ok:true,result_id:final.result_id,score_percent:snapshot.length?correct/snapshot.length*100:0,correct_count:correct,answered_count:answered,question_count:snapshot.length};
}
export async function handlePracticeQuestions(request,env){
  let client;
  try{
    const user=await authenticate(request,env);
    if(request.method==="GET"){
      const url=new URL(request.url),courseId=String(url.searchParams.get("course_id")||"").trim();
      if(!courseId)throw new HttpError(400,"A course ID is required.");
      if(!env.DB?.prepare)throw new HttpError(503,"The D1 examination service is unavailable.");
      const access=await studentAccess(env.DB,user);
      const dbUrl=String(env.TURSO_DATABASE_URL||""),authToken=String(env.TURSO_AUTH_TOKEN||"");
      if(!dbUrl.startsWith("libsql://")||!authToken)throw new HttpError(503,"The academic question bank is not configured.");
      client=createClient({url:dbUrl,authToken});
      const course=await getCourse(client,courseId,access.profile);
      const requestedMode=String(url.searchParams.get("mode")||"").toLowerCase();
      const limit=access.tier==="basic"&&!access.unlimited?10:500;
      if(requestedMode==="weak"){
        if(access.tier==="basic"&&!access.unlimited)throw new HttpError(403,"Weak Topics requires an active Pro or Elite plan.");
        const missed=await env.DB.prepare("SELECT DISTINCT a.question_id FROM permanent_exam_attempt_answers a JOIN permanent_exam_attempts e ON e.id=a.attempt_id WHERE e.auth_user_id=?1 AND e.course_id=?2 AND e.status='submitted' AND a.is_correct=0 ORDER BY a.question_id LIMIT 500").bind(user.id,courseId).all();
        const candidateIds=(missed.results||[]).map(row=>String(row.question_id)).filter(Boolean);
        if(!candidateIds.length)return json({ok:true,mode:"weak",question_ids:[],available_count:0,limit,message:"No missed questions are recorded for this course yet."});
        const ids=await client.execute({sql:"SELECT DISTINCT q.id FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.course_id=? AND q.status='published' AND qs.status='published' AND q.id IN ("+candidateIds.map(()=>"?").join(",")+") ORDER BY q.id",args:[courseId,...candidateIds]});
        const questionIds=ids.rows.map(row=>String(row.id));
        return json({ok:true,mode:"weak",question_ids:questionIds,available_count:questionIds.length,limit,message:questionIds.length?"Your missed questions are ready to practise.":"There are no reviewed missed questions for this course yet."});
      }
      if(requestedMode==="topic"){
        const topicId=String(url.searchParams.get("topic_id")||"").trim();
        const subtopicId=String(url.searchParams.get("subtopic_id")||"").trim();
        if(!topicId)throw new HttpError(400,"A topic ID is required.");
        const publishedTopic=await client.execute({sql:"SELECT id FROM course_topics WHERE id=? AND course_id=? AND status='published' LIMIT 1",args:[topicId,courseId]});
        if(!publishedTopic.rows.length)throw new HttpError(404,"The selected topic is not published in this course.");
        if(subtopicId){
          const sub=await client.execute({sql:"SELECT s.id FROM topic_subtopics s JOIN course_topics t ON t.id=s.topic_id WHERE s.id=? AND s.topic_id=? AND s.status='published' AND t.course_id=? AND t.status='published' LIMIT 1",args:[subtopicId,topicId,courseId]});
          if(!sub.rows.length)throw new HttpError(404,"The selected subtopic is not published in this course.");
        }
        const ids=await client.execute({sql:"SELECT DISTINCT q.id FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.course_id=? AND q.status='published' AND qs.status='published' AND (q.topic_id=? OR qs.topic_id=?)"+(subtopicId?" AND q.subtopic_id=?":"")+" ORDER BY q.id LIMIT 500",args:subtopicId?[courseId,topicId,topicId,subtopicId]:[courseId,topicId,topicId]});
        const questionIds=ids.rows.map(row=>String(row.id));
        return json({ok:true,mode:"topic",topic_id:topicId,subtopic_id:subtopicId||null,question_ids:questionIds,available_count:questionIds.length,limit,message:questionIds.length?(subtopicId?"Reviewed questions for this subtopic are ready.":"Reviewed questions for this topic are ready."):(subtopicId?"No reviewed questions are mapped to this subtopic yet.":"No reviewed questions are mapped to this topic yet.")});
      }
      if(requestedMode==="past"){
        const sets=await client.execute({sql:"SELECT id,title,question_count,metadata_json FROM question_sets WHERE course_id=? AND set_type='past_questions' AND status='published' ORDER BY created_at DESC,id",args:[courseId]});
        const papers=[];
        for(const set of sets.rows){
          const ids=await client.execute({sql:"SELECT q.id FROM question_set_items qi JOIN questions q ON q.id=qi.question_id WHERE qi.question_set_id=? AND q.course_id=? AND q.status='published' ORDER BY qi.sort_order,q.id LIMIT 500",args:[String(set.id),courseId]});
          const questionIds=ids.rows.map(row=>String(row.id));
          if(questionIds.length)papers.push({id:String(set.id),title:String(set.title||"Past questions"),question_count:questionIds.length,question_ids:questionIds});
        }
        return json({ok:true,mode:"past",papers,available_count:papers.reduce((n,p)=>n+p.question_count,0),limit,message:papers.length?"Published past-question papers are ready.":"There are no reviewed and published past-question papers for this course yet."});
      }
      const count=await client.execute({sql:"SELECT COUNT(DISTINCT q.id) AS n FROM questions q JOIN question_set_items qi ON qi.question_id=q.id JOIN question_sets qs ON qs.id=qi.question_set_id WHERE q.course_id=? AND q.status='published' AND qs.status='published' AND q.correct_answer IS NOT NULL",args:[courseId]});
      const available=Number(count.rows[0]?.n||0);
      return json({ok:true,ready:available>0,questions:[],available_count:available,limit,message:available?"Reviewed questions are ready. Start the session to load them securely.":"There are no reviewed and published questions for this course yet."});
    }
    if(request.method!=="POST")throw new HttpError(405,"Method not allowed.");
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object")throw new HttpError(400,"A valid request body is required.");
    if(body.action==="start")return json(await startAttempt(request,env,user,body));
    if(!env.DB?.prepare)throw new HttpError(503,"The D1 examination service is unavailable.");
    if(body.action==="answer")return json(await answerAttempt(env.DB,env,user,body));
    if(body.action==="save_answer")return json(await saveAnswer(env.DB,env,user,body));
    if(body.action==="navigate")return json(await navigateAttempt(env.DB,env,user,body));
    if(body.action==="submit")return json(await submitAttempt(env.DB,env,user,body));
    throw new HttpError(400,"Unknown Practice action.");
  }catch(error){
    const status=error instanceof HttpError?error.status:500;
    if(status===500)console.error("PRIME D1 Practice service failed:",error?.message||String(error));
    return json({ok:false,error:error instanceof HttpError?error.message:"Practice is temporarily unavailable."},status);
  }finally{if(client)try{await client.close()}catch{}}
}
