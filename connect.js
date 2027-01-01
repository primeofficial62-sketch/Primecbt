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
 const {data,error}=await db.from('connect_groups').select('id,name,description,course,visibility,cover_image_url,created_at,owner_id').eq('is_active',true).eq('visibility','public').order('sort_order').order('created_at',{ascending:false}).limit(100);
 if(error)throw error;
 const {data:members,error:memberError}=await db.from('connect_group_members').select('group_id').eq('user_id',me.id);if(memberError)throw memberError;
 const joined=new Set((members||[]).map(x=>x.group_id));
 const rows=(data||[]).filter(g=>!joined.has(g.id));
 host.replaceChildren();
 rows.forEach(g=>{
  const card=document.createElement('article');card.className='connect-discover-card';
  const top=document.createElement('div');top.className='connect-discover-card-top';top.append(imageNode(g.cover_image_url,'connect-group-avatar',g.name));
  const meta=document.createElement('div');meta.className='connect-discover-card-copy';const title=document.createElement('strong');title.textContent=g.name;const desc=document.createElement('span');desc.textContent=g.description||g.course||'Student community';meta.append(title,desc);top.append(meta);
  const action=document.createElement('button');action.type='button';action.textContent='Join group';action.addEventListener('click',async()=>{action.disabled=true;const joinedResult=await db.from('connect_group_members').insert({group_id:g.id,user_id:me.id});if(joinedResult.error){action.disabled=false;toast(joinedResult.error.message||'Could not join this group.');return}toast('You joined '+g.name+'.');await loadGroups();setConnectInbox('groups')});
  card.append(top,action);host.append(card);
 });
 state.textContent=rows.length?'':'You have joined all available public groups.';state.hidden=rows.length>0;
}
function switchSpace(space){
 const connect=space==='connect';window.primeCommunitySpace?.(connect?'connect':'feed');
 const main=$('communityMain');
 const feed=main?.querySelector('.community-content');
 const root=$('connectRoot');
 main?.classList.toggle('is-connect-mode',connect);
 if(feed){feed.hidden=connect;feed.style.display=connect?'none':'';}
 if(root){root.hidden=!connect;root.style.display=connect?'block':'none';}
 const globalSearch=$('openSearch');if(globalSearch)globalSearch.hidden=connect;$('connectTopSearch').hidden=!connect;
 $('communityFilterBar')?.toggleAttribute('hidden',connect);
 document.querySelector('.community-filter-bar')?.toggleAttribute('hidden',connect);
 $('communityFilterPanel')?.setAttribute('hidden','');
 $('communityFilterBackdrop')?.setAttribute('hidden','');
 $('announcementsSpaceTab').classList.toggle('is-active',!connect);
 $('connectSpaceTab').classList.toggle('is-active',connect);
 $('announcementsSpaceTab').setAttribute('aria-selected',String(!connect));
 $('connectSpaceTab').setAttribute('aria-selected',String(connect));
 if(connect){
  const params=new URLSearchParams(location.search);params.set('tab','connect');
  history.replaceState({},'',location.pathname+'?'+params.toString());
  loadHome().catch(e=>{console.error('[Connect]',e);$('connectGroupsState').textContent='Groups could not load. Tap Connect again to retry.';$('connectGroupsState').hidden=false;$('connectDmsState').textContent='Messages could not load. Tap Connect again to retry.';$('connectDmsState').hidden=false;toast('Connect could not load. Please try again.')});
 }else{history.replaceState({},'',location.pathname);}
}
function openPeopleDirectory(){
 const panel=$('connectDirectoryPanel');if(!panel)return;
 panel.hidden=false;requestAnimationFrame(()=>panel.classList.add('is-open'));
 $('connectHome').classList.add('directory-open');
 $('connectDirectorySearch').focus({preventScroll:true});
 loadDirectory(true).catch(err=>{console.warn('[Connect directory]',err);$('connectDirectoryState').textContent='Could not load students. Please try again.'});
}
function closePeopleDirectory(){
 const panel=$('connectDirectoryPanel');if(!panel)return;
 panel.classList.remove('is-open');$('connectHome').classList.remove('directory-open');
 setTimeout(()=>{if(!panel.classList.contains('is-open'))panel.hidden=true},240);
}
function directoryStudentRow(p){
 const row=document.createElement('button');row.type='button';row.className='connect-directory-student';
 row.append(imageNode(p.avatar_url,'connect-directory-avatar',p.full_name));
 const details=document.createElement('span');details.className='connect-directory-student-info';
 const name=document.createElement('strong');name.textContent=p.full_name||'PRIME CBT Student';details.append(name);
 const academic=p.show_academic_details===false?[]:[p.department,p.college||p.institution,p.study_level||p.level].filter(Boolean);
 if(academic.length){const line=document.createElement('span');line.className='connect-directory-academic';line.textContent=academic.join(' · ');details.append(line)}
 if(p.show_bio!==false&&p.bio){const bio=document.createElement('span');bio.className='connect-directory-bio';bio.textContent=p.bio;details.append(bio)}
 row.append(details);
 const action=document.createElement('span');action.className='connect-directory-message-icon';action.setAttribute('aria-hidden','true');action.textContent='›';row.append(action);
 row.addEventListener('click',()=>{closePeopleDirectory();openDM(p).catch(err=>{console.warn('[Connect directory DM]',err);toast('Could not open this conversation.')})});
 return row;
}
async function loadDirectory(reset=false){
 if(directoryLoading){if(reset)directoryReloadPending=true;return}
 if(reset){directoryOffset=0;directoryHasMore=false;$('connectDirectoryList').replaceChildren();$('connectDirectoryMore').hidden=true}
 directoryLoading=true;
 const state=$('connectDirectoryState');state.hidden=false;state.textContent='Finding students…';
 try{
  const {data,error}=await db.rpc('prime_community_student_directory',{p_query:directoryQuery||null,p_institution:null,p_department:null,p_level:null,p_limit:60,p_offset:directoryOffset});
  if(error)throw error;
  const rows=(data||[]).filter(p=>p.profile_id!==me.id);
  $('connectDirectoryList').append(...rows.map(directoryStudentRow));
  directoryOffset+=rows.length;
  const total=Number(rows[0]?.total_count)||directoryOffset;
  directoryHasMore=rows.length===60&&directoryOffset<total;
  state.textContent=directoryOffset?'':'No students found. Try another search.';
  state.hidden=!!directoryOffset;
  $('connectDirectoryMore').hidden=!directoryHasMore;
 }catch(error){state.textContent='Could not load students. Please try again.';state.hidden=false;throw error}
 finally{directoryLoading=false;if(directoryReloadPending){directoryReloadPending=false;loadDirectory(true).catch(err=>console.warn('[Connect directory refresh]',err))}}
}

function groupRow(g,groupMeta={}){const b=document.createElement('button');b.type='button';b.className='connect-list-row';const avatar=imageNode(g.cover_image_url,'connect-group-avatar',g.name);b.append(avatar);const copy=document.createElement('span');copy.className='connect-list-copy';const top=document.createElement('span');top.className='connect-list-titleline';const title=document.createElement('strong');title.className='connect-list-title';title.textContent=g.name;top.append(title);const preview=document.createElement('span');preview.className='connect-list-preview';preview.textContent=groupMeta.latest?((groupMeta.latest.author_id===me.id?'You: ':'')+(groupMeta.latest.body||'[Attachment]')):(g.description||'Open group conversation');const meta=document.createElement('span');meta.className='connect-list-meta';const official=document.createElement('span');official.className='connect-official';official.textContent=g.name==='PRIME CBT Community'?'OFFICIAL GROUP':'';meta.append(official);copy.append(top,preview,meta);b.append(copy);if(groupMeta.unread){const badge=document.createElement('span');badge.className='connect-unread';badge.textContent=String(groupMeta.unread);b.append(badge)}if(groupMeta.latest){const time=document.createElement('time');time.className='connect-list-time';time.textContent=stamp(groupMeta.latest.created_at);b.append(time)}b.addEventListener('click',()=>openGroup(g));return b}
async function loadGroups(q=''){
 const state=$('connectGroupsState');state.textContent='Loading groups…';state.hidden=false;
 const {data,error}=await db.from('connect_groups').select('id,name,description,course,visibility,cover_image_url,created_at,owner_id,allow_member_invites,send_messages_mode,attachments_mode,polls_mode,allow_mentions_all,disappearing_seconds').eq('is_active',true).order('sort_order',{ascending:true}).order('created_at',{ascending:false}).limit(100);
 if(error)throw error;
 const groupsData=data||[]; // RLS already limits ordinary users to public, owned, or joined groups.
 const {data:memberRows,error:memberError}=await db.from('connect_group_members').select('group_id').eq('user_id',me.id);
 if(memberError)console.warn('[Connect memberships]',memberError.message);
 const joinedIds=[...new Set((memberRows||[]).map(x=>x.group_id))];
 groups=groupsData.filter(g=>(joinedIds.includes(g.id)||g.owner_id===me.id)&&(!q||[g.name,g.description,g.course].join(' ').toLowerCase().includes(q.toLowerCase())));
 const list=$('connectGroupsList');
 // Show the actual group directory as soon as its primary query returns.
 list.replaceChildren(...groups.map(g=>groupRow(g)));
 const count=$('connectGroupsCount');if(count)count.textContent=groups.length?String(groups.length)+' groups':'';
 state.textContent=groups.length?'':'No groups are available yet.';state.hidden=!!groups.length;
 if(!groups.length)return;
 if(!joinedIds.length)return;
 const r=await db.from('connect_group_messages').select('id,group_id,author_id,body,created_at').in('group_id',joinedIds).order('created_at',{ascending:false}).limit(300);
 if(r.error){console.warn('[Connect group previews]',r.error.message);return}
 const messages=r.data||[],messageIds=messages.filter(m=>m.author_id!==me.id).map(m=>m.id);
 let readIds=new Set();
 if(messageIds.length){const rr=await db.from('connect_group_message_reads').select('message_id').eq('user_id',me.id).in('message_id',messageIds);if(!rr.error)readIds=new Set((rr.data||[]).map(x=>x.message_id))}
 const latest=new Map(),unread=new Map();
 messages.forEach(m=>{if(!latest.has(m.group_id))latest.set(m.group_id,m);if(m.author_id!==me.id&&!readIds.has(m.id))unread.set(m.group_id,(unread.get(m.group_id)||0)+1)});
 list.replaceChildren(...groups.map(g=>groupRow(g,{latest:latest.get(g.id),unread:unread.get(g.id)||0})));
}
async function loadDMs(){const state=$('connectDmsState');state.textContent='Loading private messages…';state.hidden=false;const {data,error}=await db.from('messages').select('id,sender_id,receiver_id,content,created_at,read_at').or('sender_id.eq.'+me.id+',receiver_id.eq.'+me.id).order('created_at',{ascending:false}).limit(300);if(error)throw error;const latest=new Map(),unread=new Map();(data||[]).forEach(m=>{const other=m.sender_id===me.id?m.receiver_id:m.sender_id;if(other&&!latest.has(other))latest.set(other,m);if(m.receiver_id===me.id&&!m.read_at)unread.set(other,(unread.get(other)||0)+1)});const ids=[...latest.keys()];if(!ids.length){$('connectDmsList').replaceChildren();state.textContent='Your private conversations will appear here. Tap a student above to start one.';return}const {data:people,error:pe}=await db.rpc('prime_community_public_profiles',{p_profile_ids:ids});if(pe)throw pe;const byId=new Map((people||[]).map(p=>[p.profile_id,p]));dmContacts=ids.map(id=>byId.get(id)).filter(Boolean);const list=$('connectDmsList');list.replaceChildren();ids.forEach(id=>{const m=latest.get(id),p=byId.get(id)||{full_name:'PRIME CBT Student'},b=document.createElement('button');b.type='button';b.className='connect-list-row';b.append(imageNode(p.avatar_url,'connect-dm-avatar',p.full_name));const copy=document.createElement('span');copy.className='connect-list-copy';const top=document.createElement('span');top.className='connect-list-titleline';const name=document.createElement('strong');name.className='connect-list-title';name.textContent=p.full_name||'PRIME CBT Student';const time=document.createElement('time');time.className='connect-list-time';time.textContent=stamp(m.created_at);top.append(name,time);const preview=document.createElement('span');preview.className='connect-list-preview';preview.textContent=(m.sender_id===me.id?'You: ':'')+m.content;copy.append(top,preview);const unreadCount=unread.get(id)||0;if(unreadCount){const badge=document.createElement('span');badge.className='connect-unread';badge.textContent=String(unreadCount);b.append(badge)}b.append(copy);b.addEventListener('click',()=>openDM({...p,profile_id:id}));list.append(b)});state.hidden=true}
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
 const allowed=await db.rpc('connect_can_message_user',{p_target_id:id});
 if(allowed.error||allowed.data!==true){toast('Private messaging is not available for this student.');return}
 clearTimeout(typingTimer);if(active)setTypingPresence(false).catch(()=>{});history.pushState({primeConnectChat:true,kind:'dm',id},'',location.pathname+'?tab=connect&chat='+encodeURIComponent(id));active={kind:'dm',id,person:p};if(!dmContacts.some(x=>x.profile_id===id))dmContacts.push(p);setChatHeader(p.full_name||'PRIME CBT Student',[p.department,p.institution].filter(Boolean).join(' · ')||'Private conversation',p.avatar_url,'');
 await loadMessages();subscribeChat();loadTyping().catch(()=>{});
}
async function openGroup(g){
 const {data:member,error:meErr}=await db.from('connect_group_members').select('group_id').eq('group_id',g.id).eq('user_id',me.id).maybeSingle();
 if(meErr)throw meErr;
 if(!member){const joined=await db.from('connect_group_members').insert({group_id:g.id,user_id:me.id});if(joined.error&&joined.error.code!=='23505')throw joined.error}
 clearTimeout(typingTimer);if(active)setTypingPresence(false).catch(()=>{});history.pushState({primeConnectChat:true,kind:'group',id:g.id},'',location.pathname+'?tab=connect&chat='+encodeURIComponent(g.id));active={kind:'group',id:g.id,group:g};const role=await db.rpc('connect_is_group_admin',{p_group_id:g.id});canManageActiveGroup=isSuperAdmin||role.data===true;setChatHeader(g.name,'Tap here for group information',g.cover_image_url,g.description);
 await loadMessages();subscribeChat();loadTyping().catch(()=>{});
}
async function connectFileToken(){
 const {data,error}=await db.auth.getSession();if(error)throw error;
 const token=data?.session?.access_token;if(!token)throw new Error('Your session has expired. Please sign in again.');
 return token;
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
async function reportUser(userId,messageId,reportedContent){
 const reason=window.prompt('Why are you reporting this message or student?');if(!reason||reason.trim().length<3)return;
 const {error}=await db.from('connect_message_reports').insert({reporter_id:me.id,reported_user_id:userId,message_id:messageId||null,group_id:active?.kind==='group'?active.id:null,conversation_kind:active?.kind==='dm'?'dm':'group',reported_content:String(reportedContent||'').slice(0,4000)||null,reason:reason.trim()});
 toast(error?'Report could not be submitted.':'Report sent to PRIME CBT administrators.');
}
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
 if(!active)return;const current=active;$('connectPinnedBanner').hidden=true;$('connectTypingIndicator').hidden=true;const area=$('connectMessages');area.replaceChildren();
 const state=document.createElement('div');state.className='connect-state';state.textContent='Loading conversation…';area.append(state);
 let rows=[],error=null;
 if(current.kind==='group'){
  const r=await db.from('connect_group_messages').select('id,group_id,author_id,body,created_at,attachment_url,attachment_name,attachment_type,attachment_size,reply_to_id,edited_at,deleted_at,mentions,forwarded_from_id,poll_id,expires_at').eq('group_id',current.id).order('created_at',{ascending:true}).limit(300);rows=(r.data||[]).filter(m=>!m.expires_at||new Date(m.expires_at)>new Date());error=r.error;
 }else{
  const r=await db.from('messages').select('id,sender_id,receiver_id,content,created_at,read_at,delivered_at,attachment_url,attachment_name,attachment_type,attachment_size,reply_to_id,edited_at,deleted_at,mentions,forwarded_from_id').or('and(sender_id.eq.'+me.id+',receiver_id.eq.'+current.id+'),and(sender_id.eq.'+current.id+',receiver_id.eq.'+me.id+')').order('created_at',{ascending:true}).limit(300);rows=r.data||[];error=r.error;
 }
 if(error){state.textContent='Messages could not load. '+error.message;return}
 if(focusMessageId){const wanted=focusMessageId;focusMessageId=null;if(!rows.some(m=>m.id===wanted)){const extra=current.kind==='group'?await db.from('connect_group_messages').select('id,group_id,author_id,body,created_at,attachment_url,attachment_name,attachment_type,attachment_size,reply_to_id,edited_at,deleted_at,mentions,forwarded_from_id,poll_id,expires_at').eq('id',wanted).eq('group_id',current.id).maybeSingle():await db.from('messages').select('id,sender_id,receiver_id,content,created_at,read_at,delivered_at,attachment_url,attachment_name,attachment_type,attachment_size,reply_to_id,edited_at,deleted_at,mentions,forwarded_from_id').eq('id',wanted).maybeSingle();if(extra.data)rows.push(extra.data);rows.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at))}}
 const {data:hiddenRows}=await db.from('connect_message_hidden').select('message_id').eq('user_id',me.id).eq('conversation_kind',current.kind);const hiddenIds=new Set((hiddenRows||[]).map(x=>x.message_id));rows=rows.filter(m=>!hiddenIds.has(m.id));
 if(!rows.length){state.textContent='No messages yet. Say hello to start the conversation.';return}
 const ids=[...new Set(rows.map(m=>current.kind==='group'?m.author_id:m.sender_id))];
 const {data:people}=current.kind==='group'?await db.rpc('connect_group_member_profiles',{p_group_id:current.id}):await db.rpc('prime_community_public_profiles',{p_profile_ids:ids});
 const byId=new Map((people||[]).map(p=>[p.profile_id,p]));
 const msgIds=rows.map(m=>m.id);
 const reactionTable=current.kind==='group'?'connect_group_message_reactions':'connect_message_reactions';
 const {data:reactions}=await db.from(reactionTable).select('message_id,user_id,emoji').in('message_id',msgIds);
 const reactionMap=new Map();(reactions||[]).forEach(r=>{if(!reactionMap.has(r.message_id))reactionMap.set(r.message_id,[]);reactionMap.get(r.message_id).push(r)});
 let readMap=new Map();
 if(current.kind==='group'){
  const unreadRows=rows.filter(m=>m.author_id!==me.id).map(m=>({message_id:m.id,user_id:me.id}));const before=await db.from('connect_group_message_reads').select('message_id').eq('user_id',me.id).in('message_id',msgIds);const readBefore=new Set((before.data||[]).map(x=>x.message_id));var firstUnreadId=rows.find(m=>m.author_id!==me.id&&!readBefore.has(m.id))?.id||null;
  if(unreadRows.length)await db.from('connect_group_message_reads').upsert(unreadRows,{onConflict:'message_id,user_id',ignoreDuplicates:true});
  const {data:reads}=await db.from('connect_group_message_reads').select('message_id,user_id').in('message_id',msgIds);
  (reads||[]).forEach(r=>readMap.set(r.message_id,(readMap.get(r.message_id)||0)+1));
 }else{
  var firstUnreadId=rows.find(m=>m.receiver_id===me.id&&!m.read_at)?.id||null;
  await db.from('messages').update({read_at:new Date().toISOString()}).eq('receiver_id',me.id).eq('sender_id',current.id).is('read_at',null);
 }
 const byMessage=new Map(rows.map(m=>[m.id,m]));let pinRows=[],pollRows=[],pollResults=new Map();if(current.kind==='group'){const pr=await db.from('connect_group_message_pins').select('message_id,pinned_by,pinned_at').eq('group_id',current.id).order('pinned_at',{ascending:false});if(!pr.error)pinRows=pr.data||[];const banner=$('connectPinnedBanner');banner.hidden=!pinRows.length;banner.textContent=pinRows.length?'📌 '+pinRows.length+' pinned message'+(pinRows.length===1?'':'s')+' · View':'';banner.onclick=()=>showPinnedMessages(pinRows,byMessage);const pollIds=rows.map(m=>m.poll_id).filter(Boolean);if(pollIds.length){const pp=await db.from('connect_group_polls').select('id,question,options,multiple_allowed,anonymous,closes_at').in('id',pollIds);pollRows=pp.data||[];const results=await Promise.all(pollRows.map(p=>db.rpc('connect_get_group_poll_results',{p_poll_id:p.id})));results.forEach((r,i)=>{if(!r.error)pollResults.set(pollRows[i].id,r.data||{})})}}
 const pollMap=new Map(pollRows.map(p=>[p.id,p]));area.replaceChildren();let last='';
 for(const m of rows){
  if(firstUnreadId===m.id){const divider=document.createElement('div');divider.className='connect-new-messages-divider';divider.textContent='New messages';area.append(divider)}
  const date=day(m.created_at);if(date!==last){const sep=document.createElement('div');sep.className='connect-day';sep.textContent=date;area.append(sep);last=date}
  const author=current.kind==='group'?m.author_id:m.sender_id,mine=author===me.id,p=byId.get(author)||{full_name:'Student'};
  const line=document.createElement('article');line.className='connect-message'+(mine?' mine':'');line.dataset.messageId=m.id;line.dataset.messageSearch=[current.kind==='group'?m.body:m.content,m.attachment_name,p.full_name,stamp(m.created_at),day(m.created_at)].filter(Boolean).join(' ').toLowerCase();
  if(current.kind==='group'&&!mine)line.append(imageNode(p.avatar_url,'connect-message-avatar',p.full_name));
  const body=document.createElement('div');body.className='connect-message-body';
  if(current.kind==='group'&&!mine){const name=document.createElement('strong');name.className='connect-message-author';name.textContent=p.full_name||'Student';body.append(name)}
  if(m.reply_to_id){const parent=byMessage.get(m.reply_to_id);const quote=document.createElement('button');quote.type='button';quote.className='connect-reply-quote';quote.textContent=parent?(current.kind==='group'?parent.body:parent.content):'Original message';quote.addEventListener('click',()=>{const target=document.querySelector('[data-message-id="'+m.reply_to_id+'"]');target?.scrollIntoView({behavior:'smooth',block:'center'});target?.classList.add('connect-message-highlight');setTimeout(()=>target?.classList.remove('connect-message-highlight'),1400)});body.append(quote)}
  if(m.forwarded_from_id){const f=document.createElement('small');f.className='connect-forwarded-label';f.textContent='↪ Forwarded';body.append(f)}
  if(m.deleted_at){const gone=document.createElement('em');gone.textContent='This message was deleted';body.append(gone)}
  else{
   const txt=current.kind==='group'?m.body:m.content;
   if(txt&&txt!=='[Attachment]'){const textNode=document.createElement('span');const parts=txt.split(/(https?:\/\/[^\s]+)/gi);parts.forEach(part=>{if(part.startsWith('http://')||part.startsWith('https://')){const link=document.createElement('a');link.href=part;link.target='_blank';link.rel='noopener noreferrer';link.textContent=part;link.className='connect-message-link';textNode.append(link)}else textNode.append(document.createTextNode(part))});body.append(textNode)}
   if(m.poll_id&&pollMap.has(m.poll_id)){const poll=pollMap.get(m.poll_id),result=pollResults.get(poll.id)||{},mine=result.my_options||[],counts=result.option_counts||[],card=document.createElement('section');card.className='connect-poll-card';const q=document.createElement('strong');q.textContent=poll.question;card.append(q);poll.options.forEach((opt,index)=>{const count=Number(counts.find(x=>Number(x.option_index)===index)?.count||0);const btn=makeAction(opt+' · '+count,async()=>{const chosen=poll.multiple_allowed?mine.includes(index)?mine.filter(x=>x!==index):[...mine,index]:[index];const {error}=await db.rpc('connect_vote_group_poll',{p_poll_id:poll.id,p_option_indices:chosen});toast(error?error.message:'Vote saved.');loadMessages().catch(console.warn)},'connect-poll-option');btn.disabled=!!poll.closes_at&&new Date(poll.closes_at)<=new Date();if(mine.includes(index))btn.classList.add('is-selected');card.append(btn)});const foot=document.createElement('small');foot.textContent=Number(result.total_votes||0)+' vote'+(Number(result.total_votes||0)===1?'':'s')+(poll.anonymous?' · Anonymous':'')+(poll.closes_at?' · '+(new Date(poll.closes_at)<=new Date()?'Closed':'Closes '+new Date(poll.closes_at).toLocaleString()):'');card.append(foot);body.append(card)}
   if(m.attachment_url){
    const url=await signedAttachment(m.attachment_url);
    if(url){const file=document.createElement('a');file.className='connect-attachment-link';file.href=url;file.target='_blank';file.rel='noopener';file.textContent=m.attachment_name||'Open attachment';
     if((m.attachment_type||'').startsWith('image/')){const img=document.createElement('img');img.className='connect-attachment-image';img.loading='lazy';img.decoding='async';img.src=url;img.alt=m.attachment_name||'Shared image';img.addEventListener('click',()=>window.open(url,'_blank','noopener'));file.replaceChildren(img,document.createTextNode(m.attachment_name||'Image'))}
     else if((m.attachment_type||'').startsWith('video/')){const video=document.createElement('video');video.controls=true;video.playsInline=true;video.src=url;video.className='connect-attachment-video';body.append(video);file.textContent='Download video'}
     else if((m.attachment_type||'').startsWith('audio/')){const audio=document.createElement('audio');audio.controls=true;audio.preload='metadata';audio.src=url;audio.className='connect-voice-note';const duration=document.createElement('small');duration.className='connect-voice-message-duration';duration.textContent='Voice note';audio.addEventListener('loadedmetadata',()=>{const seconds=Math.max(0,Math.floor(audio.duration||0));duration.textContent='Voice note · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')});body.append(audio,duration);let speed=0;const rate=makeAction('1×',()=>{speed=(speed+1)%3;audio.playbackRate=[1,1.5,2][speed];rate.textContent=['1×','1.5×','2×'][speed]},'connect-voice-speed');body.append(rate);file.textContent='Download voice note'}
     if(m.attachment_size){const size=document.createElement('small');size.className='connect-attachment-size';size.textContent=formatFileSize(m.attachment_size);body.append(size)}body.append(file)
    }else{const unavailable=document.createElement('span');unavailable.className='connect-attachment-missing';unavailable.textContent='Attachment unavailable';body.append(unavailable)}
   }
  }
  const time=document.createElement('time');time.className='connect-message-time';
  const status=current.kind==='dm'&&mine?(m.read_at?' · Read':(m.delivered_at?' · Delivered':' · Sent')):'';
  const seen=current.kind==='group'&&mine?' · Seen by '+(readMap.get(m.id)||0):'';
  time.textContent=stamp(m.created_at)+(m.edited_at?' · edited':'')+status+seen;body.append(time);line.append(body);
  const reacts=reactionMap.get(m.id)||[];
  if(reacts.length){const row=document.createElement('div');row.className='connect-reactions';row.title=reacts.map(r=>(byId.get(r.user_id)?.full_name||'Student')+' reacted '+r.emoji).join('\n');const counts=new Map();reacts.forEach(r=>counts.set(r.emoji,(counts.get(r.emoji)||0)+1));counts.forEach((count,emoji)=>row.append(makeAction(emoji+' '+count,()=>toggleReaction(m.id,emoji,reactionTable),'connect-reaction')));body.append(row)}
  bindMessageLongPress(line,m,author,p.full_name||'Student',mine,current.kind==='group'&&(isSuperAdmin||canManageActiveGroup),pinRows.some(x=>x.message_id===m.id));area.append(line);
 }
 if(firstUnreadId){const unreadNode=document.querySelector('[data-message-id="'+firstUnreadId+'"]');if(unreadNode)area.scrollTop=Math.max(0,unreadNode.offsetTop-area.offsetTop-24)}else area.scrollTop=area.scrollHeight;filterChatMessages();
}
function filterChatMessages(){const q=$('connectChatSearchInput').value.trim().toLowerCase();document.querySelectorAll('#connectMessages .connect-message').forEach(node=>{node.hidden=!!q&&!String(node.dataset.messageSearch||'').includes(q)})}
function toggleChatSearch(){const bar=$('connectChatSearchbar');bar.hidden=!bar.hidden;if(!bar.hidden)$('connectChatSearchInput').focus()}
function subscribeChat(){
 if(chatChannel)db.removeChannel(chatChannel);
 const table=active.kind==='group'?'connect_group_messages':'messages';
 const channelKey=active.kind==='group'?active.id:[me.id,active.id].sort().join('.');
 const channel=db.channel('prime-connect-'+active.kind+'-'+channelKey,{config:{private:true,presence:{key:me.id}}}).on('postgres_changes',{event:'*',schema:'public',table},()=>{if(!document.hidden&&active)loadMessages().catch(console.warn)});
 const reactionTable=active.kind==='group'?'connect_group_message_reactions':'connect_message_reactions';
 channel.on('postgres_changes',{event:'*',schema:'public',table:reactionTable},()=>{if(!document.hidden&&active)loadMessages().catch(console.warn)});
 if(active.kind==='dm'){channel.on('postgres_changes',{event:'*',schema:'public',table:'connect_dm_typing'},()=>{if(!document.hidden&&active)loadDmTyping().catch(()=>{})})}if(active.kind==='group'){channel.on('postgres_changes',{event:'*',schema:'public',table:'connect_group_message_reads'},()=>{if(!document.hidden&&active)loadMessages().catch(console.warn)});channel.on('postgres_changes',{event:'*',schema:'public',table:'connect_group_message_pins'},()=>{if(!document.hidden&&active)loadMessages().catch(console.warn)});channel.on('postgres_changes',{event:'*',schema:'public',table:'connect_group_polls'},()=>{if(!document.hidden&&active)loadMessages().catch(console.warn)});channel.on('postgres_changes',{event:'*',schema:'public',table:'connect_group_poll_votes'},()=>{if(!document.hidden&&active)loadMessages().catch(console.warn)});channel.on('postgres_changes',{event:'*',schema:'public',table:'connect_group_typing'},()=>{if(!document.hidden&&active)loadGroupTyping().catch(()=>{})})}
 channel.on('presence',{event:'sync'},()=>{const state=channel.presenceState()||{},ids=new Set();Object.entries(state).forEach(([key,metas])=>(metas||[]).forEach(meta=>ids.add(meta.user_id||key)));ids.delete(me.id);const online=ids.size;$('connectChatSubtitle').textContent=active?.kind==='group'?(online?online+' online':(active.group.description||'Group conversation')):(ids.has(active?.id)?'Online':(active?.person?.department||'Private conversation'));});
 chatChannel=channel.subscribe(async status=>{if(status==='SUBSCRIBED'){const pref=await db.from('connect_presence_settings').select('show_online').eq('user_id',me.id).maybeSingle();showOnline=pref.data?.show_online!==false;if(showOnline)await channel.track({user_id:me.id,online_at:new Date().toISOString()});}});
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
async function createGroupPoll(){if(!active||active.kind!=='group')return;const question=prompt('Poll question');if(!question||question.trim().length<3)return;const raw=prompt('Enter answer options, one per line (2–10 options).');if(!raw)return;const options=raw.split('\n').map(x=>x.trim()).filter(Boolean).slice(0,10);if(options.length<2){toast('A poll needs at least two options.');return}const multiple=confirm('Allow students to select multiple answers?');const anonymous=confirm('Make this poll anonymous? Individual voter identities will be hidden.');const closeInput=prompt('Optional closing date/time (for example 2026-12-20T18:00). Leave blank for no closing time.');let closes_at=null;if(closeInput&&closeInput.trim()){const closeDate=new Date(closeInput);if(Number.isNaN(closeDate.getTime())||closeDate<=new Date()){toast('Enter a valid future closing date/time.');return}closes_at=closeDate.toISOString()}const {data:poll,error}=await db.from('connect_group_polls').insert({group_id:active.id,created_by:me.id,question:question.trim(),options,multiple_allowed:multiple,anonymous,closes_at}).select('id').single();if(error){toast(error.message||'Poll could not be created.');return}const {error:messageError}=await db.from('connect_group_messages').insert({group_id:active.id,author_id:me.id,body:'[Poll] '+question.trim(),poll_id:poll.id});if(messageError){toast(messageError.message||'Poll created but could not be posted.');return}$('connectAttachmentSheet').hidden=true;await loadMessages();toast('Poll published.')}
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
 e.preventDefault();if(!active)return;
 if(mediaRecorder){finishVoiceRecording(false);return}
 if(voicePermissionPending||loading)return;
 const field=$('connectMessageInput'),body=field.value.trim(),file=pendingFile;
 if(!body&&!file){startVoiceRecording();return}loading=true;$('connectSendButton').disabled=true;
 try{
  const attachment=file?await uploadAttachment(file):null;
  const payload={attachment_url:attachment?.path||null,attachment_name:attachment?.name||null,attachment_type:attachment?.type||null,attachment_size:attachment?.size||null,reply_to_id:replyTarget?.id||null,mentions:pendingMentions.filter(id=>body.includes('@'+(pendingMentionLabels[id]||'')))};
  let result;
  if(active.kind==='group')result=await db.from('connect_group_messages').insert({group_id:active.id,author_id:me.id,body:body||'[Attachment]',...payload});
  else result=await db.from('messages').insert({sender_id:me.id,receiver_id:active.id,content:body||'[Attachment]',...payload});
  if(result.error)throw result.error;
  field.value='';field.style.height='auto';pendingFile=null;syncComposerMode();replyTarget=null;pendingMentions=[];pendingMentionLabels={};$('connectMentionSuggestions').hidden=true;if(voicePreviewUrl){URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl=null}$('connectVoicePreview').hidden=true;$('connectVoicePreviewAudio').removeAttribute('src');$('connectVoiceDuration').textContent='0:00';updateComposerPreviews();syncComposerMode();await loadMessages();
 }catch(error){toast(error.message||'Message could not be sent.')}
 finally{loading=false;$('connectSendButton').disabled=false}
}

async function openGroupDetails(){if(!active||active.kind!=='group')return;history.pushState({primeConnectChat:true,primeConnectDetails:true,kind:'group',id:active.id},'',location.pathname+'?tab=connect&chat='+encodeURIComponent(active.id)+'&details=1');const adminCheck=await db.rpc('connect_is_group_admin',{p_group_id:active.id});canManageActiveGroup=isSuperAdmin||adminCheck.data===true;const p=$('connectGroupDetails');p.hidden=false;$('connectGroupNameInput').value=active.group.name||'';$('connectGroupDescriptionInput').value=active.group.description||'';$('connectAllowMemberInvites').checked=active.group.allow_member_invites===true;$('connectAllowMemberInvites').disabled=!canManageActiveGroup;$('connectGroupVisibility').value=active.group.visibility||'public';$('connectGroupVisibility').disabled=!isSuperAdmin;$('connectSendMessagesMode').value=active.group.send_messages_mode||'everyone';$('connectSendMessagesMode').disabled=!canManageActiveGroup;$('connectAttachmentsMode').value=active.group.attachments_mode||'everyone';$('connectAttachmentsMode').disabled=!canManageActiveGroup;$('connectPollsMode').value=active.group.polls_mode||'everyone';$('connectPollsMode').disabled=!canManageActiveGroup;$('connectMentionsAllAllowed').checked=active.group.allow_mentions_all!==false;$('connectMentionsAllAllowed').disabled=!canManageActiveGroup;$('connectDisappearing').value=String(active.group.disappearing_seconds||0);$('connectDisappearing').disabled=!canManageActiveGroup;$('connectGroupCreatedAt').textContent=active.group.created_at?'Created '+new Date(active.group.created_at).toLocaleDateString():'';$('connectGroupSettings').hidden=!canManageActiveGroup;$('connectGroupSearchInput').value='';$('connectGroupSearchResults').replaceChildren();const muted=await db.from('connect_group_mutes').select('group_id').eq('group_id',active.id).eq('user_id',me.id).maybeSingle();$('connectMuteGroup').checked=!!muted.data;const presencePref=await db.from('connect_presence_settings').select('show_online').eq('user_id',me.id).maybeSingle();showOnline=presencePref.data?.show_online!==false;$('connectPresenceVisibility').checked=showOnline;$('connectGroupCoverPreview').src=avatarSrc(active.group.cover_image_url)||'/prime-cbt-app-icon.svg';$('connectGroupNameInput').readOnly=!canManageActiveGroup;$('connectGroupDescriptionInput').readOnly=!canManageActiveGroup;$('connectGroupCoverInput').disabled=!canManageActiveGroup;$('connectSaveGroupDetails').hidden=!canManageActiveGroup;$('connectAddMembersSection').hidden=!canManageActiveGroup;$('connectLeaveGroup').hidden=isSuperAdmin||active.group.owner_id===me.id;$('connectInviteRevoke').hidden=!canManageActiveGroup;$('connectInviteRegenerate').hidden=!canManageActiveGroup;const canInvite=canManageActiveGroup||active.group.allow_member_invites===true;['connectInviteCopy','connectInviteRegenerate'].forEach(id=>$(id).disabled=!canInvite);await loadGroupMembers();}
async function saveGroupDetails(){if(!active||active.kind!=='group'||!canManageActiveGroup)return;const name=$('connectGroupNameInput').value.trim(),description=$('connectGroupDescriptionInput').value.trim();if(!name){toast('Enter a group name.');return}let cover=active.group.cover_image_url||null;const file=$('connectGroupCoverInput').files?.[0];try{if(file){if(file.size>5*1024*1024)throw new Error('Group pictures must be 5 MB or smaller.');const optimized=window.PrimeMediaOptimizer?await window.PrimeMediaOptimizer.optimizeImage(file,{maxDimension:1200,quality:.8}):file;const extension=optimized.name.split('.').pop()||'jpg';const path=active.id+'/'+crypto.randomUUID()+'.'+extension;const up=await db.storage.from('connect-group-covers').upload(path,optimized,{upsert:false,contentType:optimized.type||file.type});if(up.error)throw up.error;cover=db.storage.from('connect-group-covers').getPublicUrl(path).data.publicUrl;}const {data,error}=await db.from('connect_groups').update({name,description,cover_image_url:cover,allow_member_invites:$('connectAllowMemberInvites').checked,visibility:$('connectGroupVisibility').value,send_messages_mode:$('connectSendMessagesMode').value,attachments_mode:$('connectAttachmentsMode').value,polls_mode:$('connectPollsMode').value,allow_mentions_all:$('connectMentionsAllAllowed').checked,disappearing_seconds:Number($('connectDisappearing').value)||0}).eq('id',active.id).select('id,name,description,cover_image_url,owner_id,course,visibility,allow_member_invites,send_messages_mode,attachments_mode,polls_mode,allow_mentions_all,disappearing_seconds').single();if(error)throw error;active.group={...active.group,...data};$('connectChatTitle').textContent=name;$('connectChatAvatar').replaceChildren(imageNode(cover,'',name));await loadGroups();toast('Group details updated.')}catch(e){toast(e.message||'Could not save group details.')}}
function previewGroupCover(){const f=$('connectGroupCoverInput').files?.[0];if(f)$('connectGroupCoverPreview').src=URL.createObjectURL(f);}
async function loadGroupTyping(){if(!active||active.kind!=='group')return;const box=$('connectTypingIndicator');const {data,error}=await db.from('connect_group_typing').select('user_id,updated_at').eq('group_id',active.id).gt('updated_at',new Date(Date.now()-5000).toISOString()).neq('user_id',me.id);if(error||!data?.length){box.hidden=true;return}const {data:people}=await db.rpc('connect_group_member_profiles',{p_group_id:active.id});const names=data.map(x=>(people||[]).find(p=>p.profile_id===x.user_id)?.full_name||'A student');box.textContent=names.length===1?names[0]+' is typing…':names.length===2?names.join(' and ')+' are typing…':names.length+' students are typing…';box.hidden=false}
async function loadDmTyping(){if(!active||active.kind!=='dm')return;const [low,high]=[me.id,active.id].sort();const box=$('connectTypingIndicator');const {data,error}=await db.from('connect_dm_typing').select('user_id,updated_at').eq('user_low',low).eq('user_high',high).gt('updated_at',new Date(Date.now()-5000).toISOString()).neq('user_id',me.id);if(error||!data?.length){box.hidden=true;return}const {data:people}=await db.rpc('prime_community_public_profiles',{p_profile_ids:data.map(x=>x.user_id)});const name=people?.[0]?.full_name||active.person?.full_name||'Student';box.textContent=name+' is typing…';box.hidden=false}
async function loadTyping(){if(active?.kind==='group')return loadGroupTyping();if(active?.kind==='dm')return loadDmTyping()}
function setTypingPresence(typing){if(!active)return Promise.resolve();return active.kind==='group'?db.rpc('connect_set_group_typing',{p_group_id:active.id,p_typing:typing}):db.rpc('connect_set_dm_typing',{p_target_id:active.id,p_typing:typing})}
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
 db=auth;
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
function back(){messageLoadSeq++;if(new URLSearchParams(location.search).has('chat'))history.replaceState({},'',location.pathname+'?tab=connect');clearTimeout(typingTimer);if(voicePermissionPending){recordCancelled=true;voicePointerHeld=false}if(mediaRecorder?.state==='recording')stopVoiceRecording(true);recordStream?.getTracks().forEach(track=>track.stop());recordStream=null;if(voicePreviewUrl){URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl=null}$('connectVoicePreview').hidden=true;$('connectVoicePreviewAudio').removeAttribute('src');if(active)setTypingPresence(false).catch(()=>{});if(chatChannel){db.removeChannel(chatChannel);chatChannel=null}active=null;replyTarget=null;pendingFile=null;pendingMentions=[];pendingMentionLabels={};$('connectGroupDetails').hidden=true;$('connectChatView').hidden=true;$('connectHome').hidden=false;updateComposerPreviews();Promise.all([loadDMs(),loadGroups()]).catch(console.warn)}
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