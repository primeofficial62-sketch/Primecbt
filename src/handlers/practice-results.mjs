const AUTH_URL="https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY="sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
async function authenticate(request,env){
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
 if(!token)throw new HttpError(401,"Sign in to view this result.");
 const url=String(env.SUPABASE_AUTH_URL||AUTH_URL).replace(/\/$/,"");
 if(url!==AUTH_URL)throw new HttpError(503,"Authentication is not configured for the current PRIME CBT project.");
 const response=await fetch(url+"/auth/v1/user",{headers:{apikey:String(env.SUPABASE_AUTH_PUBLISHABLE_KEY||env.SUPABASE_PUBLISHABLE_KEY||AUTH_KEY),Authorization:"Bearer "+token},signal:AbortSignal.timeout(9000)});
 const user=await response.json().catch(()=>null);
 if(!response.ok||!user?.id)throw new HttpError(401,"Your sign-in session could not be verified.");
 return user;
}
const parse=(value,fallback={})=>{try{return JSON.parse(String(value||""));}catch{return fallback;}};
export async function handlePracticeResults(request,env){
 try{
  if(request.method!=="GET")throw new HttpError(405,"Method not allowed.");
  const user=await authenticate(request,env),db=env.DB;
  if(!db?.prepare)throw new HttpError(503,"The D1 results service is unavailable.");
  const id=String(new URL(request.url).searchParams.get("result_id")||"");
  if(!/^[a-zA-Z0-9_-]{8,100}$/.test(id))throw new HttpError(400,"A valid result ID is required.");
  const result=await db.prepare("SELECT id,course_id,course_code,exam_mode,started_at,ended_at,duration_seconds,question_count,answered_count,correct_count,score_percent FROM permanent_exam_attempts WHERE id=?1 AND auth_user_id=?2 AND status='submitted' LIMIT 1").bind(id,user.id).first();
  if(!result)return json({ok:true,result:null});
  const session=await db.prepare("SELECT snapshot_json,answers_json FROM practice_attempt_sessions WHERE result_id=?1 AND auth_user_id=?2 AND status='submitted' LIMIT 1").bind(id,user.id).first();
  if(!session)return json({ok:true,result:null});
  const snapshot=parse(session.snapshot_json,[]);
  const savedAnswers=await db.prepare("SELECT question_id,selected_answer,correct_answer FROM permanent_exam_attempt_answers WHERE attempt_id=?1 ORDER BY question_position").bind(id).all();
  const answerMap=new Map((savedAnswers.results||[]).map(a=>[String(a.question_id),a]));
  const course=await db.prepare("SELECT title FROM courses WHERE id=?1 LIMIT 1").bind(result.course_id).first();
  const items=snapshot.map((q,position)=>{
   const options=Array.isArray(q.options)?q.options:[];
   const saved=answerMap.get(q.id);
   let selectedIndex=null;
   if(saved&&saved.selected_answer!==null){
    const selectedKey=String(saved.selected_answer);
    const found=options.findIndex(o=>String(o.option_key)===selectedKey);
    selectedIndex=found>=0?found:(/^\\d+$/.test(selectedKey)?Number(selectedKey):null);
   }
   return {
    position,question:String(q.question||""),options:options.map(o=>String(o.option_text||"")),
    correct_index:Number.isInteger(q.correct_index)?q.correct_index:null,
    selected_index:selectedIndex,
    explanation:String(q.explanation||""),topic:String(q.topic||""),image_url:q.image_url||null
   };
  });
  return json({ok:true,result:{
   course_id:String(result.course_id),course_code:String(result.course_code||""),course_title:String(course?.title||result.course_code||""),
   mode:String(result.exam_mode||"practice"),duration_seconds:Number(result.duration_seconds||0),
   correct:Number(result.correct_count||0),items
  }});
 }catch(error){
  const status=error instanceof HttpError?error.status:500;
  if(status===500)console.error("PRIME D1 result lookup failed:",error?.message||String(error));
  return json({ok:false,error:error instanceof HttpError?error.message:"Your result is temporarily unavailable."},status);
 }
}
