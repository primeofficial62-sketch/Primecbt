(function(){
 const year=Number(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric'}).format(new Date()));
 const key='prime-year-review-dismissed-'+year;
 async function session(){try{if(!window.PrimeAuth)return;await window.PrimeAuth.waitForInitialSession();const s=await window.PrimeAuth.client.auth.getSession();return s.data&&s.data.session;}catch(e){return null;}}
 async function run(){
  if(location.pathname.includes('year-in-review')||location.pathname.startsWith('/admin')||location.pathname.includes('login')||location.pathname.includes('signup'))return;
  const tokenSession=await session();if(!tokenSession||sessionStorage.getItem(key)==='1')return;
  const token=tokenSession.access_token;const res=await fetch('/api/year-in-review?year='+year,{headers:{authorization:'Bearer '+token},cache:'no-store'});if(!res.ok)return;const d=await res.json();
  if(!d.published||d.viewed_at||d.dismissed_at)return;
  const modal=document.createElement('div');modal.id='primeYearReviewOverlay';modal.style.cssText='position:fixed!important;inset:0!important;z-index:100000!important;display:grid!important;place-items:center!important;padding:22px!important;box-sizing:border-box!important;background:rgba(7,13,28,.18)!important;-webkit-backdrop-filter:blur(10px) saturate(118%)!important;backdrop-filter:blur(10px) saturate(118%)!important';
  modal.innerHTML='<style>'+
   '#primeYearReviewOverlay .prime-year-card{position:relative;display:flex;align-items:center;gap:18px;box-sizing:border-box;width:min(100%,520px);max-height:min(82vh,620px);overflow:auto;margin:0;padding:34px 48px 30px 28px;border:1px solid rgba(49,211,162,.38);border-radius:22px;background-color:#10192B;background-image:linear-gradient(135deg,#142B3A 0%,#10192B 58%,#142B3A 100%);opacity:1;backdrop-filter:none;-webkit-backdrop-filter:none;color:#F5F8FF;font-family:Manrope,Arial,sans-serif;box-shadow:0 26px 90px rgba(0,0,0,.48),inset 0 1px 0 rgba(255,255,255,.07);animation:primeYearCardIn .24s ease-out both}'+
   '#primeYearReviewOverlay .prime-year-art{position:relative;z-index:1;display:grid;place-items:center;flex:0 0 66px;width:66px;height:66px;border:1px solid rgba(49,211,162,.3);border-radius:19px;background:rgba(49,211,162,.11);font-size:34px}'+
   '#primeYearReviewOverlay .prime-year-copy{position:relative;z-index:1;min-width:0;flex:1}'+
   '#primeYearReviewOverlay .prime-year-eyebrow{display:block;margin:0 0 8px;color:#31D3A2;font-size:10px;font-weight:850;letter-spacing:.13em;text-transform:uppercase}'+
   '#primeYearReviewOverlay h2{margin:0 0 9px;color:#FFFFFF;font-size:clamp(19px,3vw,24px);line-height:1.25;font-weight:850}'+
   '#primeYearReviewOverlay p{margin:0;color:#D4DFEA;font-size:14px;line-height:1.7}'+
   '#primeYearReviewOverlay .prime-year-view{display:block;text-align:center;margin-top:16px;padding:13px;background:#31D3A2;color:#071321;border-radius:12px;font-weight:800;text-decoration:none}'+
   '#primeYearReviewOverlay .prime-year-later{display:block;margin:10px auto 0;color:#9BAAC0;padding:8px;background:transparent;border:0;cursor:pointer}'+
   '#primeYearReviewOverlay .prime-year-close{position:absolute;z-index:3;top:12px;right:12px;display:grid;place-items:center;width:34px;height:34px;padding:0;border:1px solid rgba(255,255,255,.16);border-radius:10px;background:rgba(7,13,28,.58);color:#F5F8FF;font-size:23px;line-height:1;cursor:pointer}'+
   '@keyframes primeYearCardIn{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}'+
   '@media(max-width:600px){#primeYearReviewOverlay .prime-year-card{flex-direction:column;align-items:flex-start;gap:14px;padding:30px 22px 24px;border-radius:19px}#primeYearReviewOverlay .prime-year-art{flex-basis:48px;width:48px;height:48px;border-radius:14px;font-size:28px}#primeYearReviewOverlay h2{font-size:19px}#primeYearReviewOverlay p{font-size:13px;line-height:1.65}}'+
   '@media(prefers-reduced-motion:reduce){#primeYearReviewOverlay .prime-year-card{animation:none}}'+
   '</style>'+
   '<section class="prime-year-card" role="dialog" aria-modal="true" aria-labelledby="primeYearReviewTitle">'+
   '<button type="button" class="prime-year-close" id="primeYearReviewDismiss" aria-label="Close Year in Review">×</button>'+
   '<div class="prime-year-art" aria-hidden="true">📈</div>'+
   '<div class="prime-year-copy"><span class="prime-year-eyebrow">Your PRIME CBT learning story</span>'+
   '<h2 id="primeYearReviewTitle">Your '+year+' story is ready.</h2>'+
   '<p>See the progress you made, the courses you strengthened and the next steps waiting for you.</p>'+
   '<a class="prime-year-view" href="/year-in-review.html?year='+year+'">View my Year in Review</a>'+
   '<button type="button" class="prime-year-later" id="primeYearReviewMaybeLater">Maybe later</button></div></section>';
  document.body.appendChild(modal);const dismissYearCard=async()=>{sessionStorage.setItem(key,'1');modal.remove();try{await fetch('/api/year-in-review?year='+year,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({action:'mark_dismissed'})});}catch(e){}};modal.querySelector('#primeYearReviewDismiss').onclick=dismissYearCard;modal.querySelector('#primeYearReviewMaybeLater').onclick=dismissYearCard;
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run,{once:true});else run();
})();