(function(){
  'use strict';
  var CODE_KEY='prime_referral_code_v1',VISITOR_KEY='prime_referral_visitor_v1',ATTRIBUTED_PREFIX='prime_referral_attributed_user_v1:';
  function valid(code){return /^[a-f0-9]{24,64}$/i.test(String(code||''));}
  var params=new URLSearchParams(location.search),incoming=params.get('ref');
  if(valid(incoming)){try{localStorage.setItem(CODE_KEY,incoming.toLowerCase());}catch(e){}}
  function visitorKey(){
    try{var value=localStorage.getItem(VISITOR_KEY);if(!/^[a-f0-9-]{16,80}$/i.test(value||'')){value=crypto.randomUUID();localStorage.setItem(VISITOR_KEY,value);}return value;}catch(e){return crypto.randomUUID();}
  }
  function sendClick(code){
    if(!valid(code))return;
    fetch('/api/referrals',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'click',code:code,visitor_key:visitorKey()}),keepalive:true}).catch(function(){});
  }
  async function attribute(){
    var client=window.primeReferralAuthClient||(window.PrimeAuth&&window.PrimeAuth.client)||window.supabaseClient;
    if(!client||!client.auth)return;
    var code='';try{code=localStorage.getItem(CODE_KEY)||'';}catch(e){}
    try{
      var sessionResult=await client.auth.getSession(),session=sessionResult.data&&sessionResult.data.session;
      if(!session||!session.access_token)return;
      var userMarker=ATTRIBUTED_PREFIX+session.user.id;
      try{if(localStorage.getItem(userMarker)==='1')return;}catch(e){}
      if(!valid(code))code=session.user&&session.user.user_metadata&&session.user.user_metadata.referral_code||'';
      if(!valid(code))return;
      var response=await fetch('/api/referrals',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'attribute',code:code})});
      if(!response.ok)return;
      var result=await response.json();
      if(result.ok||['invalid_or_self_referral','attribution_window_expired','already_attributed','test_account'].includes(result.reason)){
        try{localStorage.removeItem(CODE_KEY);localStorage.setItem(userMarker,'1');}catch(e){}
      }
    }catch(e){console.warn('[PRIME referral] Attribution will retry after sign-in.',e&&e.message||e);}
  }
  if(valid(incoming))sendClick(incoming.toLowerCase());
  function start(){
    attribute();
    var client=window.primeReferralAuthClient||(window.PrimeAuth&&window.PrimeAuth.client)||window.supabaseClient;
    if(client&&client.auth&&client.auth.onAuthStateChange){
      client.auth.onAuthStateChange(function(event,session){
        if(session&&(event==='SIGNED_IN'||event==='INITIAL_SESSION'))setTimeout(attribute,0);
      });
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();