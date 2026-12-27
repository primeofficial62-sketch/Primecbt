(function(){
 const year=Number(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric'}).format(new Date()));
 const key='prime-year-review-dismissed-'+year;
 async function session(){try{if(!window.PrimeAuth)return;await window.PrimeAuth.waitForInitialSession();const s=await window.PrimeAuth.client.auth.getSession();return s.data&&s.data.session;}catch(e){return null;}}
 function addLink(){if(document.getElementById('primeYearReviewProfileLink'))return;const a=document.createElement('a');a.id='primeYearReviewProfileLink';a.href='/year-in-review.html?year='+year;a.textContent='My Year in Review';a.style.cssText='display:block;margin:14px 0;padding:16px 18px;border:1px solid #273852;border-radius:16px;background:#10192B;color:#31D3A2;font-weight:800;text-decoration:none';const host=document.querySelector('main')||document.body;host.appendChild(a);}
 async function run(){
  if(location.pathname.includes('/profile'))addLink();
  if(location.pathname.includes('year-in-review')||location.pathname.startsWith('/admin')||location.pathname.includes('login')||location.pathname.includes('signup'))return;
  const tokenSession=await session();if(!tokenSession||sessionStorage.getItem(key)==='1')return;
  const token=tokenSession.access_token;const res=await fetch('/api/year-in-review?year='+year,{headers:{authorization:'Bearer '+token},cache:'no-store'});if(!res.ok)return;const d=await res.json();
  if(!d.published||d.viewed_at)return;
  const modal=document.createElement('div');modal.style.cssText='position:fixed;inset:0;z-index:99999;background:rgba(3,8,18,.88);display:grid;place-items:center;padding:20px';
  modal.innerHTML='<section style="width:min(460px,100%);background:#10192B;border:1px solid #273852;border-radius:22px;padding:26px;color:#f1f5ff;font-family:Manrope,Arial,sans-serif"><img src="/prime-cbt-mark.svg" width="42" alt="PRIME CBT"><h2 style="font-size:29px;margin:18px 0 8px">Your '+year+' story is ready.</h2><p style="color:#9BAAC0;line-height:1.6">See the progress you made, the courses you strengthened and the next steps waiting for you.</p><a href="/year-in-review.html?year='+year+'" style="display:block;text-align:center;margin-top:22px;padding:13px;background:#31D3A2;color:#071321;border-radius:12px;font-weight:800;text-decoration:none">View my Year in Review</a><button id="primeYearReviewDismiss" style="display:block;margin:14px auto 0;color:#9BAAC0;padding:8px">Maybe later</button></section>';
  document.body.appendChild(modal);modal.querySelector('#primeYearReviewDismiss').onclick=()=>{sessionStorage.setItem(key,'1');modal.remove();};
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run,{once:true});else run();
})();