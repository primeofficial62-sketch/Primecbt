import {createClient} from "@libsql/client";
const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!url||!authToken)throw new Error("Missing Turso credentials.");
const db=createClient({url,authToken});
try{
 const inst=await db.execute("SELECT id,name,slug FROM institutions WHERE lower(name) LIKE '%federal university of agriculture%' OR lower(name) LIKE '%funaab%'");
 console.log("FUNAAB_INSTITUTIONS:",JSON.stringify(inst.rows));
 for(const i of inst.rows){
  const rows=await db.execute({sql:"SELECT f.name AS faculty,d.id AS department_id,d.name AS department,d.slug AS department_slug FROM departments d LEFT JOIN faculties f ON f.id=d.faculty_id WHERE d.institution_id=? ORDER BY f.name,d.name",args:[i.id]});
  console.log("FUNAAB_DEPARTMENTS:",JSON.stringify(rows.rows));
 }
 console.log("READ_ONLY:true");
}finally{await db.close();}
