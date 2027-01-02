import { handleAdmin } from "./admin.mjs";
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const validYear=value=>Number.isInteger(value)&&value>=2020&&value<=2100;
const dateInYear=(value,year)=>{const d=String(value||"").slice(0,10);return d>=(year+"-01-01")&&d<((year+1)+"-01-01");};
const round=value=>Math.round((Number(value)||0)*100)/100;
async function all(db,sql,args=[]){const r=await db.prepare(sql).bind(...args).all();return Array.isArray(r?.results)?r.results:[];}
async function audit(db,action,year,details={}){await db.prepare("INSERT INTO prime_year_review_admin_audit(id,actor,action,target_year,details_json) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),"main_admin",action,year,JSON.stringify(details)).run();}
function groupRows(rows,key){const map=new Map();for(const row of rows){const k=row[key];if(!map.has(k))map.set(k,[]);map.get(k).push(row);}return map;}
function streakLength(days){const sorted=[...new Set(days)].sort();let best=0,current=0,prev=null;for(const day of sorted){const n=Date.parse(day+"T00:00:00Z");if(prev!==null&&n-prev===86400000)current++;else current=1;best=Math.max(best,current);prev=n;}return best;}
async function buildAward(db,year){
 const existing=await db.prepare("SELECT status FROM prime_student_year_awards WHERE award_year=?").bind(year).first();
 if(existing?.status==="published")throw new Error("Published award snapshots are immutable.");
 const [students,attempts,lessons,checkins,revisions,lifetimeRows]=await Promise.all([
  all(db,"SELECT p.auth_user_id,p.display_name,p.matriculation_number,d.name AS department FROM student_profiles p LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN user_primary_roles r ON r.user_id=p.auth_user_id WHERE p.deleted_at IS NULL AND (r.primary_role IS NULL OR r.primary_role='student') ORDER BY p.auth_user_id"),
  all(db,"SELECT auth_user_id,course_code,score_percent,question_count,ended_at FROM permanent_exam_attempts WHERE status='submitted' AND ended_at>=? AND ended_at<? AND score_percent BETWEEN 0 AND 100 ORDER BY ended_at",[year+"-01-01T00:00:00.000Z",(year+1)+"-01-01T00:00:00.000Z"]),
  all(db,"SELECT user_id,completed_at FROM learning_progress WHERE completed=1 AND completed_at>=? AND completed_at<?",[year+"-01-01",(year+1)+"-01-01"]),
  all(db,"SELECT auth_user_id,checkin_date FROM daily_checkins WHERE checkin_date>=? AND checkin_date<?",[year+"-01-01",(year+1)+"-01-01"]),
  all(db,"SELECT user_id,last_reviewed_at FROM ai_revision_cards WHERE last_reviewed_at>=? AND last_reviewed_at<?",[year+"-01-01T00:00:00.000Z",(year+1)+"-01-01T00:00:00.000Z"]),
  all(db,"SELECT auth_user_id,COUNT(*) AS n FROM permanent_exam_attempts WHERE status='submitted' AND score_percent BETWEEN 0 AND 100 GROUP BY auth_user_id")
 ]);
 const attemptsBy=groupRows(attempts,"auth_user_id"),lessonsBy=groupRows(lessons,"user_id"),checkinsBy=groupRows(checkins,"auth_user_id"),revisionsBy=groupRows(revisions,"user_id"),lifetimeBy=new Map(lifetimeRows.map(row=>[row.auth_user_id,Number(row.n)||0]));
 const ranking=[];
 for(const p of students){
  const user=p.auth_user_id,tests=attemptsBy.get(user)||[],lp=lessonsBy.get(user)||[],ci=checkinsBy.get(user)||[],rc=revisionsBy.get(user)||[];
  const valid=tests.filter(x=>Number(x.score_percent)>=0&&Number(x.score_percent)<=100);
  const dates=[...valid.map(x=>String(x.ended_at).slice(0,10)),...lp.map(x=>String(x.completed_at).slice(0,10)),...ci.map(x=>String(x.checkin_date).slice(0,10)),...rc.map(x=>String(x.last_reviewed_at).slice(0,10))].filter(x=>dateInYear(x,year));
  const uniqueDays=[...new Set(dates)];
  const scores=valid.map(x=>Number(x.score_percent));
  const avg=scores.length?round(scores.reduce((a,b)=>a+b,0)/scores.length):null;
  const first=scores.filter((_,i)=>Number(String(valid[i].ended_at).slice(5,7))<=6);
  const second=scores.filter((_,i)=>Number(String(valid[i].ended_at).slice(5,7))>=7);
  const firstAvg=first.length?round(first.reduce((a,b)=>a+b,0)/first.length):null;
  const secondAvg=second.length?round(second.reduce((a,b)=>a+b,0)/second.length):null;
  const performance=Math.min(100,Math.max(0,avg||0));
  const consistency=Math.min(100,uniqueDays.length/30*100);
  const completion=Math.min(100,valid.length/30*100);
  const improvement=firstAvg!==null&&secondAvg!==null?Math.min(100,Math.max(0,50+(secondAvg-firstAvg)*2)):50;
  const eligible=valid.length>=5&&uniqueDays.length>=5;
  const score=round(performance*.4+consistency*.25+completion*.2+improvement*.15);
  const byCourse=new Map();
  for(const x of valid){const course=x.course_code||"Course";const entry=byCourse.get(course)||{course,total:0,tests:0};entry.total+=Number(x.score_percent);entry.tests++;byCourse.set(course,entry);}
  const lifetime=Number(lifetimeBy.get(user))||valid.length;
  ranking.push({user_id:user,name:p.display_name||"Student",student_id:p.matriculation_number||"",department:p.department||"",tests_completed:valid.length,lifetime_tests_completed:lifetime,average_score:avg,best_score:scores.length?Math.max(...scores):null,active_study_days:uniqueDays.length,longest_study_streak:streakLength(uniqueDays),questions_answered:valid.reduce((n,x)=>n+(Number(x.question_count)||0),0),first_half_average:firstAvg,second_half_average:secondAvg,improvement_points:firstAvg===null||secondAvg===null?null:round(secondAvg-firstAvg),components:{test_performance:round(performance),consistency:round(consistency),completed_tests:round(completion),improvement:round(improvement)},score,eligible,data_quality_flags:[...(valid.length<5?["fewer_than_5_completed_tests"]:[]),...(uniqueDays.length<5?["fewer_than_5_active_study_days"]:[]),...(!p.matriculation_number?["missing_student_id"]:[])] ,strongest_courses:[...byCourse.values()].sort((a,b)=>b.total/b.tests-a.total/a.tests).slice(0,3).map(x=>({course:x.course,average_score:round(x.total/x.tests),tests:x.tests}))});
 }
 ranking.sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.score-a.score||(b.average_score??-1)-(a.average_score??-1)||b.active_study_days-a.active_study_days||b.tests_completed-a.tests_completed||a.user_id.localeCompare(b.user_id));
 ranking.forEach((row,index)=>row.rank=index+1);
 const now=new Date().toISOString();
 await db.prepare("INSERT INTO prime_student_year_awards(award_year,status,ranking_json,updated_at) VALUES(?,'ready',?,?) ON CONFLICT(award_year) DO UPDATE SET status='ready',ranking_json=excluded.ranking_json,updated_at=excluded.updated_at,winner_user_id=NULL,winner_public=0,top10_public=0,approved_by=NULL,approved_at=NULL,published_at=NULL").bind(year,JSON.stringify(ranking),now).run();
 await audit(db,"award_build",year,{students:ranking.length,eligible_students:ranking.filter(x=>x.eligible).length});
 return {ok:true,year,students:ranking.length,eligible_students:ranking.filter(x=>x.eligible).length,ranking,status:"ready"};
}
async function buildReview(db,year,message){
 const existing=await db.prepare("SELECT status,published_at FROM prime_year_review_editions WHERE review_year=?").bind(year).first();
 if(existing?.published_at||existing?.status==="published")throw new Error("Published Year in Review editions are immutable.");
 const [students,attempts,lessons,checkins,revisions,reading]=await Promise.all([
  all(db,"SELECT p.auth_user_id,p.display_name,p.created_at FROM student_profiles p LEFT JOIN user_primary_roles r ON r.user_id=p.auth_user_id WHERE p.deleted_at IS NULL AND (r.primary_role IS NULL OR r.primary_role='student') ORDER BY p.auth_user_id"),
  all(db,"SELECT auth_user_id,course_code,score_percent,question_count,ended_at FROM permanent_exam_attempts WHERE status='submitted' AND ended_at>=? AND ended_at<? AND score_percent BETWEEN 0 AND 100",[year+"-01-01T00:00:00.000Z",(year+1)+"-01-01T00:00:00.000Z"]),
  all(db,"SELECT user_id,completed_at FROM learning_progress WHERE completed=1 AND completed_at>=? AND completed_at<?",[year+"-01-01",(year+1)+"-01-01"]),
  all(db,"SELECT auth_user_id,checkin_date FROM daily_checkins WHERE checkin_date>=? AND checkin_date<?",[year+"-01-01",(year+1)+"-01-01"]),
  all(db,"SELECT user_id,last_reviewed_at FROM ai_revision_cards WHERE last_reviewed_at>=? AND last_reviewed_at<?",[year+"-01-01T00:00:00.000Z",(year+1)+"-01-01T00:00:00.000Z"]),
  all(db,"SELECT user_id,material_id,progress_percent,total_pages,completed_at,last_opened_at FROM material_reading_progress WHERE (last_opened_at>=? AND last_opened_at<?) OR (completed_at>=? AND completed_at<?)",[year+"-01-01T00:00:00.000Z",(year+1)+"-01-01T00:00:00.000Z",year+"-01-01T00:00:00.000Z",(year+1)+"-01-01T00:00:00.000Z"])
 ]);
 const ab=groupRows(attempts,"auth_user_id"),lb=groupRows(lessons,"user_id"),cb=groupRows(checkins,"auth_user_id"),rb=groupRows(revisions,"user_id"),mb=groupRows(reading,"user_id");
 await db.prepare("INSERT INTO prime_year_review_editions(review_year,status,admin_message,updated_at) VALUES(?,'draft',?,?) ON CONFLICT(review_year) DO UPDATE SET status='draft',admin_message=excluded.admin_message,updated_at=excluded.updated_at").bind(year,String(message||"").slice(0,500),new Date().toISOString()).run();
 await db.prepare("DELETE FROM prime_year_review_snapshots WHERE review_year=?").bind(year).run();
 for(const p of students){
  const tests=ab.get(p.auth_user_id)||[],lp=lb.get(p.auth_user_id)||[],ci=cb.get(p.auth_user_id)||[],rc=rb.get(p.auth_user_id)||[],mr=mb.get(p.auth_user_id)||[];
  const days=[...new Set([...tests.map(x=>String(x.ended_at).slice(0,10)),...lp.map(x=>String(x.completed_at).slice(0,10)),...ci.map(x=>String(x.checkin_date).slice(0,10)),...rc.map(x=>String(x.last_reviewed_at).slice(0,10)),...mr.map(x=>String(x.last_opened_at||x.completed_at||"").slice(0,10))].filter(x=>dateInYear(x,year)))];
  const scores=tests.map(x=>Number(x.score_percent)).filter(Number.isFinite),avg=scores.length?round(scores.reduce((a,b)=>a+b,0)/scores.length):null;
  const courses=new Map();for(const x of tests){const name=x.course_code||"Course",v=courses.get(name)||{course:name,total:0,tests:0};v.total+=Number(x.score_percent);v.tests++;courses.set(name,v);}
  const openedPdfs=new Set(mr.filter(x=>dateInYear(x.last_opened_at,year)).map(x=>String(x.material_id))),completedPdfs=new Set(mr.filter(x=>dateInYear(x.completed_at,year)).map(x=>String(x.material_id)));
  const payload={year,name:p.display_name||"Student",tests_completed:tests.length,average_score:avg,best_score:scores.length?Math.max(...scores):null,questions_answered:tests.reduce((n,x)=>n+(Number(x.question_count)||0),0),strongest_courses:[...courses.values()].sort((a,b)=>b.total/b.tests-a.total/a.tests).slice(0,3).map(x=>({course:x.course,average_score:round(x.total/x.tests),tests:x.tests})),weak_topics:[],improvement_points:null,active_study_days:days.length,pdfs_opened:openedPdfs.size,pdf_pages_read:0,pdfs_completed:completedPdfs.size,lessons_completed:lp.length,checkin_days:ci.length,revision_cards_reviewed:rc.length,account_created_at:p.created_at,message:tests.length===0?"Every learning journey starts somewhere. Your next chapter can begin with one focused session.":tests.length<5?"You made a start this year. Build on it with steady practice and small, repeatable study sessions.":"Your effort is adding up. Keep practising, reviewing and learning from every result.",next_year_goals:["Build a steady weekly study routine","Review weak topics after every test","Track your progress one session at a time"]};
  await db.prepare("INSERT INTO prime_year_review_snapshots(id,review_year,user_id,payload_json) VALUES(?,?,?,?)").bind(crypto.randomUUID(),year,p.auth_user_id,JSON.stringify(payload)).run();
 }
 await db.prepare("UPDATE prime_year_review_editions SET status='ready',updated_at=? WHERE review_year=?").bind(new Date().toISOString(),year).run();
 await audit(db,"review_build",year,{users:students.length});
 return {ok:true,year,users:students.length};
}
export async function handleYearReviewAdmin(request,env,ctx){
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 const origin=request.headers.get("origin");if(origin&&origin!==new URL(request.url).origin)return json({error:"Cross-origin admin requests are not allowed."},403);
 const authCheck=await handleAdmin(new Request("https://internal/api/admin",{method:"POST",headers:{"content-type":"application/json",cookie:request.headers.get("cookie")||"",authorization:request.headers.get("authorization")||""},body:JSON.stringify({action:"subadmin_list"})}),env,ctx);
 if(!authCheck.ok)return json({error:"Main administrator access is required."},authCheck.status===401?401:403);
 if(!env.DB||typeof env.DB.prepare!=="function")return json({error:"Year Review D1 database is unavailable."},503);
 const b=await request.json().catch(()=>({})),action=String(b.action||""),year=Number(b.year);
 if(!["award_get","award_build","award_publish","review_get","review_build","review_publish","review_pause"].includes(action))return json({error:"Unknown Year in Review action."},400);
 if(!validYear(year))return json({error:"Choose a valid calendar year."},400);
 const db=env.DB;
 try{
  if(action==="award_build")return json(await buildAward(db,year));
  if(action==="award_get"){
   const row=await db.prepare("SELECT status,ranking_json,winner_user_id,winner_public,top10_public,published_at FROM prime_student_year_awards WHERE award_year=? LIMIT 1").bind(year).first();
   return json({year,status:row?.status||"not_built",ranking:parse(row?.ranking_json,[]),winner_user_id:row?.winner_user_id||null,top10_public:!!row?.top10_public,published_at:row?.published_at||null});
  }
  if(action==="award_publish"){
   const winner=String(b.winner_user_id||"");if(!/^[0-9a-f-]{36}$/i.test(winner))return json({error:"Select an eligible winner from the reviewed ranking."},400);
   const row=await db.prepare("SELECT status,ranking_json FROM prime_student_year_awards WHERE award_year=? LIMIT 1").bind(year).first();
   if(!row||row.status!=="ready")return json({error:"Build and review the award ranking before publishing."},409);
   const ranking=parse(row.ranking_json,[]),selected=ranking.find(x=>x.user_id===winner&&x.eligible===true);
   if(!selected)return json({error:"The selected winner is not eligible in the current ranking."},400);
   const now=new Date().toISOString();
   await db.prepare("UPDATE prime_student_year_awards SET status='published',winner_user_id=?,winner_public=1,top10_public=?,approved_by='main_admin',approved_at=?,published_at=?,updated_at=? WHERE award_year=? AND status='ready'").bind(winner,b.top10_public===true?1:0,now,now,now,year).run();
   await audit(db,"award_publish",year,{winner_user_id:winner,top10_public:b.top10_public===true});
   return json({ok:true,year,winner_user_id:winner,top10_public:b.top10_public===true});
  }
  if(action==="review_build")return json(await buildReview(db,year,String(b.message||"").slice(0,500)));
  if(action==="review_get"){
   const edition=await db.prepare("SELECT review_year,status,admin_message,published_by,published_at,updated_at FROM prime_year_review_editions WHERE review_year=? LIMIT 1").bind(year).first();
   const counts=await db.prepare("SELECT COUNT(*) AS snapshot_count,SUM(CASE WHEN viewed_at IS NOT NULL THEN 1 ELSE 0 END) AS viewed_count,SUM(CASE WHEN viewed_at IS NULL THEN 1 ELSE 0 END) AS unviewed_count FROM prime_year_review_snapshots WHERE review_year=?").bind(year).first();
   const eligible=await db.prepare("SELECT COUNT(*) AS n FROM student_profiles p LEFT JOIN user_primary_roles r ON r.user_id=p.auth_user_id WHERE p.deleted_at IS NULL AND (r.primary_role IS NULL OR r.primary_role='student')").first();
   const sample=await db.prepare("SELECT payload_json FROM prime_year_review_snapshots WHERE review_year=? ORDER BY created_at LIMIT 1").bind(year).first();
   return json({edition:edition||{},eligible_users:Number(eligible?.n)||0,snapshot_count:Number(counts?.snapshot_count)||0,viewed_count:Number(counts?.viewed_count)||0,unviewed_count:Number(counts?.unviewed_count)||0,sample:parse(sample?.payload_json,null)});
  }
  if(action==="review_publish"){
   const edition=await db.prepare("SELECT status,published_at FROM prime_year_review_editions WHERE review_year=? LIMIT 1").bind(year).first();
   if(!edition||!["ready","paused"].includes(edition.status))return json({error:"Build the Year in Review snapshots before publishing."},409);
   const now=new Date().toISOString();
   const missing=await all(db,"SELECT p.auth_user_id,p.display_name,p.created_at FROM student_profiles p LEFT JOIN user_primary_roles r ON r.user_id=p.auth_user_id WHERE p.deleted_at IS NULL AND (r.primary_role IS NULL OR r.primary_role='student') AND NOT EXISTS(SELECT 1 FROM prime_year_review_snapshots s WHERE s.review_year=? AND s.user_id=p.auth_user_id)",[year]);
   for(const student of missing){
    const payload={year,name:student.display_name||"Student",tests_completed:0,average_score:null,best_score:null,questions_answered:0,strongest_courses:[],weak_topics:[],improvement_points:null,active_study_days:0,pdfs_opened:0,pdf_pages_read:0,pdfs_completed:0,lessons_completed:0,checkin_days:0,revision_cards_reviewed:0,account_created_at:student.created_at,message:"Your PRIME CBT account joined after the activity snapshot was built. Your learning journey starts here.",next_year_goals:["Build a steady weekly study routine","Review weak topics after every test","Track your progress one session at a time"]};
    await db.prepare("INSERT INTO prime_year_review_snapshots(id,review_year,user_id,payload_json) VALUES(?,?,?,?)").bind(crypto.randomUUID(),year,student.auth_user_id,JSON.stringify(payload)).run();
   }
   const count=await db.prepare("SELECT COUNT(*) AS n FROM prime_year_review_snapshots WHERE review_year=?").bind(year).first();
   if(!(Number(count?.n)>0))return json({error:"No registered student profiles are available for this edition."},409);
   await db.prepare("UPDATE prime_year_review_editions SET status='published',admin_message=?,published_by='main_admin',published_at=COALESCE(published_at,?),updated_at=? WHERE review_year=? AND status IN ('ready','paused')").bind(String(b.message||"").slice(0,500),now,now,year).run();
   await audit(db,"review_publish",year,{users:Number(count?.n)||0,late_joiners:missing.length});
   return json({ok:true,year,users:Number(count?.n)||0});
  }
  if(action==="review_pause"){
   const result=await db.prepare("UPDATE prime_year_review_editions SET status='paused',updated_at=? WHERE review_year=? AND status='published'").bind(new Date().toISOString(),year).run();
   if(!result?.meta?.changes)return json({error:"Only a published edition can be paused."},409);
   await audit(db,"review_pause",year,{});
   return json({ok:true,year,status:"paused"});
  }
  return json({error:"Unknown action."},400);
 }catch(error){return json({error:error?.message||"Year Review administration is temporarily unavailable."},500);}
}
