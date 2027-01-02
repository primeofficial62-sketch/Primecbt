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
const safeCourseMaterialKey=value=>{
  const key=String(value||"");
  if(!key.startsWith("course-materials/")||!key.toLowerCase().endsWith(".pdf"))return false;
  const parts=key.split("/");
  return parts.length>=2&&parts.slice(1).every(part=>part&&part!=="."&&part!==".."&&/^[A-Za-z0-9 _().+-]+$/.test(part));
};
const signRead=(secret,key)=>crypto.createHmac("sha256",secret).update("read|"+key).digest("hex");
const displayTitle=key=>String(key.split("/").pop()||"PDF learning resource").replace(/\.pdf$/i,"").replace(/[_-]+/g," ").replace(/\s+/g," ").trim().slice(0,180)||"PDF learning resource";
async function listCoursePdfs(bucket){
  if(typeof bucket.list!=="function")throw new HttpError(503,"PDF inventory is temporarily unavailable.");
  const objects=[];let cursor;
  for(let page=0;page<50;page++){
    const result=await bucket.list({prefix:"course-materials/",limit:1000,...(cursor?{cursor}:{})});
    for(const object of result.objects||[]){
      const key=String(object.key||"");
      if(safeCourseMaterialKey(key))objects.push(object);
    }
    if(!result.truncated)return objects;
    if(!result.cursor)throw new HttpError(503,"PDF inventory pagination is incomplete.");
    cursor=result.cursor;
  }
  throw new HttpError(503,"PDF inventory exceeds the safe catalogue scan limit.");
}

export async function handleMaterialsCatalog(request,env){
  let client;
  try{
    if(request.method!=="GET")throw new HttpError(405,"Method not allowed.");
    await authenticate(request,env);
    const secret=String(env.ADMIN_SESSION_SECRET||"");
    if(!secret)throw new HttpError(503,"PDF access is temporarily unavailable.");
    const bucket=env.PDF_BUCKET;
    if(!bucket||typeof bucket.list!=="function")throw new HttpError(503,"PDF storage is temporarily unavailable.");
    const databaseUrl=String(env.TURSO_DATABASE_URL||""),authToken=String(env.TURSO_AUTH_TOKEN||"");
    if(!databaseUrl.startsWith("libsql://")||!authToken)throw new HttpError(503,"The academic materials database is not configured.");
    client=createClient({url:databaseUrl,authToken});
    const requestedId=String(new URL(request.url).searchParams.get("id")||"").trim();
    if(requestedId&&!/^[A-Za-z0-9_-]{8,100}$/.test(requestedId))throw new HttpError(400,"Invalid material ID.");
    const [registryResult,objects]=await Promise.all([
      client.execute({
        sql:"SELECT m.id,m.title,m.storage_key,m.content_type,m.file_size_bytes,m.course_code_candidates_json,m.created_at,m.course_id,m.status,c.course_code,c.title AS course_title,c.metadata_json,GROUP_CONCAT(DISTINCT al.level_code) AS offering_levels FROM course_materials m LEFT JOIN courses c ON c.id=m.course_id LEFT JOIN course_offerings co ON co.course_id=c.id LEFT JOIN academic_levels al ON al.id=co.academic_level_id WHERE m.storage_key LIKE 'course-materials/%' GROUP BY m.id,m.title,m.storage_key,m.content_type,m.file_size_bytes,m.course_code_candidates_json,m.created_at,m.course_id,m.status,c.course_code,c.title,c.metadata_json ORDER BY CASE WHEN m.status='mapped' THEN 0 WHEN m.status='pending_review' THEN 1 ELSE 2 END,COALESCE(c.course_code,''),m.title COLLATE NOCASE,m.id LIMIT 5000",
        args:[]
      }),
      listCoursePdfs(bucket)
    ]);
    const metadataByKey=new Map(registryResult.rows.map(row=>[String(row.storage_key),row]));
    const available=objects.map(object=>({key:String(object.key),object,row:metadataByKey.get(String(object.key))||null}));
    const materials=available.map(({row,key,object})=>{
      let candidates=[];try{const parsed=JSON.parse(row?.course_code_candidates_json||"[]");if(Array.isArray(parsed))candidates=parsed.filter(v=>typeof v==="string").slice(0,12);}catch(_){}
      const id=String(row?.id||("r2-"+crypto.createHash("sha256").update(key).digest("hex").slice(0,32)));
      let metadata={};try{metadata=JSON.parse(row?.metadata_json||"{}");}catch(_){}
      const levels=new Set(String(row?.offering_levels||"").split(",").map(value=>String(value||"").trim()).filter(value=>/^[1-6]00$/.test(value)));
      if(Array.isArray(metadata.offering_levels))for(const value of metadata.offering_levels){const match=String(value||"").match(/(?:^|\D)([1-6])00(?:\s*(?:L|LEVEL))?(?:$|\D)/i);if(match)levels.add(String(Number(match[1])*100));}
      if(!levels.size){const filenameCourse=key.match(/(?:^|[^A-Z0-9])[A-Z]{2,4}[-_ ]?([1-6])\d{2}(?:[^A-Z0-9]|$)/i);const filenameLevel=key.match(/(?:^|[^A-Z0-9])([1-6])00L(?:[^A-Z0-9]|$)/i);if(filenameCourse)levels.add(String(Number(filenameCourse[1])*100));if(filenameLevel)levels.add(String(Number(filenameLevel[1])*100));}
      return {
        id,title:String(row?.title||displayTitle(key)).replace(/\s+/g," ").trim().slice(0,180),
        file_url:"/api/material-pdf/"+encodeURIComponent(key)+"?s="+signRead(secret,key),
        file_type:String(row?.content_type||object.httpMetadata?.contentType||"application/pdf"),size_bytes:Number(object.size??row?.file_size_bytes??0),
        course_code_candidates:candidates,created_at:row?.created_at||object.uploaded||null,
        course:String(row?.course_code||""),course_id:String(row?.course_id||""),course_title:String(row?.course_title||""),
        levels:[...levels].sort((a,b)=>Number(a)-Number(b)),level:[...levels].sort((a,b)=>Number(a)-Number(b))[0]||"",
        review_status:String(row?.status||(row?"pending_review":"unregistered"))
      };
    }).sort((a,b)=>String(a.course||"").localeCompare(String(b.course||""))||String(a.title||"").localeCompare(String(b.title||""),undefined,{numeric:true,sensitivity:"base"}));
    if(requestedId){const material=materials.find(item=>item.id===requestedId);if(!material)throw new HttpError(404,"This PDF is not available in the student catalogue.");return json({ok:true,material});}
    return json({ok:true,count:materials.length,materials});
  }catch(error){
    const status=error instanceof HttpError?error.status:500;
    if(status===500)console.error("PRIME materials catalogue error:",error?.message||String(error));
    return json({error:error instanceof HttpError?error.message:"Materials are temporarily unavailable."},status);
  }finally{if(client)try{await client.close()}catch(_){}}
}
