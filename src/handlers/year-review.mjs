const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const validYear=value=>Number.isInteger(value)&&value>=2020&&value<=2100;
function parse(value,fallback){try{return value==null?fallback:typeof value==="string"?JSON.parse(value):value;}catch{return fallback;}}
async function authenticate(request,env){
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\\s+/i,"");
 if(!token)return null;
 const url=String(env.SUPABASE_AUTH_URL||"https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\\/$/,"");
 const key=env.SUPABASE_AUTH_PUBLISHABLE_KEY||env.SUPABASE_PUBLISHABLE_KEY||"";
 if(url!=="https://ndwoatgzmrsvedvgbrpe.supabase.co"||!key)return null;
 const response=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization:"Bearer "+token},signal:AbortSignal.timeout(7000)});
 if(!response.ok)return null;
 const user=await response.json().catch(()=>null);
 return user&&user.id?user:null;
}
export async function handleYearReview(request,env){
 if(!["GET","POST"].includes(request.method))return json({error:"Method not allowed."},405);
 if(!env.DB||typeof env.DB.prepare!=="function")return json({error:"Year Review database is unavailable."},503);
 try{
  const user=await authenticate(request,env);
  if(!user)return json({error:"Please sign in to view your Year in Review."},401);
  const url=new URL(request.url);
  const year=Number(url.searchParams.get("year")||new Date().toLocaleString("en-CA",{timeZone:"Africa/Lagos",year:"numeric"}));
  if(!validYear(year))return json({error:"Invalid review year."},400);
  if(request.method==="GET"&&url.searchParams.get("award")==="1"){
   const award=await env.DB.prepare("SELECT award_year,status,ranking_json,winner_user_id,winner_public,top10_public,published_at FROM prime_student_year_awards WHERE award_year=? LIMIT 1").bind(year).first();
   if(!award||award.status!=="published")return json({published:false});
   let winner=null,top10=[];
   if(award.winner_user_id){
    const visibility=await env.DB.prepare("SELECT allow_public_recognition FROM prime_student_award_visibility WHERE user_id=? LIMIT 1").bind(award.winner_user_id).first();
    if(visibility&&visibility.allow_public_recognition){
     const ranking=parse(award.ranking_json,[]);
     const item=ranking.find(entry=>entry.user_id===award.winner_user_id);
     if(item)winner={name:item.name||"PRIME CBT student",department:item.department||""};
    }
   }
   if(award.top10_public){
    const ranking=parse(award.ranking_json,[]);
    for(const item of ranking.filter(entry=>Number(entry.rank)<=10&&entry.eligible===true)){
     const visibility=await env.DB.prepare("SELECT allow_public_recognition FROM prime_student_award_visibility WHERE user_id=? LIMIT 1").bind(item.user_id).first();
     if(visibility&&visibility.allow_public_recognition)top10.push({rank:String(item.rank),name:item.name||"PRIME CBT student",score:String(item.score??"")});
    }
   }
   return json({published:true,year,winner,top10});
  }
  const posted=request.method==="POST"?await request.json().catch(()=>({})): {};
  const action=String(posted.action||"get");
  if(action==="visibility_set"){
   const allow=posted.allow===true;
   await env.DB.prepare("INSERT INTO prime_student_award_visibility(user_id,allow_public_recognition,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET allow_public_recognition=excluded.allow_public_recognition,updated_at=excluded.updated_at").bind(user.id,allow,new Date().toISOString()).run();
   return json({ok:true,allow_public_recognition:allow});
  }
  if(action==="mark_viewed"||action==="mark_dismissed"){
   const column=action==="mark_viewed"?"viewed_at":"dismissed_at";
   await env.DB.prepare("UPDATE prime_year_review_snapshots SET "+column+"=COALESCE("+column+",?) WHERE review_year=? AND user_id=? AND EXISTS(SELECT 1 FROM prime_year_review_editions WHERE review_year=? AND status='published')").bind(new Date().toISOString(),year,user.id,year).run();
   return json({ok:true});
  }
  if(action!=="get")return json({error:"Unknown Year Review action."},400);
  const edition=await env.DB.prepare("SELECT review_year,status,admin_message,published_at FROM prime_year_review_editions WHERE review_year=? LIMIT 1").bind(year).first();
  if(!edition||edition.status!=="published")return json({published:false});
  const snapshot=await env.DB.prepare("SELECT payload_json,viewed_at,dismissed_at FROM prime_year_review_snapshots WHERE review_year=? AND user_id=? LIMIT 1").bind(year,user.id).first();
  const visibility=await env.DB.prepare("SELECT allow_public_recognition FROM prime_student_award_visibility WHERE user_id=? LIMIT 1").bind(user.id).first();
  const payload=snapshot?parse(snapshot.payload_json,{year,name:"Student"}):{year,name:user.user_metadata?.full_name||user.user_metadata?.name||"Student",tests_completed:0,average_score:null,best_score:null,questions_answered:0,strongest_courses:[],weak_topics:[],active_study_days:0,pdfs_opened:0,pdf_pages_read:0,pdfs_completed:0,lessons_completed:0,checkin_days:0,revision_tasks_completed:0,message:"Your learning story is ready to begin."};
  return json({published:true,payload,viewed_at:snapshot?.viewed_at||null,dismissed_at:snapshot?.dismissed_at||null,edition:{year:edition.review_year,message:edition.admin_message,published_at:edition.published_at},visibility:{allow_public_recognition:!!visibility?.allow_public_recognition}});
 }catch(error){return json({error:"Year in Review is temporarily unavailable. Please try again."},503);}
}
