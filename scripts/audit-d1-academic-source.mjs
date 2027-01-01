const accountId=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN,databaseId=process.env.PRIME_CBT_D1_ID;
if(!accountId||!apiToken||!databaseId)throw new Error("Missing Cloudflare D1 read credentials.");
async function query(sql){const r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+accountId+"/d1/database/"+databaseId+"/query",{method:"POST",headers:{Authorization:"Bearer "+apiToken,"Content-Type":"application/json"},body:JSON.stringify({sql})});const j=await r.json();if(!r.ok||!j.success)throw new Error("D1 query failed: "+JSON.stringify(j.errors||[]));return j.result?.[0]?.results||[];}
const tables=await query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
console.log("D1_TABLES:",tables.map(x=>x.name).join(","));
for(const name of ["courses","department_courses","course_offerings","course_prerequisites","course_topics","topic_subtopics","course_syllabus_topics","question_bank","materials","material_topics","questions","question_options","institutions","faculties","departments","programmes","academic_levels","colleges","schools"]){
 if(!tables.some(x=>x.name===name)){console.log("TABLE_"+name+": MISSING");continue;}
 const cols=await query("PRAGMA table_info('"+name+"')");
 const count=await query('SELECT COUNT(*) AS n FROM "'+name+'"');
 console.log("TABLE_"+name+"_COUNT:",Number(count[0]?.n||0));
 console.log("TABLE_"+name+"_COLUMNS:",cols.map(x=>x.name).join(","));
}
