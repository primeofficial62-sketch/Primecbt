import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createClient } from "@libsql/client";

const accountId=process.env.CLOUDFLARE_ACCOUNT_ID, apiToken=process.env.CLOUDFLARE_API_TOKEN;
const databaseId=process.env.PRIME_CBT_D1_ID, tursoUrl=process.env.TURSO_DATABASE_URL, tursoToken=process.env.TURSO_AUTH_TOKEN;
const bucket="prime-cbt-pdfs";
for(const [k,v] of Object.entries({accountId,apiToken,databaseId,tursoUrl,tursoToken})) if(!v) throw new Error("Missing "+k);
if(!tursoUrl.startsWith("libsql://")) throw new Error("TURSO_DATABASE_URL must use libsql://");
const r2Url="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/r2/buckets/"+bucket+"/objects";
const d1Url="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/d1/database/"+databaseId+"/query";
const turso=createClient({url:tursoUrl,authToken:tursoToken});
const normEtag=v=>String(v||"").trim().replace(/^"+|"+$/g,"").toLowerCase();

async function listR2(){
 let cursor="",out=[];
 do{
  const u=new URL(r2Url);u.searchParams.set("per_page","1000");if(cursor)u.searchParams.set("cursor",cursor);
  const res=await fetch(u,{headers:{Authorization:"Bearer "+apiToken}}),p=await res.json();
  if(!res.ok||p.success!==true)throw new Error("R2 listing failed: "+JSON.stringify(p.errors||[]));
  out.push(...(p.result||[]));cursor=p.result_info?.is_truncated?(p.result_info.cursor||""):"";
  if(p.result_info?.is_truncated&&!cursor)throw new Error("R2 pagination missing cursor");
 }while(cursor);
 return out.map(o=>({key:String(o.key||""),size:Number(o.size||0),etag:normEtag(o.etag),content_type:String(o.http_metadata?.contentType||"").toLowerCase()}));
}
async function d1(sql){
 const res=await fetch(d1Url,{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});
 const p=await res.json();if(!res.ok||p.success!==true)throw new Error("D1 read failed: "+JSON.stringify(p.errors||[]));
 return p.result?.[0]?.results||[];
}
const byKey=rows=>new Map(rows.map(r=>[String(r.storage_key),r]));
const byId=rows=>new Map(rows.map(r=>[String(r.id),r]));
try{
 const [objects,d1Rows,tursoResult]=await Promise.all([
  listR2(),
  d1("SELECT id,course_id,title,storage_bucket,storage_key,content_type,size_bytes,source_etag,course_code_candidates_json,status,duplicate_of_id,source_system,created_at FROM material_registry"),
  turso.execute("SELECT id,course_id,title,storage_bucket,storage_key,content_type,file_size_bytes,source_etag,course_code_candidates_json,status,duplicate_of_id,source_system,created_at FROM course_materials")
 ]);
 const tr=tursoResult.rows.map(r=>({...Object.fromEntries(Object.entries(r)),size_bytes:Number(r.file_size_bytes||0)}));
 const pdfs=objects.filter(o=>o.key.startsWith("course-materials/")&&o.key.toLowerCase().endsWith(".pdf"));
 const objByKey=new Map(pdfs.map(o=>[o.key,o])), d1ByKey=byKey(d1Rows), tByKey=byKey(tr);
 const issues=[], add=(kind,detail)=>issues.push({kind,...detail});
 const missingD1=[],missingTurso=[],metadataMismatches=[];
 for(const o of pdfs){
  const a=d1ByKey.get(o.key),b=tByKey.get(o.key);
  if(!a)missingD1.push(o.key);if(!b)missingTurso.push(o.key);
  for(const [db,row] of [["d1",a],["turso",b]])if(row){
   if(Number(row.size_bytes||0)!==o.size)metadataMismatches.push({database:db,key:o.key,field:"size_bytes",registry:Number(row.size_bytes||0),r2:o.size});
   if(normEtag(row.source_etag)!==o.etag)metadataMismatches.push({database:db,key:o.key,field:"source_etag",registry:normEtag(row.source_etag),r2:o.etag});
   if(row.storage_bucket&&String(row.storage_bucket)!==bucket)metadataMismatches.push({database:db,key:o.key,field:"storage_bucket",registry:String(row.storage_bucket),r2:bucket});
   if(row.content_type&&o.content_type&&String(row.content_type).toLowerCase()!==o.content_type)metadataMismatches.push({database:db,key:o.key,field:"content_type",registry:String(row.content_type),r2:o.content_type});
  }
 }
 for(const k of missingD1)add("r2_missing_d1_registry_row",{key:k});
 for(const k of missingTurso)add("r2_missing_turso_registry_row",{key:k});
 for(const r of d1Rows)if(!objByKey.has(String(r.storage_key)))add("d1_points_to_missing_r2_object",{id:String(r.id),key:String(r.storage_key)});
 for(const r of tr)if(!objByKey.has(String(r.storage_key)))add("turso_points_to_missing_r2_object",{id:String(r.id),key:String(r.storage_key)});
 for(const m of metadataMismatches)add("r2_metadata_mismatch",m);
 if(new Set(d1Rows.map(r=>String(r.storage_key))).size!==d1Rows.length)add("duplicate_d1_storage_key",{});
 if(new Set(tr.map(r=>String(r.storage_key))).size!==tr.length)add("duplicate_turso_storage_key",{});
 if(new Set(d1Rows.map(r=>String(r.id))).size!==d1Rows.length)add("duplicate_d1_id",{});
 if(new Set(tr.map(r=>String(r.id))).size!==tr.length)add("duplicate_turso_id",{});
 for(const row of d1Rows){
  const other=tByKey.get(String(row.storage_key));if(!other)continue;
  for(const f of ["id","course_id","title","storage_bucket","content_type","size_bytes","source_etag","course_code_candidates_json","status","duplicate_of_id","source_system","created_at"]){
   const x=f==="source_etag"?normEtag(row[f]):String(row[f]??"");
   const y=f==="source_etag"?normEtag(other[f]):String(other[f]??"");
   if(x!==y)add("d1_turso_field_mismatch",{key:String(row.storage_key),field:f,d1:x,turso:y});
  }
 }
 const etagGroups=new Map();
 for(const o of objects)if(o.etag){const a=etagGroups.get(o.etag)||[];a.push(o);etagGroups.set(o.etag,a);}
 const duplicateGroups=[...etagGroups.entries()].filter(([,a])=>a.length>1).map(([etag,a])=>({etag,count:a.length,keys:a.map(x=>x.key).sort()})).sort((a,b)=>b.count-a.count);
 const courseDuplicateGroups=duplicateGroups.filter(g=>g.keys.every(k=>k.startsWith("course-materials/")));
 const tById=byId(tr);
 for(const group of courseDuplicateGroups){
  const groupRows=group.keys.map(key=>({key,row:tByKey.get(key)})).filter(x=>x.row);
  const marked=groupRows.filter(x=>String(x.row.status)==="duplicate");
  if(marked.length!==group.keys.length-1)add("duplicate_group_registry_count_mismatch",{etag:group.etag,object_count:group.keys.length,marked_duplicate_rows:marked.length});
  for(const {key,row} of groupRows){
   if(String(row.status)!=="duplicate")continue;
   const target=tById.get(String(row.duplicate_of_id||""));
   if(!target)add("duplicate_link_target_missing",{key,duplicate_of_id:String(row.duplicate_of_id||"")});
   else if(normEtag(target.source_etag)!==group.etag||String(target.status)==="duplicate")add("duplicate_link_wrong_target",{key,duplicate_of_id:String(row.duplicate_of_id),target_key:String(target.storage_key),target_etag:normEtag(target.source_etag),expected_etag:group.etag,target_status:String(target.status)});
   if(row.course_id)add("duplicate_object_has_course_mapping",{key,course_id:String(row.course_id)});
  }
 }
 const prefixCounts={},statusCounts={};
 for(const o of objects){const p=o.key.includes("/")?o.key.split("/")[0]:"(root)";prefixCounts[p]=(prefixCounts[p]||0)+1;}
 for(const r of tr){const s=String(r.status||"null");statusCounts[s]=(statusCounts[s]||0)+1;}
 const linkCounts=rows=>({
  rows_with_course_id:rows.filter(r=>r.course_id!==null&&r.course_id!==undefined&&String(r.course_id)!=="").length,
  mapped_and_linked:rows.filter(r=>String(r.status)==="mapped"&&r.course_id).length,
  pending_review_and_linked:rows.filter(r=>String(r.status)==="pending_review"&&r.course_id).length,
  pending_review_unlinked:rows.filter(r=>String(r.status)==="pending_review"&&!r.course_id).length,
  duplicate_and_linked:rows.filter(r=>String(r.status)==="duplicate"&&r.course_id).length
 });
 const courseLinkStatusCounts={d1:linkCounts(d1Rows),turso:linkCounts(tr)};
 const uniqueAll=new Set(objects.map(o=>o.etag).filter(Boolean)).size,uniquePdfs=new Set(pdfs.map(o=>o.etag).filter(Boolean)).size;
 const checks={
  all_course_pdfs_have_d1_rows:missingD1.length===0,
  all_course_pdfs_have_turso_rows:missingTurso.length===0,
  no_registry_rows_point_to_missing_r2_objects:!issues.some(x=>x.kind.endsWith("points_to_missing_r2_object")),
  d1_turso_metadata_parity:!issues.some(x=>x.kind==="d1_turso_field_mismatch"),
  r2_metadata_integrity:metadataMismatches.length===0,
  duplicate_links_valid:!issues.some(x=>x.kind.startsWith("duplicate_")),
  no_duplicate_storage_keys:!issues.some(x=>x.kind.includes("duplicate_")&&x.kind.includes("storage_key")),
  d1_turso_course_link_status_parity:JSON.stringify(courseLinkStatusCounts.d1)===JSON.stringify(courseLinkStatusCounts.turso)
 };
 const report={generated_at:new Date().toISOString(),mode:"READ_ONLY_NO_WRITES",bucket,totals:{
  all_r2_objects:objects.length,unique_etags_all_objects:uniqueAll,duplicate_content_groups_all_objects:duplicateGroups.length,
  repeated_object_instances_all_objects:objects.length-uniqueAll,course_material_pdf_objects:pdfs.length,
  course_material_unique_etags:uniquePdfs,d1_registry_rows:d1Rows.length,turso_registry_rows:tr.length,
  student_catalog_eligible_turso_rows:courseLinkStatusCounts.turso.mapped_and_linked
 },prefix_counts:prefixCounts,registry_status_counts:statusCounts,course_link_status_counts:courseLinkStatusCounts,duplicate_groups:duplicateGroups,course_material_duplicate_groups:courseDuplicateGroups,
 missing_d1_keys:missingD1,missing_turso_keys:missingTurso,issues,checks};
 await mkdir("artifacts",{recursive:true});await writeFile("artifacts/r2-material-registry-reconciliation.json",JSON.stringify(report,null,2));
 console.log("R2_REGISTRY_RECONCILIATION_SUMMARY:",JSON.stringify(report.totals));
 console.log("R2_PREFIX_COUNTS:",JSON.stringify(prefixCounts));
 console.log("R2_REGISTRY_STATUS_COUNTS:",JSON.stringify(statusCounts));
 console.log("R2_RECONCILIATION_CHECKS:",JSON.stringify(checks));
 console.log("R2_RECONCILIATION_ISSUE_COUNT:",issues.length);
 console.log("R2_RECONCILIATION_ARTIFACT: artifacts/r2-material-registry-reconciliation.json");
 console.log("R2_OBJECTS_MODIFIED: false");console.log("D1_WRITES: 0");console.log("TURSO_WRITES: 0");
}finally{await turso.close();}
