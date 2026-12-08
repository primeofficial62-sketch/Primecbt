(()=>{'use strict';
const URL='https://ibuqvaqlkpcqqreybiec.supabase.co';
const KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
const db=window.supabase.createClient(URL,KEY);
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials=v=>String(v||'Student').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'S';
const fmt=v=>new Date(v).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const day=v=>new Date(v).toLocaleDateString([],{weekday:'long',month:'short',day:'numeric'});
let me=null,channel=null,busy=false,activeGroup=null,groupMode=false;
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2600)}
function setViewportHeight(){const h=window.visualViewport?.height||window.innerHeight;document.documentElement.style.setProperty('--app-height',h+'px');}
function scrollBottom(){const area=$('messagesArea');requestAnimationFrame(()=>area.scrollTop=area.scrollHeight)}
function avatar(profile){const name=profile?.full_name||'Student';return profile?.avatar_url?'<span class="chat-avatar"><img src="'+esc(profile.avatar_url)+'" alt=""></span>':'<span class="chat-avatar">'+esc(initials(name))+'</span>'}
async function loadMessages(keepPosition=false){
 const area=$('messagesArea'),wasNearBottom=area.scrollHeight-area.scrollTop-area.clientHeight<100;
 $('messagesState').hidden=false;$('messagesState').textContent='Loading conversation…';
 let rows=[],error=null;
 if(groupMode){
  const res=await db.from('connect_group_messages').select('id,author_id,body,created_at').eq('group_id',activeGroup.id).order('created_at',{ascending:true}).limit(300);
  rows=res.data||[];error=res.error;
 }else{
  const res=await db.from('connect_campus_messages').select('id,sender_id,body,created_at').order('created_at',{ascending:true}).limit(500);
  rows=res.data||[];error=res.error;
 }
 if(error){$('messagesState').textContent='The conversation could not load. Tap refresh to try again.';toast('Could not load messages.');return}
 if(!rows.length){$('messagesState').textContent='No messages yet. Start the conversation with your classmates.';$('messagesState').hidden=false;$('messageList').replaceChildren();return}
 $('messagesState').hidden=true;
 const ids=[...new Set(rows.map(x=>groupMode?x.author_id:x.sender_id))];
 const {data:profiles}=await db.from('student_public_profiles').select('id,full_name,avatar_url,department,level').in('id',ids);
 const byId=Object.fromEntries((profiles||[]).map(p=>[p.id,p]));
 const list=$('messageList');list.replaceChildren();let lastDay='';
 rows.forEach(m=>{
  const stamp=day(m.created_at);
  if(stamp!==lastDay){const sep=document.createElement('div');sep.className='day-divider';sep.textContent=stamp;list.append(sep);lastDay=stamp}
  const person=byId[groupMode?m.author_id:m.sender_id]||{};const name=person.full_name||'PRIME CBT Student';const mine=(groupMode?m.author_id:m.sender_id)===me.id;
  const row=document.createElement('article');row.className='chat-line'+(mine?' mine':'');
  row.innerHTML=avatar(person)+'<div class="chat-content">'+(mine?'':'<div class="chat-author">'+esc(name)+'</div>')+'<div class="chat-bubble">'+esc(m.body)+'<time class="chat-meta">'+esc(fmt(m.created_at))+(mine?' · You':'')+'</time></div></div>';
  list.append(row);
 });
 if(!keepPosition||wasNearBottom)scrollBottom();
}
async function sendMessage(event){
 event.preventDefault();if(busy)return;const field=$('messageText'),body=field.value.trim();if(!body)return;
 busy=true;$('sendButton').disabled=true;
 const res=groupMode
  ?await db.from('connect_group_messages').insert({group_id:activeGroup.id,author_id:me.id,body})
  :await db.from('connect_campus_messages').insert({sender_id:me.id,body});
 busy=false;$('sendButton').disabled=false;
 if(res.error){toast('Message not sent. Please try again.');return}
 field.value='';field.style.height='auto';await loadMessages();
}
async function openGroup(id){
 const {data,error}=await db.from('connect_groups').select('id,name,description,course').eq('id',id).maybeSingle();
 if(error||!data){toast('This study community is unavailable.');location.replace('connect.html?view=communities#groups');return false}
 activeGroup=data;groupMode=true;
 const {data:membership,error:memberError}=await db.from('connect_group_members').select('group_id').eq('group_id',id).eq('user_id',me.id).maybeSingle();
 if(memberError){toast('Could not check your membership.');return false}
 if(!membership){
  const joined=await db.from('connect_group_members').insert({group_id:id,user_id:me.id});
  if(joined.error){toast('Could not join this study community.');return false}
 }
 $('roomTitle').textContent=data.name;
 $('roomSubtitle').textContent=[data.course,'Study community chat'].filter(Boolean).join(' · ');
 $('roomNoticeText').textContent=data.description||'You are in the '+data.name+' study community. Share questions, resources and updates with members.';
 $('messageText').placeholder='Message '+data.name+'…';
 $('railIdentity').textContent='Study community';
 return true;
}
async function init(){
 setViewportHeight();
 window.addEventListener('resize',setViewportHeight);
 window.visualViewport?.addEventListener('resize',setViewportHeight);
 window.visualViewport?.addEventListener('scroll',setViewportHeight);
 const {data,error}=await db.auth.getSession();
 if(error||!data?.session){location.replace('auth.html?mode=login&next='+encodeURIComponent(location.pathname+location.search));return}
 me=data.session.user;
 const {data:access,error:accessError}=await db.rpc('connect_access_status');
 if(accessError||!access||access.can_access!==true){location.replace('home.html?feature=connect-unavailable');return}
 const params=new URLSearchParams(location.search),groupId=params.get('group');
 if(groupId){const ok=await openGroup(groupId);if(!ok)return}
 else{
  const {data:profile}=await db.from('student_public_profiles').select('full_name').eq('id',me.id).maybeSingle();
  $('railIdentity').textContent=profile?.full_name||me.user_metadata?.full_name||me.email||'Signed in to PRIME CBT';
 }
 if(groupMode){
  $('roomTitle').textContent=activeGroup.name;
  $('roomAvatar').textContent='▦';
  $('communityLabel').textContent='Study Community';
  $('mobileBack').href='connect.html?view=communities#groups';
  $('desktopStudyLink').href='connect.html?view=communities#groups';
 }
 await loadMessages();
 $('messageForm').addEventListener('submit',sendMessage);
 $('refreshMessages').addEventListener('click',()=>loadMessages());
 const field=$('messageText');
 field.addEventListener('input',()=>{field.style.height='auto';field.style.height=Math.min(field.scrollHeight,130)+'px'});
 field.addEventListener('focus',()=>setTimeout(()=>{setViewportHeight();field.scrollIntoView({block:'nearest'})},180));
 if(channel)db.removeChannel(channel);
 const table=groupMode?'connect_group_messages':'connect_campus_messages';
 let builder=db.channel('prime-campus-community-chat'+(groupMode?'-'+activeGroup.id:'')).on('postgres_changes',{event:'INSERT',schema:'public',table, ...(groupMode?{filter:'group_id=eq.'+activeGroup.id}:{})},()=>{if(!document.hidden)loadMessages(true)});
 channel=builder.subscribe();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadMessages(true)});
}
document.addEventListener('DOMContentLoaded',()=>init().catch(error=>{console.error('[campus-community]',error);$('messagesState').textContent='Something went wrong loading this community. Refresh the page to try again.'}));
})();