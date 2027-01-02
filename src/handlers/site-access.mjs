const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function handleSiteAccess(request,env){
 if(request.method!=="GET"&&request.method!=="POST")return json({error:"Method not allowed."},405);
 try{
  if(!env.DB||typeof env.DB.prepare!=="function")return json({maintenance:false,allowed:true,message:""});
  const row=await env.DB.prepare("SELECT value FROM admin_settings WHERE key='site_access_config' LIMIT 1").first();
  let config={};try{config=row&&row.value?(typeof row.value==="string"?JSON.parse(row.value):row.value):{};}catch{}
  if(config.maintenance!==true)return json({maintenance:false,allowed:true,message:""});
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  let email="";
  if(token){
   const base=String(env.SUPABASE_URL||"https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/,"");
   const key=env.SUPABASE_AUTH_PUBLISHABLE_KEY||env.SUPABASE_PUBLISHABLE_KEY||"";
   if(base==="https://ndwoatgzmrsvedvgbrpe.supabase.co"&&key){
    const auth=await fetch(base+"/auth/v1/user",{headers:{apikey:key,authorization:"Bearer "+token},signal:AbortSignal.timeout(5000)}).catch(()=>null);
    if(auth&&auth.ok){const user=await auth.json().catch(()=>({}));email=String(user.email||"").trim().toLowerCase();}
   }
  }
  const allowed=!!email&&Array.isArray(config.allowed_emails)&&config.allowed_emails.some(item=>String(item).trim().toLowerCase()===email);
  return json({maintenance:true,allowed,message:String(config.message||"PRIME CBT is temporarily undergoing maintenance. Please check back shortly.")});
 }catch(error){return json({maintenance:false,allowed:true,message:""});}
}
