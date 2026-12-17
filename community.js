(()=>{'use strict';
const SUPABASE_URL='https://ibuqvaqlkpcqqreybiec.supabase.co';
const SUPABASE_KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
const $=id=>document.getElementById(id);
const tabs=[...document.querySelectorAll('[data-tab]')];
const copy={
 all:{eyebrow:'YOUR COMMUNITY FEED',title:'All Updates',description:'Published school updates, opportunities and campus events in one feed.',label:'YOUR FEED STARTS HERE',emptyTitle:'No updates published yet',emptyDescription:'When the PRIME team publishes a school update, opportunity or event, it will appear here.'},
 school:{eyebrow:'SCHOOL UPDATES',title:'My School',description:'Campus notices and academic information published for students.',label:'SCHOOL FEED',emptyTitle:'No school updates yet',emptyDescription:'School notices will appear here when they are published.'},
 network:{eyebrow:'STUDENT CONNECTIONS',title:'Network',description:'Student connections and conversations.',label:'STUDENT NETWORK',emptyTitle:'Student networking is coming next',emptyDescription:'Profiles, student connections and group conversations will be introduced in a later Community phase.'},
 opportunities:{eyebrow:'STUDENT OPPORTUNITIES',title:'Opportunities',description:'Scholarships, grants, internships, jobs and student support programmes.',label:'OPPORTUNITY CENTRE',emptyTitle:'No opportunities published yet',emptyDescription:'Verified opportunities will appear here when the PRIME team publishes them.'},
 events:{eyebrow:'CAMPUS ACTIVITIES',title:'Events',description:'Discover upcoming programmes and events.',label:'CAMPUS EVENTS',emptyTitle:'No upcoming events',emptyDescription:'Published campus events will appear here with their dates, venues and registration links.'},
 saved:{eyebrow:'YOUR BOOKMARKS',title:'Saved',description:'Keep useful community information close at hand.',label:'SAVED INFORMATION',emptyTitle:'Saved posts are coming next',emptyDescription:'A synced bookmark feature will be added in a later Community phase.'}
};
let currentTab='all',modalToClose=null,toastTimer=null,refreshing=false,db=null,session=null,posts=[],events=[],channel=null,searchTerm='',mySchoolId=null;
function toast(message){const node=$('communityToast');if(!node)return;node.textContent=message;node.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('show'),2600)}
function textNode(tag,cls,value){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=String(value??'');return el}
function safeUrl(value){try{const u=new URL(String(value||''),location.href);return ['https:','http:'].includes(u.protocol)?u.href:''}catch(e){return''}}
function dateLabel(value,withTime){const d=new Date(value);if(!Number.isFinite(d.getTime()))return'';return d.toLocaleString([],withTime?{dateStyle:'medium',timeStyle:'short'}:{dateStyle:'medium'})}
function categoryKey(value){return String(value||'').toLowerCase()}
function matchesTab(item,tab){
 const category=categoryKey([item.category,item.event_type,item.source_tag,...(Array.isArray(item.content_tags)?item.content_tags:[])].filter(Boolean).join(' '));
 if(tab==='school')return item.audience_scope==='global'||(item.audience_scope==='school'&&String(item.school_id||'')===String(mySchoolId||''));
 if(tab==='opportunities')return /opportun|scholar|grant|intern|job|career|nelfund|bursar|fellow/.test(category);
 if(tab==='events')return item.kind==='event'||/event|seminar|workshop|conference|competition/.test(category);
 return true;
}
function cardFor(item){
 const card=document.createElement('article');card.className='community-post-card';
 const meta=document.createElement('div');meta.className='community-post-meta';
 meta.append(textNode('span','community-post-category',item.category||item.event_type||'Community update'));
 meta.append(textNode('span','community-post-source',item.source_tag||'PRIME CBT'));
 meta.append(textNode('time','community-post-date',dateLabel(item.starts_at||item.created_at,item.kind==='event')));
 card.append(meta);card.append(textNode('h3','community-post-title',item.title));
 const image=safeUrl(item.image_url);
 if(image){const img=document.createElement('img');img.className='community-post-image';img.src=image;img.alt=item.title||'Community update';img.loading='lazy';img.referrerPolicy='no-referrer';card.append(img);}
 const fullText=String(item.body||item.description||'').trim();
 if(fullText){const words=fullText.split(/\s+/);const excerpt=words.length>42?words.slice(0,42).join(' ')+'…':fullText;card.append(textNode('p','community-post-body community-post-excerpt',excerpt));}
 if(Array.isArray(item.content_tags)&&item.content_tags.length){const tags=textNode('div','community-content-tags','');item.content_tags.slice(0,5).forEach(tag=>tags.append(textNode('span','community-content-tag',tag)));card.append(tags);}
 if(item.kind==='event'){const details=document.createElement('div');details.className='community-event-details';if(item.starts_at)details.append(textNode('span','','When: '+dateLabel(item.starts_at,true)));if(item.venue)details.append(textNode('span','','Venue: '+item.venue));card.append(details);}
 const read=document.createElement('a');read.className='community-read-more';read.href='community-read.html?type='+encodeURIComponent(item.kind)+'&id='+encodeURIComponent(item.id);read.textContent='See more';read.rel='noopener noreferrer';read.setAttribute('aria-label','Read full '+(item.kind==='event'?'event':'post')+': '+item.title);
 read.addEventListener('click',()=>{try{sessionStorage.setItem('primeCommunityReturn',JSON.stringify({scrollY:window.scrollY,tab:currentTab}));}catch(e){}});
 card.append(read);return card;
}

function setTab(name,focus=false){
 if(!copy[name])return;currentTab=name;
 tabs.forEach(tab=>{const active=tab.dataset.tab===name;tab.classList.toggle('is-active',active);tab.setAttribute('aria-selected',String(active));if(active&&focus)tab.focus({preventScroll:true});});
 const content=copy[name];
 $('sectionEyebrow').textContent=content.eyebrow;$('sectionTitle').textContent=content.title;$('sectionDescription').textContent=content.description;
 $('emptyLabel').textContent=content.label;$('emptyTitle').textContent=content.emptyTitle;$('emptyDescription').textContent=content.emptyDescription;
 renderFeed();
 const active=tabs.find(t=>t.dataset.tab===name);if(active)active.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest',inline:'center'});
}
function renderFeed(){
 const host=$('feedList');if(!host)return;host.replaceChildren();
 const rows=[...posts.map(p=>({...p,kind:'post'})),...events.map(e=>({...e,kind:'event',body:e.description,category:e.event_type}))];
 const q=searchTerm.trim().toLowerCase();
 const filtered=rows.filter(item=>(currentTab==='network'||currentTab==='saved')?false:matchesTab(item,currentTab))
  .filter(item=>!q||[item.title,item.body,item.description,item.category,item.event_type,item.source_tag,...(Array.isArray(item.content_tags)?item.content_tags:[]),item.venue].some(v=>String(v||'').toLowerCase().includes(q)))
  .sort((a,b)=>new Date(b.starts_at||b.created_at||0)-new Date(a.starts_at||a.created_at||0));
 filtered.forEach(item=>host.append(cardFor(item)));
 $('feedEmpty').hidden=filtered.length>0;
 host.hidden=filtered.length===0;
}
async function loadFeed(){
 if(!db||!session)return;
 $('feedLoading').hidden=false;$('feedEmpty').hidden=true;$('feedList').hidden=true;
 const now=new Date().toISOString();
 const [postResult,eventResult]=await Promise.all([
  db.from('connect_campus_posts').select('id,title,body,image_url,category,created_by,created_at,updated_at,audience_scope,school_id,source_tag,content_tags').eq('is_published',true).order('created_at',{ascending:false}).limit(100),
  db.from('connect_campus_events').select('id,title,description,event_type,starts_at,ends_at,venue,image_url,registration_url,created_by,created_at,audience_scope,school_id,source_tag,content_tags').eq('is_published',true).gte('starts_at',now).order('starts_at',{ascending:true}).limit(100)
 ]);
 $('feedLoading').hidden=true;
 if(postResult.error||eventResult.error){
  $('feedList').hidden=true;$('feedEmpty').hidden=false;
  $('emptyTitle').textContent='Community updates could not load';
  $('emptyDescription').textContent=(postResult.error||eventResult.error).message||'Check your connection and try again.';
  toast('Could not load the Community feed.');return;
 }
 posts=postResult.data||[];events=eventResult.data||[];
 let restoreState=null;try{restoreState=JSON.parse(sessionStorage.getItem('primeCommunityReturn')||'null');}catch(e){}
 if(restoreState&&copy[restoreState.tab])currentTab=restoreState.tab;
 setTab(currentTab);
 if(restoreState){sessionStorage.removeItem('primeCommunityReturn');requestAnimationFrame(()=>window.scrollTo(0,Math.max(0,Number(restoreState.scrollY)||0)));}
}
function openDialog(id){const el=$(id);if(!el)return;modalToClose=document.activeElement;el.hidden=false;document.body.classList.add('community-dialog-open');const focus=el.querySelector('input,button');if(focus)focus.focus();}
function closeDialog(el){if(!el)return;el.hidden=true;document.body.classList.remove('community-dialog-open');if(modalToClose&&typeof modalToClose.focus==='function')modalToClose.focus();modalToClose=null;}
function bindDialogs(){
 $('openSearch').addEventListener('click',()=>openDialog('searchDialog'));
 $('openNotifications').addEventListener('click',()=>openDialog('notificationDialog'));
 document.querySelectorAll('[data-close-dialog]').forEach(btn=>btn.addEventListener('click',()=>closeDialog(btn.closest('.community-modal-backdrop'))));
 document.querySelectorAll('.community-modal-backdrop').forEach(backdrop=>backdrop.addEventListener('click',event=>{if(event.target===backdrop)closeDialog(backdrop)}));
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){const open=document.querySelector('.community-modal-backdrop:not([hidden])');if(open)closeDialog(open)}});
 $('communitySearchInput').addEventListener('input',event=>{searchTerm=event.target.value;renderFeed();$('searchHint').textContent=searchTerm?'Showing matching published updates.':'Search published school updates, opportunities and events.';});
 document.querySelectorAll('.community-search-suggestions b').forEach(chip=>chip.addEventListener('click',()=>{$('communitySearchInput').value=chip.textContent;searchTerm=chip.textContent;renderFeed();$('searchHint').textContent='Showing matching published updates.';}));
}
async function refreshFeed(){
 if(refreshing)return;refreshing=true;const button=$('refreshFeed');button.classList.add('is-refreshing');button.disabled=true;
 try{await loadFeed();toast('Community feed refreshed.')}finally{button.classList.remove('is-refreshing');button.disabled=false;refreshing=false;}
}
async function initialiseAuth(){
 if(!window.supabase||typeof window.supabase.createClient!=='function'){toast('Community could not connect. Refresh the page to try again.');return}
 db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
 const {data,error}=await db.auth.getSession();
 if(error||!data?.session){const next=location.pathname+location.search;location.replace('auth.html?mode=login&next='+encodeURIComponent(next));return}
 session=data.session;
 const profileResult=await db.from('profiles').select('school_id').eq('id',session.user.id).maybeSingle();
 if(profileResult.error)console.warn('[community] institution lookup failed',profileResult.error.message);
 mySchoolId=profileResult.data?.school_id||null;
 if(!mySchoolId){copy.school.emptyDescription='Your account is not linked to an institution yet. Global updates will still appear here; select your institution in your profile to receive school-specific posts.';}
 await loadFeed();
 channel=db.channel('prime-community-published-feed')
  .on('postgres_changes',{event:'*',schema:'public',table:'connect_campus_posts'},()=>{if(!document.hidden)loadFeed()})
  .on('postgres_changes',{event:'*',schema:'public',table:'connect_campus_events'},()=>{if(!document.hidden)loadFeed()})
  .subscribe();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadFeed()});
}
function init(){
 tabs.forEach(tab=>tab.addEventListener('click',()=>setTab(tab.dataset.tab)));
 tabs.forEach((tab,index)=>tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();let next=index;if(event.key==='ArrowLeft')next=(index-1+tabs.length)%tabs.length;if(event.key==='ArrowRight')next=(index+1)%tabs.length;if(event.key==='Home')next=0;if(event.key==='End')next=tabs.length-1;setTab(tabs[next].dataset.tab,true);}));
 bindDialogs();$('refreshFeed').addEventListener('click',refreshFeed);
 let startY=0,startX=0;const scroller=$('communityMain');
 scroller.addEventListener('touchstart',event=>{if(window.scrollY<=2){startY=event.touches[0].clientY;startX=event.touches[0].clientX;}},{passive:true});
 scroller.addEventListener('touchend',event=>{if(!startY)return;const dy=event.changedTouches[0].clientY-startY,dx=event.changedTouches[0].clientX-startX;if(dy>90&&Math.abs(dx)<55&&window.scrollY<=2)refreshFeed();startY=0;startX=0;},{passive:true});
 setTab('all');initialiseAuth().catch(error=>{console.error('[community] initialisation failed',error);toast('Could not connect to the Community feed. Please refresh.');});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();