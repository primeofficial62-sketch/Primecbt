import { handleAdmin } from "./admin.mjs";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const weightsDefault = { test_performance: 40, consistency: 25, completed_tests: 20, improvement: 15 };
const parse = (value, fallback) => { try { return value == null ? fallback : typeof value === "string" ? JSON.parse(value) : value; } catch { return fallback; } };
const isoYearBounds = year => ({
  start: new Date(Date.UTC(year, 0, 1) - 3600000).toISOString(),
  end: new Date(Date.UTC(year + 1, 0, 1) - 3600000).toISOString(),
  startDate: String(year) + "-01-01",
  endDate: String(year + 1) + "-01-01"
});
const dateKey = value => {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? new Date(time + 3600000).toISOString().slice(0, 10) : "";
};
function longestStreak(days) {
  const sorted = [...new Set(days)].filter(Boolean).sort();
  let best = 0, current = 0, previous = null;
  for (const day of sorted) {
    const time = Date.parse(day + "T00:00:00Z");
    current = previous !== null && time - previous === 86400000 ? current + 1 : 1;
    best = Math.max(best, current);
    previous = time;
  }
  return best;
}
async function all(db, sql, args = []) {
  const statement = db.prepare(sql);
  const result = args.length ? await statement.bind(...args).all() : await statement.all();
  return Array.isArray(result?.results) ? result.results : [];
}
async function first(db, sql, args = []) {
  const statement = db.prepare(sql);
  return args.length ? statement.bind(...args).first() : statement.first();
}
async function run(db, sql, args = []) {
  const statement = db.prepare(sql);
  return args.length ? statement.bind(...args).run() : statement.run();
}
async function audit(db, action, year, details = {}) {
  await run(db,
    "INSERT INTO prime_year_review_admin_audit(id,actor,action,target_year,details_json,created_at) VALUES(?,?,?,?,?,?)",
    [crypto.randomUUID(), "main_admin", action, year, JSON.stringify(details), new Date().toISOString()]
  );
}
async function buildSnapshots(db, year, message) {
  const bounds = isoYearBounds(year);
  const profiles = await all(db,
    "SELECT sp.auth_user_id,COALESCE(sp.display_name,'Student') AS name,COALESCE(sp.matriculation_number,'') AS student_id,COALESCE(d.name,'') AS department " +
    "FROM student_profiles sp LEFT JOIN departments d ON d.id=sp.department_id " +
    "LEFT JOIN user_primary_roles r ON r.user_id=sp.auth_user_id " +
    "WHERE COALESCE(sp.profile_status,'active')='active' AND sp.deleted_at IS NULL AND COALESCE(r.primary_role,'student')='student' " +
    "ORDER BY sp.auth_user_id"
  );
  const [attempts, lifetime, reading, lessons, checkins, revisions, revisionEvents] = await Promise.all([
    all(db, "SELECT auth_user_id,course_code,score_percent,question_count,answered_count,ended_at,status FROM permanent_exam_attempts WHERE ended_at>=? AND ended_at<? AND status IN ('submitted','expired')", [bounds.start,bounds.end]),
    all(db, "SELECT auth_user_id,COUNT(*) AS tests FROM permanent_exam_attempts WHERE status IN ('submitted','expired') GROUP BY auth_user_id"),
    all(db, "SELECT user_id,material_id,progress_percent,total_pages,completed_at,last_opened_at FROM material_reading_progress WHERE (last_opened_at>=? AND last_opened_at<?) OR (completed_at>=? AND completed_at<?)", [bounds.start,bounds.end,bounds.start,bounds.end]),
    all(db, "SELECT user_id,lesson_id,updated_at FROM lesson_reading_progress WHERE completed=1 AND updated_at>=? AND updated_at<?", [bounds.start,bounds.end]),
    all(db, "SELECT auth_user_id,checkin_date FROM daily_checkins WHERE checkin_date>=? AND checkin_date<?", [bounds.startDate,bounds.endDate]),
    all(db, "SELECT user_id,last_reviewed_at FROM ai_revision_cards WHERE last_reviewed_at>=? AND last_reviewed_at<?", [bounds.start,bounds.end]),
    all(db, "SELECT user_id,created_at FROM ai_learning_events WHERE event_type IN ('revision_card_reviewed','revision_task_completed','revision_card_completed') AND created_at>=? AND created_at<?", [bounds.start,bounds.end])
  ]);
  const byUser = new Map(profiles.map(profile => [String(profile.auth_user_id), {
    profile, attempts: [], readings: [], lessons: [], checkins: [], revisions: [], revisionEvents: []
  }]));
  const add = (rows, key, field) => rows.forEach(row => { const item = byUser.get(String(row[key])); if (item) item[field].push(row); });
  add(attempts,"auth_user_id","attempts");
  add(reading,"user_id","readings");
  add(lessons,"user_id","lessons");
  add(checkins,"auth_user_id","checkins");
  add(revisions,"user_id","revisions");
  add(revisionEvents,"user_id","revisionEvents");
  const lifetimeMap = new Map(lifetime.map(row => [String(row.auth_user_id),Number(row.tests||0)]));
  const snapshots = [];
  for (const [userId, item] of byUser) {
    const scores = item.attempts.map(row => Number(row.score_percent)).filter(score => Number.isFinite(score) && score>=0 && score<=100);
    const invalidScores = item.attempts.filter(row => !Number.isFinite(Number(row.score_percent)) || Number(row.score_percent)<0 || Number(row.score_percent)>100).length;
    const average = scores.length ? Math.round(scores.reduce((a,b)=>a+b,0)/scores.length*100)/100 : null;
    const best = scores.length ? Math.max(...scores) : null;
    const firstHalf = item.attempts.filter(row => Number(dateKey(row.ended_at).slice(5,7))<=6).map(row=>Number(row.score_percent)).filter(n=>Number.isFinite(n)&&n>=0&&n<=100);
    const secondHalf = item.attempts.filter(row => Number(dateKey(row.ended_at).slice(5,7))>=7).map(row=>Number(row.score_percent)).filter(n=>Number.isFinite(n)&&n>=0&&n<=100);
    const firstAverage = firstHalf.length ? Math.round(firstHalf.reduce((a,b)=>a+b,0)/firstHalf.length*100)/100 : null;
    const secondAverage = secondHalf.length ? Math.round(secondHalf.reduce((a,b)=>a+b,0)/secondHalf.length*100)/100 : null;
    const activity = new Set();
    item.attempts.forEach(row=>activity.add(dateKey(row.ended_at)));
    item.checkins.forEach(row=>activity.add(String(row.checkin_date||"")));
    item.readings.forEach(row=>{activity.add(dateKey(row.last_opened_at));activity.add(dateKey(row.completed_at));});
    item.lessons.forEach(row=>activity.add(dateKey(row.updated_at)));
    item.revisions.forEach(row=>activity.add(dateKey(row.last_reviewed_at)));
    item.revisionEvents.forEach(row=>activity.add(dateKey(row.created_at)));
    const activeDays = [...activity].filter(day => Boolean(day) && day >= bounds.startDate && day < bounds.endDate);
    const courses = new Map();
    item.attempts.forEach(row=>{
      const code=String(row.course_code||"").trim();
      const score=Number(row.score_percent);
      if(!code||!Number.isFinite(score)||score<0||score>100)return;
      if(!courses.has(code))courses.set(code,[]);
      courses.get(code).push(score);
    });
    const strongest = [...courses.entries()].map(([course_code,values])=>({course_code,average_score:Math.round(values.reduce((a,b)=>a+b,0)/values.length*100)/100,tests_completed:values.length}))
      .sort((a,b)=>b.average_score-a.average_score||b.tests_completed-a.tests_completed).slice(0,3);
    const pages = item.readings.reduce((sum,row)=>sum+(Number(row.total_pages||0)*Number(row.progress_percent||0)/100),0);
    const payload = {
      year,name:item.profile.name||"Student",student_id:item.profile.student_id||"",department:item.profile.department||"",
      tests_completed:item.attempts.length,lifetime_tests_completed:lifetimeMap.get(userId)||0,
      average_score:average,best_score:best,
      questions_answered:item.attempts.reduce((sum,row)=>sum+Number(row.question_count||0),0),
      strongest_courses:strongest,weak_topics:[],active_study_days:activeDays.length,longest_study_streak:longestStreak(activeDays),
      pdfs_opened:new Set(item.readings.filter(row=>row.last_opened_at).map(row=>String(row.material_id))).size,
      pdf_pages_read:Math.round(pages),pdfs_completed:item.readings.filter(row=>row.completed_at && row.completed_at>=bounds.start && row.completed_at<bounds.end).length,
      lessons_completed:item.lessons.length,checkin_days:item.checkins.length,
      revision_tasks_completed:item.revisions.length+item.revisionEvents.length,
      first_half_average:firstAverage,second_half_average:secondAverage,
      improvement_points:firstAverage===null||secondAverage===null?null:Math.round((secondAverage-firstAverage)*100)/100,
      data_quality_flags:[...(item.attempts.length<5?["fewer_than_5_completed_tests"]:[]),...(activeDays.length<5?["fewer_than_5_active_study_days"]:[]),...(invalidScores?["invalid_score_records"]:[]),...(firstAverage===null||secondAverage===null?["insufficient_improvement_data"]:[])],
      message:String(message||"Your learning story is ready. Keep building your progress.")
    };
    snapshots.push({id:crypto.randomUUID(),review_year:year,user_id:userId,payload_json:JSON.stringify(payload),created_at:new Date().toISOString()});
  }
  const edition=await first(db,"SELECT status FROM prime_year_review_editions WHERE review_year=?",[year]);
  if(edition?.status==="published")throw new Error("Published Year in Review editions are immutable.");
  await run(db,
    "INSERT INTO prime_year_review_editions(review_year,status,admin_message,updated_at) VALUES(?,'draft',?,?) ON CONFLICT(review_year) DO UPDATE SET status='draft',admin_message=excluded.admin_message,published_by=NULL,published_at=NULL,updated_at=excluded.updated_at",
    [year,String(message||"").slice(0,500),new Date().toISOString()]
  );
  await run(db,"DELETE FROM prime_year_review_snapshots WHERE review_year=?",[year]);
  const statements=snapshots.map(row=>db.prepare("INSERT INTO prime_year_review_snapshots(id,review_year,user_id,payload_json,created_at) VALUES(?,?,?,?,?)").bind(row.id,row.review_year,row.user_id,row.payload_json,row.created_at));
  if(statements.length&&typeof db.batch==="function")for(let offset=0;offset<statements.length;offset+=100)await db.batch(statements.slice(offset,offset+100));
  else for(const statement of statements)await statement.run();
  await run(db,"UPDATE prime_year_review_editions SET status='ready',updated_at=? WHERE review_year=? AND status='draft'",[new Date().toISOString(),year]);
  return {students:snapshots.length};
}
async function buildAward(db,year) {
  const existing=await first(db,"SELECT status,scoring_weights_json FROM prime_student_year_awards WHERE award_year=?",[year]);
  if(existing?.status==="published")throw new Error("Published award snapshots are immutable.");
  const snapshots=await all(db,"SELECT user_id,payload_json FROM prime_year_review_snapshots WHERE review_year=?",[year]);
  const weights=parse(existing?.scoring_weights_json,weightsDefault);
  const ranking=snapshots.map(row=>{
    const p=parse(row.payload_json,{});
    const tests=Number(p.tests_completed||0),days=Number(p.active_study_days||0),average=p.average_score===null?null:Number(p.average_score);
    const first=p.first_half_average===null?null:Number(p.first_half_average),second=p.second_half_average===null?null:Number(p.second_half_average);
    const performance=Math.max(0,Math.min(100,average||0));
    const consistency=Math.min(100,Math.min(days,30)/30*100);
    const completion=Math.min(100,Math.min(tests,30)/30*100);
    const improvement=first===null||second===null?50:Math.max(0,Math.min(100,50+(second-first)*2));
    const eligible=tests>=5&&days>=5&&!p.data_quality_flags?.includes("invalid_score_records");
    const score=Math.round((performance*Number(weights.test_performance||40)+consistency*Number(weights.consistency||25)+completion*Number(weights.completed_tests||20)+improvement*Number(weights.improvement||15))/100*100)/100;
    return {user_id:row.user_id,name:p.name||"Student",student_id:p.student_id||"",department:p.department||"",longest_study_streak:p.longest_study_streak||0,tests_completed:tests,lifetime_tests_completed:p.lifetime_tests_completed||0,average_score:average,best_score:p.best_score??null,active_study_days:days,questions_answered:p.questions_answered||0,first_half_average:first,second_half_average:second,improvement_points:p.improvement_points??null,components:{test_performance:performance,consistency,completed_tests:completion,improvement},score,eligible,data_quality_flags:p.data_quality_flags||[]};
  }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.score-a.score||(b.average_score||0)-(a.average_score||0)||b.active_study_days-a.active_study_days||b.tests_completed-a.tests_completed||a.user_id.localeCompare(b.user_id));
  ranking.forEach((row,index)=>row.rank=index+1);
  await run(db,
    "INSERT INTO prime_student_year_awards(award_year,status,scoring_weights_json,ranking_json,updated_at) VALUES(?,'ready',?,?,?) ON CONFLICT(award_year) DO UPDATE SET status='ready',scoring_weights_json=excluded.scoring_weights_json,ranking_json=excluded.ranking_json,winner_user_id=NULL,winner_public=0,top10_public=0,approved_by=NULL,approved_at=NULL,published_at=NULL,updated_at=excluded.updated_at",
    [year,JSON.stringify(weights),JSON.stringify(ranking),new Date().toISOString()]
  );
  return {students:ranking.length,eligible_students:ranking.filter(row=>row.eligible).length,ranking};
}
export async function handleYearReviewAdmin(request,env,ctx){
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin)return json({error:"Cross-origin admin requests are not allowed."},403);
 const cookie=request.headers.get("cookie")||"",authorization=request.headers.get("authorization")||"";
 const authCheck=await handleAdmin(new Request("https://internal/api/admin",{method:"POST",headers:{"content-type":"application/json",cookie,authorization},body:JSON.stringify({action:"subadmin_list"})}),env,ctx);
 if(!authCheck.ok)return json({error:"Main administrator access is required."},authCheck.status===401?401:403);
 if(!env.DB||typeof env.DB.prepare!=="function")return json({error:"Year Review database is unavailable."},503);
 const body=await request.json().catch(()=>({})),action=String(body.action||""),year=Number(body.year);
 if(!Number.isInteger(year)||year<2020||year>2100)return json({error:"Choose a valid calendar year."},400);
 try{
  let result;
  if(action==="review_get"){
   const edition=await first(env.DB,"SELECT review_year,status,admin_message,published_by,published_at,updated_at FROM prime_year_review_editions WHERE review_year=?",[year]);
   const count=await first(env.DB,"SELECT COUNT(*) AS snapshots FROM prime_year_review_snapshots WHERE review_year=?",[year]);
   result=edition?{...edition,snapshots:Number(count?.snapshots||0)}:{review_year:year,status:"not_built",snapshots:0};
  }else if(action==="review_build"){
   result=await buildSnapshots(env.DB,year,String(body.message||"").slice(0,500));
  }else if(action==="review_publish"){
   const edition=await first(env.DB,"SELECT status FROM prime_year_review_editions WHERE review_year=?",[year]);
   if(!edition||edition.status!=="ready")return json({error:"Build and review this edition before publishing."},409);
   const snapshotCount=await first(env.DB,"SELECT COUNT(*) AS total FROM prime_year_review_snapshots WHERE review_year=?",[year]);
   if(Number(snapshotCount?.total||0)<1)return json({error:"There are no student snapshots to publish for this year."},409);
   await run(env.DB,"UPDATE prime_year_review_editions SET status='published',published_by='main_admin',published_at=?,updated_at=? WHERE review_year=? AND status='ready'",[new Date().toISOString(),new Date().toISOString(),year]);
   result={ok:true,year,status:"published"};
  }else if(action==="review_pause"){
   await run(env.DB,"UPDATE prime_year_review_editions SET status='paused',updated_at=? WHERE review_year=? AND status IN ('ready','published')",[new Date().toISOString(),year]);
   result={ok:true,year,status:"paused"};
  }else if(action==="award_get"){
   const award=await first(env.DB,"SELECT award_year,status,scoring_weights_json,ranking_json,winner_user_id,winner_public,top10_public,approved_by,approved_at,published_at,updated_at FROM prime_student_year_awards WHERE award_year=?",[year]);
   result=award?{...award,scoring_weights:parse(award.scoring_weights_json,weightsDefault),ranking:parse(award.ranking_json,[])}:{award_year:year,status:"not_built",ranking:[]};
  }else if(action==="award_build"){
   result=await buildAward(env.DB,year);
  }else if(action==="award_publish"){
   if(!/^[0-9a-f-]{36}$/i.test(String(body.winner_user_id||"")))return json({error:"Select an eligible winner from the reviewed ranking."},400);
   const award=await first(env.DB,"SELECT status,ranking_json FROM prime_student_year_awards WHERE award_year=?",[year]);
   if(!award||award.status!=="ready")return json({error:"Build and review the award ranking before publishing."},409);
   const ranking=parse(award.ranking_json,[]),winner=ranking.find(item=>item.user_id===body.winner_user_id&&item.eligible===true);
   if(!winner)return json({error:"Winner must be an eligible student in the reviewed ranking."},400);
   const visibility=await first(env.DB,"SELECT allow_public_recognition FROM prime_student_award_visibility WHERE user_id=?",[body.winner_user_id]);
   await run(env.DB,"UPDATE prime_student_year_awards SET status='published',winner_user_id=?,winner_public=?,top10_public=?,approved_by='main_admin',approved_at=?,published_at=?,updated_at=? WHERE award_year=? AND status='ready'",
    [body.winner_user_id,visibility?.allow_public_recognition?1:0,body.top10_public===true?1:0,new Date().toISOString(),new Date().toISOString(),new Date().toISOString(),year]);
   result={ok:true,year,winner_user_id:body.winner_user_id,winner_public:!!visibility?.allow_public_recognition};
  }else return json({error:"Unknown Year in Review action."},400);
  if(!["review_get","award_get"].includes(action))await audit(env.DB,action,year,{result});
  return json(result||{ok:true});
 }catch(error){return json({error:String(error?.message||"The requested Year Review action could not be completed.").slice(0,300)},503);}
}
