(function(){
 const $=id=>document.getElementById(id);
 const params=new URLSearchParams(location.search);
 const year=Number(params.get('year'))||Number(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric'}).format(new Date()));
 const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=v=>Number(v||0).toLocaleString('en-NG');
 function rows(items,labelKey,valueKey){return Array.isArray(items)&&items.length?items.map(x=>'<div class="yr-row"><span>'+esc(x[labelKey])+'</span><b>'+esc(x[valueKey])+'</b></div>').join():'<p class="yr-small">No recorded activity yet.</p>';}
 async function start(){
  try{
   if(!window.PrimeAuth)throw new Error('Sign-in service is unavailable. Reload the page.');
   await window.PrimeAuth.waitForInitialSession();
   const session=window.PrimeAuth.client.auth.getSession?await window.PrimeAuth.client.auth.getSession():null;
   const token=session&&session.data&&session.data.session&&session.data.session.access_token;
   if(!token)throw new Error('Please sign in to view your Year in Review.');
   const res=await fetch('/api/year-in-review?year='+year,{headers:{authorization:'Bearer '+token},cache:'no-store'});
   const data=await res.json();if(!res.ok)throw new Error(data.error||'Could not load your review.');
   $('yrConsent').hidden=false;$('yrConsentToggle').checked=!!(data.visibility&&data.visibility.allow_public_recognition);
   $('yrConsentSave').addEventListener('click',async()=>{try{$('yrConsentStatus').textContent='Saving…';const saved=await fetch('/api/year-in-review?year='+year,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({action:'visibility_set',allow:$('yrConsentToggle').checked})});const out=await saved.json();if(!saved.ok)throw new Error(out.error||'Could not save preference.');$('yrConsentStatus').textContent='Preference saved.';}catch(e){$('yrConsentStatus').textContent=e.message;}});
   const awardRes=await fetch('/api/year-in-review?year='+year+'&award=1',{headers:{authorization:'Bearer '+token},cache:'no-store'});
   if(awardRes.ok){const award=await awardRes.json();if(award&&award.published){$('yrAward').hidden=false;$('yrAwardYear').textContent=year;$('yrAwardWinner').textContent=award.winner?'Student of the Year: '+award.winner.name+(award.winner.department?' · '+award.winner.department:''):'The Student of the Year has been announced privately.';$('yrAwardTop10').innerHTML=(award.top10||[]).map(x=>'<div class="yr-row"><span>#'+esc(x.rank)+' · '+esc(x.name)+'</span><b>'+esc(x.score)+'</b></div>').join('');}}
   if(!data.published){$('yrLoading').textContent='Your Year in Review has not been published yet. You can still set your public-recognition preference above.';return;}
   const p=data.payload||{};
   $('yrSubtitle').textContent='PRIME CBT · '+year+' Year in Review';
   $('yrLoading').hidden=true;$('yrContent').hidden=false;
   $('yrContent').innerHTML='<p class="yr-message">'+esc(p.message||'Your learning story is ready to begin.')+'</p>'+
    '<div class="yr-grid" style="margin-top:20px">'+
    [['Tests completed',p.tests_completed],['Average score',p.average_score==null?'—':p.average_score+'%'],['Best score',p.best_score==null?'—':p.best_score+'%'],['Questions answered',p.questions_answered],['Active study days',p.active_study_days],['Longest study streak',p.longest_study_streak],['PDFs opened',p.pdfs_opened],['PDF pages read',p.pdf_pages_read],['Lessons completed',p.lessons_completed],['Check-in days',p.checkin_days],['Revision tasks',p.revision_tasks_completed],['Revision reviews',p.revision_cards_reviewed],['Revision cards created',p.revision_cards_created],['Study plans created',p.study_plans_created],['Improvement',p.improvement_points==null?'—':(p.improvement_points>0?'+':'')+p.improvement_points+' pts']].map(x=>'<div class="yr-stat"><b>'+esc(x[1]==null?'0':x[1])+'</b><span>'+esc(x[0])+'</span></div>').join('')+'</div>'+
    '<div class="yr-card"><h2>Courses where you performed strongest</h2><div class="yr-list">'+rows(p.strongest_courses,'course','average_score')+'</div></div>'+
    '<div class="yr-card"><h2>Topics to strengthen next</h2><div class="yr-list">'+rows(p.weak_topics,'topic','accuracy')+'</div></div>'+
    '<div class="yr-card"><h2>Your next chapter</h2><div class="yr-list">'+(p.next_year_goals||[]).map(x=>'<div class="yr-row"><span>'+esc(x)+'</span></div>').join('')+'</div><p class="yr-small" style="margin-top:12px">Only activity recorded by PRIME CBT is included. Missing data is not estimated.</p><div class="yr-actions"><button class="yr-btn" id="yrShare">Save share card</button><button class="yr-btn alt" id="yrPdf">Save as PDF</button><button class="yr-btn alt" id="yrBack">Back to Profile</button></div></div>';
   await fetch('/api/year-in-review?year='+year,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({action:'mark_viewed'})});
   $('yrShare').addEventListener('click',()=>shareCard(p,year));$('yrPdf').addEventListener('click',()=>window.print());$('yrBack').addEventListener('click',()=>location.href='/profile');
  }catch(e){$('yrLoading').hidden=true;$('yrError').hidden=false;$('yrError').textContent=e.message||'Unable to load your review.';}
 }
 function shareCard(p,y){
  const c=document.createElement('canvas');c.width=1200;c.height=1500;const x=c.getContext('2d');
  x.fillStyle='#070D1C';x.fillRect(0,0,c.width,c.height);x.fillStyle='#10192B';x.fillRect(60,60,1080,1380);
  x.fillStyle='#31D3A2';x.font='bold 44px Arial';x.fillText('PRIME CBT',110,160);
  x.fillStyle='#F1F5FF';x.font='bold 78px Arial';x.fillText('MY YEAR IN',110,310);x.fillText('REVIEW '+y,110,405);
  x.fillStyle='#31D3A2';x.font='bold 92px Arial';x.fillText(fmt(p.tests_completed),110,610);
  x.fillStyle='#F1F5FF';x.font='34px Arial';x.fillText('completed tests',110,665);
  const stats=[['Average score',p.average_score==null?'—':p.average_score+'%'],['Best score',p.best_score==null?'—':p.best_score+'%'],['Active study days',fmt(p.active_study_days)],['Questions answered',fmt(p.questions_answered)]];
  stats.forEach((s,i)=>{const yy=800+i*120;x.fillStyle='#9BAAC0';x.font='28px Arial';x.fillText(s[0],110,yy);x.fillStyle='#F1F5FF';x.font='bold 38px Arial';x.fillText(s[1],680,yy);});
  x.fillStyle='#9BAAC0';x.font='25px Arial';x.fillText('Your effort. Your progress. Your next chapter.',110,1330);
  const a=document.createElement('a');a.download='PRIME-CBT-Year-in-Review-'+y+'.png';a.href=c.toDataURL('image/png');a.click();
 }
 start();
})();