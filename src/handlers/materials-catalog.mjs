// Student-facing catalogue for course PDFs. Turso owns metadata; Cloudflare R2 owns bytes.
// Pending-review records remain visibly labelled as such until an administrator approves them.
import crypto from "node:crypto";
import { createClient } from "@libsql/client/web";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function authenticate(request, env) {
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!token)throw new HttpError(401,"Sign in to view course materials.");
  const url=String(env.SUPABASE_AUTH_URL||"https://ndwoatgzmrsvedvgbrpe.supabase.co").replace(/\/$/,"");
  if(url!=="https://ndwoatgzmrsvedvgbrpe.supabase.co")throw new HttpError(503,"Authentication is not configured for the current PRIME CBT project.");
  const publicKey=env.SUPABASE_AUTH_PUBLISHABLE_KEY||"sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
  const response=await fetch(url+"/auth/v1/user",{headers:{apikey:publicKey,Authorization:"Bearer "+token},signal:AbortSignal.timeout(9000)});
  const user=await response.json().catch(()=>null);
  if(!response.ok||!user?.id)throw new HttpError(401,"Your session could not be verified. Please sign in again.");
  return user;
}
const safeCourseMaterialKey=value=>/^course-materials\/[A-Za-z0-9_-]+\.pdf$/i.test(String(value||""));
const titleOnlyPast=title=>/past[\s_-]*questions?/i.test(String(title||""));
const signRead=(secret,key)=>crypto.createHmac("sha256",secret).update("read|"+key).digest("hex");

export async function handleMaterialsCatalog(request,env){
  let client;
  try{
    if(request.method!=="GET")throw new HttpError(405,"Method not allowed.");
    await authenticate(request,env);
    const secret=String(env.ADMIN_SESSION_SECRET||"");
    if(!secret)throw new HttpError(503,"PDF access is temporarily unavailable.");
    const bucket=env.PDF_BUCKET;
    if(!bucket||typeof bucket.head!=="function")throw new HttpError(503,"PDF storage is temporarily unavailable.");
    const databaseUrl=String(env.TURSO_DATABASE_URL||""),authToken=String(env.TURSO_AUTH_TOKEN||"");
    if(!databaseUrl.startsWith("libsql://")||!authToken)throw new HttpError(503,"The academic materials database is not configured.");
    client=createClient({url:databaseUrl,authToken});
    const requestedId=String(new URL(request.url).searchParams.get("id")||"").trim();
    if(requestedId&&!/^[A-Za-z0-9_-]{8,100}$/.test(requestedId))throw new HttpError(400,"Invalid material ID.");
    const result=await client.execute({
      sql:"SELECT m.id,m.title,m.storage_key,m.content_type,m.file_size_bytes,m.course_code_candidates_json,m.created_at,m.course_id,m.status,c.course_code,c.title AS course_title FROM course_materials m LEFT JOIN courses c ON c.id=m.course_id WHERE m.status IN ('mapped','pending_review') "+(requestedId?"AND m.id=? ":"")+"ORDER BY CASE WHEN m.status='mapped' THEN 0 ELSE 1 END,COALESCE(c.course_code,''),m.title COLLATE NOCASE,m.id LIMIT 1000",
      args:requestedId?[requestedId]:[]
    });
    const rows=result.rows.filter(row=>safeCourseMaterialKey(row.storage_key)&&!titleOnlyPast(row.title));
    const available=[];
    for(let offset=0;offset<rows.length;offset+=12){
      const batch=await Promise.all(rows.slice(offset,offset+12).map(async row=>{
        const key=String(row.storage_key);
        try {
          const object=await bucket.head(key);
          return object?{row,key,object}:null;
        } catch(error) {
          // One transient/missing R2 object must not fail the entire student catalogue.
          console.warn("PRIME R2 material head check failed:",key,error?.message||String(error));
          return null;
        }
      }));
      available.push(...batch.filter(Boolean));
    }
    const materials=available.map(({row,key,object})=>{
      let candidates=[];try{const parsed=JSON.parse(row.course_code_candidates_json||"[]");if(Array.isArray(parsed))candidates=parsed.filter(v=>typeof v==="string").slice(0,12);}catch(_){}
      return {
        id:String(row.id),title:String(row.title||"PDF learning resource").replace(/\s+/g," ").trim().slice(0,180),
        file_url:"/api/material-pdf/"+encodeURIComponent(key)+"?s="+signRead(secret,key),
        file_type:String(row.content_type||"application/pdf"),size_bytes:Number(object.size??row.file_size_bytes??0),
        course_code_candidates:candidates,created_at:row.created_at||null,
        course:String(row.course_code||""),course_id:String(row.course_id||""),course_title:String(row.course_title||""),
        review_status:String(row.status||"pending_review")
      };
    });
    if(requestedId){if(!materials.length)throw new HttpError(404,"This PDF is not available in the student catalogue.");return json({ok:true,material:materials[0]});}
    return json({ok:true,count:materials.length,materials});
  }catch(error){
    const status=error instanceof HttpError?error.status:500;
    if(status===500)console.error("PRIME materials catalogue error:",error?.message||String(error));
    return json({error:error instanceof HttpError?error.message:"Materials are temporarily unavailable."},status);
  }finally{if(client)try{await client.close()}catch(_){}}
}
