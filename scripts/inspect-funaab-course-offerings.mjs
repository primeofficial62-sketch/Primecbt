import {createClient} from "@libsql/client";
const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!url||!authToken)throw new Error("Missing Turso credentials.");
const db=createClient({url,authToken});
try{
 const i=await db.execute("SELECT id,name FROM institutions WHERE slug='funaab'");
 if(i.rows.length!==1)throw new Error("FUNAAB institution missing or duplicated.");
 const institutionId=String(i.rows[0].id);
 const rows=await db.execute({sql:"SELECT c.id,c.course_code,c.title,c.status,c.department_id,d.name AS department_name,o.id AS offering_id,o.programme_id,p.name AS programme_name,p.award,al.level_code,al.level_name,o.academic_session,o.semester,COUNT(o.id) OVER (PARTITION BY c.id,o.programme_id,al.level_code) AS duplicate_count FROM courses c LEFT JOIN departments d ON d.id=c.department_id LEFT JOIN course_offerings o ON o.course_id=c.id LEFT JOIN programmes p ON p.id=o.programme_id LEFT JOIN academic_levels al ON al.id=o.academic_level_id WHERE c.institution_id=? AND c.course_code IN ('ANP 101','MTS 101','PRM 263','AGX 211') ORDER BY c.course_code,p.slug,o.id",args:[institutionId]});
 const programmes=await db.execute({sql:"SELECT p.id,p.name,p.slug,p.award,d.name AS department_name FROM programmes p LEFT JOIN departments d ON d.id=p.department_id WHERE p.institution_id=? ORDER BY p.award,d.name,p.name",args:[institutionId]});
 const depts=await db.execute({sql:"SELECT id,name,slug FROM departments WHERE institution_id=? AND (lower(name) LIKE '%animal physiology%' OR lower(name) LIKE '%mathematics%' OR lower(name) LIKE '%pasture%' OR lower(name) LIKE '%range%') ORDER BY name",args:[institutionId]});
 console.log("COURSE_OFFERING_REVIEW:",JSON.stringify(rows.rows));
 console.log("ANP101_OFFERING_ROWS:",JSON.stringify(rows.rows.filter(r=>String(r.course_code)==="ANP 101")));
 console.log("MATCHING_DEPARTMENTS:",JSON.stringify(depts.rows));
 console.log("PROGRAMMES:",JSON.stringify(programmes.rows));
 console.log("READ_ONLY:true");
}finally{await db.close();}
