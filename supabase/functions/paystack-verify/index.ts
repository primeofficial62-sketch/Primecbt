import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,"Content-Type":"application/json"}});
async function sendReceipt(admin:any,pay:any,user:any){
 const key=Deno.env.get("BREVO_API_KEY")||"",sender=Deno.env.get("BREVO_SENDER_EMAIL")||"",name=Deno.env.get("BREVO_SENDER_NAME")||"PRIME CBT";
 if(!key||!sender||!user.email)return {sent:false,status:"pending"};
 if(pay.receipt_email_sent_at)return {sent:true,status:"sent"};
 const amount=(Number(pay.charged_amount_kobo||pay.amount_kobo)/100).toLocaleString("en-NG",{style:"currency",currency:"NGN"});
 const paid=pay.paid_at?new Date(pay.paid_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"}):"";
 const html='<div style="font-family:Arial;background:#10192b;color:#f4f8fc;padding:24px"><h2>PRIME CBT payment receipt</h2><p>Your payment is confirmed.</p><p>Plan: '+String(pay.package_name)+'</p><p>Amount: '+amount+'</p><p>Reference: '+String(pay.reference)+'</p><p>Receipt: '+String(pay.receipt_no)+'</p><p>Date: '+paid+'</p><p>Environment: '+(pay.raw?.gateway_environment==="test"?"TEST":"LIVE")+'</p></div>';
 const r=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":key,"Content-Type":"application/json"},body:JSON.stringify({sender:{name,email:sender},to:[{email:user.email}],subject:"Your PRIME CBT payment receipt · "+pay.receipt_no,htmlContent:html,tags:["prime-cbt","payment-receipt"]})});
 if(!r.ok){await admin.from("pro_payments").update({receipt_email_status:"failed",receipt_email_error:(await r.text()).slice(0,400)}).eq("reference",pay.reference);return {sent:false,status:"failed"};}
 await admin.from("pro_payments").update({receipt_email_status:"sent",receipt_email_sent_at:new Date().toISOString(),receipt_email_error:null}).eq("reference",pay.reference);
 return {sent:true,status:"sent"};
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"method_not_allowed"},405);
 const sb=Deno.env.get("SUPABASE_URL")||"",auth=req.headers.get("Authorization")||"";
 const userClient=createClient(sb,Deno.env.get("SUPABASE_ANON_KEY")||"",{global:{headers:{Authorization:auth}}});
 const {data:{user}}=await userClient.auth.getUser(); if(!user)return json({error:"unauthorized"},401);
 const admin=createClient(sb,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"");
 const {reference}=await req.json().catch(()=>({}));
 if(typeof reference!=="string"||!/^PCBT_[A-Za-z0-9]{10,40}$/.test(reference))return json({error:"bad_reference"},400);
 const {data:pay,error}=await admin.from("pro_payments").select("*").eq("reference",reference).eq("user_id",user.id).maybeSingle();
 if(error||!pay)return json({error:"not_found"},404);
 const mode=pay.raw?.gateway_environment==="test"?"test":"live";
 const psk=mode==="test"?Deno.env.get("PAYSTACK_TEST_SECRET_KEY"):Deno.env.get("PAYSTACK_SECRET_KEY");
 if(!psk||(mode==="test"&&!psk.startsWith("sk_test_"))||(mode==="live"&&!psk.startsWith("sk_live_")))return json({error:"payments_not_configured_for_payment"},503);
 const view=(p:any,x:any={})=>({status:p.status,reference:p.reference,receipt_no:p.receipt_no||null,package_name:p.package_name,amount_kobo:p.amount_kobo,charged_amount_kobo:p.charged_amount_kobo||p.amount_kobo,currency:p.currency,channel:p.channel,paid_at:p.paid_at,gateway_environment:p.raw?.gateway_environment||mode,expires_at:p.expires_at,months:p.months,plan_code:p.plan_code,email:user.email,customer_name:user.user_metadata?.full_name||user.user_metadata?.name||user.email,receipt_email_status:p.receipt_email_status||"pending",...x});
 if(pay.status==="success"){const mail=await sendReceipt(admin,pay,user);const {data:fresh}=await admin.from("pro_payments").select("*").eq("reference",reference).single();return json(view(fresh||pay,{activated:true,emailed:!!mail.sent,receipt_email_status:mail.status}));}
 if(pay.status==="refunded")return json(view(pay));
 if(["initiated","pending","failed"].includes(pay.status)){
  const r=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+psk}});
  const j=await r.json().catch(()=>({})),d=j?.data;
  if(r.ok&&j.status&&d&&d.reference===reference){
   if(d.status==="success"){
    const {data:fin,error:finErr}=await admin.rpc("finalize_pro_payment",{p_reference:reference,p_amount_kobo:d.amount,p_currency:d.currency,p_channel:d.channel,p_gateway_response:d.gateway_response,p_raw:{verify:d,gateway_environment:mode}});
    if(finErr)return json({error:"payment_finalization_failed"},503);
    const {data:fresh}=await admin.from("pro_payments").select("*").eq("reference",reference).single();
    const mail=fin?.ok?await sendReceipt(admin,fresh||pay,user):{sent:false,status:"pending"};
    const {data:latest}=await admin.from("pro_payments").select("*").eq("reference",reference).single();
    return json(view(latest||fresh||pay,{activated:!!fin?.ok,expires_at_plan:fin?.expires_at||null,emailed:!!mail.sent,receipt_email_status:mail.status}));
   }
   if(d.status==="failed")await admin.rpc("mark_pro_payment",{p_reference:reference,p_status:"failed",p_gateway_response:d.gateway_response});
   else if(d.status==="abandoned")await admin.rpc("mark_pro_payment",{p_reference:reference,p_status:"abandoned"});
  }
 }
 const {data:fresh}=await admin.from("pro_payments").select("*").eq("reference",reference).single();return json(view(fresh||pay));
});