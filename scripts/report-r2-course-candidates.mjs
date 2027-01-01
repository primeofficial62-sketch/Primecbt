import { createClient } from "@libsql/client";
const url=process.env.TURSO_DATABASE_URL;
const authToken=process.env.TURSO_AUTH_TOKEN;
if(!url || !url.startsWith("libsql://") || !authToken) throw new Error("Missing Turso credentials.");
const client=createClient({url,authToken});
try{
 const result=await client.execute("SELECT title,course_code_candidates_json,status,source_etag FROM course_materials ORDER BY title");
 const grouped=new Map();
 for(const row of result.rows){
  const codes=JSON.parse(String(row.course_code_candidates_json||"[]"));
  for(const code of codes){
   if(!grouped.has(code)) grouped.set(code,{files:0,titles:new Set(),uniqueEtags:new Set()});
   const item=grouped.get(code);
   item.files++;
   item.titles.add(String(row.title||""));
   if(row.source_etag)item.uniqueEtags.add(String(row.source_etag));
  }
 }
 const report=[...grouped.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([code,item])=>({
  course_code:code,
  material_records:item.files,
  unique_contents:item.uniqueEtags.size,
  title_candidates:[...item.titles].slice(0,6)
 }));
 console.log("COURSE_CODE_CANDIDATE_COUNT:",report.length);
 console.log("COURSE_CODE_TITLE_EVIDENCE:",JSON.stringify(report));
 console.log("COURSES_CREATED: 0 (awaiting title and department validation)");
}finally{await client.close();}

// Read-only rerun to refresh the R2 evidence catalogue before course creation.
