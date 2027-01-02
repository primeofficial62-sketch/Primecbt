// Staff role status, registration and assignment lookup backed by Cloudflare D1.
import adminD1Module from "../../api/admin-d1.js";
const adminD1 = adminD1Module.adminD1;
const AUTH_URL = "https://ndwoatgzmrsvedvgbrpe.supabase.co";
const AUTH_KEY = "sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y";
const json = (body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
function parseJson(value,fallback){try{return value==null?fallback:typeof value==="string"?JSON.parse(value):value;}catch{return fallback;}}
async function authenticate(request,env){
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!token)throw new HttpError(401,"Sign in to access staff registration.");
  const url=String(env.SUPABASE_AUTH_URL||AUTH_URL).replace(/\/$/,"");
  if(url!==AUTH_URL)throw new HttpError(503,"Authentication is not configured for the current PRIME CBT project.");
  const key=env.SUPABASE_AUTH_PUBLISHABLE_KEY||AUTH_KEY;
  const response=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:"Bearer "+token},signal:AbortSignal.timeout(9000)});
  const user=await response.json().catch(()=>null);
  if(!response.ok||!user?.id)throw new HttpError(401,"Your session could not be verified. Please sign in again.");
  return user;
}
async function settings(db){
  const rows=await db.prepare("SELECT key,value FROM admin_settings WHERE key IN ('role_system_visibility_mode','role_system_test_emails')").all();
  return Object.fromEntries((rows.results||[]).map(row=>[row.key,parseJson(row.value,null)]));
}
async function roleState(db,user){
  const [role,application,config,adminRole]=await Promise.all([
    db.prepare("SELECT primary_role FROM user_primary_roles WHERE user_id=? LIMIT 1").bind(user.id).first(),
    db.prepare("SELECT id,requested_role,status,review_note,requested_course_ids_json,requested_course_names_json FROM staff_role_applications WHERE user_id=? LIMIT 1").bind(user.id).first(),
    settings(db),
    db.prepare("SELECT r.role_key FROM admin_accounts a JOIN admin_account_roles ar ON ar.auth_user_id=a.auth_user_id JOIN admin_roles r ON r.id=ar.role_id WHERE a.auth_user_id=? AND a.status='active' ORDER BY r.role_key LIMIT 1").bind(user.id).first()
  ]);
  const mode=String(config.role_system_visibility_mode||"test").toLowerCase()==="live"?"live":"test";
  const allowed=Array.isArray(config.role_system_test_emails)?config.role_system_test_emails:['imodumicheal519@gmail.com'];
  const email=String(user.email||"").trim().toLowerCase();
  const primaryRole=adminRole?.role_key||role?.primary_role||"student";
  return {mode,can_access:!!adminRole||mode==="live"||allowed.some(x=>String(x||"").trim().toLowerCase()===email),primary_role:primaryRole,application_status:application?.status||null,application:application?{id:application.id,requested_role:application.requested_role,status:application.status,review_note:application.review_note,requested_course_ids:parseJson(application.requested_course_ids_json,[]),requested_course_names:parseJson(application.requested_course_names_json,[])}:null};
}
async function d1Rows(path,env){
  const result=await adminD1(path,{},env.DB);
  if(!result)throw new HttpError(503,"The requested staff catalogue data is unavailable.");
  return result.data||[];
}
async function structure(env){
  const [faculties,departments]=await Promise.all([
    d1Rows("/rest/v1/faculties?select=id,name,institution_id&order=name.asc&limit=2000",env),
    d1Rows("/rest/v1/departments?select=id,name,faculty_id,institution_id&order=name.asc&limit=10000",env)
  ]);
  return {
    colleges:faculties.map(x=>({id:x.id,name:x.name,school_id:x.institution_id})),
    departments:departments.map(x=>({id:x.id,name:x.name,college_id:x.faculty_id,school_id:x.institution_id}))
  };
}
async function coursesForDepartment(env,department){
  const value=String(department||"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
  const keys=value==="forestryandwildlifemanagement"?[value,"wem"]:value?[value]:[];
  let path="/rest/v1/department_courses?select=id,course_code,course_title,level,semester,department_key,institution_key&institution_key=in.(funaab,federaluniversityofagricultureabeokuta,federaluniversityofagricultureabeokutafunaab)&order=course_code.asc&limit=3000";
  if(keys.length)path+="&department_key=in.("+keys.map(encodeURIComponent).join(",")+")";
  const rows=await d1Rows(path,env);
  return rows.map(x=>({id:x.id,course_code:x.course_code,course_title:x.course_title,level:x.level,semester:x.semester,department_key:x.department_key,institution_key:x.institution_key}));
}
async function readProfile(db,userId){
  return db.prepare("SELECT auth_user_id,institution_id,faculty_id,department_id,programme_id,academic_level_id,matriculation_number,display_name,phone_number,avatar_url,metadata_json,profile_status FROM student_profiles WHERE auth_user_id=? LIMIT 1").bind(userId).first();
}
async function submitApplication(db,user,body){
  const role=String(body.requested_role||"").toLowerCase();
  if(!["lecturer","hoc","ahoc"].includes(role))throw new HttpError(400,"Choose Lecturer, HOC or AHOC.");
  const name=String(body.applicant_name||"").trim().slice(0,160);
  const department=String(body.department||"").trim().slice(0,160);
  const schoolId=String(body.school_id||"").trim()||null;
  const staffId=String(body.staff_id||"").trim().slice(0,64)||null;
  const documentUrl=String(body.verification_document_url||"").trim().slice(0,2048)||null;
  const reason=String(body.reason||"").trim().slice(0,1000)||null;
  const courseIds=Array.isArray(body.course_ids)?[...new Set(body.course_ids.map(String).filter(Boolean))]:[];
  if(name.length<2)throw new HttpError(400,"Enter your full name.");
  if(!department)throw new HttpError(400,"Department is required.");
  if(!courseIds.length)throw new HttpError(400,"Select at least one course.");
  if(role!=="lecturer"&&courseIds.length!==1)throw new HttpError(400,"HOC and AHOC must each be assigned to exactly one course.");
  if(role==="lecturer"&&courseIds.length>20)throw new HttpError(400,"A lecturer may request no more than 20 course assignments.");
  if(documentUrl&&!/^https:\/\//i.test(documentUrl))throw new HttpError(400,"The verification document must use HTTPS.");
  const profile=await readProfile(db,user.id);
  if(!profile||profile.profile_status!=="active")throw new HttpError(403,"Complete your active student profile before applying.");
  if(role!=="lecturer"&&(!profile.matriculation_number||!schoolId))throw new HttpError(400,"Your student ID and college must be verified before applying.");
  const current=await db.prepare("SELECT id,status FROM staff_role_applications WHERE user_id=? LIMIT 1").bind(user.id).first();
  if(current?.status==="approved")throw new HttpError(409,"This account already has an approved staff role.");
  const courses=await db.prepare("SELECT id,course_code,course_title FROM department_courses WHERE id IN ("+courseIds.map(()=>"?").join(",")+")").bind(...courseIds).all();
  const byId=new Map((courses.results||[]).map(x=>[String(x.id),x]));
  if(courseIds.some(id=>!byId.has(id)))throw new HttpError(409,"One or more selected courses are no longer available.");
  const courseNames=courseIds.map(id=>{const x=byId.get(id);return [x.course_code,x.course_title].filter(Boolean).join(" — ");});
  const now=new Date().toISOString(),id=current?.id||crypto.randomUUID();
  await db.prepare("UPDATE student_profiles SET display_name=?,phone_number=?,updated_at=? WHERE auth_user_id=? AND profile_status='active'")
    .bind(name,String(body.phone_number||"").trim().slice(0,32)||null,now,user.id).run();
  await db.prepare("INSERT INTO staff_role_applications (id,user_id,requested_role,school_id,department,staff_id,verification_document_url,reason,applicant_name,applicant_email,applicant_student_id,requested_course_ids_json,requested_course_names_json,status,review_note,reviewed_by,reviewed_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',NULL,NULL,NULL,COALESCE((SELECT created_at FROM staff_role_applications WHERE user_id=?),?),?) ON CONFLICT(user_id) DO UPDATE SET requested_role=excluded.requested_role,school_id=excluded.school_id,department=excluded.department,staff_id=excluded.staff_id,verification_document_url=excluded.verification_document_url,reason=excluded.reason,applicant_name=excluded.applicant_name,applicant_email=excluded.applicant_email,applicant_student_id=excluded.applicant_student_id,requested_course_ids_json=excluded.requested_course_ids_json,requested_course_names_json=excluded.requested_course_names_json,status='pending',review_note=NULL,reviewed_by=NULL,reviewed_at=NULL,updated_at=excluded.updated_at WHERE staff_role_applications.status<>'approved'")
    .bind(id,user.id,role,schoolId,department,staffId,documentUrl,reason,name,String(user.email||""),profile.matriculation_number||null,JSON.stringify(courseIds),JSON.stringify(courseNames),user.id,now,now).run();
  return {ok:true,application_id:id,status:"pending"};
}
export async function handleStaffRoles(request,env){
  try{
    if(request.method!=="GET"&&request.method!=="POST")throw new HttpError(405,"Method not allowed.");
    if(!env.DB||typeof env.DB.prepare!=="function")throw new HttpError(503,"Staff services are temporarily unavailable.");
    const user=await authenticate(request,env);
    const url=new URL(request.url);
    const action=url.searchParams.get("action")||(request.method==="POST"?"apply":"status");
    const state=await roleState(env.DB,user);
    if(action==="status")return json(state);
    if(!state.can_access)throw new HttpError(403,"The staff portal is not available to this account yet.");
    if(action==="structure")return json(await structure(env));
    if(action==="courses"||action==="catalogue")return json({courses:await coursesForDepartment(env,action==="catalogue"?"":url.searchParams.get("department"))});
    if(action==="profile"){
      const profile=await env.DB.prepare(`
        SELECT sp.*,i.name AS institution_name,f.name AS faculty_name,d.name AS department_name,al.name AS academic_level_name
        FROM student_profiles sp
        LEFT JOIN institutions i ON i.id=sp.institution_id
        LEFT JOIN faculties f ON f.id=sp.faculty_id
        LEFT JOIN departments d ON d.id=sp.department_id
        LEFT JOIN academic_levels al ON al.id=sp.academic_level_id
        WHERE sp.auth_user_id=? LIMIT 1
      `).bind(user.id).first();
      if(!profile)throw new HttpError(404,"Student profile not found.");
      const metadata=parseJson(profile.metadata_json,{});
      return json({profile:{...profile,staff_id:metadata.staff_id||null,whatsapp:metadata.whatsapp||null},role:state.primary_role,application:state.application});
    }
    if(action==="assignments"){
      const rows=await dbRows(env.DB,"SELECT sca.role,sca.department_course_id,dc.course_code,dc.course_title,dc.level,dc.semester,dc.institution_key,dc.department_key FROM staff_course_assignments sca LEFT JOIN department_courses dc ON dc.id=sca.department_course_id WHERE sca.user_id=? ORDER BY sca.created_at",user.id);
      return json({assignments:rows});
    }
    if(action==="apply"&&request.method==="POST"){
      if(state.primary_role!=="student")throw new HttpError(409,"This account already has an approved staff role.");
      if(state.application_status==="pending")throw new HttpError(409,"You already have a pending staff application.");
      const body=await request.json().catch(()=>null);
      if(!body||typeof body!=="object"||Array.isArray(body))throw new HttpError(400,"A staff application is required.");
      return json(await submitApplication(env.DB,user,body),201);
    }
    throw new HttpError(400,"Unsupported staff action.");
  }catch(error){
    const status=error instanceof HttpError?error.status:500;
    if(status===500)console.error("Staff role API failed:",error?.message||String(error));
    return json({error:error instanceof HttpError?error.message:"Staff services are temporarily unavailable."},status);
  }
}
async function dbRows(db,sql,...values){const result=await db.prepare(sql).bind(...values).all();return result.results||[];}
