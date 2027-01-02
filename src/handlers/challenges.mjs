// Authenticated Quiz Challenges. Challenge state is stored in D1 and question content in Turso.
import { createClient } from "@libsql/client/web";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const nowIso = () => new Date().toISOString();
const parse = (value, fallback) => { try { return value == null ? fallback : typeof value === "string" ? JSON.parse(value) : value; } catch { return fallback; } };
const shuffle = values => {
  const out = values.slice();
  for (let i=out.length-1;i>0;i--) { const bytes=new Uint32Array(1);crypto.getRandomValues(bytes);const j=bytes[0]%(i+1);[out[i],out[j]]=[out[j],out[i]]; }
  return out;
};
const challengeDeadline = challenge => Date.parse(challenge.starts_at) + Number(challenge.duration_minutes) * 60000;
async function all(db,sql,args=[]){const q=db.prepare(sql);const r=args.length?await q.bind(...args).all():await q.all();return Array.isArray(r?.results)?r.results:[];}
async function first(db,sql,args=[]){const q=db.prepare(sql);return args.length?await q.bind(...args).first():await q.first();}
async function run(db,sql,args=[]){const q=db.prepare(sql);return args.length?await q.bind(...args).run():await q.run();}
async function authenticate(request,env){
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  if(!token)throw new HttpError(401,"Please sign in to view Quiz Challenges.");
  const url=String(env.SUPABASE_AUTH_URL||"https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/,"");
  const key=String(env.SUPABASE_AUTH_PUBLISHABLE_KEY||env.SUPABASE_PUBLISHABLE_KEY||"");
  if(!key)throw new HttpError(503,"Quiz Challenges authentication is not configured.");
  const response=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)});
  const user=await response.json().catch(()=>null);
  if(!response.ok||!user?.id)throw new HttpError(401,"Your session could not be verified. Please sign in again.");
  return user;
}
async function withTurso(env,fn){
  const url=String(env.TURSO_DATABASE_URL||""),authToken=String(env.TURSO_AUTH_TOKEN||"");
  if(!url.startsWith("libsql://")||!authToken)throw new HttpError(503,"The academic question bank is temporarily unavailable.");
  const client=createClient({url,authToken});
  try{return await fn(client);}finally{try{await client.close();}catch{}}
}
function optionIndex(answer,options){
  const value=String(answer??"").trim().toUpperCase();
  return options.findIndex(option=>String(option.option_key||"").trim().toUpperCase()===value||String(option.option_text||"").trim().toUpperCase()===value);
}
async function loadQuestions(env,ids){
  if(!Array.isArray(ids)||!ids.length)return [];
  if(ids.length>100)throw new HttpError(400,"A challenge can contain at most 100 questions.");
  return withTurso(env,async client=>{
    const placeholders=ids.map(()=>"?").join(",");
    const rows=await client.execute({sql:"SELECT id,question_text,correct_answer,explanation,metadata_json FROM questions WHERE status='published' AND id IN ("+placeholders+")",args:ids});
    const optionRows=await client.execute({sql:"SELECT question_id,option_key,option_text FROM question_options WHERE question_id IN ("+placeholders+") ORDER BY question_id,sort_order,option_key",args:ids});
    const optionsById=new Map();
    for(const option of optionRows.rows){const id=String(option.question_id);if(!optionsById.has(id))optionsById.set(id,[]);optionsById.get(id).push({option_key:String(option.option_key),option_text:String(option.option_text)});}
    const byId=new Map(rows.rows.map(row=>[String(row.id),row]));
    return ids.map(id=>{
      const row=byId.get(String(id));if(!row)return null;
      const options=optionsById.get(String(id))||[],correct_index=optionIndex(row.correct_answer,options);
      if(options.length!==4||correct_index<0)return null;
      const metadata=parse(row.metadata_json,{});
      return {id:String(row.id),question:String(row.question_text||""),options,correct_index,explanation:String(row.explanation||""),image_url:typeof metadata.image_url==="string"?metadata.image_url:null,svg:typeof metadata.svg==="string"?metadata.svg:null};
    }).filter(Boolean);
  });
}
async function challengeVisibilityAllows(env,user){
  const rows=await all(env.DB,"SELECT key,value FROM admin_settings WHERE key IN (?,?)",["quiz_challenge_visibility_mode","quiz_challenge_test_emails"]);
  const settings=Object.fromEntries(rows.map(row=>[row.key,parse(row.value,null)]));
  const mode=settings.quiz_challenge_visibility_mode==="live"?"live":"test";
  const emails=Array.isArray(settings.quiz_challenge_test_emails)?settings.quiz_challenge_test_emails:["imodumicheal519@gmail.com"];
  const email=String(user?.email||"").trim().toLowerCase();
  return mode==="live"||emails.some(value=>String(value||"").trim().toLowerCase()===email);
}
async function getChallenge(env,id,user){
  if(!(await challengeVisibilityAllows(env,user)))throw new HttpError(404,"This challenge is not available.");
  if(!UUID_RE.test(id))throw new HttpError(400,"Choose a valid challenge.");
  const row=await first(env.DB,"SELECT ch.id,ch.title,ch.course_id,ch.question_count,ch.duration_minutes,ch.starts_at,ch.status,ch.difficulty,co.title AS course_title,co.course_code AS course_code FROM quiz_challenges ch LEFT JOIN courses co ON co.id=ch.course_id WHERE ch.id=? LIMIT 1",[id]);
  if(!row||!["published","completed"].includes(row.status))throw new HttpError(404,"This challenge is no longer available.");
  return {...row,course:{title:row.course_title||"",code:row.course_code||""}};
}
async function getParticipant(env,challengeId,userId){
  return first(env.DB,"SELECT id,challenge_id,user_id,status,joined_at,last_seen_at FROM quiz_challenge_participants WHERE challenge_id=? AND user_id=? LIMIT 1",[challengeId,userId]);
}
async function getAttempt(env,challengeId,userId){
  const row=await first(env.DB,"SELECT * FROM quiz_challenge_attempts WHERE challenge_id=? AND user_id=? LIMIT 1",[challengeId,userId]);
  if(!row)return null;
  return {...row,question_order:parse(row.question_order_json,[]),option_orders:parse(row.option_orders_json,{}),answers:parse(row.answers_json,{})};
}
async function getParticipants(env,challengeId){
  const rows=await all(env.DB,"SELECT p.user_id,p.joined_at,p.last_seen_at,sp.display_name AS full_name,sp.avatar_url,d.name AS department,al.name AS study_level FROM quiz_challenge_participants p LEFT JOIN student_profiles sp ON sp.auth_user_id=p.user_id LEFT JOIN departments d ON d.id=sp.department_id LEFT JOIN academic_levels al ON al.id=sp.academic_level_id WHERE p.challenge_id=? AND p.status='registered' ORDER BY p.joined_at ASC LIMIT 300",[challengeId]);
  const activeAfter=Date.now()-75000;
  const participants=rows.map(row=>({id:row.user_id,name:row.full_name||"PRIME Student",avatar_url:row.avatar_url||null,department:row.department||null,level:row.study_level||null,online:Date.parse(row.last_seen_at||0)>=activeAfter,joined_at:row.joined_at}));
  return {count:rows.length,active_count:participants.filter(row=>row.online).length,participants};
}
async function listChallenges(env,user){
  if(!(await challengeVisibilityAllows(env,user)))return {challenges:[]};
  const since=new Date(Date.now()-180*60*1000).toISOString();
  const rows=await all(env.DB,"SELECT ch.id,ch.title,ch.course_id,ch.question_count,ch.duration_minutes,ch.starts_at,ch.status,ch.published_at,co.title AS course_title,co.course_code AS course_code,COUNT(p.user_id) AS participant_count,MAX(CASE WHEN p.user_id=? THEN 1 ELSE 0 END) AS has_joined FROM quiz_challenges ch LEFT JOIN courses co ON co.id=ch.course_id LEFT JOIN quiz_challenge_participants p ON p.challenge_id=ch.id AND p.status='registered' WHERE ch.status='published' AND ch.starts_at>=? GROUP BY ch.id ORDER BY ch.starts_at ASC LIMIT 75",[user.id,since]);
  return {challenges:rows.filter(row=>Date.now()<challengeDeadline(row)).map(row=>({id:row.id,title:row.title,course_title:row.course_title||row.course_code||"Course",course_code:row.course_code||"",question_count:row.question_count,duration_minutes:row.duration_minutes,starts_at:row.starts_at,participant_count:Number(row.participant_count||0),has_joined:Number(row.has_joined||0)===1,registration_open:true,ended:false}))};
}
async function joinChallenge(env,user,challengeId){
  const challenge=await getChallenge(env,challengeId,user);
  if(challenge.status!=="published")throw new HttpError(409,"This challenge is closed.");
  if(Date.now()>=challengeDeadline(challenge))throw new HttpError(409,"This challenge has ended. Joining is now closed.");
  const now=nowIso();
  await run(env.DB,"INSERT INTO quiz_challenge_participants(id,challenge_id,user_id,status,joined_at,updated_at,last_seen_at) VALUES(?,?,?,'registered',?,?,?) ON CONFLICT(challenge_id,user_id) DO UPDATE SET status='registered',updated_at=excluded.updated_at,last_seen_at=excluded.last_seen_at",[crypto.randomUUID(),challengeId,user.id,now,now,now]);
  return {joined:true,challenge_id:challengeId};
}
async function heartbeat(env,challengeId,userId){
  const participant=await getParticipant(env,challengeId,userId);
  if(!participant||participant.status!=="registered")throw new HttpError(403,"Join this challenge before entering its waiting room.");
  await run(env.DB,"UPDATE quiz_challenge_participants SET last_seen_at=?,updated_at=? WHERE challenge_id=? AND user_id=? AND status='registered'",[nowIso(),nowIso(),challengeId,userId]);
  return {ok:true};
}
async function createOrResumeAttempt(env,challenge,userId){
  const startMs=Date.parse(challenge.starts_at),deadlineMs=challengeDeadline(challenge),now=Date.now();
  if(now<startMs)throw new HttpError(409,"The challenge has not started yet. Stay in the waiting room.");
  if(now>=deadlineMs)throw new HttpError(409,"The challenge time has ended. Results will be available shortly.");
  let attempt=await getAttempt(env,challenge.id,userId);
  if(attempt){if(attempt.status!=="started")throw new HttpError(409,"Your attempt has already been submitted.");return attempt;}
  const links=await all(env.DB,"SELECT question_id,position FROM quiz_challenge_questions WHERE challenge_id=? ORDER BY position ASC LIMIT 101",[challenge.id]);
  if(links.length!==Number(challenge.question_count))throw new HttpError(409,"The official question set is incomplete. Please contact PRIME-CBT support.");
  const ids=links.map(row=>String(row.question_id)),questions=await loadQuestions(env,ids);
  if(questions.length!==ids.length)throw new HttpError(409,"Some challenge questions are unavailable in the academic question bank.");
  const orderedIds=shuffle(ids),optionOrders={};
  for(const id of orderedIds)optionOrders[id]=shuffle([0,1,2,3]);
  const nowIsoValue=nowIso();
  await run(env.DB,"INSERT INTO quiz_challenge_attempts(id,challenge_id,user_id,status,started_at,deadline_at,question_order_json,option_orders_json,answers_json,total_questions,updated_at) VALUES(?,?,?,'started',?,?,?,?,?,?,?) ON CONFLICT(challenge_id,user_id) DO NOTHING",[crypto.randomUUID(),challenge.id,userId,nowIsoValue,new Date(deadlineMs).toISOString(),JSON.stringify(orderedIds),JSON.stringify(optionOrders),"{}",Number(challenge.question_count),nowIsoValue]);
  attempt=await getAttempt(env,challenge.id,userId);
  if(!attempt)throw new HttpError(500,"Your attempt could not be started. Please try again.");
  if(attempt.status!=="started")throw new HttpError(409,"Your attempt has already been submitted.");
  return attempt;
}
async function loadAttemptQuestions(env,attempt,includeAnswers=false){
  const ids=Array.isArray(attempt.question_order)?attempt.question_order:[];
  const rows=await loadQuestions(env,ids);
  if(rows.length!==ids.length)throw new HttpError(503,"The challenge question set is temporarily incomplete.");
  const byId=new Map(rows.map(row=>[String(row.id),row]));
  return ids.map(id=>{
    const q=byId.get(String(id));if(!q)return null;
    const order=attempt.option_orders?.[id]||[0,1,2,3],options=order.map(index=>q.options[index]?.option_text||"");
    const originalAnswer=attempt.answers?.[id],answerIndex=Number.isInteger(originalAnswer)?order.indexOf(originalAnswer):null;
    const item={id:q.id,question:q.question,options,image_url:q.image_url,svg:q.svg,selected_option:answerIndex};
    if(includeAnswers){item.correct_option=order.indexOf(q.correct_index);item.explanation=q.explanation||"";item.is_correct=Number.isInteger(originalAnswer)&&originalAnswer===q.correct_index;}
    return item;
  }).filter(Boolean);
}
async function scoreAttempt(env,challenge,attempt,status="submitted"){
  if(attempt.status!=="started")return attempt;
  const rows=await loadQuestions(env,attempt.question_order||[]);
  if(rows.length!==(attempt.question_order||[]).length)throw new HttpError(503,"The challenge answer key is temporarily unavailable.");
  const correct=new Map(rows.map(row=>[String(row.id),row.correct_index]));
  let score=0;Object.entries(attempt.answers||{}).forEach(([id,answer])=>{if(correct.get(String(id))===Number(answer))score++;});
  const submittedAt=nowIso();
  await run(env.DB,"UPDATE quiz_challenge_attempts SET status=?,score=?,submitted_at=?,updated_at=? WHERE id=? AND status='started'",[status,score,submittedAt,submittedAt,attempt.id]);
  return {...attempt,status,score,submitted_at:submittedAt};
}
async function finalizeChallengeAttempts(env,challenge){
  const attempts=await all(env.DB,"SELECT * FROM quiz_challenge_attempts WHERE challenge_id=? AND status='started'",[challenge.id]);
  for(const row of attempts){
    const attempt={...row,question_order:parse(row.question_order_json,[]),option_orders:parse(row.option_orders_json,{}),answers:parse(row.answers_json,{})};
    await scoreAttempt(env,challenge,attempt,Date.now()>=Date.parse(attempt.deadline_at)?"expired":"submitted");
  }
}
async function getRoom(env,challenge,userId){
  const participant=await getParticipant(env,challenge.id,userId);
  if(!participant||participant.status!=="registered")throw new HttpError(403,"Join this challenge before entering its waiting room.");
  const [room,announcements]=await Promise.all([
    getParticipants(env,challenge.id),
    all(env.DB,"SELECT id,message,created_at FROM quiz_challenge_announcements WHERE challenge_id=? ORDER BY created_at DESC LIMIT 20",[challenge.id])
  ]);
  const startMs=Date.parse(challenge.starts_at),deadlineMs=challengeDeadline(challenge);
  let state=challenge.status==="completed"||Date.now()>=deadlineMs?"results":Date.now()<startMs?"waiting":"live";
  if(state==="results"){
    await finalizeChallengeAttempts(env,challenge);
    if(challenge.status==="published")await run(env.DB,"UPDATE quiz_challenges SET status='completed',updated_at=? WHERE id=? AND status='published'",[nowIso(),challenge.id]);
  }
  const currentAttempt=await getAttempt(env,challenge.id,userId);
  const result={challenge:{id:challenge.id,title:challenge.title,course_title:challenge.course.title||challenge.course.code||"Course",course_code:challenge.course.code||"",question_count:challenge.question_count,duration_minutes:challenge.duration_minutes,starts_at:challenge.starts_at,deadline_at:new Date(deadlineMs).toISOString()},state,server_time:nowIso(),participant_count:room.count,active_count:room.active_count,participants:room.participants,announcements:announcements.reverse(),attempt:currentAttempt?{id:currentAttempt.id,status:currentAttempt.status,deadline_at:currentAttempt.deadline_at,submitted_at:currentAttempt.submitted_at}:null};
  if(state==="live"&&currentAttempt?.status==="started")result.questions=await loadAttemptQuestions(env,currentAttempt,false);
  if(state==="results"){
    const attempts=await all(env.DB,"SELECT a.id,a.user_id,a.score,a.total_questions,a.submitted_at,a.status,a.started_at,sp.display_name AS full_name,sp.avatar_url,d.name AS department,al.name AS study_level FROM quiz_challenge_attempts a LEFT JOIN student_profiles sp ON sp.auth_user_id=a.user_id LEFT JOIN departments d ON d.id=sp.department_id LEFT JOIN academic_levels al ON al.id=sp.academic_level_id WHERE a.challenge_id=? AND a.status IN ('submitted','expired') ORDER BY a.score DESC,a.submitted_at ASC LIMIT 500",[challenge.id]);
    let previousScore=null,previousSubmittedAt=null,currentRank=0;
    result.leaderboard=attempts.map((item,index)=>{
      const score=Number(item.score||0),submittedAt=Date.parse(item.submitted_at||0);
      if(index===0||score!==previousScore||submittedAt!==previousSubmittedAt)currentRank=index+1;
      previousScore=score;previousSubmittedAt=submittedAt;
      return {rank:currentRank,name:item.full_name||"PRIME Student",avatar_url:item.avatar_url||null,department:item.department||null,level:item.study_level||null,score,total_questions:Number(item.total_questions),submitted_at:item.submitted_at,is_me:String(item.user_id)===String(userId)};
    });
    if(currentAttempt){result.my_result={score:Number(currentAttempt.score||0),total_questions:Number(currentAttempt.total_questions),status:currentAttempt.status,rank:result.leaderboard.find(entry=>entry.is_me)?.rank||null};result.review=await loadAttemptQuestions(env,currentAttempt,true);}
  }
  return result;
}
async function saveAnswer(env,challenge,userId,body){
  const questionId=String(body.question_id||""),optionIndex=Number(body.option_index);
  if(!UUID_RE.test(questionId)||!Number.isInteger(optionIndex)||optionIndex<0||optionIndex>3)throw new HttpError(400,"Choose a valid answer.");
  const attempt=await getAttempt(env,challenge.id,userId);
  if(!attempt||attempt.status!=="started")throw new HttpError(409,"Your attempt is not active.");
  if(Date.now()>=Date.parse(attempt.deadline_at))throw new HttpError(409,"Time is up. Your answers are being submitted.");
  if(!attempt.question_order.includes(questionId))throw new HttpError(400,"That question is not part of this challenge.");
  const order=attempt.option_orders?.[questionId];
  if(!Array.isArray(order)||!Number.isInteger(order[optionIndex]))throw new HttpError(400,"That answer option is not valid.");
  const answers={...(attempt.answers||{}),[questionId]:order[optionIndex]},now=nowIso();
  const saved=await run(env.DB,"UPDATE quiz_challenge_attempts SET answers_json=?,updated_at=? WHERE id=? AND status='started' AND deadline_at>?",[JSON.stringify(answers),now,attempt.id,now]);
  if(Number(saved?.meta?.changes||0)!==1)throw new HttpError(409,"Time is up. Your answers are being submitted.");
  return {saved:true,question_id:questionId,selected_option:optionIndex};
}
async function submitAttempt(env,challenge,userId){
  let attempt=await getAttempt(env,challenge.id,userId);
  if(!attempt)throw new HttpError(409,"You have not started this challenge.");
  if(attempt.status==="started")attempt=await scoreAttempt(env,challenge,attempt,Date.now()>=Date.parse(attempt.deadline_at)?"expired":"submitted");
  return {submitted:true,status:attempt.status,results_unlock_at:attempt.deadline_at};
}
async function handlePost(env,challenge,user,body){
  switch(body.action){
    case "join":return joinChallenge(env,user,String(body.challenge_id||""));
    case "heartbeat":if(!challenge)throw new HttpError(400,"Choose a challenge.");return heartbeat(env,challenge.id,user.id);
    case "start":{
      if(!challenge)throw new HttpError(400,"Choose a challenge.");
      const participant=await getParticipant(env,challenge.id,user.id);
      if(!participant||participant.status!=="registered")throw new HttpError(403,"Join this challenge first.");
      const attempt=await createOrResumeAttempt(env,challenge,user.id);
      return {started:true,deadline_at:attempt.deadline_at,questions:await loadAttemptQuestions(env,attempt,false),answers_saved:Object.keys(attempt.answers||{}).length};
    }
    case "save":if(!challenge)throw new HttpError(400,"Choose a challenge.");return saveAnswer(env,challenge,user.id,body);
    case "submit":if(!challenge)throw new HttpError(400,"Choose a challenge.");return submitAttempt(env,challenge,user.id);
    default:throw new HttpError(400,"Unknown Quiz Challenge action.");
  }
}
export async function processEndedChallenges(env){
  if(!env.DB||typeof env.DB.prepare!=="function")throw new Error("D1 database binding is not configured.");
  const now=nowIso(),due=await all(env.DB,"SELECT id,title,starts_at,duration_minutes,status FROM quiz_challenges WHERE status='published' LIMIT 200");
  let completed=0,notifications=0;
  for(const challenge of due){
    if(Date.now()<challengeDeadline(challenge))continue;
    await finalizeChallengeAttempts(env,challenge);
    await run(env.DB,"UPDATE quiz_challenges SET status='completed',updated_at=? WHERE id=? AND status='published'",[now,challenge.id]);
    completed++;
    const participants=await all(env.DB,"SELECT user_id FROM quiz_challenge_participants WHERE challenge_id=? AND status='registered' LIMIT 20000",[challenge.id]);
    for(const participant of participants){
      const delivered=await first(env.DB,"SELECT 1 AS sent FROM quiz_challenge_notification_deliveries WHERE challenge_id=? AND user_id=? AND event_key='ended' LIMIT 1",[challenge.id,participant.user_id]);
      if(!delivered){
        const notificationId="quiz-challenge-"+challenge.id+"-"+participant.user_id+"-ended";
        await run(env.DB,"INSERT OR IGNORE INTO notifications(id,recipient_auth_user_id,notification_type,title,body,metadata_json) VALUES(?,?,?,?,?,?)",[notificationId,participant.user_id,"exam","Quiz Challenge Ended",challenge.title+" has ended. Your results are now available in PRIME-CBT.",JSON.stringify({challenge_id:challenge.id,action_url:"/practice"})]);
        await run(env.DB,"INSERT OR IGNORE INTO quiz_challenge_notification_deliveries(challenge_id,user_id,event_key) VALUES(?,?,'ended')",[challenge.id,participant.user_id]);
        notifications++;
      }
    }
  }
  return {completed,notifications};
}
export async function handleChallenges(request,env){
  try{
    if(request.method!=="GET"&&request.method!=="POST")throw new HttpError(405,"Method not allowed.");
    if(!env.DB||typeof env.DB.prepare!=="function")throw new HttpError(503,"Quiz Challenges are not configured yet.");
    const user=await authenticate(request,env),requestUrl=new URL(request.url),challengeId=requestUrl.searchParams.get("challenge_id")||"";
    const challenge=challengeId?await getChallenge(env,challengeId,user):null;
    if(request.method==="GET")return json(challenge?await getRoom(env,challenge,user.id):await listChallenges(env,user));
    const body=await request.json().catch(()=>({}));
    if(body.action==="join")return json(await handlePost(env,null,user,body));
    return json(await handlePost(env,challenge,user,body));
  }catch(error){
    const status=error instanceof HttpError?error.status:500;
    if(status===500)console.error("Quiz Challenge API error:",error?.message||String(error));
    return json({error:error instanceof HttpError?error.message:"Something went wrong. Please try again."},status);
  }
}
