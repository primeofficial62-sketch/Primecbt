import { createClient } from "npm:@supabase/supabase-js@2";
import { sendProPaymentReceipt } from "../_shared/pro-payment-receipt.ts";
const enc=new TextEncoder();
function safeEq(a:string,b:string){if(a.length!==128||b.length!==128)return false;let d=0;for(let i=0;i<128;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function hmac(secret:string,bytes:Uint8Array){const k=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);return [...new Uint8Array(await crypto.subtle.sign("HMAC",k,new Uint8Array(bytes).buffer as ArrayBuffer))].map(x=>x.toString(16).padStart(2,"0")).join("");}
Deno.serve(async(req)=>{
 const admin=createClient(Deno.env.get("SUPABASE_URL")||"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"");
 const {data:mr}=await admin.from("admin_settings").select("value").eq("key","pro_mode").maybeSingle();
 const configured=String(mr?.value??"live").replace(/^"|"$/g,"");
 if(req.method==="GET"){const psk=configured==="test"?Deno.env.get("PAYSTACK_TEST_SECRET_KEY")||"":Deno.env.get("PAYSTACK_SECRET_KEY")||"";return Response.json({ok:true,gateway:"paystack",environment:psk.startsWith(configured==="test"?"sk_test_":"sk_live_")?configured:"unconfigured",api_key_configured:!!psk});}
 if(req.method!=="POST")return new Response("method not allowed",{status:405});
 const raw=new Uint8Array(await req.arrayBuffer());let evt:any;try{evt=JSON.parse(new TextDecoder().decode(raw));}catch{return new Response("bad json",{status:400});}
 if(!evt?.event)return new Response("bad event",{status:400});const d=evt.data||{},ref=d.reference||d.transaction_reference||d.transaction?.reference||null;
 let mode=configured;if(typeof ref==="string"){const {data:p}=await admin.from("pro_payments").select("raw").eq("reference",ref).maybeSingle();if(p?.raw?.gateway_environment==="test"||p?.raw?.gateway_environment==="live")mode=p.raw.gateway_environment;}
 const psk=mode==="test"?Deno.env.get("PAYSTACK_TEST_SECRET_KEY")||"":Deno.env.get("PAYSTACK_SECRET_KEY")||"";
 if(!psk||(mode==="test"&&!psk.startsWith("sk_test_"))||(mode==="live"&&!psk.startsWith("sk_live_")))return new Response("not configured",{status:503});
 const signature=req.headers.get("x-paystack-signature")||"";const expected=await hmac(psk,raw);if(!safeEq(signature.toLowerCase(),expected))return new Response("invalid signature",{status:401});
 const stable=d.id??ref??await crypto.subtle.digest("SHA-256",raw).then(x=>[...new Uint8Array(x)].map(b=>b.toString(16).padStart(2,"0")).join(""));
 const eventId=String(evt.event)+":"+String(stable);
 const {error:ie}=await admin.from("payment_webhook_events").insert({id:eventId,event:evt.event,reference:ref,payload:evt});
 if(ie){if(ie.code!=="23505")return new Response("could not record event",{status:500});const {data:old}=await admin.from("payment_webhook_events").select("processed_at").eq("id",eventId).maybeSingle();if(old?.processed_at)return new Response("duplicate",{status:200});}
 let eventError:string|null=null;
 try{
  if(evt.event==="charge.success"&&ref){
   const response=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(ref),{headers:{Authorization:"Bearer "+psk}});
   const v=await response.json().catch(()=>({})),x=v?.data;
   if(!response.ok||!v.status||!x)throw new Error("paystack_verification_unavailable");
   if(x.reference!==ref||x.status!=="success")eventError="verified_transaction_mismatch";
   else {const {data:fin,error}=await admin.rpc("finalize_pro_payment",{p_reference:ref,p_amount_kobo:x.amount,p_currency:x.currency,p_channel:x.channel,p_gateway_response:x.gateway_response,p_raw:{verify:x,gateway_environment:mode}});if(error)throw error;if(!fin?.ok)eventError=String(fin?.reason||"payment_not_finalized");else await sendProPaymentReceipt(admin, ref,Deno.env.toObject());}
  }else if(evt.event==="refund.processed"&&ref){const {error}=await admin.rpc("record_pro_refund",{p_reference:ref,p_refund_id:String(d.id??d.refund_reference??eventId),p_amount_kobo:d.amount??0,p_raw:d});if(error)throw error;}
 }catch(e){await admin.from("payment_webhook_events").update({error:String((e as Error).message||e).slice(0,300)}).eq("id",eventId);return new Response("processing failed; retry",{status:500});}
 await admin.from("payment_webhook_events").update({processed_at:new Date().toISOString(),error:eventError}).eq("id",eventId);
 return new Response("ok",{status:200});
});