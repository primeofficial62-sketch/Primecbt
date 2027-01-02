import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("D1 adapter has unique JSON mappings and preserves every operational JSON field",async()=>{
 const source=await readFile(new URL("../api/admin-d1.js",import.meta.url),"utf8");
 const block=source.match(/const JSON_COLUMNS = Object\.freeze\(\{([\s\S]*?)\}\);/);
 assert.ok(block,"JSON_COLUMNS declaration must exist");
 const keys=[...block[1].matchAll(/^\s*([a-z_]+):\s*\[/gm)].map(x=>x[1]);
 assert.equal(keys.length,new Set(keys).size,"duplicate JSON_COLUMNS keys must be consolidated");
 const fields=(table)=>{const match=block[1].match(new RegExp("^\\s*"+table+": \\[([^\\]]*)\\]","m"));assert.ok(match,table+" mapping missing");return [...match[1].matchAll(/'([^']+)'/g)].map(x=>x[1]);};
 assert.ok(fields("material_registry").includes("course_code_candidates_json"));
 assert.ok(fields("material_registry").includes("duplicate_candidates"));
 assert.ok(fields("connect_campus_posts").includes("application_steps_json"));
 assert.ok(fields("connect_campus_posts").includes("content_tags_json"));
 assert.deepEqual(fields("quiz_challenge_attempts"),["question_order_json","option_orders_json","answers_json"]);
});

test("D1 adapter supports comparison filters and maps JSON aliases for operational records",async()=>{
 const source=await readFile(new URL("../api/admin-d1.js",import.meta.url),"utf8");
 for(const op of ["lte.","gt.","gte."])assert.ok(source.includes("startsWith('"+op+"')"),op+" filter must be supported");
 assert.ok(source.includes(String.raw\`lte\..+|gt\..+|gte\..+\`),"OR filters must support comparison operators");
 assert.ok(source.includes("question_order: 'question_order_json'"));
 assert.ok(source.includes("out.question_order = out.question_order_json || []"));
 assert.ok(source.includes("requested_course_ids: 'requested_course_ids_json'"));
 assert.ok(source.includes("support_tickets: ['id','user_id','subject','email','message','status','created_at','updated_at','resolved_at']"));
 assert.ok(source.includes("email_prefs: ['user_id','opted_out','welcomed','last_seen','updated_at']"));
});
