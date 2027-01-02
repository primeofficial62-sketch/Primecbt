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
 const paymentMode = mode;
 const psk = paymentMode === "test" ? Deno.env.get("PAYSTACK_TEST_SECRET_KEY") || "" : Deno.env.get("PAYSTACK_SECRET_KEY") || "";
 if(!psk||(mode==="test"&&!psk.startsWith("sk_test_"))||(mode==="live"&&!psk.startsWith("sk_live_")))return new Response("not configured",{status:503});
 const modernHeader = req.headers.get("paystack-signature") || "";
 const timestamp = req.headers.get("paystack-timestamp") || req.headers.get("x-paystack-timestamp") || "";
 const seconds = Number(timestamp);
 const signingSecrets = [(paymentMode === "test" ? Deno.env.get("PAYSTACK_TEST_WEBHOOK_SECRET") : Deno.env.get("PAYSTACK_WEBHOOK_SECRET")) || "", Deno.env.get("PAYSTACK_WEBHOOK_SECRET_OLD") || ""].filter(Boolean);
 let signatureValid = false;
 if (modernHeader && signingSecrets.length) {
  if (!Number.isFinite(seconds) || Math.abs(Math.floor(Date.now() / 1000) - seconds) > 300) return new Response("expired signature", { status: 401 });
  const prefix = enc.encode(timestamp + ".");
  const signedPayload = new Uint8Array(prefix.length + raw.length);
  signedPayload.set(prefix, 0); signedPayload.set(raw, prefix.length);
  for (const secret of signingSecrets) {
   const expected = await hmac(secret, signedPayload);
   if (safeEq(modernHeader.toLowerCase(), expected)) { signatureValid = true; break; }
  }
 }
 if (!signatureValid) {
  const legacyHeader = req.headers.get("x-paystack-signature") || "";
  const legacySecrets = [psk, Deno.env.get("PAYSTACK_WEBHOOK_SECRET_OLD") || ""].filter(Boolean);
  for (const secret of legacySecrets) {
   const expected = await hmac(secret, raw);
   if (safeEq(legacyHeader.toLowerCase(), expected)) { signatureValid = true; break; }
  }
 }
 if (!signatureValid) return new Response("invalid signature", { status: 401 });
 const stable=d.id??ref??await crypto.subtle.digest("SHA-256",raw).then(x=>[...new Uint8Array(x)].map(b=>b.toString(16).padStart(2,"0")).join(""));
 const eventId=String(evt.event)+":"+String(stable);
 const { error: insertError } = await admin.from("payment_webhook_events").insert({ id: eventId, event: evt.event, reference: ref, payload: evt });
 if (insertError) {
  if (insertError.code !== "23505") return new Response("could not record event", { status: 500 });
  const { data: old } = await admin.from("payment_webhook_events").select("processed_at").eq("id", eventId).maybeSingle();
  if (old?.processed_at) return new Response("duplicate", { status: 200 });
 }
 let eventError:string|null=null;
 try{
  if(evt.event==="charge.success"&&ref){
   const response=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(ref),{headers:{Authorization:"Bearer "+psk}});
   const v = await response.json().catch(() => ({})), verified = v?.data;
   if (!response.ok || !v.status || !verified) throw new Error("paystack_verification_unavailable");
   if (verified.reference !== ref || verified.status !== "success") eventError = "verified_transaction_mismatch";
   else {
    const { data: fin, error } = await admin.rpc("finalize_pro_payment", { p_reference: ref, p_amount_kobo: verified.amount, p_currency: verified.currency, p_channel: verified.channel, p_gateway_response: verified.gateway_response, p_raw: { verify: verified, gateway_environment: mode } });
    if (error) throw error;
    if (!fin?.ok) eventError = String(fin?.reason || "payment_not_finalized");
    else await sendProPaymentReceipt(admin, ref, Deno.env.toObject());
   }
  }else if(evt.event==="refund.processed"&&ref){const {error}=await admin.rpc("record_pro_refund",{p_reference:ref,p_refund_id:String(d.id??d.refund_reference??eventId),p_amount_kobo:d.amount??0,p_raw:d});if(error)throw error;}
 }catch(e){await admin.from("payment_webhook_events").update({error:String((e as Error).message||e).slice(0,300)}).eq("id",eventId);return new Response("processing failed; retry",{status:500});}
 await admin.from("payment_webhook_events").update({processed_at:new Date().toISOString(),error:eventError}).eq("id",eventId);
 return new Response("ok",{status:200});
});