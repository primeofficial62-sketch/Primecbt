(function(){
'use strict';
var started=false;
function init(){
 if(started)return;
 var auth=window.PrimeAuth,client=auth&&auth.client;
 if(!client||!client.auth||!client.rpc){return false;}
 var entry=document.getElementById('primeGoProEntry');
 if(!entry)return false;
 started=true;
 var modal=document.createElement('div');
 modal.id='primeProPreview';
 modal.innerHTML='<section class="pp-sheet" role="dialog" aria-modal="true" aria-labelledby="ppTitle"><header class="pp-head"><strong id="ppTitle">Choose your PRIME CBT plan</strong><button class="pp-close" type="button" aria-label="Close">×</button></header><p class="pp-sub">Prepare. Practise. Pass. Choose the access level that supports your academic goals.</p><div class="pp-plans" id="ppPlans"><div class="pp-card"><h3>Basic</h3><b class="pp-price">Free</b><small>Current plan</small><ul><li>10 questions per practice/mock</li><li>Standard learning access</li></ul><button class="pp-buy pp-basic" data-close>Continue</button></div></div><footer class="pp-footer"><label><input type="checkbox" id="ppCompare"> Compare plans</label><button class="pp-cancel" data-close>Maybe later</button></footer><small id="ppStatus" aria-live="polite"></small></section>';
 document.body.appendChild(modal);
 var plans=modal.querySelector('#ppPlans'),status=modal.querySelector('#ppStatus'),allowed=false,enabled=false;
 function close(){modal.classList.remove('open');document.body.style.overflow='';}
 function open(){if(allowed&&enabled){modal.classList.add('open');document.body.style.overflow='hidden';}}
 function esc(v){return String(v==null?'':v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
 function naira(v){return '₦'+(Number(v||0)/100).toLocaleString('en-NG');}
 async function checkout(code,button){button.disabled=true;status.textContent='Connecting to secure checkout…';try{var r=await client.functions.invoke('paystack-init',{body:{package_code:code}});var d=r.data||{};if(r.error||!d.authorization_url)throw new Error(d.message||d.error||'Checkout could not be started.');location.href=d.authorization_url;}catch(e){status.textContent=e.message||'Checkout could not be started.';button.disabled=false;}}
 modal.addEventListener('click',function(e){if(e.target===modal||e.target.closest('[data-close]')||e.target.closest('.pp-close'))close();var b=e.target.closest('[data-package]');if(b)checkout(b.dataset.package,b);});
 entry.addEventListener('click',function(){var dd=document.getElementById('profileDropdown');if(dd)dd.hidden=true;open();});
 async function load(user){
  if(!user)return;
  try{
   var gate=await client.rpc('prime_pro_popup_status');
   if(gate.error)throw gate.error;
   var g=gate.data||{};
   allowed=g.allowed===true;enabled=g.enabled===true;
   entry.hidden=!(allowed&&enabled);
   if(!allowed||!enabled)return;
   open();
   try{var key='prime_pro_popup_seen_'+user.id;if(!sessionStorage.getItem(key))sessionStorage.setItem(key,'1');}
   catch(ignore){}
   var basic='<div class="pp-card"><h3>Basic</h3><b class="pp-price">Free</b><small>Current plan</small><ul><li>10 questions per practice/mock</li><li>Standard learning access</li></ul><button class="pp-buy pp-basic" data-close>Continue</button></div>';
   plans.innerHTML=basic;
   status.textContent='Loading available plans…';
   var r=await client.from('pro_packages').select('code,name,price_kobo,months,benefits,active,sort_order').eq('active',true).order('sort_order',{ascending:true});
   if(r.error)throw r.error;
   var pk=(r.data||[]).filter(function(x){return x.active!==false;}).sort(function(x,y){return Number(x.months)-Number(y.months);}).slice(0,2);
   var paid=pk.map(function(x){var name=String(x.name||'Pro');var dur=Number(x.months)===1?'1 month':Number(x.months)===3?'3 months':x.months+' months';var benefits=Array.isArray(x.benefits)?x.benefits:[];return '<div class="pp-card '+(name.toLowerCase()==='pro'?'featured':'')+'"><h3>'+esc(name)+'</h3><b class="pp-price">'+naira(x.price_kobo)+'</b><small>'+esc(dur)+'</small><ul>'+benefits.slice(0,4).map(function(v){return '<li>'+esc(v)+'</li>';}).join('')+'</ul><button class="pp-buy" data-package="'+esc(x.code)+'">Upgrade to '+esc(name)+'</button></div>';}).join('');
   plans.innerHTML=basic+paid;
   status.textContent=pk.length?'':'Plans are temporarily unavailable. Please try again later.';
  }catch(e){status.textContent='Plans could not be loaded. Please try again later.';console.warn('[PRIME CBT Pro preview]',e);}
 }
 client.auth.getUser().then(function(r){if(r.data&&r.data.user)load(r.data.user);}).catch(function(e){console.warn('[PRIME CBT Pro auth]',e);});
 client.auth.onAuthStateChange(function(ev,s){if((ev==='SIGNED_IN'||ev==='INITIAL_SESSION')&&s&&s.user)load(s.user);if(ev==='SIGNED_OUT'){allowed=false;enabled=false;entry.hidden=true;close();}});
}
function boot(){
 if(init())return;
 var attempts=0;
 var timer=setInterval(function(){attempts++;if(init()||attempts>=40)clearInterval(timer);},250);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();