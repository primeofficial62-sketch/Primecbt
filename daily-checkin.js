(function(){
  'use strict';
  var DISMISSED_KEY='prime_checkin_dismissed_lagos_date_v1';
  function todayLagos(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
  function esc(s){return String(s||'').replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function showCard(data,token){
    if(data.checked_in_today)return;
    var today=todayLagos();try{if(sessionStorage.getItem(DISMISSED_KEY)===today)return;}catch(e){}
    var overlay=document.createElement('div');overlay.id='primeDailyCheckinOverlay';
    overlay.innerHTML='<div class="prime-checkin-card" role="dialog" aria-modal="true" aria-labelledby="primeCheckinTitle"><button type="button" class="prime-checkin-close" aria-label="Dismiss">×</button><div class="prime-checkin-mark">✦</div><p class="prime-checkin-eyebrow">YOUR DAILY MOMENT</p><h2 id="primeCheckinTitle">Show up. Earn points.</h2><p class="prime-checkin-copy">Check in today to earn <strong>'+Number(data.points_per_day||10)+'</strong> PRIME points and keep your study streak going.</p><div class="prime-checkin-stats"><span><b>'+Number(data.current_streak||0)+'</b><small>Current streak</small></span><span><b>'+Number(data.total_points||0).toLocaleString()+'</b><small>Total points</small></span></div><button type="button" class="prime-checkin-submit" id="primeCheckinSubmit">Check in now</button><p class="prime-checkin-status" id="primeCheckinStatus" aria-live="polite"></p></div>';
    var style=document.createElement('style');style.textContent='#primeDailyCheckinOverlay{position:fixed;inset:0;z-index:99990;display:grid;place-items:center;padding:18px;background:#070D1C}.prime-checkin-card{position:relative;width:min(100%,420px);padding:28px 24px;border:1px solid #273852;border-radius:24px;background:#10192B;color:#F1F5FF;text-align:center;box-shadow:0 24px 70px rgba(0,0,0,.45)}.prime-checkin-close{position:absolute;right:14px;top:12px;width:36px;height:36px;border-radius:50%;background:#18253B;color:#9BAAC0;font-size:24px}.prime-checkin-mark{display:grid;place-items:center;width:54px;height:54px;margin:0 auto 12px;border-radius:17px;background:#31D3A2;color:#070D1C;font-size:28px;font-weight:900}.prime-checkin-eyebrow{color:#31D3A2;font-size:11px;font-weight:800;letter-spacing:.14em}.prime-checkin-card h2{margin:8px 0;font-size:25px}.prime-checkin-copy{color:#9BAAC0;line-height:1.55}.prime-checkin-copy strong{color:#31D3A2}.prime-checkin-stats{display:flex;justify-content:center;gap:14px;margin:20px 0}.prime-checkin-stats span{min-width:118px;padding:12px;border:1px solid #273852;border-radius:14px}.prime-checkin-stats b,.prime-checkin-stats small{display:block}.prime-checkin-stats b{font-size:22px}.prime-checkin-stats small{color:#9BAAC0;font-size:11px}.prime-checkin-submit{width:100%;padding:14px;border-radius:13px;background:#31D3A2;color:#070D1C;font-weight:900}.prime-checkin-submit:disabled{opacity:.65}.prime-checkin-status{min-height:20px;margin-top:10px;color:#31D3A2;font-size:13px}';
    document.head.appendChild(style);document.body.appendChild(overlay);
    function dismiss(){try{sessionStorage.setItem(DISMISSED_KEY,today);}catch(e){}overlay.remove();}
    overlay.querySelector('.prime-checkin-close').addEventListener('click',dismiss);
    overlay.addEventListener('click',function(e){if(e.target===overlay)dismiss();});
    overlay.querySelector('#primeCheckinSubmit').addEventListener('click',async function(){
      var btn=this,status=overlay.querySelector('#primeCheckinStatus');btn.disabled=true;status.textContent='Saving your check-in…';
      try{
        var response=await fetch('/api/check-ins',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({action:'checkin'})});
        var result=await response.json().catch(function(){return{};});if(!response.ok)throw new Error(result.error||'Could not check in.');
        status.textContent=result.already_checked_in?'You have already checked in today.':'You earned '+Number(result.points_awarded||0)+' points. Your streak is now '+Number(result.current_streak||0)+' days!';
        if (!result.already_checked_in && window.PrimeSound) window.PrimeSound.play('success');
        window.dispatchEvent(new CustomEvent('prime:checkin-saved',{detail:result}));
        btn.textContent='Checked in ✓';try{sessionStorage.setItem(DISMISSED_KEY,today);}catch(e){}
        setTimeout(function(){overlay.remove();},1900);
      }catch(e){status.textContent=e.message||'Please try again.';btn.disabled=false;}
    });
  }
  function loadScript(src){
    return new Promise(function(resolve,reject){
      var script=document.createElement('script');
      script.src=src;script.async=false;
      script.onload=resolve;
      script.onerror=function(){reject(new Error('Shared account service could not be loaded.'));};
      document.head.appendChild(script);
    });
  }
  async function ensureSharedAuth(){
    if(window.PrimeAuth&&window.PrimeAuth.client)return window.PrimeAuth;
    if(!window.supabase)await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2');
    if(!window.PrimeAuth)await loadScript('/prime-auth.js?v=20270101-navigation-auth-fix-v1');
    return window.PrimeAuth||null;
  }
  async function init(){
    var token='';
    try{
      var auth=await ensureSharedAuth();
      if(!auth||!auth.client)return;
      var ready=await auth.waitForInitialSession(),session=ready&&ready.session;
      token=session&&session.access_token||'';
      if(!token)return;
      var response=await fetch('/api/check-ins',{headers:{authorization:'Bearer '+token},cache:'no-store'});
      var data=await response.json();if(response.ok)showCard(data,token);
    }catch(e){console.warn('[PRIME check-in] Could not load today status.',e&&e.message||e);}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();