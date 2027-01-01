import { createClient } from "@libsql/client";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const url=process.env.TURSO_DATABASE_URL;
const authToken=process.env.TURSO_AUTH_TOKEN;
if(!url?.startsWith("libsql://")||!authToken) throw new Error("Turso credentials are missing or invalid.");

const migrationDir=path.resolve("turso/migrations");
const files=(await readdir(migrationDir)).filter(x=>/^\\d+.*\\.sql$/.test(x)).sort();
if(!files.length) throw new Error("No Turso migrations were found.");
const sql= (await Promise.all(files.map(x=>readFile(path.join(migrationDir,x),"utf8")))).join("\\n");
const expectedTables=[...sql.matchAll(/CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+([A-Za-z_][A-Za-z0-9_]*)/gi)].map(x=>x[1]);
const expectedIndexes=[...sql.matchAll(/CREATE\\s+(?:UNIQUE\\s+)?INDEX\\s+IF\\s+NOT\\s+EXISTS\\s+([A-Za-z_][A-Za-z0-9_]*)/gi)].map(x=>x[1]);
const unique=a=>[...new Set(a)];
const db=createClient({url,authToken});
let failed=false;
const report=(name,missing)=>{console.log(name+": "+(missing.length?missing.join(", "):"PASS"));if(missing.length)failed=true;};
try{
 const tables=await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
 const presentTables=new Set(tables.rows.map(r=>String(r.name)));
 const requiredTables=unique(expectedTables);
 report("TURSO_MISSING_TABLES",requiredTables.filter(x=>!presentTables.has(x)));
 const indexes=await db.execute("SELECT name,tbl_name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'");
 const presentIndexes=new Set(indexes.rows.map(r=>String(r.name)));
 report("TURSO_MISSING_INDEXES",unique(expectedIndexes).filter(x=>!presentIndexes.has(x)));
 for(const table of requiredTables){
  if(!presentTables.has(table)) continue;
  const info=await db.execute("PRAGMA table_info('"+table.replace(/'/g,"''")+"')");
  if(!info.rows.length){console.log("TURSO_TABLE_COLUMNS_INVALID: "+table);failed=true;}
  const fk=await db.execute("PRAGMA foreign_key_list('"+table.replace(/'/g,"''")+"')");
  console.log("TURSO_FOREIGN_KEYS."+table+": "+fk.rows.length);
 }
 const fkCheck=await db.execute("PRAGMA foreign_key_check");
 console.log("TURSO_FOREIGN_KEY_VIOLATIONS: "+fkCheck.rows.length);
 if(fkCheck.rows.length) failed=true;
 const integrity=await db.execute("PRAGMA integrity_check");
 const integrityValue=String(integrity.rows[0]?.integrity_check||"");
 console.log("TURSO_INTEGRITY_CHECK: "+integrityValue);
 if(integrityValue.toLowerCase()!=="ok") failed=true;
 const checks=[
  ["TOPIC_COURSE_MISMATCHES","SELECT COUNT(*) AS n FROM question_sets qs JOIN course_topics t ON t.id=qs.topic_id WHERE qs.course_id<>t.course_id"],
  ["SUBTOPIC_TOPIC_MISMATCHES","SELECT COUNT(*) AS n FROM questions q JOIN topic_subtopics s ON s.id=q.subtopic_id JOIN course_topics t ON t.id=s.topic_id WHERE q.topic_id IS NOT NULL AND q.topic_id<>s.topic_id"],
  ["QUESTION_SET_COURSE_MISMATCHES","SELECT COUNT(*) AS n FROM question_set_items i JOIN questions q ON q.id=i.question_id JOIN question_sets s ON s.id=i.question_set_id WHERE q.course_id<>s.course_id"],
  ["PUBLISHED_QUESTIONS_WITHOUT_VALID_ANSWER","SELECT COUNT(*) AS n FROM questions q WHERE q.status='published' AND (q.correct_answer IS NULL OR trim(q.correct_answer)='')"],
  ["PUBLISHED_SET_COUNT_MISMATCHES","SELECT COUNT(*) AS n FROM question_sets s WHERE s.status='published' AND s.question_count<>(SELECT COUNT(*) FROM question_set_items i JOIN questions q ON q.id=i.question_id WHERE i.question_set_id=s.id AND q.status='published')"],
  ["MAPPED_MATERIALS_WITHOUT_COURSE","SELECT COUNT(*) AS n FROM course_materials WHERE status='mapped' AND course_id IS NULL"],
  ["DUPLICATE_MATERIALS_WITHOUT_PARENT","SELECT COUNT(*) AS n FROM course_materials WHERE status='duplicate' AND duplicate_of_id IS NULL"]
 ];
 for(const [name,query] of checks){
  try{const r=await db.execute(query);const n=Number(r.rows[0]?.n||0);console.log(name+": "+n);if(n)failed=true;}
  catch(e){console.log(name+": QUERY_UNAVAILABLE "+e.message);failed=true;}
 }
 console.log("TURSO_SCHEMA_TABLE_COUNT: "+requiredTables.length);
 console.log("TURSO_SCHEMA_INDEX_COUNT: "+unique(expectedIndexes).length);
 console.log("TURSO_MIGRATIONS_CHECKED: "+files.join(","));
 console.log("AUDIT_MODE: READ_ONLY");
 if(failed) throw new Error("Turso schema/content integrity checks failed; see findings above.");
 console.log("TURSO_SCHEMA_AUDIT: PASS");
}finally{await db.close();}
