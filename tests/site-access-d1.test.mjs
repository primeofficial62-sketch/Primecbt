import test from "node:test";
import assert from "node:assert/strict";
import { handleSiteAccess } from "../src/handlers/site-access.mjs";
import { readFile } from "node:fs/promises";

function envWithConfig(config) {
  const calls=[];
  return {
    calls,
    DB:{prepare(sql){return{bind(){return this;},async first(){calls.push(sql);return config==null?null:{value:JSON.stringify(config)};}};}}
  };
}
test("site access reads maintenance configuration from D1 and allows normal access when disabled",async()=>{
 const env=envWithConfig({maintenance:false,message:"",allowed_emails:[]});
 const response=await handleSiteAccess(new Request("https://prime-cbt.name.ng/api/site-access"),env);
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{maintenance:false,allowed:true,message:""});
 assert.match(env.calls[0],/admin_settings WHERE key='site_access_config'/);
});
test("site access blocks anonymous users during maintenance and returns the configured message",async()=>{
 const env=envWithConfig({maintenance:true,message:"Updating PRIME CBT",allowed_emails:[]});
 const response=await handleSiteAccess(new Request("https://prime-cbt.name.ng/api/site-access"),env);
 assert.deepEqual(await response.json(),{maintenance:true,allowed:false,message:"Updating PRIME CBT"});
});
test("maintenance gate no longer contains retired Supabase credentials or RPC calls",async()=>{
 const source=await readFile(new URL("../maintenance-gate.js",import.meta.url),"utf8");
 assert.match(source,/\/api\/site-access/);
 assert.doesNotMatch(source,/ibuqvaqlkpcqqreybiec|N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV|site_access/);
});
test("maintenance administration persists its configuration in D1",async()=>{
 const source=await readFile(new URL("../api/admin.js",import.meta.url),"utf8");
 assert.match(source,/INSERT INTO admin_settings \(key,value,updated_at\).*site_access_config/s);
 assert.doesNotMatch(source,/\/rest\/v1\/site_settings/);
});
