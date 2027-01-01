(()=>{'use strict';
const $=id=>document.getElementById(id);let db=null;
async function connectRequest(action,payload={}){
 const auth=window.PrimeAuth?.client||window.supabaseClient;
 if(!auth)throw new Error('Secure sign-in is unavailable. Please reload Community.');
 const {data,error}=await auth.auth.getSession();if(error)throw error;
 const token=data?.session?.access_token;if(!token)throw new Error('Your session has expired. Please sign in again.');
 const response=await fetch('/api/connect',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
 const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Connect request failed.');return result;
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials=s=>String(s||'Student').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'S';
const stamp=s=>{const d=new Date(s);return Number.isNaN(d.getTime())?'':d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})};
const day=s=>new Date(s).toLocaleDateString([],{weekday:'long',month:'short',day:'numeric'});
let groupMembersOffset=0,groupMembersTotal=0,groupMembersLoading=false;
let connectInitStarted=false,me=null,isSuperAdmin=false,canManageActiveGroup=false,voicePointerHeld=false,voicePermissionPending=false,voiceLockReleasePending=false,ignoreVoiceClick=false,recordStartedAt=0,messageLoadSeq=0,pendingMentions=[],pendingMentionLabels={},attachmentPreviewUrl=null,typingTimer=null,mentionSearchTimer=null,showOnline=true,groupSearchTimer=null,focusMessageId=null,groups=[],dmContacts=[],active=null,chatChannel=null,searchTimer=null,loading=false,connectAccessChecked=false,connectAccessAllowed=false,connectDataLoaded=false,connectDataPromise=null,directoryOffset=0,directoryHasMore=false,directoryQuery='',directoryLoading=false,directoryReloadPending=false,replyTarget=null,pendingFile=null,mediaRecorder=null,recordChunks=[],recordStream=null,recordLocked=false,recordCancelled=false,recordStartX=0,recordStartY=0,voicePreviewUrl=null,memberSearchTimer=null,memberSearchResults=[],memberSearchOffset=0,memberSearchTotal=0,memberSearchHasMore=false,previewSpeedIndex=0;
function toast(s){const n=$('communityToast');if(!n)return;n.textContent=s;n.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>n.classList.remove('show'),2500)}
function avatarSrc(value){const raw=String(value||'').trim();if(/^https?:\/\//i.test(raw)||raw.startsWith('/')||raw.startsWith('data:'))return raw;return ''}
function imageNode(url,cls,name){const wrap=document.createElement('span');wrap.className=cls;url=avatarSrc(url);if(url){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';img.decoding='async';img.onerror=()=>{wrap.textContent=initials(name)};wrap.append(img)}else wrap.textContent=initials(name);return wrap}
function setConnectInbox(view){
 const groups=view==='groups',messages=view==='messages',discover=view==='discover';
 $('connectGroupsSection').hidden=!groups;
 $('connectDmsSection').hidden=!messages;
 $('connectDiscoverSection').hidden=!discover;
 [['connectGroupsTab',groups],['connectMessagesTab',messages],['connectDiscoverTab',discover]].forEach(([id,on])=>{$(id).classList.toggle('is-active',on);$(id).setAttribute('aria-selected',String(on))});
 if(discover)loadDiscoverGroups().catch(e=>{console.warn('[Connect discover]',e);$('connectDiscoverState').textContent='Could not load public groups.';$('connectDiscoverState').hidden=false});
}
async function loadDiscoverGroups(){
 const host=$('connectDiscoverList'),state=$('connectDiscoverState');state.hidden=false;state.textContent='Finding public groups…';
 const result=await connectRequest('list_groups');const rows=(result.data||[]).filter(g=>g.visibility==='public'&&!g.member_role&&g.owner_id!==me.id);
 host.replaceChildren();rows.forEach(g=>{const card=document.createElement('article');card.className='connect-discover-card';const top=document.createElement('div');top.className='connect-discover-card-top';top.append(imageNode(g.cover_image_url,'connect-group-avatar',g.name));const meta=document.createElement('div');meta.className='connect-discover-card-copy';const title=document.createElement('strong');title.textContent=g.name;const desc=document.createElement('span');desc.textContent=g.description||g.course||'Student community';meta.append(title,desc);top.append(meta);const action=document.createElement('button');action.type='button';action.textContent='Join group';action.addEventListener('click',async()=>{action.disabled=true;try{await connectRequest('join_group',{group_id:g.id});toast('You joined '+g.name+'.');await loadGroups();setConnectInbox('groups')}catch(e){action.disabled=false;toast(e.message||'Could not join this group.')}});card.append(top,action);host.append(card)});
 state.textContent=rows.length?'':'You have joined all available public groups.';state.hidden=!!rows.length;
}

async function loadGroups(q=''){
 const state=$('connectGroupsState');state.textContent='Loading groups…';state.hidden=false;
 const result=await connectRequest('list_groups');const rows=result.data||[];groups=rows.filter(g=>(g.member_role||g.owner_id===me.id)&&(!q||[g.name,g.description,g.course].join(' ').toLowerCase().includes(q.toLowerCase())));
 const list=$('connectGroupsList');list.replaceChildren(...groups.map(g=>groupRow(g)));
 const count=$('connectGroupsCount');if(count)count.textContent=groups.length?String(groups.length)+' groups':'';
 state.textContent=groups.length?'':'No groups are available yet.';state.hidden=!!groups.length;
}

async function loadDMs(){
 const state=$('connectDmsState');state.textContent='Loading private messages…';state.hidden=false;
 const result=await connectRequest('list_dms');const rows=result.data||[];const ids=[...new Set(rows.map(m=>m.other_user_id).filter(Boolean))];
 if(!ids.length){$('connectDmsList').replaceChildren();dmContacts=[];state.textContent='Your private conversations will appear here. Tap a student above to start one.';return;}
 const peopleResult=await connectRequest('profiles',{user_ids:ids});const byId=new Map((peopleResult.data||[]).map(p=>[p.profile_id,p]));dmContacts=ids.map(id=>byId.get(id)).filter(Boolean);
 const list=$('connectDmsList');list.replaceChildren();ids.forEach(id=>{const m=rows.find(x=>x.other_user_id===id),p=byId.get(id)||{full_name:'PRIME CBT Student',profile_id:id},b=document.createElement('button');b.type='button';b.className='connect-list-row';b.append(imageNode(p.avatar_url,'connect-dm-avatar',p.full_name));const copy=document.createElement('span');copy.className='connect-list-copy';const top=document.createElement('span');top.className='connect-list-titleline';const name=document.createElement('strong');name.className='connect-list-title';name.textContent=p.full_name||'PRIME CBT Student';const time=document.createElement('time');time.className='connect-list-time';time.textContent=stamp(m.created_at);top.append(name,time);const preview=document.createElement('span');preview.className='connect-list-preview';preview.textContent=(m.sender_id===me.id?'You: ':'')+m.content;copy.append(top,preview);b.append(copy);b.addEventListener('click',()=>openDM({...p,profile_id:id}));list.append(b)});state.hidden=true;
}

function setChatHeader(title,subtitle,icon,description){pendingMentions=[];pendingMentionLabels={};$('connectPinnedBanner').hidden=true;$('connectTypingIndicator').hidden=true;$('connectChatSearchbar').hidden=true;$('connectChatSearchInput').value='';
 $('connectChatTitle').textContent=title;$('connectChatSubtitle').textContent=subtitle||'';
 $('connectChatAvatar').replaceChildren(imageNode(icon,'',title));
 $('connectChatDescription').textContent=description||'';$('connectChatDescription').hidden=active?.kind==='group'||!description;
 $('connectHome').hidden=true;$('connectChatView').hidden=false;$('connectMessageInput').placeholder='Message…';
 $('connectGroupInfoTrigger').hidden=false;$('connectChatSearchToggle').hidden=active?.kind==='group';$('connectChatMore').hidden=active?.kind==='group';$('connectGroupDetails').hidden=true;replyTarget=null;pendingFile=null;updateComposerPreviews();
}
function syncComposerMode(){
 const field=$('connectMessageInput'),button=$('connectSendButton'),recording=!!mediaRecorder,preview=!!voicePreviewUrl&&!!pendingFile;
 if(!field||!button)return;
 const mode=recording?'stop':(preview||!!field.value.trim()||!!pendingFile?'send':'mic');
 button.dataset.mode=mode;button.setAttribute('aria-label',mode==='mic'?'Record voice note':mode==='stop'?'Finish voice recording':'Send message');
 button.innerHTML=mode==='mic'?'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>':mode==='stop'?'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 field.hidden=recording||preview;
 const live=$('connectVoiceRecording');if(live)live.hidden=!recording;
 const voicePreview=$('connectVoicePreview');if(voicePreview)voicePreview.hidden=!preview;
 button.disabled=loading;
}
function updateComposerPreviews(){
 const rp=$('connectReplyPreview');rp.hidden=!replyTarget;
 $('connectReplyText').textContent=replyTarget?'Replying to '+replyTarget.author+': '+replyTarget.text:'';
 const isVoicePreview=!!voicePreviewUrl&&!!pendingFile;
 const ap=$('connectAttachmentPreview');ap.hidden=!pendingFile||isVoicePreview;
 $('connectAttachmentName').textContent=pendingFile&&!isVoicePreview?pendingFile.name+(pendingFile.size?' · '+formatFileSize(pendingFile.size):''):'';
 const img=$('connectAttachmentPreviewImage'),video=$('connectAttachmentPreviewVideo');
 if(attachmentPreviewUrl){URL.revokeObjectURL(attachmentPreviewUrl);attachmentPreviewUrl=null}
 if(img){img.removeAttribute('src');img.hidden=true}
 if(video){video.pause();video.removeAttribute('src');video.load();video.hidden=true}
 if(pendingFile&&(pendingFile.type.startsWith('image/')||pendingFile.type.startsWith('video/'))){
  attachmentPreviewUrl=URL.createObjectURL(pendingFile);
  if(pendingFile.type.startsWith('image/')&&img){img.src=attachmentPreviewUrl;img.alt='Preview of '+pendingFile.name;img.hidden=false}
  else if(video){video.src=attachmentPreviewUrl;video.hidden=false}
 }
 syncComposerMode();
}
function formatFileSize(bytes){if(!Number.isFinite(Number(bytes))||Number(bytes)<0)return '';const n=Number(bytes);return n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'}
async function openDM(p){
 const id=p.profile_id||p.id;if(!id||id===me.id)return;
 const dmStart=await connectRequest('start_dm',{other_user_id:id});
 clearTimeout(typingTimer);if(active)setTypingPresence(false).catch(()=>{});history.pushState({primeConnectChat:true,kind:'dm',id},'',location.pathname+'?tab=connect&chat='+encodeURIComponent(id));active={kind:'dm',id,conversationId:dmStart.data.id,person:p};if(!dmContacts.some(x=>x.profile_id===id))dmContacts.push(p);setChatHeader(p.full_name||'PRIME CBT Student',[p.department,p.institution].filter(Boolean).join(' · ')||'Private conversation',p.avatar_url,'');
 await loadMessages();subscribeChat();
}

async function openGroup(g){
 await connectRequest('join_group',{group_id:g.id});
 clearTimeout(typingTimer);if(active)setTypingPresence(false).catch(()=>{});history.pushState({primeConnectChat:true,kind:'group',id:g.id},'',location.pathname+'?tab=connect&chat='+encodeURIComponent(g.id));active={kind:'group',id:g.id,group:g};canManageActiveGroup=['owner','admin','moderator'].includes(g.member_role)||g.owner_id===me.id;setChatHeader(g.name,'Tap here for group information',g.cover_image_url,g.description);
 await loadMessages();subscribeChat();
}

async function connectFileToken(){
 const auth=window.PrimeAuth?.client||window.supabaseClient;if(!auth)throw new Error('Sign-in is unavailable.');const {data,error}=await auth.auth.getSession();if(error)throw error;
 const token=data?.session?.access_token;if(!token)throw new Error('Your session has expired. Please sign in again.');return token;
}

async function signedAttachment(path){
 if(!path)return null;
 try{
  const token=await connectFileToken();
  const response=await fetch('/api/connect-attachments?path='+encodeURIComponent(path),{headers:{Authorization:'Bearer '+token}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.url)throw new Error(data.error||'Attachment unavailable.');
  return data.url;
 }catch(error){console.warn('[Connect attachment]',error);return null}
}
function makeAction(label,handler,cls=''){
 const b=document.createElement('button');b.type='button';b.className='connect-message-action '+cls;b.textContent=label;b.addEventListener('click',handler);return b;
}
async function toggleReaction(messageId,emoji,table){
 const {data:existing,error}=await db.from(table).select('id').eq('message_id',messageId).eq('user_id',me.id).eq('emoji',emoji).maybeSingle();
 if(error){toast('Reaction could not be changed.');return}
 const result=existing?await db.from(table).delete().eq('id',existing.id):await db.from(table).insert({message_id:messageId,user_id:me.id,emoji});
 if(result.error)toast('Reaction could not be saved.');else loadMessages().catch(console.warn);
}
async function reportUser(userId,messageId,reportedContent){const reason=window.prompt('Why are you reporting this message or student?');if(!reason||reason.trim().length<3)return;try{await connectRequest('report_message',{reported_user_id:userId,message_id:messageId,conversation_kind:active?.kind==='dm'?'dm':'group',group_id:active?.kind==='group'?active.id:null,reported_content:String(reportedContent||'').slice(0,4000),reason:reason.trim()});toast('Report submitted for review.')}catch(error){toast(error.message||'Report could not be submitted.')}}

async function messageAction(action,m,authorId){
 const table=active.kind==='group'?'connect_group_messages':'messages',own=authorId===me.id,admin=active.kind==='group'&&(isSuperAdmin||canManageActiveGroup);
 if(action==='reply'){replyTarget={id:m.id,author:own?'you':(m.author_name||'Student'),text:m.deleted_at?'Deleted message':(active.kind==='group'?m.body:m.content)};updateComposerPreviews();$('connectMessageInput').focus();return}
 if(action==='react'){
  const line=[...document.querySelectorAll('.connect-message')].find(node=>node.dataset.messageId===m.id);if(!line)return;
  const old=line.querySelector('.connect-emoji-picker');if(old){old.remove();return}
  const picker=document.createElement('div');picker.className='connect-emoji-picker';
  ['❤️','👍','😂','😮','😢','🙏','🔥','👏','😍','🎉','🤔','😎','💯','🥳','🤝','✨'].forEach(emoji=>picker.append(makeAction(emoji,()=>{toggleReaction(m.id,emoji,active.kind==='group'?'connect_group_message_reactions':'connect_message_reactions');picker.remove()},'connect-emoji-choice')));
  line.append(picker);return
}
 if(action==='edit'&&own&&!m.deleted_at){const old=active.kind==='group'?m.body:m.content;const next=window.prompt('Edit your message',old);if(next===null||!next.trim()||next.trim()===old)return;const payload=active.kind==='group'?{body:next.trim(),edited_at:new Date().toISOString()}:{content:next.trim(),edited_at:new Date().toISOString()};const {error}=await db.from(table).update(payload).eq('id',m.id);toast(error?'Message could not be edited.':'Message updated.');await loadMessages();return}
 if(action==='delete'&&own&&!m.deleted_at){if(!window.confirm('Delete this message for everyone?'))return;const payload=active.kind==='group'?{body:'This message was deleted',attachment_url:null,deleted_at:new Date().toISOString()}:{content:'This message was deleted',attachment_url:null,deleted_at:new Date().toISOString()};const {error}=await db.from(table).update(payload).eq('id',m.id);toast(error?'Message could not be deleted.':'Message deleted.');await loadMessages();return}
 if(action==='copy'){const value=active.kind==='group'?m.body:m.content;try{await navigator.clipboard.writeText(value||m.attachment_name||'');toast('Message copied.')}catch(e){window.prompt('Copy message',value||m.attachment_name||'')}return}
 if(action==='deleteMe'){const {error}=await db.from('connect_message_hidden').insert({message_id:m.id,user_id:me.id,conversation_kind:active.kind});if(error&&error.code!=='23505')toast('Could not hide this message.');else{toast('Message hidden from your view.');loadMessages()}return}
 if(action==='forward'){await forwardMessage(m);return}
 if(action==='pin'||action==='unpin'){await togglePin(m,action==='pin');return}
 if(action==='delete'&&(own||admin)&&!m.deleted_at){if(!confirm('Delete this message for everyone?'))return;const payload=active.kind==='group'?{body:'This message was deleted',attachment_url:null,attachment_name:null,attachment_type:null,deleted_at:new Date().toISOString()}:{content:'This message was deleted',attachment_url:null,attachment_name:null,attachment_type:null,deleted_at:new Date().toISOString()};const {error}=await db.from(table).update(payload).eq('id',m.id);toast(error?'Message could not be deleted.':'Message deleted for everyone.');await loadMessages();return}
 if(action==='report'&&!own){await reportUser(authorId,m.id,active.kind==='group'?m.body:m.content);return}
}
async function loadMessages(){
 if(!active)return;const current=active;const area=$('connectMessages');area.replaceChildren();const state=document.createElement('div');state.className='connect-state';state.textContent='Loading conversation…';area.append(state);
 try{
  const result=current.kind==='group'?await connectRequest('list_group_messages',{group_id:current.id}):await connectRequest('list_dm_messages',{other_user_id:current.id});
  let rows=(result.data||[]).map(m=>({...m,content:m.content??m.body,attachment_url:m.attachment_url??m.attachment_path}));
  if(focusMessageId){const target=focusMessageId;focusMessageId=null;if(!rows.some(m=>m.id===target)){const r=document.createElement('div');r.className='connect-state';r.textContent='That message is no longer in the recent conversation.';area.append(r)}}
  if(!rows.length){state.textContent='No messages yet. Say hello to start the conversation.';return;}
  const ids=[...new Set(rows.map(m=>current.kind==='group'?m.author_id:m.sender_id))];const people=await connectRequest('profiles',{user_ids:ids});const byId=new Map((people.data||[]).map(p=>[p.profile_id,p]));
  area.replaceChildren();let last='';const byMessage=new Map(rows.map(m=>[m.id,m]));
  for(const m of rows){const date=day(m.created_at);if(date!==last){const sep=document.createElement('div');sep.className='connect-day';sep.textContent=date;area.append(sep);last=date;}
   const author=current.kind==='group'?m.author_id:m.sender_id,mine=author===me.id,p=byId.get(author)||{full_name:'PRIME CBT Student'};const line=document.createElement('article');line.className='connect-message'+(mine?' mine':'');line.dataset.messageId=m.id;line.dataset.messageSearch=[m.content,m.attachment_name,p.full_name,stamp(m.created_at),date].filter(Boolean).join(' ').toLowerCase();if(current.kind==='group'&&!mine)line.append(imageNode(p.avatar_url,'connect-message-avatar',p.full_name));
   const body=document.createElement('div');body.className='connect-message-body';if(current.kind==='group'&&!mine){const name=document.createElement('strong');name.className='connect-message-author';name.textContent=p.full_name||'Student';body.append(name);}
   if(m.reply_to_id){const parent=byMessage.get(m.reply_to_id);const quote=document.createElement('button');quote.type='button';quote.className='connect-reply-quote';quote.textContent=parent?(parent.content||parent.body||'Message'):'Original message';body.append(quote);}
   if(m.deleted_at){const gone=document.createElement('em');gone.textContent='This message was deleted';body.append(gone);}else if(m.content&&m.content!=='[Attachment]'&&!m.poll_id){const txt=document.createElement('span');txt.textContent=m.content;body.append(txt);}
   if(m.poll_id&&m.poll_options_json){const poll=document.createElement('section');poll.className='connect-poll-card';const heading=document.createElement('strong');heading.textContent=m.poll_question||m.content||'Poll';poll.append(heading);let data={};try{data=await connectRequest('poll_results',{poll_id:m.poll_id})}catch{}const options=JSON.parse(m.poll_options_json||'[]'),counts=data.option_counts||[],mine=data.my_options||[];options.forEach((option,index)=>{const count=Number(counts.find(x=>Number(x.option_index)===index)?.count||0);const button=makeAction(String(option)+' · '+count,async()=>{try{const selected=m.poll_multiple_allowed?(mine.includes(index)?mine.filter(x=>x!==index):[...mine,index]):[index];await connectRequest('vote_poll',{poll_id:m.poll_id,option_indices:selected});await loadMessages()}catch(error){toast(error.message||'Vote could not be saved.')}},'connect-poll-option');if(mine.includes(index))button.classList.add('is-selected');if(m.poll_closes_at&&new Date(m.poll_closes_at)<=new Date())button.disabled=true;poll.append(button)});const foot=document.createElement('small');foot.textContent=Number(data.total_votes||0)+' vote'+(Number(data.total_votes||0)===1?'':'s')+(m.poll_anonymous?' · Anonymous':'')+(m.poll_closes_at?' · '+(new Date(m.poll_closes_at)<=new Date()?'Closed':'Closes '+new Date(m.poll_closes_at).toLocaleString()):'');poll.append(foot);body.append(poll);}
   if(m.attachment_url){const url=await signedAttachment(m.attachment_url);if(url){const link=document.createElement('a');link.className='connect-attachment-link';link.href=url;link.target='_blank';link.rel='noopener';link.textContent=m.attachment_name||'Open attachment';if((m.attachment_type||'').startsWith('image/')){const img=document.createElement('img');img.className='connect-attachment-image';img.src=url;img.alt=m.attachment_name||'Shared image';link.replaceChildren(img,document.createTextNode(m.attachment_name||'Image'));}body.append(link);}else{const unavailable=document.createElement('span');unavailable.className='connect-attachment-missing';unavailable.textContent='Attachment unavailable';body.append(unavailable);}}
   const time=document.createElement('time');time.className='connect-message-time';time.textContent=stamp(m.created_at)+(m.edited_at?' · edited':'')+(current.kind==='group'&&mine?' · Seen by '+Number(m.seen_count||0):'')+(current.kind==='dm'&&mine&&m.read_at?' · Read':'');body.append(time);line.append(body);area.append(line);
  }
  area.scrollTop=area.scrollHeight;filterChatMessages();
 }catch(error){state.textContent='Messages could not load. '+(error.message||'Please try again.');}
}

function filterChatMessages(){const q=$('connectChatSearchInput').value.trim().toLowerCase();document.querySelectorAll('#connectMessages .connect-message').forEach(node=>{node.hidden=!!q&&!String(node.dataset.messageSearch||'').includes(q)})}
function toggleChatSearch(){const bar=$('connectChatSearchbar');bar.hidden=!bar.hidden;if(!bar.hidden)$('connectChatSearchInput').focus()}
function subscribeChat(){
 if(chatChannel?.timer)clearInterval(chatChannel.timer);
 const timer=setInterval(()=>{if(!document.hidden&&active)loadMessages().catch(console.warn)},12000);chatChannel={timer};
}
function bindMessageLongPress(line,m,author,authorName,mine,admin,isPinned){let timer=null,fired=false;const open=()=>{if(fired)return;fired=true;const menu=document.createElement('div');menu.className='connect-message-actions connect-message-action-menu';const add=(label,action)=>menu.append(makeAction(label,()=>{menu.remove();messageAction(action,{...m,author_name:authorName},author).catch(e=>toast(e.message||'Action failed.'))}));add('Reply','reply');add('React','react');add('Copy','copy');add('Forward','forward');if(mine&&!m.deleted_at)add('Edit','edit');add('Delete for me','deleteMe');if((mine||admin)&&!m.deleted_at)add('Delete for everyone','delete');if(active?.kind==='group'&&admin&&!m.deleted_at)add(isPinned?'Unpin':'Pin',isPinned?'unpin':'pin');if(!mine)add('Report','report');line.append(menu)};line.addEventListener('pointerdown',()=>{fired=false;timer=setTimeout(open,520)},{passive:true});['pointerup','pointerleave','pointercancel'].forEach(ev=>line.addEventListener(ev,()=>clearTimeout(timer),{passive:true}));line.addEventListener('contextmenu',e=>{e.preventDefault();clearTimeout(timer);open()})}
async function togglePin(m,pin){if(active?.kind!=='group'||!canManageActiveGroup){toast('Only group admins can pin messages.');return}const result=pin?await db.from('connect_group_message_pins').insert({message_id:m.id,group_id:active.id,pinned_by:me.id}):await db.from('connect_group_message_pins').delete().eq('message_id',m.id).eq('group_id',active.id);if(result.error&&result.error.code!=='23505')toast(result.error.message||'Pin update failed.');else{toast(pin?'Message pinned.':'Message unpinned.');await loadMessages()}}
async function showPinnedMessages(pins,byMessage){const rows=pins.map(p=>({pin:p,message:byMessage.get(p.message_id)})).filter(x=>x.message);const {data:people}=await db.rpc('prime_community_public_profiles',{p_profile_ids:[...new Set(rows.map(x=>x.pin.pinned_by))]});const names=new Map((people||[]).map(p=>[p.profile_id,p.full_name]));const lines=rows.map((x,i)=>(i+1)+'. '+(x.message.body||'[Attachment]')+' — pinned by '+(names.get(x.pin.pinned_by)||'Admin')+' · '+new Date(x.pin.pinned_at).toLocaleString()).join('\n');const selected=window.prompt('Pinned messages:\n'+lines+'\n\nEnter a number to jump to it, or Cancel.','1');if(selected===null)return;const n=Number(selected)-1;if(rows[n]){const node=document.querySelector('[data-message-id="'+rows[n].message.id+'"]');node?.scrollIntoView({behavior:'smooth',block:'center'});node?.classList.add('connect-message-highlight');setTimeout(()=>node?.classList.remove('connect-message-highlight'),1400)}}
async function forwardMessage(m){
 const sourceKind=active.kind,sourceId=active.id,sourceBody=sourceKind==='group'?m.body:m.content;
 const choices=[...groups.filter(g=>!(sourceKind==='group'&&g.id===sourceId)).map(g=>({kind:'group',id:g.id,name:g.name,group:g})),...dmContacts.filter(p=>!(sourceKind==='dm'&&p.profile_id===sourceId)).map(p=>({kind:'dm',id:p.profile_id,name:p.full_name||'Student',person:p}))];
 if(!choices.length){toast('No other groups or private conversations are available.');return}
 const pick=prompt('Forward to which conversation? Enter its number:\n'+choices.map((x,i)=>(i+1)+'. '+(x.kind==='group'?'Group · ':'Private · ')+x.name).join('\n'),'1');
 if(pick===null)return;const target=choices[Number(pick)-1];if(!target){toast('Choose a valid conversation number.');return}
 let attachment=null;const previous=active;
 try{
  if(m.attachment_url){const url=await signedAttachment(m.attachment_url);if(!url)throw new Error('Attachment unavailable.');const response=await fetch(url);if(!response.ok)throw new Error('Attachment download failed.');const blob=await response.blob();const file=new File([blob],m.attachment_name||'forwarded-file',{type:m.attachment_type||blob.type||'application/octet-stream'});active=target.kind==='group'?{kind:'group',id:target.id,group:target.group}:{kind:'dm',id:target.id,person:target.person};attachment=await uploadAttachment(file)}
 }catch(e){toast('Attachment could not be forwarded; forwarding the message text only.')}finally{active=previous}
 let error;
 if(target.kind==='group'){
  const result=await db.from('connect_group_messages').insert({group_id:target.id,author_id:me.id,body:sourceBody||'[Attachment]',attachment_url:attachment?.path||null,attachment_name:attachment?.name||null,attachment_type:attachment?.type||null,attachment_size:attachment?.size||null,forwarded_from_id:m.id});
  error=result.error;
 }else{
  const result=await db.from('messages').insert({sender_id:me.id,receiver_id:target.id,content:sourceBody||'[Attachment]',attachment_url:attachment?.path||null,attachment_name:attachment?.name||null,attachment_type:attachment?.type||null,attachment_size:attachment?.size||null,forwarded_from_id:m.id});
  error=result.error;
 }
 toast(error?error.message||'Message could not be forwarded.':'Message forwarded to '+target.name+'.');
}
async function createGroupPoll(){if(!active||active.kind!=='group')return;const question=prompt('Poll question');if(!question||question.trim().length<3)return;const raw=prompt('Enter answer options, one per line (2–10 options).');if(!raw)return;const options=raw.split('\n').map(x=>x.trim()).filter(Boolean).slice(0,10);if(options.length<2){toast('A poll needs at least two options.');return}const multiple=confirm('Allow students to select multiple answers?');const anonymous=confirm('Make this poll anonymous? Individual voter identities will be hidden.');const closeInput=prompt('Optional closing date/time (for example 2027-01-10T18:00). Leave blank for no closing time.');let closes_at=null;if(closeInput&&closeInput.trim()){const closeDate=new Date(closeInput);if(Number.isNaN(closeDate.getTime())||closeDate<=new Date()){toast('Enter a valid future closing date/time.');return}closes_at=closeDate.toISOString()}try{await connectRequest('create_poll',{group_id:active.id,question:question.trim(),options,multiple_allowed:multiple,anonymous,closes_at});$('connectAttachmentSheet').hidden=true;await loadMessages();toast('Poll published.')}catch(error){toast(error.message||'Poll could not be created.')}}

function mentionCandidates(){if(!active||active.kind!=='group')return;const field=$('connectMessageInput'),match=field.value.match(/(?:^|\s)@([\w.-]*)$/);if(!match){$('connectMentionSuggestions').hidden=true;return}const query=match[1].toLowerCase();clearTimeout(mentionSearchTimer);mentionSearchTimer=setTimeout(async()=>{const {data}=await db.rpc('connect_group_member_profiles',{p_group_id:active.id});const list=(data||[]).filter(p=>(p.full_name||'').toLowerCase().includes(query)&&p.profile_id!==me.id).slice(0,8);const box=$('connectMentionSuggestions');box.replaceChildren();if(canManageActiveGroup&&active.group.allow_mentions_all!==false&&'all'.startsWith(query))box.append(makeAction('@all · Notify everyone',()=>insertMention('all','all'),'connect-mention-option'));list.forEach(p=>box.append(makeAction('@'+p.full_name,()=>insertMention(p.profile_id,p.full_name),'connect-mention-option')));box.hidden=!box.childElementCount},180)}
function insertMention(id,name){const field=$('connectMessageInput');field.value=field.value.replace(/@([\w.-]*)$/,'@'+name+' ');if(id!=='all'&&!pendingMentions.includes(id))pendingMentions.push(id);if(id==='all'&&!pendingMentions.includes('all'))pendingMentions.push('all');pendingMentionLabels[id]=name;$('connectMentionSuggestions').hidden=true;field.focus()}
async function uploadAttachment(file){
 if(!file)return null;if(file.size>20*1024*1024)throw new Error('Files must be 20 MB or smaller.');
 const uploadFile=file.type.startsWith('image/')&&window.PrimeMediaOptimizer?await window.PrimeMediaOptimizer.optimizeImage(file):file;
 if(uploadFile.size>20*1024*1024)throw new Error('Files must be 20 MB or smaller.');
 const safe=uploadFile.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-90)||'attachment';
 const path=active.kind==='group'?'group/'+active.id+'/'+me.id+'/'+crypto.randomUUID()+'-'+safe:'dm/'+me.id+'/'+active.id+'/'+crypto.randomUUID()+'-'+safe;
 const token=await connectFileToken();
 const response=await fetch('/api/connect-attachments',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':uploadFile.type||'application/octet-stream','X-Attachment-Path':path},body:uploadFile});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||'Attachment upload failed.');
 return {path,name:uploadFile.name,type:uploadFile.type||'application/octet-stream',size:uploadFile.size};
}
async function sendMessage(e){
 e.preventDefault();if(!active||mediaRecorder||voicePermissionPending||loading)return;
 const field=$('connectMessageInput'),body=field.value.trim(),file=pendingFile;if(!body&&!file){toast('Write a message or attach a file.');return;}loading=true;$('connectSendButton').disabled=true;
 try{const attachment=file?await uploadAttachment(file):null;const payload={body:body||'[Attachment]',attachment_path:attachment?.path||null,reply_to_id:replyTarget?.id||null};
  if(active.kind==='group')await connectRequest('send_group_message',{group_id:active.id,...payload});else await connectRequest('send_dm_message',{other_user_id:active.id,...payload});
  field.value='';field.style.height='auto';pendingFile=null;syncComposerMode();replyTarget=null;pendingMentions=[];pendingMentionLabels={};$('connectMentionSuggestions').hidden=true;updateComposerPreviews();syncComposerMode();await loadMessages();
 }catch(error){toast(error.message||'Message could not be sent.');}
 finally{loading=false;$('connectSendButton').disabled=false;}
}

async function openGroupDetails(){if(!active||active.kind!=='group')return;history.pushState({primeConnectChat:true,primeConnectDetails:true,kind:'group',id:active.id},'',location.pathname+'?tab=connect&chat='+encodeURIComponent(active.id)+'&details=1');canManageActiveGroup=isSuperAdmin||['owner','admin','moderator'].includes(active.group.member_role)||active.group.owner_id===me.id;const p=$('connectGroupDetails');p.hidden=false;$('connectGroupNameInput').value=active.group.name||'';$('connectGroupDescriptionInput').value=active.group.description||'';$('connectAllowMemberInvites').checked=active.group.allow_member_invites===true;$('connectAllowMemberInvites').disabled=!canManageActiveGroup;$('connectGroupVisibility').value=active.group.visibility||'public';$('connectGroupVisibility').disabled=!isSuperAdmin;$('connectSendMessagesMode').value=active.group.send_messages_mode||'everyone';$('connectSendMessagesMode').disabled=!canManageActiveGroup;$('connectAttachmentsMode').value=active.group.attachments_mode==='admins'?'admins':'everyone';$('connectAttachmentsMode').disabled=!canManageActiveGroup;$('connectPollsMode').value=active.group.polls_mode==='admins'?'admins':'everyone';$('connectPollsMode').disabled=!canManageActiveGroup;$('connectMentionsAllAllowed').checked=active.group.allow_mentions_all!==false;$('connectMentionsAllAllowed').disabled=!canManageActiveGroup;$('connectDisappearing').value=String(active.group.disappearing_seconds||0);$('connectDisappearing').disabled=!canManageActiveGroup;$('connectGroupCreatedAt').textContent=active.group.created_at?'Created '+new Date(active.group.created_at).toLocaleDateString():'';$('connectGroupSettings').hidden=!canManageActiveGroup;$('connectGroupSearchInput').value='';$('connectGroupSearchResults').replaceChildren();const muted=await db.from('connect_group_mutes').select('group_id').eq('group_id',active.id).eq('user_id',me.id).maybeSingle();$('connectMuteGroup').checked=!!muted.data;const presencePref=await db.from('connect_presence_settings').select('show_online').eq('user_id',me.id).maybeSingle();showOnline=presencePref.data?.show_online!==false;$('connectPresenceVisibility').checked=showOnline;$('connectGroupCoverPreview').src=avatarSrc(active.group.cover_image_url)||'/prime-cbt-app-icon.svg';$('connectGroupNameInput').readOnly=!canManageActiveGroup;$('connectGroupDescriptionInput').readOnly=!canManageActiveGroup;$('connectGroupCoverInput').disabled=!canManageActiveGroup;$('connectSaveGroupDetails').hidden=!canManageActiveGroup;$('connectAddMembersSection').hidden=!canManageActiveGroup;$('connectLeaveGroup').hidden=isSuperAdmin||active.group.owner_id===me.id;$('connectInviteRevoke').hidden=!canManageActiveGroup;$('connectInviteRegenerate').hidden=!canManageActiveGroup;const canInvite=canManageActiveGroup||active.group.allow_member_invites===true;['connectInviteCopy','connectInviteRegenerate'].forEach(id=>$(id).disabled=!canInvite);await loadGroupMembers();}
async function saveGroupDetails(){if(!active||active.kind!=='group'||!canManageActiveGroup)return;const name=$('connectGroupNameInput').value.trim(),description=$('connectGroupDescriptionInput').value.trim();if(!name){toast('Enter a group name.');return}try{if($('connectGroupCoverInput').files?.length)throw new Error('Group cover uploads will be enabled after the R2 cover-media endpoint is completed.');const result=await connectRequest('update_group',{group_id:active.id,name,description,allow_member_invites:$('connectAllowMemberInvites').checked,visibility:$('connectGroupVisibility').value,send_messages_mode:$('connectSendMessagesMode').value==='admins'?'admins':'all',attachments_mode:$('connectAttachmentsMode').value==='admins'?'admins':'all',polls_mode:$('connectPollsMode').value==='admins'?'admins':'all',allow_mentions_all:$('connectMentionsAllAllowed').checked,disappearing_seconds:Number($('connectDisappearing').value)||0});active.group={...active.group,...result.data};$('connectChatTitle').textContent=name;$('connectChatAvatar').replaceChildren(imageNode(active.group.cover_image_url,'',name));await loadGroups();toast('Group details updated.')}catch(e){toast(e.message||'Could not save group details.')}}

function previewGroupCover(){const f=$('connectGroupCoverInput').files?.[0];if(f)$('connectGroupCoverPreview').src=URL.createObjectURL(f);}
async function loadGroupTyping(){if(!active||active.kind!=='group')return;const box=$('connectTypingIndicator');try{const result=await connectRequest('list_typing',{scope_type:'group',scope_id:active.id});const names=(result.data||[]).map(x=>x.full_name||'A student');if(!names.length){box.hidden=true;return;}box.textContent=names.length===1?names[0]+' is typing…':names.length===2?names.join(' and ')+' are typing…':names.length+' students are typing…';box.hidden=false}catch{box.hidden=true}}
async function loadDmTyping(){if(!active||active.kind!=='dm')return;const box=$('connectTypingIndicator');try{const result=await connectRequest('list_typing',{scope_type:'dm',scope_id:active.conversationId,other_user_id:active.id});const name=result.data?.[0]?.full_name||active.person?.full_name||'Student';box.textContent=result.data?.length?name+' is typing…':'';box.hidden=!result.data?.length}catch{box.hidden=true}}
async function loadTyping(){if(active?.kind==='group')return loadGroupTyping();if(active?.kind==='dm')return loadDmTyping()}
function setTypingPresence(typing){if(!active)return Promise.resolve();return connectRequest('set_typing',{scope_type:active.kind,scope_id:active.kind==='group'?active.id:active.conversationId,other_user_id:active.kind==='dm'?active.id:undefined,typing}).catch(()=>{})}

async function loadSharedItems(kind){if(!active||active.kind!=='group')return;const host=$('connectSharedItems');host.replaceChildren();const {data,error}=await db.from('connect_group_messages').select('id,body,attachment_url,attachment_name,attachment_type,attachment_size,created_at').eq('group_id',active.id).order('created_at',{ascending:false}).limit(300);if(error){host.textContent='Shared items could not be loaded.';return}let rows=data||[];if(kind==='media')rows=rows.filter(m=>(m.attachment_type||'').startsWith('image/')||(m.attachment_type||'').startsWith('video/'));else if(kind==='documents')rows=rows.filter(m=>m.attachment_url&&!['image/','video/','audio/'].some(x=>(m.attachment_type||'').startsWith(x)));else rows=rows.filter(m=>(m.body||'').includes('https://')||(m.body||'').includes('http://'));if(!rows.length){host.textContent='No '+kind+' shared yet.';return}for(const m of rows){const href=m.attachment_url?await signedAttachment(m.attachment_url):'';const item=document.createElement('a');item.className='connect-shared-item';if(href){item.href=href;item.target='_blank';item.rel='noopener'}else{const url=(m.body||'').split(/\\s+/).find(x=>x.startsWith('http://')||x.startsWith('https://'));item.href=url||'#';item.target='_blank';item.rel='noopener'}const title=document.createElement('span');title.textContent=(m.attachment_name||((m.body||'').split(/\\s+/).find(x=>x.startsWith('http://')||x.startsWith('https://'))||m.body||'Shared item').slice(0,90))+(m.attachment_size?' · '+formatFileSize(m.attachment_size):'');const meta=document.createElement('small');meta.textContent=new Date(m.created_at).toLocaleDateString();title.append(meta);item.append(title);host.append(item)}}
async function searchGroupMembers(q,append=false){if(!active||!canManageActiveGroup)return;const box=$('connectAddMembersResults');if(!append){memberSearchOffset=0;memberSearchTotal=0;memberSearchHasMore=false;memberSearchResults=[];box.replaceChildren()}$('connectAddMembersStatus').textContent='Loading students…';const {data,error}=await db.rpc('prime_community_student_directory',{p_query:q||null,p_institution:null,p_department:null,p_level:null,p_limit:200,p_offset:memberSearchOffset});if(error){$('connectAddMembersStatus').textContent='Could not load students. Please try again.';return}const rows=(data||[]).filter(p=>p.profile_id!==me.id);memberSearchResults.push(...rows);memberSearchOffset+=rows.length;memberSearchTotal=Number(rows[0]?.total_count)||memberSearchOffset;memberSearchHasMore=memberSearchOffset<memberSearchTotal;box.append(...rows.map(p=>{const l=document.createElement('label');l.className='connect-add-member-row';const c=document.createElement('input');c.type='checkbox';c.value=p.profile_id;c.addEventListener('change',updateSelectedMemberCount);const n=document.createElement('span');n.textContent=p.full_name||'PRIME CBT Student';l.append(c,n);return l}));$('connectAddMembersMore').hidden=!memberSearchHasMore;updateSelectedMemberCount();$('connectAddMembersStatus').textContent='Showing '+memberSearchOffset.toLocaleString()+' of '+memberSearchTotal.toLocaleString()+' students.';}
function updateSelectedMemberCount(){$('connectSelectedCount').textContent=$('connectAddMembersResults').querySelectorAll('input:checked').length+' selected';}
async function addSelectedGroupMembers(){if(!canManageActiveGroup)return;const ids=[...$('connectAddMembersResults').querySelectorAll('input:checked')].map(x=>x.value);if(!ids.length){toast('Select students first.');return}const {data,error}=await db.rpc('connect_add_group_members',{p_group_id:active.id,p_user_ids:ids});if(error){toast(error.message);return}toast((data||0)+' students added.');await loadGroupMembers();await searchGroupMembers($('connectAddMembersSearch').value.trim());}
async function addAllGroupMembers(){if(!canManageActiveGroup)return;if(!confirm('Add all 1,199 other registered PRIME CBT students to this group? Existing members will be skipped.'))return;const ids=[];let offset=0,total=0;try{$('connectAddMembersStatus').textContent='Finding all registered students…';while(true){const {data,error}=await db.rpc('prime_community_student_directory',{p_query:null,p_institution:null,p_department:null,p_level:null,p_limit:200,p_offset:offset});if(error)throw error;const rows=data||[];if(!rows.length)break;if(!total)total=Number(rows[0]?.total_count)||0;for(const p of rows)if(p.profile_id&&p.profile_id!==me.id)ids.push(p.profile_id);offset+=rows.length;$('connectAddMembersStatus').textContent='Found '+ids.length.toLocaleString()+' of '+total.toLocaleString()+' students…';if(!total||offset>=total)break;if(!rows.length)break;}if(!ids.length)throw new Error('No eligible students were returned.');let added=0;for(let i=0;i<ids.length;i+=500){const {data,error}=await db.rpc('connect_add_group_members',{p_group_id:active.id,p_user_ids:ids.slice(i,i+500)});if(error)throw error;added+=Number(data)||0;$('connectAddMembersStatus').textContent='Added '+Math.min(i+500,ids.length).toLocaleString()+' of '+ids.length.toLocaleString()+' students…';}$('connectAddMembersStatus').textContent=added+' new members added. '+(ids.length-added)+' were already members.';toast(added+' students added.');await loadGroupMembers();}catch(e){$('connectAddMembersStatus').textContent=e.message||'Could not add all students.';toast(e.message||'Could not add students.')}}
async function revokeGroupInvites(ask=true){if(!active||!canManageActiveGroup||(ask&&!confirm('Revoke all active invite links for this group?')))return false;const {error}=await db.from('connect_group_invites').update({revoked_at:new Date().toISOString()}).eq('group_id',active.id).is('revoked_at',null);if(error){toast('Could not revoke invite links.');return false}$('connectInviteStatus').textContent='All active links revoked.';if(ask)toast('Invite links revoked.');return true}
async function regenerateGroupInvite(){if(!canManageActiveGroup||!confirm('Revoke all existing group invite links and create a new one?'))return;if(await revokeGroupInvites(false))await createGroupInvite('copy');}

async function renderVoiceWaveform(blob){const host=$('connectVoiceWaveform');host.replaceChildren();const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)return;const ctx=new AudioCtx();try{const buffer=await ctx.decodeAudioData(await blob.arrayBuffer());const samples=buffer.getChannelData(0),bars=24,step=Math.max(1,Math.floor(samples.length/bars));for(let i=0;i<bars;i++){let peak=0;for(let k=i*step;k<Math.min(samples.length,(i+1)*step);k++)peak=Math.max(peak,Math.abs(samples[k]));const bar=document.createElement('i');bar.style.height=(5+peak*23)+'px';host.append(bar)}}finally{await ctx.close().catch(()=>{})}}

let voiceTimerHandle=null,voiceElapsedMs=0,voiceRunStartedAt=0;
function voiceClock(){const ms=voiceElapsedMs+(mediaRecorder?.state==='recording'?Date.now()-voiceRunStartedAt:0),sec=Math.floor(ms/1000);$('connectVoiceRecordTimer').textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')}
function setVoiceRecordUI(mode){
 const panel=$('connectVoiceRecording'),pause=$('connectVoicePause');
 panel.hidden=mode==='hidden';panel.dataset.state=mode;
 pause.hidden=mode==='hidden'||mode==='finishing';pause.textContent=mode==='paused'?'Resume':'Pause';
 $('connectVoiceRecordStatus').textContent=mode==='paused'?'Recording paused':mode==='recording'?'Recording voice note…':'';
 syncComposerMode();
}
function bindVoiceRecording(){
 $('connectVoicePause').addEventListener('click',toggleVoicePause);
 $('connectVoiceCancel').addEventListener('click',()=>finishVoiceRecording(true));
 const button=$('connectSendButton');
 let holdTimer=null,holdX=0,holdY=0,holdActive=false,holdStarted=false;
 const clearHold=()=>{clearTimeout(holdTimer);holdTimer=null};
 button.addEventListener('pointerdown',e=>{
  if(button.dataset.mode!=='mic'||e.button!==0)return;
  holdActive=true;holdStarted=false;voicePointerHeld=true;voiceLockReleasePending=false;holdX=e.clientX;holdY=e.clientY;
  try{button.setPointerCapture(e.pointerId)}catch(_){}
  holdTimer=setTimeout(()=>{if(!holdActive)return;holdStarted=true;startVoiceRecording(true).catch(()=>{});},180);
 });
 button.addEventListener('pointermove',e=>{
  if(!holdActive||!holdStarted)return;
  const dx=e.clientX-holdX,dy=e.clientY-holdY;
  if(dx<-75 || dy<-70){recordCancelled=true;button.dataset.voiceCancel='true';$('connectVoiceRecordStatus').textContent='Release to cancel';}
  else{button.dataset.voiceCancel='false';if(mediaRecorder)$('connectVoiceRecordStatus').textContent='Recording voice note…';}
 });
 const release=e=>{
  if(!holdActive)return;holdActive=false;voicePointerHeld=false;clearHold();
  if(holdStarted&&mediaRecorder)finishVoiceRecording(button.dataset.voiceCancel==='true');
  else if(holdStarted&&voicePermissionPending)voiceLockReleasePending=true;
  if(holdStarted)button.dataset.voiceHandled='true';
  holdStarted=false;delete button.dataset.voiceCancel;
 };
 button.addEventListener('pointerup',release);
 button.addEventListener('pointercancel',()=>{
  if(holdStarted&&mediaRecorder)finishVoiceRecording(true);
  else if(holdStarted&&voicePermissionPending)voiceLockReleasePending=true;
  voicePointerHeld=false;holdActive=false;holdStarted=false;clearHold();
 });
 button.addEventListener('click',e=>{if(button.dataset.voiceHandled==='true'){e.preventDefault();e.stopImmediatePropagation();delete button.dataset.voiceHandled}});
}
async function startVoiceRecording(requireHold=false){
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('Voice recording is not supported in this browser.');return}
 if(pendingFile){toast('Send or remove the current attachment first.');return}
 voicePermissionPending=true;recordCancelled=false;voiceElapsedMs=0;recordChunks=[];
 $('connectVoiceRecordTimer').textContent='0:00';$('connectVoiceWaveLive').replaceChildren();
 try{
  recordStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  if(requireHold&&(!voicePointerHeld||voiceLockReleasePending)){
   recordStream.getTracks().forEach(track=>track.stop());recordStream=null;voicePermissionPending=false;voiceLockReleasePending=false;recordCancelled=true;setVoiceRecordUI('hidden');return;
  }
  const mimeType=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(type=>window.MediaRecorder.isTypeSupported?.(type));
  mediaRecorder=mimeType?new MediaRecorder(recordStream,{mimeType}):new MediaRecorder(recordStream);
  mediaRecorder.ondataavailable=e=>{if(e.data?.size)recordChunks.push(e.data)};
  mediaRecorder.onerror=e=>{console.error('[Connect voice recorder]',e);toast('Recording failed. Please try again.');finishVoiceRecording(true)};
  mediaRecorder.onstop=async()=>{
   clearInterval(voiceTimerHandle);voiceTimerHandle=null;
   const recorder=mediaRecorder,recordedType=recorder?.mimeType||recordChunks[0]?.type||'audio/webm',type=recordedType.split(';')[0].trim()||'audio/webm',blob=new Blob(recordChunks,{type:recordedType});
   recordStream?.getTracks().forEach(t=>t.stop());recordStream=null;mediaRecorder=null;
   $('connectVoiceRecording').hidden=true;
   if(recordCancelled||!blob.size){recordChunks=[];setVoiceRecordUI('hidden');return}
   const ext=type.includes('ogg')?'ogg':type.includes('mp4')?'m4a':'webm';
   pendingFile=new File([blob],'Voice note.'+ext,{type});
   if(voicePreviewUrl)URL.revokeObjectURL(voicePreviewUrl);
   voicePreviewUrl=URL.createObjectURL(blob);
   $('connectVoicePreviewAudio').src=voicePreviewUrl;
   $('connectVoicePreviewAudio').load();
   renderVoiceWaveform(blob).catch(err=>console.warn('[Connect voice waveform]',err));
   const secs=Math.max(1,Math.round(voiceElapsedMs/1000));
   $('connectVoiceDuration').textContent=Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
   $('connectVoicePreview').hidden=false;setVoiceRecordUI('hidden');updateComposerPreviews();syncComposerMode();
   recordChunks=[];
  };
  mediaRecorder.start(250);voiceRunStartedAt=Date.now();voicePermissionPending=false;
  setVoiceRecordUI('recording');
  voiceTimerHandle=setInterval(voiceClock,200);
  voiceClock();
 }catch(err){
  voicePermissionPending=false;recordStream?.getTracks().forEach(t=>t.stop());recordStream=null;mediaRecorder=null;
  setVoiceRecordUI('hidden');console.warn('[Connect voice recording]',err);
  toast(err.name==='NotAllowedError'?'Allow microphone access in your browser settings to record voice notes.':'Microphone could not start. Check microphone permission and try again.');
 }
}
function toggleVoicePause(){
 if(!mediaRecorder)return;
 if(mediaRecorder.state==='recording'){
  mediaRecorder.pause();voiceElapsedMs+=Date.now()-voiceRunStartedAt;setVoiceRecordUI('paused');voiceClock();
 }else if(mediaRecorder.state==='paused'){
  mediaRecorder.resume();voiceRunStartedAt=Date.now();setVoiceRecordUI('recording');
 }
}
function finishVoiceRecording(cancel){
 if(!mediaRecorder){if(cancel){recordCancelled=true;setVoiceRecordUI('hidden')}return}
 recordCancelled=!!cancel;
 if(!cancel&&mediaRecorder.state==='recording')voiceElapsedMs+=Date.now()-voiceRunStartedAt;
 clearInterval(voiceTimerHandle);voiceTimerHandle=null;
 setVoiceRecordUI('finishing');
 try{mediaRecorder.stop()}catch(e){console.warn('[Connect voice stop]',e)}
}
function discardVoicePreview(){
 pendingFile=null;if(voicePreviewUrl)URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl=null;
 $('connectVoicePreview').hidden=true;$('connectVoicePreviewAudio').pause();$('connectVoicePreviewAudio').removeAttribute('src');$('connectVoicePreviewAudio').load();
 $('connectVoiceDuration').textContent='0:00';updateComposerPreviews();
}

async function searchGroupMessages(query){
 if(!active||active.kind!=='group')return;const term=String(query||'').trim();const box=$('connectGroupSearchResults');box.replaceChildren();if(term.length<2){box.append(textNode('small','connect-search-hint','Enter at least two characters.'));return}
 const safe=term.replace(/[%,]/g,' ').trim();const base=()=>db.from('connect_group_messages').select('id,body,attachment_name,created_at,author_id').eq('group_id',active.id).order('created_at',{ascending:false}).limit(25);
 const tasks=[base().ilike('body','%'+safe+'%'),base().ilike('attachment_name','%'+safe+'%')];
 if(/^\d{4}-\d{2}-\d{2}$/.test(term)){const start=new Date(term+'T00:00:00');const end=new Date(start.getTime()+86400000);tasks.push(base().gte('created_at',start.toISOString()).lt('created_at',end.toISOString()))}
 const profiles=await db.rpc('connect_group_member_profiles',{p_group_id:active.id});const matches=(profiles.data||[]).filter(p=>String(p.full_name||'').toLowerCase().includes(term.toLowerCase()));if(matches.length)tasks.push(base().in('author_id',matches.map(p=>p.profile_id)));
 const results=await Promise.all(tasks);const found=new Map();results.forEach(r=>(r.data||[]).forEach(m=>found.set(m.id,m)));const rows=[...found.values()].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)).slice(0,35);
 if(!rows.length){box.append(textNode('small','connect-search-hint','No matching messages found.'));return}
 const people=await db.rpc('prime_community_public_profiles',{p_profile_ids:[...new Set(rows.map(m=>m.author_id))]});const names=new Map((people.data||[]).map(p=>[p.profile_id,p.full_name]));
 rows.forEach(m=>{const btn=document.createElement('button');btn.type='button';btn.className='connect-group-search-result';const author=document.createElement('strong');author.textContent=names.get(m.author_id)||'Student';const snippet=document.createElement('span');snippet.textContent=m.body||m.attachment_name||'[Attachment]';const date=document.createElement('small');date.textContent=new Date(m.created_at).toLocaleString();btn.append(author,snippet,date);btn.addEventListener('click',async()=>{const id=m.id;$('connectDetailsBack').click();focusMessageId=id;await loadMessages();const node=document.querySelector('[data-message-id="'+id+'"]');node?.scrollIntoView({behavior:'smooth',block:'center'});node?.classList.add('connect-message-highlight');setTimeout(()=>node?.classList.remove('connect-message-highlight'),1400)});box.append(btn)});
}
async function loadGroupMembers(reset=true){
 if(!active||active.kind!=='group'||groupMembersLoading)return;
 const list=$('connectMembersList');
 let more=$('connectMembersMore');
 if(reset){groupMembersOffset=0;groupMembersTotal=0;list.replaceChildren();more?.remove();more=null;}
 groupMembersLoading=true;
 if(more)more.disabled=true;
 try{
  const {data:members,error}=await db.rpc('connect_group_member_profiles_page',{p_group_id:active.id,p_limit:60,p_offset:groupMembersOffset});
  if(error)throw error;
  const rows=members||[];
  if(rows.length)groupMembersTotal=Number(rows[0].total_count)||groupMembersTotal;
  const isOwner=active.group.owner_id===me.id;
  $('connectDetailsMemberCount').textContent=groupMembersTotal.toLocaleString()+' members';
  rows.forEach(m=>{
   const row=document.createElement('div');row.className='connect-member-row';
   row.append(imageNode(m.avatar_url,'connect-member-avatar',m.full_name));
   const name=document.createElement('span');name.className='connect-member-name';name.textContent=m.full_name||'PRIME CBT Student';
   const role=document.createElement('small');role.textContent=m.profile_id===me.id&&isSuperAdmin?'Super Admin':m.role==='owner'?'Owner':m.role==='admin'?'Group admin':'Member';name.append(role);row.append(name);
   if(canManageActiveGroup&&m.profile_id!==me.id&&m.role!=='owner'){
    row.append(makeAction('Remove',async()=>{if(!confirm('Remove this member from the group?'))return;const {error}=await db.from('connect_group_members').delete().eq('group_id',active.id).eq('user_id',m.profile_id);toast(error?'Could not remove member.':'Member removed.');loadGroupMembers(true)},'connect-member-remove'));
    row.append(makeAction(m.role==='admin'?'Demote':'Make admin',async()=>{const {error}=await db.from('connect_group_members').update({role:m.role==='admin'?'member':'admin'}).eq('group_id',active.id).eq('user_id',m.profile_id);toast(error?'Could not update role.':'Member role updated.');loadGroupMembers(true)},'connect-member-role'));
   }
   list.append(row);
  });
  groupMembersOffset+=rows.length;
  if(!more){more=makeAction('Load more members',()=>loadGroupMembers(false),'connect-member-more');more.id='connectMembersMore';list.insertAdjacentElement('afterend',more);}
  const remaining=Math.max(0,groupMembersTotal-groupMembersOffset);
  more.hidden=remaining===0;
  more.textContent=remaining?'Load more members · '+remaining.toLocaleString()+' remaining':'All members loaded';
 }catch(error){toast(error.message||'Could not load group members.');}
 finally{groupMembersLoading=false;if(more)more.disabled=false;}
}
async function leaveCurrentGroup(){
 if(!active||active.kind!=='group'||!confirm('Leave '+active.group.name+'? You can join again later while this group is public.'))return;
 const {error}=await db.from('connect_group_members').delete().eq('group_id',active.id).eq('user_id',me.id);
 if(error){toast('Could not leave this group.');return}
 toast('You left the group.');back();
}
async function createGroupInvite(){if(!active||active.kind!=='group'||(!canManageActiveGroup&&active.group.allow_member_invites!==true))return;const days=Number($('connectInviteExpiry').value)||0;const expires_at=days?new Date(Date.now()+days*86400000).toISOString():null;const {data,error}=await db.from('connect_group_invites').insert({group_id:active.id,created_by:me.id,expires_at}).select('token').single();if(error){toast(error.message||'Invite could not be created.');return}const url=location.origin+'/community-invite/'+data.token;$('connectInviteStatus').textContent=url;$('connectInviteRegenerate').hidden=!canManageActiveGroup;try{await navigator.clipboard.writeText(url);toast('Group invitation link copied.')}catch(e){window.prompt('Copy this invitation link',url)}}
async function conversationOptions(){if(!active||active.kind==='group')return;
 const choice=window.prompt('Conversation options: type BLOCK to block this student, or REPORT to report them.','');
 if(!choice)return;
 if(choice.trim().toLowerCase()==='block'){
  if(!confirm('Block this student? They will no longer be able to message you, and you will not be able to message them.'))return;
  const {error}=await db.from('connect_user_blocks').insert({blocker_id:me.id,blocked_id:active.id});
  if(error)toast('Could not block this student.');else{toast('Student blocked.');back()}
 }else if(choice.trim().toLowerCase()==='report')await reportUser(active.id,null);
}
async function acceptConnectInvite(){const token=new URLSearchParams(location.search).get('invite');if(!token)return;const {data:preview,error:previewError}=await db.rpc('connect_public_invite_preview',{p_token:token});if(previewError||!preview){toast('This invitation is invalid or has expired.');return}if(!confirm('Join '+(preview.name||'this group')+'?\\n\\n'+(preview.description||'You will be added to this PRIME CBT group.')))return;const {error}=await db.rpc('connect_accept_group_invite',{p_token:token});if(error)toast(error.message||'Invitation could not be accepted.');else toast('You joined '+preview.name+'.');history.replaceState({},'',location.pathname+'?tab=connect');}

async function ensureConnectData(){
 const auth=window.PrimeAuth?.client||window.supabaseClient;
 if(!auth)throw new Error('The secure sign-in library is unavailable. Please reload Community.');
 db={auth:auth.auth,from(){const error=new Error('This Connect feature is being moved to Cloudflare D1.');const query={select(){return query},eq(){return query},neq(){return query},in(){return query},or(){return query},order(){return query},limit(){return query},is(){return query},contains(){return query},match(){return query},gt(){return query},gte(){return query},lt(){return query},ilike(){return query},filter(){return query},insert(){return Promise.reject(error)},update(){return Promise.reject(error)},upsert(){return Promise.reject(error)},delete(){return Promise.reject(error)},single(){return Promise.reject(error)},maybeSingle(){return Promise.reject(error)},then(resolve,reject){return Promise.reject(error).then(resolve,reject)}};return query},rpc(){return Promise.reject(new Error('This Connect feature is awaiting its D1 endpoint.'))}};
 if(!me){const {data,error}=await auth.auth.getSession();if(error)throw error;if(!data?.session){location.replace('auth.html?mode=login&next='+encodeURIComponent('community.html'+location.search));return false}me=data.session.user;}
 if(!connectAccessChecked){const result=await connectRequest('connect_status');connectAccessChecked=true;connectAccessAllowed=result.can_access===true;isSuperAdmin=result.is_super_admin===true;}
 if(!connectAccessAllowed)return false;
 if(!connectDataLoaded){
  if(!connectDataPromise)connectDataPromise=Promise.allSettled([loadGroups(),loadDMs()]).then(results=>{const failures=results.filter(x=>x.status==='rejected');if(failures.length)throw failures[0].reason;connectDataLoaded=true;}).finally(()=>{connectDataPromise=null;});
  await connectDataPromise;
 }
 return true;
}
async function warmConnectData(){
 try{await ensureConnectData();}catch(error){console.warn('[Connect preload]',error);}
}
async function loadHome(){
 const allowed=await ensureConnectData();
 if(!allowed){toast('Connect is not available for this account yet.');switchSpace('announcements');return;}
 await acceptConnectInvite();
}
function back(){messageLoadSeq++;if(new URLSearchParams(location.search).has('chat'))history.replaceState({},'',location.pathname+'?tab=connect');clearTimeout(typingTimer);if(voicePermissionPending){recordCancelled=true;voicePointerHeld=false}if(mediaRecorder?.state==='recording')stopVoiceRecording(true);recordStream?.getTracks().forEach(track=>track.stop());recordStream=null;if(voicePreviewUrl){URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl=null}$('connectVoicePreview').hidden=true;$('connectVoicePreviewAudio').removeAttribute('src');if(active)setTypingPresence(false).catch(()=>{});if(chatChannel?.timer)clearInterval(chatChannel.timer);chatChannel=nullactive=null;replyTarget=null;pendingFile=null;pendingMentions=[];pendingMentionLabels={};$('connectGroupDetails').hidden=true;$('connectChatView').hidden=true;$('connectHome').hidden=false;updateComposerPreviews();Promise.all([loadDMs(),loadGroups()]).catch(console.warn)}
function handleConnectPopState(){if(!$('connectGroupDetails').hidden){$('connectGroupDetails').hidden=true;return}if(active){back();return}if(new URLSearchParams(location.search).get('chat'))history.replaceState({},'',location.pathname+'?tab=connect')}
function updateConnectViewport(){const vv=window.visualViewport;const height=vv?.height||window.innerHeight;document.documentElement.style.setProperty('--connect-viewport-height',height+'px');document.documentElement.style.setProperty('--connect-viewport-top',(vv?.offsetTop||0)+'px');}
function init(){if(connectInitStarted)return;connectInitStarted=true;const ann=$('announcementsSpaceTab'),con=$('connectSpaceTab');if(!ann||!con||!$('connectRoot'))return;updateConnectViewport();window.addEventListener('resize',updateConnectViewport);window.visualViewport?.addEventListener('resize',updateConnectViewport);window.visualViewport?.addEventListener('scroll',updateConnectViewport);ann.addEventListener('click',()=>switchSpace('announcements'));con.addEventListener('click',()=>switchSpace('connect'));$('connectBack').addEventListener('click',()=>{if(active&&(history.state?.primeConnectChat||history.state?.primeConnectDetails))history.back();else back()});window.addEventListener('popstate',handleConnectPopState);$('connectComposer').addEventListener('submit',sendMessage);

  $('connectTopSearch').addEventListener('click',()=>$('connectUserSearch').focus());$('connectUserSearch').addEventListener('focus',()=>{directoryQuery=$('connectUserSearch').value.trim();$('connectDirectorySearch').value=directoryQuery;openPeopleDirectory()});
  $('connectUserSearch').addEventListener('input',e=>{directoryQuery=e.target.value.trim();$('connectDirectorySearch').value=directoryQuery;clearTimeout(searchTimer);searchTimer=setTimeout(()=>loadDirectory(true).catch(err=>{console.warn('[Connect student search]',err);toast('Student search failed. Please try again.')}),250)});
 $('connectDirectoryBack').addEventListener('click',closePeopleDirectory);
 $('connectDirectoryMore').addEventListener('click',()=>loadDirectory(false).catch(err=>{console.warn(err);toast('Could not load more students.')}));
 $('connectDirectorySearch').addEventListener('input',e=>{clearTimeout(searchTimer);directoryQuery=e.target.value.trim();$('connectUserSearch').value=directoryQuery;searchTimer=setTimeout(()=>loadDirectory(true).catch(err=>{console.warn('[Connect directory search]',err);toast('Student search failed. Please try again.')}),250)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('connectDirectoryPanel').hidden)closePeopleDirectory()});
  $('connectGroupsTab').addEventListener('click',()=>setConnectInbox('groups'));
 $('connectMessagesTab').addEventListener('click',()=>setConnectInbox('messages'));$('connectDiscoverTab').addEventListener('click',()=>setConnectInbox('discover'));
 $('connectChatSearchToggle').addEventListener('click',toggleChatSearch);$('connectChatSearchInput').addEventListener('input',filterChatMessages);$('connectChatSearchClear').addEventListener('click',()=>{$('connectChatSearchInput').value='';filterChatMessages();$('connectChatSearchInput').focus()});$('connectChatMore').addEventListener('click',()=>conversationOptions().catch(console.warn));
 $('connectGroupInfoTrigger').addEventListener('click',()=>openGroupDetails().catch(e=>toast(e.message||'Group details unavailable.')));$('connectDetailsBack').addEventListener('click',()=>{if(history.state?.primeConnectDetails)history.back();else $('connectGroupDetails').hidden=true});$('connectSaveGroupDetails').addEventListener('click',saveGroupDetails);$('connectGroupCoverInput').addEventListener('change',previewGroupCover);$('connectGroupSearchInput').addEventListener('input',e=>{clearTimeout(groupSearchTimer);const value=e.target.value;groupSearchTimer=setTimeout(()=>searchGroupMessages(value).catch(err=>toast(err.message||'Search failed.')),260)});$('connectAddMembersSearch').addEventListener('input',e=>{clearTimeout(memberSearchTimer);memberSearchTimer=setTimeout(()=>searchGroupMembers(e.target.value.trim()),250)});$('connectAddSelected').addEventListener('click',addSelectedGroupMembers);$('connectAddAll').addEventListener('click',addAllGroupMembers);$('connectInviteCopy').addEventListener('click',createGroupInvite);$('connectInviteRegenerate').addEventListener('click',regenerateGroupInvite);$('connectInviteRevoke').addEventListener('click',revokeGroupInvites);$('connectLeaveGroup').addEventListener('click',()=>leaveCurrentGroup().catch(console.warn));$('connectMuteGroup').addEventListener('change',async e=>{const {error}=await db.rpc('connect_set_group_muted',{p_group_id:active.id,p_muted:e.target.checked});if(error){e.target.checked=!e.target.checked;toast(error.message||'Notification preference could not be saved.')}else toast(e.target.checked?'Group muted.':'Group notifications enabled.')});$('connectPresenceVisibility').addEventListener('change',async e=>{const {error}=await db.rpc('connect_set_online_visibility',{p_show_online:e.target.checked});if(error){e.target.checked=!e.target.checked;toast(error.message||'Online visibility could not be saved.');return}showOnline=e.target.checked;if(chatChannel){if(showOnline)await chatChannel.track({user_id:me.id,online_at:new Date().toISOString()});else await chatChannel.untrack()}toast(showOnline?'Online status is visible to chat members.':'Online status is hidden.');});
 $('connectReplyCancel').addEventListener('click',()=>{replyTarget=null;updateComposerPreviews()});
 $('connectAttachmentCancel').addEventListener('click',()=>{pendingFile=null;updateComposerPreviews()});
 $('connectAttachButton').addEventListener('click',()=>{$('connectAttachmentSheet').hidden=!$('connectAttachmentSheet').hidden});$('connectChooseMedia').addEventListener('click',()=>{$('connectAttachmentSheet').hidden=true;$('connectAttachmentInput').accept='image/*,video/mp4,video/webm';$('connectAttachmentInput').click()});$('connectChooseDocument').addEventListener('click',()=>{$('connectAttachmentSheet').hidden=true;$('connectAttachmentInput').accept='.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt';$('connectAttachmentInput').click()});
 $('connectAttachmentInput').addEventListener('change',e=>{pendingFile=e.target.files?.[0]||null;updateComposerPreviews()});$('connectCreatePoll').addEventListener('click',()=>createGroupPoll().catch(e=>toast(e.message||'Poll could not be created.')));
 bindVoiceRecording();$('connectVoiceDiscard').addEventListener('click',discardVoicePreview);setConnectInbox('messages');
 $('connectEmojiButton').addEventListener('click',()=>{$('connectComposerEmojiPicker').hidden=!$('connectComposerEmojiPicker').hidden});
 $('connectComposerEmojiPicker').addEventListener('click',e=>{const choice=e.target.closest('[data-emoji]');if(!choice)return;const field=$('connectMessageInput'),emoji=choice.dataset.emoji,start=field.selectionStart,end=field.selectionEnd;field.value=field.value.slice(0,start)+emoji+field.value.slice(end);field.focus();field.setSelectionRange(start+emoji.length,start+emoji.length);field.dispatchEvent(new Event('input',{bubbles:true}));$('connectComposerEmojiPicker').hidden=true});
 document.addEventListener('click',e=>{if(!e.target.closest('#connectEmojiButton')&&!e.target.closest('#connectComposerEmojiPicker'))$('connectComposerEmojiPicker').hidden=true});$('connectVoicePreviewSpeed').addEventListener('click',()=>{previewSpeedIndex=(previewSpeedIndex+1)%3;$('connectVoicePreviewAudio').playbackRate=[1,1.5,2][previewSpeedIndex];$('connectVoicePreviewSpeed').textContent=['1×','1.5×','2×'][previewSpeedIndex]});$('connectMessageInput').addEventListener('input',e=>{syncComposerMode();e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight,112)+'px';mentionCandidates();if(active){setTypingPresence(true).catch(()=>{});loadTyping().catch(()=>{});clearTimeout(typingTimer);typingTimer=setTimeout(()=>setTypingPresence(false).catch(()=>{}),2400)}});$('connectMessageInput').addEventListener('blur',()=>{clearTimeout(typingTimer);if(active)setTypingPresence(false).catch(()=>{})});document.querySelectorAll('[data-shared-kind]').forEach(btn=>btn.addEventListener('click',()=>loadSharedItems(btn.dataset.sharedKind).catch(console.warn)));warmConnectData();if(new URLSearchParams(location.search).get('tab')==='connect')switchSpace('connect');}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();