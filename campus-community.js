(()=>{'use strict';
const URL='https://ibuqvaqlkpcqqreybiec.supabase.co';
const KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
const db=window.supabase.createClient(URL,KEY);
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials=v=>String(v||'Student').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'S';
const fmt=v=>new Date(v).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const day=v=>new Date(v).toLocaleDateString([],{weekday:'long',month:'short',day:'numeric'});
let me=null,channel=null,busy=false;
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2600)}
function scrollBottom(){const area=$('messagesArea');requestAnimationFrame(()=>area.scrollTop=area.scrollHeight)}
function avatar(profile){const name=profile?.full_name||'Student';return profile?.avatar_url?'<span class="chat-avatar"><img src="'+esc(profile.avatar_url)+'" alt=""></span>':'<span class="chat-avatar">'+esc(initials(name))+'</span>'}
async function loadMessages(keepPosition=false){
 const area=$('messagesArea'),wasNearBottom=area.scrollHeight-area.scrollTop-area.clientHeight<100;
 $('messagesState').hidden=false;$('messagesState').textContent='Loading campus conversation…';
 const {data,error}=await db.from('connect_campus_messages').select('id,sender_id,body,created_at').order('created_at',{ascending:true}).limit(250);
 if(error){$('messagesState').textContent='The campus conversation could not load. Tap refresh to try again.';toast('Could not load campus messages.');return}
 const rows=data||[];
 if(!rows.length){$('messagesState').textContent='No messages yet. Start the conversation with your classmates.';$('messagesState').hidden=false;$('messageList').replaceChildren();return}
 $('messagesState').hidden=true;
 const ids=[...new Set(rows.map(x=>x.sender_id))];
 const {data:profiles}=await db.from('student_public_profiles').select('id,full_name,avatar_url,department,level').in('id',ids);
 const byId=Object.fromEntries((profiles||[]).map(p=>[p.id,p]));
 const list=$('messageList');list.replaceChildren();let lastDay='';
 rows.forEach(m=>{
  const stamp=day(m.created_at);
  if(stamp!==lastDay){const sep=document.createElement('div');sep.className='day-divider';sep.textContent=stamp;list.append(sep);lastDay=stamp}
  const person=byId[m.sender_id]||{};const name=person.full_name||'PRIME CBT Student';const mine=m.sender_id===me.id;
  const row=document.createElement('article');row.className='chat-line'+(mine?' mine':'');
  row.innerHTML=avatar(person)+'<div class="chat-content">'+(mine?'':'<div class="chat-author">'+esc(name)+'</div>')+'<div class="chat-bubble">'+esc(m.body)+'<time class="chat-meta">'+esc(fmt(m.created_at))+(mine?' · You':'')+'</time></div></div>';
  list.append(row);
 });
 if(!keepPosition||wasNearBottom)scrollBottom();
}
async function sendMessage(event){
 event.preventDefault();if(busy)return;const field=$('messageText'),body=field.value.trim();if(!body)return;
 busy=true;$('sendButton').disabled=true;
 const {error}=await db.from('connect_campus_messages').insert({sender_id:me.id,body});
 busy=false;$('sendButton').disabled=false;
 if(error){toast('Message not sent. Please try again.');return}
 field.value='';field.style.height='auto';await loadMessages();
}
async function init(){
 const {data,error}=await db.auth.getSession();
 if(error||!data?.session){location.replace('auth.html?mode=login&next='+encodeURIComponent('campus-community.html'));return}
 me=data.session.user;
 const {data:access,error:accessError}=await db.rpc('connect_access_status');
 if(accessError||!access||access.can_access!==true){location.replace('home.html?feature=connect-unavailable');return}
 const {data:profile}=await db.from('student_public_profiles').select('full_name').eq('id',me.id).maybeSingle();
 $('railIdentity').textContent=profile?.full_name||me.user_metadata?.full_name||me.email||'Signed in to PRIME CBT';
 await loadMessages();
 $('messageForm').addEventListener('submit',sendMessage);
 $('refreshMessages').addEventListener('click',()=>loadMessages());
 const field=$('messageText');field.addEventListener('input',()=>{field.style.height='auto';field.style.height=Math.min(field.scrollHeight,130)+'px'});
 if(channel)db.removeChannel(channel);
 channel=db.channel('prime-campus-community-chat').on('postgres_changes',{event:'INSERT',schema:'public',table:'connect_campus_messages'},()=>{if(!document.hidden)loadMessages(true)}).subscribe();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadMessages(true)});
}
document.addEventListener('DOMContentLoaded',()=>init().catch(error=>{console.error('[campus-community]',error);$('messagesState').textContent='Something went wrong loading Campus Community. Refresh the page to try again.'}));
})();