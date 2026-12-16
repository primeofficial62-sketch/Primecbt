(()=>{'use strict';
const SUPABASE_URL='https://ibuqvaqlkpcqqreybiec.supabase.co';
const SUPABASE_KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
const $=id=>document.getElementById(id);
const tabs=[...document.querySelectorAll('[data-tab]')];
const copy={
 all:{eyebrow:'YOUR COMMUNITY FEED',title:'All Updates',description:'School updates, education news, opportunities and student information in one feed.',label:'YOUR FEED STARTS HERE',emptyTitle:'Your community is taking shape',emptyDescription:'New school announcements, education news, NELFUND updates, scholarships, opportunities and campus events will appear here as they are published.'},
 school:{eyebrow:'INSTITUTION UPDATES',title:'My School',description:'Information and announcements relevant to your institution.',label:'YOUR SCHOOL FEED',emptyTitle:'Your school feed is being prepared',emptyDescription:'Your institution-specific announcements, academic calendars, departmental updates and campus information will appear here when school feeds are connected.'},
 network:{eyebrow:'STUDENT CONNECTIONS',title:'Network',description:'Meet students, join communities and stay connected.',label:'STUDENT NETWORK',emptyTitle:'Your student network is coming together',emptyDescription:'Student profiles, private messages, school communities and group conversations will be introduced in the Network phase.'},
 opportunities:{eyebrow:'STUDENT OPPORTUNITIES',title:'Opportunities',description:'Scholarships, NELFUND, grants, internships and career opportunities.',label:'OPPORTUNITY CENTRE',emptyTitle:'More opportunities are on the way',emptyDescription:'Verified scholarships, NELFUND updates, grants, internships, remote jobs and student support programmes will be gathered here.'},
 events:{eyebrow:'CAMPUS ACTIVITIES',title:'Events',description:'Discover programmes, activities and events across institutions.',label:'CAMPUS EVENTS',emptyTitle:'Campus events will appear here',emptyDescription:'Matriculation ceremonies, seminars, conferences, workshops, competitions and other campus activities will be featured here.'},
 saved:{eyebrow:'YOUR BOOKMARKS',title:'Saved',description:'Keep useful announcements and opportunities close at hand.',label:'SAVED INFORMATION',emptyTitle:'Nothing saved yet',emptyDescription:'When you save a community update, it will be available here for easy access.'}
};
let currentTab='all',modalToClose=null,toastTimer=null,refreshing=false;
function toast(message){const node=$('communityToast');if(!node)return;node.textContent=message;node.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('show'),2400)}
function setTab(name,focus=false){
 if(!copy[name])return;
 currentTab=name;
 tabs.forEach(tab=>{const active=tab.dataset.tab===name;tab.classList.toggle('is-active',active);tab.setAttribute('aria-selected',String(active));if(active&&focus)tab.focus({preventScroll:true});});
 const content=copy[name];
 $('sectionEyebrow').textContent=content.eyebrow;$('sectionTitle').textContent=content.title;$('sectionDescription').textContent=content.description;
 $('emptyLabel').textContent=content.label;$('emptyTitle').textContent=content.emptyTitle;$('emptyDescription').textContent=content.emptyDescription;
 $('feedEmpty').hidden=false;
 const active=tabs.find(t=>t.dataset.tab===name);if(active)active.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest',inline:'center'});
}
function openDialog(id){const el=$(id);if(!el)return;modalToClose=document.activeElement;el.hidden=false;document.body.classList.add('community-dialog-open');const focus=el.querySelector('input,button');if(focus)focus.focus();}
function closeDialog(el){if(!el)return;el.hidden=true;document.body.classList.remove('community-dialog-open');if(modalToClose&&typeof modalToClose.focus==='function')modalToClose.focus();modalToClose=null;}
function bindDialogs(){
 $('openSearch').addEventListener('click',()=>openDialog('searchDialog'));
 $('openNotifications').addEventListener('click',()=>openDialog('notificationDialog'));
 document.querySelectorAll('[data-close-dialog]').forEach(btn=>btn.addEventListener('click',()=>closeDialog(btn.closest('.community-modal-backdrop'))));
 document.querySelectorAll('.community-modal-backdrop').forEach(backdrop=>backdrop.addEventListener('click',event=>{if(event.target===backdrop)closeDialog(backdrop)}));
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){const open=document.querySelector('.community-modal-backdrop:not([hidden])');if(open)closeDialog(open)}});
 $('communitySearchInput').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();toast('Search will activate when community updates are connected.')}});
 document.querySelectorAll('.community-search-suggestions b').forEach(chip=>chip.addEventListener('click',()=>{$('communitySearchInput').value=chip.textContent;$('communitySearchInput').focus();}));
}
function refreshFeed(){
 if(refreshing)return;refreshing=true;const button=$('refreshFeed');button.classList.add('is-refreshing');button.disabled=true;
 window.setTimeout(()=>{button.classList.remove('is-refreshing');button.disabled=false;refreshing=false;toast('Community feed is ready. Updates will appear as publishing is enabled.');},700);
}
async function initialiseAuth(){
 if(!window.supabase||typeof window.supabase.createClient!=='function'){toast('Community could not connect. Refresh the page to try again.');return}
 const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
 const {data,error}=await db.auth.getSession();
 if(error||!data?.session){const next=location.pathname+location.search;location.replace('auth.html?mode=login&next='+encodeURIComponent(next));return}
}
function init(){
 tabs.forEach(tab=>tab.addEventListener('click',()=>setTab(tab.dataset.tab)));
 tabs.forEach((tab,index)=>tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();let next=index;if(event.key==='ArrowLeft')next=(index-1+tabs.length)%tabs.length;if(event.key==='ArrowRight')next=(index+1)%tabs.length;if(event.key==='Home')next=0;if(event.key==='End')next=tabs.length-1;setTab(tabs[next].dataset.tab,true);}));
 bindDialogs();$('refreshFeed').addEventListener('click',refreshFeed);
 let startY=0,startX=0;const scroller=$('communityMain');
 scroller.addEventListener('touchstart',event=>{if(window.scrollY<=2){startY=event.touches[0].clientY;startX=event.touches[0].clientX;}},{passive:true});
 scroller.addEventListener('touchend',event=>{if(!startY)return;const dy=event.changedTouches[0].clientY-startY,dx=event.changedTouches[0].clientX-startX;if(dy>90&&Math.abs(dx)<55&&window.scrollY<=2)refreshFeed();startY=0;startX=0;},{passive:true});
 setTab('all');initialiseAuth().catch(error=>{console.error('[community] auth check failed',error);toast('Could not verify your session. Please refresh.');});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();