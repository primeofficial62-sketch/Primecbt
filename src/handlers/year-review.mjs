const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function handleYearReview(request,env){
 if(!["GET","POST"].includes(request.method)) return json({error:"Method not allowed."},405);
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
 if(!token) return json({error:"Please sign in to view your Year in Review."},401);
 const base=String(env.SUPABASE_URL||"https://ibuqvaqlkpcqqreybiec.supabase.co").replace(/\/$/,"");
 const key=env.SUPABASE_PUBLISHABLE_KEY||"sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
 try{
  const auth=await fetch(base+"/auth/v1/user",{headers:{apikey:key,authorization:"Bearer "+token},signal:AbortSignal.timeout(7000)});
  if(!auth.ok) return json({error:"Your session has expired. Please sign in again."},401);
  const user=await auth.json();
  if(!user||!user.id) return json({error:"Sign in required."},401);
  const url=new URL(request.url), year=Number(url.searchParams.get("year")||new Date().toLocaleString("en-CA",{timeZone:"Africa/Lagos",year:"numeric"}));
  if(!Number.isInteger(year)||year<2020||year>2100) return json({error:"Invalid review year."},400);
  const action=request.method==="POST"?(await request.json().catch(()=>({}))).action:"get";
  const fn=action==="mark_viewed"?"prime_mark_my_year_review_viewed":action==="visibility_set"?"prime_set_student_award_visibility":"prime_get_my_year_review";
  const body=action==="visibility_set"?{p_allow:(await request.clone().json().catch(()=>({}))).allow===true}:{p_year:year};
  const response=await fetch(base+"/rest/v1/rpc/"+fn,{method:"POST",headers:{apikey:key,authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(9000)});
  const data=await response.json().catch(()=>null);
  if(!response.ok) return json({error:data&&data.message||"Year in Review is temporarily unavailable."},response.status);
  if(action==="visibility_set") return json(data||{ok:true});
  if(action==="get"){
   const visibilityResponse=await fetch(base+"/rest/v1/rpc/prime_get_student_award_visibility",{method:"POST",headers:{apikey:key,authorization:"Bearer "+token,"content-type":"application/json"},body:"{}",signal:AbortSignal.timeout(7000)});
   const visibility=visibilityResponse.ok?await visibilityResponse.json().catch(()=>({})):({});
   return json(Object.assign({},data||{published:false},{visibility}));
  }
  return json(data||{ok:true});
 }catch(error){return json({error:"Year in Review could not be loaded. Please try again."},503);}
}
