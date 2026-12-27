import { handleAdmin } from "./admin.mjs";
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const RPCS={
 award_get:"prime_get_student_year_award_admin",
 award_build:"prime_build_student_year_award",
 award_publish:"prime_publish_student_year_award",
 review_get:"prime_get_year_review_admin",
 review_build:"prime_build_year_review",
 review_publish:"prime_publish_year_review",
 review_pause:"prime_pause_year_review"
};
export async function handleYearReviewAdmin(request,env,ctx){
 if(request.method!=="POST") return json({error:"Method not allowed."},405);
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin) return json({error:"Cross-origin admin requests are not allowed."},403);
 const cookie=request.headers.get("cookie")||"";
 const authorization=request.headers.get("authorization")||"";
 // Reuse the existing PRIME admin session verifier and main-admin gate. Sub-admins
 // cannot access annual awards or publish a Year in Review edition.
 const authCheck=await handleAdmin(new Request("https://internal/api/admin",{method:"POST",headers:{"content-type":"application/json",cookie,authorization},body:JSON.stringify({action:"subadmin_list"})}),env,ctx);
 if(!authCheck.ok) return json({error:"Main administrator access is required."},authCheck.status===401?401:403);
 const b=await request.json().catch(()=>({}));
 const action=String(b.action||"");
 const rpc=RPCS[action];
 if(!rpc) return json({error:"Unknown Year in Review action."},400);
 const year=Number(b.year);
 if(!Number.isInteger(year)||year<2020||year>2100) return json({error:"Choose a valid calendar year."},400);
 const args={p_year:year};
 if(action==="award_publish"){
  if(!/^[0-9a-f-]{36}$/i.test(String(b.winner_user_id||""))) return json({error:"Select an eligible winner from the reviewed ranking."},400);
  args.p_winner_user_id=b.winner_user_id;args.p_top10_public=b.top10_public===true;
 }
 if(action==="review_build") args.p_admin_message=String(b.message||"").slice(0,500);
 if(action==="review_publish") args.p_message=String(b.message||"").slice(0,500);
 const base=String(env.SUPABASE_URL||"https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/,"");
 const key=env.SUPABASE_SERVICE_ROLE_KEY||"";
 if(!key) return json({error:"Admin service is not configured."},503);
 try{
  const response=await fetch(base+"/rest/v1/rpc/"+rpc,{method:"POST",headers:{apikey:key,authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(25000)});
  const data=await response.json().catch(()=>null);
  if(!response.ok) return json({error:data&&data.message||"The requested action could not be completed."},response.status);
  if(action!=="award_get"&&action!=="review_get"){
   await fetch(base+"/rest/v1/prime_year_review_admin_audit",{method:"POST",headers:{apikey:key,authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({actor:"main_admin",action,target_year:year,details:{result:data||{}}})}).catch(()=>null);
  }
  return json(data||{ok:true});
 }catch(error){return json({error:"Year in Review administration is temporarily unavailable."},503);}
}
