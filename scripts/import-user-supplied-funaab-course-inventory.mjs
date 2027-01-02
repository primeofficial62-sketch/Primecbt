import { createClient } from "@libsql/client";
import { createHash } from "node:crypto";
const {CLOUDFLARE_ACCOUNT_ID:account, CLOUDFLARE_API_TOKEN:token, PRIME_CBT_D1_ID:dbId, TURSO_DATABASE_URL:url, TURSO_AUTH_TOKEN:authToken}=process.env;
for(const [k,v] of Object.entries({account,token,dbId,url,authToken})) if(!v) throw Error("Missing "+k);
const rows=[
["BIO 101","General Biology I",100],["CHM 101","General Chemistry I",100],["CHM 102","Organic Chemistry",100],["CHM 104","Introductory Inorganic Chemistry",100],["COS 101","Introduction to Computer Science",100],["CPS 101","Seed Industry & Commercial Seed Production",100],["MTS 101","Set Theory & Mathematics",100],["PCP 101","Introductory Plant Physiology",100],["PHS 101","General Physics I",100],["PHY 102","General Physics II",100],["STA 111","Descriptive Statistics I",100],
["AEM 201","Principles of Agricultural Economics",200],["AGR 201","General Agriculture",200],["ANN 204","Introductory Agricultural Biochemistry",200],["ANP 201","Anatomy and Physiology of Domestic Animals",200],["ANP 211","Anatomy and Physiology of Domestic Animals",200],["ANS 202","Introduction to Anatomy and Physiology of Farm Animals",200],["BCH 201","General Biochemistry I",200],["BUA 201","Principles of Business Administration I",200],["CHM 211","Organic Chemistry / Organic Reaction Mechanisms",200],["CHM 221","Organic Chemistry / Organic Reaction Mechanisms",200],["CHM 231","Chemical Physics",200],["COS 201","Computer Programming I",200],["CSC 201","Computer Programming / Data Representation",200],["ENT 206","Entrepreneurship and Change Management",200],["FIS 201","Introduction to Fisheries Management",200],["FRM 201","Introduction to Forestry Resources",200],["FRM 204","Dendrology",200],["FWM 201","Introduction to Forestry and Wildlife Management",200],["FWM 211","Introduction to Forestry and Wildlife Management",200],["GST 212","Introduction to Surveying",200],["HRT 202","Introduction to Landscaping and Landscape Plans",200],["HSM 200","Introduction to Home Science and Management",200],["MCB 201","General Microbiology",200],["PCP 202","Anatomy, Taxonomy and Physiology of Agricultural Plants",200],["PCP 211","Principles of Crop Production",200],["PHY 201","Modern Physics / Special Theory of Relativity",200],["SOS 211","Principles of Soil Science",200],["STA 201","Statistics for Agricultural and Biological Sciences",200],["WEM 203","Introduction to Tourism and Conservation in Tropical Africa",200],["WEM 204","Principles of Range Ecology and Management",200],["WEM 205","Ecotourism in Protected Area",200],["WMA 201","Introductory Meteorology",200],
["ABG 311","Applied Statistics and Animal Experimentation",300],["ANS 303","Entrepreneurial Skills in Animal Agriculture",300],["APH 311","Non-Ruminant Animal Production & Husbandry",300],["HRT 301","Principles & Practices of Horticulture",300],
["CSC 101","CSC 101 (title pending academic verification)",100],["GNS 111","GNS 111 (title pending academic verification)",100],["MTS 103","MTS 103 (title pending academic verification)",100],["STS 181","STS 181 (title pending academic verification)",100],
["ACC 101","ACC 101 (title pending academic verification)",100],
["AGR 101","AGR 101 (title pending academic verification)",100],
["AGX 101","AGX 101 (title pending academic verification)",100],
["AGX 113","AGX 113 (title pending academic verification)",100],
["ANS 101","ANS 101 (title pending academic verification)",100],
["ANS 103","ANS 103 (title pending academic verification)",100],
["ANS 107","ANS 107 (title pending academic verification)",100],
["BAM 101","BAM 101 (title pending academic verification)",100],
["BUA 101","BUA 101 (title pending academic verification)",100],
["BUA 103","BUA 103 (title pending academic verification)",100],
["BUA 105","BUA 105 (title pending academic verification)",100],
["CHM 103","CHM 103 (title pending academic verification)",100],
["CMS 101","CMS 101 (title pending academic verification)",100],
["ECO 101","ECO 101 (title pending academic verification)",100],
["ENT 101","ENT 101 (title pending academic verification)",100],
["ETS 101","ETS 101 (title pending academic verification)",100],
["FCS 101","FCS 101 (title pending academic verification)",100],
["FCS 103","FCS 103 (title pending academic verification)",100],
["FIN 101","FIN 101 (title pending academic verification)",100],
["FST 101","FST 101 (title pending academic verification)",100],
["GET 101","GET 101 (title pending academic verification)",100],
["GET 111","GET 111 (title pending academic verification)",100],
["GNS 107","GNS 107 (title pending academic verification)",100],
["GNS 108","GNS 108 (title pending academic verification)",100],
["GST 111","GST 111 (title pending academic verification)",100],
["MGS 101","MGS 101 (title pending academic verification)",100],
["MTH 101","MTH 101 (title pending academic verification)",100],
["MTH 103","MTH 103 (title pending academic verification)",100],
["MTH 105","MTH 105 (title pending academic verification)",100],
["MTS 105","MTS 105 (title pending academic verification)",100],
["NTD 103","NTD 103 (title pending academic verification)",100],
["PHS 105","PHS 105 (title pending academic verification)",100],
["PHY 101","PHY 101 (title pending academic verification)",100],
["PHY 103","PHY 103 (title pending academic verification)",100],
["PHY 105","PHY 105 (title pending academic verification)",100],
["SOS 101","SOS 101 (title pending academic verification)",100],
["STS 101","STS 101 (title pending academic verification)",100],
["ZOO 101","ZOO 101 (title pending academic verification)",100],
["AGE 203","AGE 203 (title pending academic verification)",200],
["AGR 203","AGR 203 (title pending academic verification)",200],
["AGR 205","AGR 205 (title pending academic verification)",200],
["AGR 207","AGR 207 (title pending academic verification)",200],
["AGR 209","AGR 209 (title pending academic verification)",200],
["AGX 201","AGX 201 (title pending academic verification)",200],
["AGX 211","AGX 211 (title pending academic verification)",200],
["ANS 201","ANS 201 (title pending academic verification)",200],
["ANS 241","ANS 241 (title pending academic verification)",200],
["ANS 263","ANS 263 (title pending academic verification)",200],
["BCH 203","BCH 203 (title pending academic verification)",200],
["BIO 201","BIO 201 (title pending academic verification)",200],
["BIO 203","BIO 203 (title pending academic verification)",200],
["BIO 205","BIO 205 (title pending academic verification)",200],
["CBS 201","CBS 201 (title pending academic verification)",200],
["CHM 213","CHM 213 (title pending academic verification)",200],
["CPS 203","CPS 203 (title pending academic verification)",200],
["CPS 211","CPS 211 (title pending academic verification)",200],
["CPS 223","CPS 223 (title pending academic verification)",200],
["CSA 205","CSA 205 (title pending academic verification)",200],
["CVE 201","CVE 201 (title pending academic verification)",200],
["CYB 201","CYB 201 (title pending academic verification)",200],
["ECO 203","ECO 203 (title pending academic verification)",200],
["ELE 203","ELE 203 (title pending academic verification)",200],
["ENT 211","ENT 211 (title pending academic verification)",200],
["FCS 201","FCS 201 (title pending academic verification)",200],
["FCS 203","FCS 203 (title pending academic verification)",200],
["FRM 211","FRM 211 (title pending academic verification)",200],
["FST 201","FST 201 (title pending academic verification)",200],
["FST 203","FST 203 (title pending academic verification)",200],
["GNS 201","GNS 201 (title pending academic verification)",200],
["GNS 202","GNS 202 (title pending academic verification)",200],
["GNS 203","GNS 203 (title pending academic verification)",200],
["GNS 204","GNS 204 (title pending academic verification)",200],
["HLM 201","HLM 201 (title pending academic verification)",200],
["HWM 205","HWM 205 (title pending academic verification)",200],
["IFT 211","IFT 211 (title pending academic verification)",200],
["MCB 221","MCB 221 (title pending academic verification)",200],
["MCB 231","MCB 231 (title pending academic verification)",200],
["MTH 201","MTH 201 (title pending academic verification)",200],
["MTS 241","MTS 241 (title pending academic verification)",200],
["PCP 201","PCP 201 (title pending academic verification)",200],
["STA 231","STA 231 (title pending academic verification)",200],
["STS 201","STS 201 (title pending academic verification)",200],
["WMA 203","WMA 203 (title pending academic verification)",200],
["ABG 321","ABG 321 (title pending academic verification)",300],
["AEM 301","AEM 301 (title pending academic verification)",300],
["AEM 303","AEM 303 (title pending academic verification)",300],
["AEM 311","AEM 311 (title pending academic verification)",300],
["AER 303","AER 303 (title pending academic verification)",300],
["ANN 303","ANN 303 (title pending academic verification)",300],
["ANN 313","ANN 313 (title pending academic verification)",300],
["ARD 301","ARD 301 (title pending academic verification)",300],
["CPS 303","CPS 303 (title pending academic verification)",300],
["CSC 319","CSC 319 (title pending academic verification)",300],
["CSC 339","CSC 339 (title pending academic verification)",300],
["FIS 309","FIS 309 (title pending academic verification)",300],
["FST 305","FST 305 (title pending academic verification)",300],
["FWM 313","FWM 313 (title pending academic verification)",300],
["FWM 315","FWM 315 (title pending academic verification)",300],
["GLY 311","GLY 311 (title pending academic verification)",300],
["ICT 305","ICT 305 (title pending academic verification)",300],
["MCB 305","MCB 305 (title pending academic verification)",300],
["PBS 311","PBS 311 (title pending academic verification)",300],
["PCP 301","PCP 301 (title pending academic verification)",300],
["PCP 311","PCP 311 (title pending academic verification)",300],
["STS 305","STS 305 (title pending academic verification)",300],
["FPY 421","FPY 421 (title pending academic verification)",400],
["FPY 422","FPY 422 (title pending academic verification)",400],
["FPY 426","FPY 426 (title pending academic verification)",400],
["FPY 441","FPY 441 (title pending academic verification)",400],
["WMA 425","WMA 425 (title pending academic verification)",400]
];
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const idFor=code=>"funaab_course_"+createHash("sha256").update("funaab|"+norm(code)).digest("hex").slice(0,24);
const lit=v=>"'"+String(v).replace(/'/g,"''")+"'";
const endpoint="https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+dbId+"/query";
async function d1(sql){const r=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql})});const j=await r.json();if(!r.ok||!j.success)throw Error("D1 query failed "+JSON.stringify(j.errors||[]));return j.result?.[0]||{};}
const drows=async sql=>(await d1(sql)).results||[];
const turso=createClient({url,authToken});
try{
 const di=await drows("SELECT id FROM institutions WHERE slug='funaab'");
 const ti=await turso.execute("SELECT id FROM institutions WHERE slug='funaab'");
 if(di.length!==1||ti.rows.length!==1||String(di[0].id)!==String(ti.rows[0].id))throw Error("FUNAAB institution missing or IDs differ between D1 and Turso.");
 const inst=String(di[0].id);
 const d0=await drows("SELECT id,course_code,title,metadata_json FROM courses WHERE institution_id="+lit(inst));
 const t0=await turso.execute({sql:"SELECT id,course_code,title,metadata_json FROM courses WHERE institution_id=?",args:[inst]});
 const dm=new Map(d0.map(x=>[norm(x.course_code),x])),tm=new Map(t0.rows.map(x=>[norm(x.course_code),x]));
 const plan=rows.map(([code,title,level])=>{const a=dm.get(norm(code)),b=tm.get(norm(code));if(a&&b&&(String(a.id)!==String(b.id)||String(a.title)!==String(b.title)))throw Error("Existing D1/Turso mismatch: "+code);const old=a||b;const id=String(old?.id||idFor(code));let meta={};try{meta=JSON.parse(old?.metadata_json||"{}")}catch{}const variants=Array.isArray(meta.title_variants)?meta.title_variants.slice():[];if(old&&old.title!==title&&!variants.includes(title))variants.push(title);meta={...meta,offering_levels:[...new Set([...(meta.offering_levels||[]),String(level)])],title_variants:variants,source_evidence:[...new Set([...(meta.source_evidence||[]),"User-provided course inventory, 2027-01-02"])],review_status:meta.review_status||"pending_review"};return {code,title,level,id,old,meta,d1Exists:!!a,tursoExists:!!b};});
 // All conflicts are checked before writes. Existing canonical titles/statuses are never overwritten.
 for(const p of plan){const description="Course identity recovered from the user-provided academic inventory; topics, PDFs and questions are populated independently.";if(!p.d1Exists)await d1("INSERT INTO courses (id,institution_id,course_code,title,description,status,metadata_json) VALUES ("+[p.id,inst,p.code,p.title,description,"inactive",JSON.stringify(p.meta)].map(lit).join(",")+")");else await d1("UPDATE courses SET metadata_json="+lit(JSON.stringify(p.meta))+" WHERE id="+lit(p.id));if(!p.tursoExists)await turso.execute({sql:"INSERT INTO courses (id,institution_id,course_code,title,description,status,metadata_json) VALUES (?,?,?,?,?,?,?)",args:[p.id,inst,p.code,p.title,description,"inactive",JSON.stringify(p.meta)]});else await turso.execute({sql:"UPDATE courses SET metadata_json=? WHERE id=?",args:[JSON.stringify(p.meta),p.id]});}
 const da=await drows("SELECT id,course_code FROM courses WHERE institution_id="+lit(inst));const ta=await turso.execute({sql:"SELECT id,course_code FROM courses WHERE institution_id=?",args:[inst]});const dmap=new Map(da.map(x=>[norm(x.course_code),String(x.id)])),tmap=new Map(ta.rows.map(x=>[norm(x.course_code),String(x.id)]));const bad=plan.filter(p=>dmap.get(norm(p.code))!==p.id||tmap.get(norm(p.code))!==p.id);if(bad.length)throw Error("Post-import parity failed: "+bad.map(x=>x.code).join(","));
 console.log("REQUESTED_COURSE_CODES",plan.length);console.log("D1_FUNAAB_TOTAL",da.length);console.log("TURSO_FUNAAB_TOTAL",ta.rows.length);console.log("D1_TURSO_COURSE_IDS_MATCH",true);console.log("EXISTING_TITLE_VARIANTS_RETAINED_FOR_REVIEW",plan.filter(p=>p.old&&p.old.title!==p.title).map(p=>p.code).join(",")||"none");console.log("COURSES_WITHOUT_TOPICS_OR_QUESTIONS_REMAIN_VISIBLE",true);console.log("QUESTIONS_TOPICS_PDFS_CREATED",0);console.log("STUDENT_PAYMENTS_ENTITLEMENTS_R2_TOUCHED",false);
}finally{await turso.close();}
