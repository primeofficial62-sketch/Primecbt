import test from "node:test";
import assert from "node:assert/strict";
import { handleStaffRoles } from "../src/handlers/staff-roles.mjs";

test("staff role status requires current Auth and reads D1 roles/settings only",async()=>{
  const original=globalThis.fetch;
  let queries=0;
  globalThis.fetch=async(url)=>new Response(JSON.stringify({id:"11111111-1111-4111-8111-111111111111",email:"preview@example.test"}),{status:200});
  const DB={prepare(sql){return{bind(){return this;},async first(){queries++;return null;},async all(){queries++;return{results:[{key:"role_system_visibility_mode",value:'"test"'},{key:"role_system_test_emails",value:'["preview@example.test"]'}]};}};}};
  try{
    const response=await handleStaffRoles(new Request("https://prime-cbt.name.ng/api/staff-roles?action=status",{headers:{authorization:"Bearer token"}}),{DB,SUPABASE_AUTH_URL:"https://ndwoatgzmrsvedvgbrpe.supabase.co",SUPABASE_AUTH_PUBLISHABLE_KEY:"public"});
    const body=await response.json();
    assert.equal(response.status,200);
    assert.equal(body.can_access,true);
    assert.equal(body.primary_role,"student");
    assert.ok(queries>=3);
  }finally{globalThis.fetch=original;}
});

test("staff role API refuses missing Auth before touching D1",async()=>{
  let queried=false;
  const DB={prepare(){queried=true;return{bind(){return this;},async first(){return null;},async all(){return{results:[]};}};}};
  const response=await handleStaffRoles(new Request("https://prime-cbt.name.ng/api/staff-roles?action=status"),{DB});
  assert.equal(response.status,401);
  assert.equal(queried,false);
});
