/* PRIME CBT Community redesign layer: Stories, student feed, Explore and compact spaces. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const URL='https://ibuqvaqlkpcqqreybiec.supabase.co';
const KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
let db=null,me=null,profile=null,stories=[],memberPosts=[],storyIndex=0,storyTimer=null,activeStory=null,isSuperAdmin=false;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials=v=>String(v||'Student').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'S';
const ago=v=>{const s=Math.max(0,(Date.now()-new Date(v).getTime())/1000);return s<60?'now':s<3600?Math.floor(s/60)+'m':s<86400?Math.floor(s/3600)+'h':Math.floor(s/86400)+'d'};
function toast(s){const el=$('communityToast');if(!el)return;el.textContent=s;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2600)}
async function mediaUrl(bucket,path){if(!path)return'';const {data,error}=await db.storage.from(bucket).createSignedUrl(path,3600);if(error)throw error;return data?.signedUrl||''}
function addSpaces(){
 const nav=document.querySelector('.community-top-switch');if(!nav||$('primeExploreSpaceTab'))return;
 const feed=$('announcementsSpaceTab'),connect=$('connectSpaceTab');if(feed)feed.textContent='Feed';
 const explore=document.createElement('button');explore.type='button';explore.id='primeExploreSpaceTab';explore.className='community-space-tab';explore.textContent='Explore';explore.setAttribute('role','tab');explore.setAttribute('aria-selected','false');
 const saved=document.createElement('button');saved.type='button';saved.id='primeSavedSpaceTab';saved.className='community-space-tab';saved.textContent='Saved';saved.setAttribute('role','tab');saved.setAttribute('aria-selected','false');
 nav.insertBefore(explore,nav.querySelector('#connectTopSearch'));nav.insertBefore(saved,nav.querySelector('#connectTopSearch'));
 if(connect)connect.addEventListener('click',()=>{hideExplore();hideStories();setActiveSpace('connect')});
 if(feed)feed.addEventListener('click',()=>{hideExplore();showStories();setActiveSpace('feed');if(typeof window.primeCommunitySetTab==='function')window.primeCommunitySetTab('all')});
 explore.addEventListener('click',()=>{feed?.click();hideStories();showExplore();setActiveSpace('explore');if(typeof window.primeCommunitySetTab==='function')window.primeCommunitySetTab('all')});
 saved.addEventListener('click',()=>{feed?.click();hideStories();hideExplore();if(typeof window.primeCommunitySetTab==='function')window.primeCommunitySetTab('saved');else document.querySelector('[data-tab="saved"]')?.click();setActiveSpace('saved');if($('primeMemberFeed'))$('primeMemberFeed').hidden=false;loadMemberPosts();});
 function setActiveSpace(name){nav.querySelectorAll('.community-space-tab').forEach(b=>{const active=(name==='feed'&&b===feed)||(name==='connect'&&b===connect)||(name==='explore'&&b===explore)||(name==='saved'&&b===saved);b.classList.toggle('is-active',active);b.setAttribute('aria-selected',String(active));});}
 window.primeCommunitySpace=setActiveSpace;
}
function buildCommunitySurface(){
 const content=document.querySelector('.community-content');if(!content||$('primeStories'))return;
 const storiesWrap=document.createElement('section');storiesWrap.id='primeStories';storiesWrap.className='prime-stories-section';storiesWrap.setAttribute('aria-label','Community stories');
 storiesWrap.innerHTML='<div class="prime-stories-heading"><strong>Stories</strong><span>Updates that disappear after 24 hours</span></div><div class="prime-stories-track" id="primeStoriesTrack"><button type="button" class="prime-story-create" id="primeCreateStory"><span class="prime-story-add">+</span><span>Your story</span></button></div>';
 const composer=document.createElement('section');composer.id='primeMemberComposer';composer.className='prime-member-composer';
 composer.innerHTML='<button type="button" class="prime-composer-avatar" id="primeComposerAvatar" aria-label="Your profile"></button><button type="button" class="prime-composer-open" id="primeOpenComposer">Share something with your campus…</button><button type="button" class="prime-composer-media" id="primeComposerMedia" aria-label="Add a photo or video">＋</button>';
 const posts=document.createElement('div');posts.id='primeMemberFeed';posts.className='prime-member-feed';
 const explore=document.createElement('section');explore.id='primeExplorePanel';explore.className='prime-explore-panel';explore.hidden=true;
 explore.innerHTML='<div class="prime-explore-heading"><span class="community-section-label">DISCOVER MORE</span><h2>Explore</h2><p>Find useful things happening across student life.</p></div><div class="prime-explore-grid">'+[
 ['Scholarships & grants','Scholarships, grants and student funding','🎓','scholarship grant bursary funding'],['Jobs & internships','Career openings and internships','💼','job internship vacancy career'],['Technology','Tech news, products and innovation','💻','technology tech innovation'],['Events','Campus events, workshops and programmes','📅','event workshop seminar programme'],['Research','Research calls and academic opportunities','🔬','research academic publication'],['Competitions','Challenges, contests and student awards','🏆','competition contest award']
  ].map(x=>'<button type="button" class="prime-explore-card" data-explore-category="'+esc(x[0])+'" data-explore-query="'+esc(x[3])+'"><span>'+x[2]+'</span><strong>'+esc(x[0])+'</strong><small>'+esc(x[1])+'</small></button>').join('')+'</div><div class="prime-explore-feed" id="primeExploreFeed" hidden><div class="prime-explore-feed-head"><button type="button" id="primeExploreBack">← All Explore sections</button><h3 id="primeExploreFeedTitle"></h3></div><div class="prime-explore-feed-status" id="primeExploreFeedStatus" hidden></div><div class="prime-explore-feed-results" id="primeExploreFeedResults"></div><button type="button" id="primeExploreLoadMore" hidden>Load more</button></div>';
 const heading=content.querySelector('.community-feed-heading');
 if(heading){content.insertBefore(storiesWrap,heading);content.insertBefore(composer,heading);content.insertBefore(posts,content.querySelector('#feedList').nextSibling);content.insertBefore(explore,heading);}
 const modal=document.createElement('div');modal.id='primeCommunityComposerModal';modal.className='prime-redesign-backdrop';modal.hidden=true;
 modal.innerHTML='<section class="prime-redesign-modal" role="dialog" aria-modal="true" aria-labelledby="primeComposerTitle"><header><div><span class="community-section-label">STUDENT COMMUNITY</span><h2 id="primeComposerTitle">Create a post</h2></div><button type="button" data-prime-close aria-label="Close">×</button></header><textarea id="primePostBody" maxlength="3000" placeholder="What would you like to share with students?"></textarea><div class="prime-compose-preview" id="primePostPreview" hidden></div><div class="prime-compose-controls"><label class="prime-compose-file">＋ Add photo/video<input type="file" id="primePostFile" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" hidden></label><select id="primePostAudience" aria-label="Post audience"><option value="global">All students</option><option value="school">My university only</option></select></div><footer><small>Be respectful. Posts must be education or student-life related.</small><button type="button" id="primePublishPost">Publish post</button></footer></section>';
 document.body.append(modal);
 const storyModal=document.createElement('div');storyModal.id='primeStoryCreateModal';storyModal.className='prime-redesign-backdrop';storyModal.hidden=true;
 storyModal.innerHTML='<section class="prime-redesign-modal" role="dialog" aria-modal="true" aria-labelledby="primeStoryTitle"><header><div><span class="community-section-label">24-HOUR UPDATE</span><h2 id="primeStoryTitle">Create a story</h2></div><button type="button" data-prime-close aria-label="Close">×</button></header><label class="prime-story-upload" for="primeStoryFile"><span>＋</span><strong>Choose a photo or video</strong><small>Images or short videos · up to 50 MB</small><input type="file" id="primeStoryFile" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" hidden></label><div id="primeStoryPreview" class="prime-compose-preview" hidden></div><textarea id="primeStoryCaption" maxlength="180" placeholder="Add a short caption…"></textarea><label class="prime-story-category-label">Story category<select id="primeStoryCategory"><option value="student">Student life</option><option value="academics">Academic</option><option value="tech_skills">Tech &amp; Skills</option><option value="campus">Campus updates (official)</option><option value="opportunities">Opportunities (official)</option></select></label><div class="prime-compose-controls"><select id="primeStoryAudience" aria-label="Story audience"><option value="global">All students</option><option value="school">My university only</option></select><label id="primeStoryOfficialRow" class="prime-story-official" hidden><input type="checkbox" id="primeStoryOfficial"> Preserve as official announcement</label><span class="prime-expiry-note">Expires after 24 hours</span></div><footer><small>Official university announcements can be preserved by admins.</small><button type="button" id="primePublishStory">Share story</button></footer></section>';
 document.body.append(storyModal);
 const viewer=document.createElement('div');viewer.id='primeStoryViewer';viewer.className='prime-story-viewer';viewer.hidden=true;
 viewer.innerHTML='<div class="prime-story-viewer-shell"><div class="prime-story-progress" id="primeStoryProgress"></div><header><span id="primeStoryAuthorAvatar"></span><div><strong id="primeStoryAuthor"></strong><small id="primeStoryTime"></small></div><button type="button" id="primeStoryClose" aria-label="Close story">×</button></header><div id="primeStoryMedia" class="prime-story-media"></div><p id="primeStoryCaption"></p><div class="prime-story-actions"><button type="button" data-story-reaction="❤️">❤️</button><button type="button" data-story-reaction="👏">👏</button><button type="button" data-story-reaction="🔥">🔥</button><form id="primeStoryReplyForm"><input id="primeStoryReply" maxlength="500" placeholder="Reply to story…"><button type="submit">Send</button></form></div><div class="prime-story-nav"><button type="button" id="primeStoryPrev" aria-label="Previous story">‹</button><button type="button" id="primeStoryNext" aria-label="Next story">›</button></div></div>';
 document.body.append(viewer);
}
function showStories(){if($('primeStories'))$('primeStories').hidden=false;if($('primeMemberComposer'))$('primeMemberComposer').hidden=false;if($('primeMemberFeed'))$('primeMemberFeed').hidden=false}
function hideStories(){['primeStories','primeMemberComposer','primeMemberFeed'].forEach(id=>{if($(id))$(id).hidden=true})}
function showExplore(){
 if($('primeExplorePanel'))$('primeExplorePanel').hidden=false;
 if($('communityFilterTrigger'))$('communityFilterTrigger').hidden=true;
 if($('communityFilterPanel'))$('communityFilterPanel').hidden=true;
 if($('communityFilterBackdrop'))$('communityFilterBackdrop').hidden=true;
 const h=$('sectionTitle');if(h)h.textContent='Explore';
 const d=$('sectionDescription');if(d)d.textContent='Discover useful opportunities and updates by section.';
 const feed=$('primeExploreFeed'),grid=document.querySelector('.prime-explore-grid');if(feed)feed.hidden=true;if(grid)grid.hidden=false;
}
function hideExplore(){
 if($('primeExplorePanel'))$('primeExplorePanel').hidden=true;
 if($('communityFilterTrigger'))$('communityFilterTrigger').hidden=false;
}
async function fetchExploreSection(button,append=false){
 const grid=document.querySelector('.prime-explore-grid'),feed=$('primeExploreFeed'),results=$('primeExploreFeedResults'),status=$('primeExploreFeedStatus'),more=$('primeExploreLoadMore');
 if(!feed||!results||!db||!me)return;
 const query=button?.dataset.exploreQuery||window.primeExploreActiveQuery||'';
 const category=button?.dataset.exploreCategory||window.primeExploreActiveCategory||'Explore';
 if(!append){window.primeExploreActiveQuery=query;window.primeExploreActiveCategory=category;window.primeExploreOffset=0;results.replaceChildren();feed.hidden=false;if(grid)grid.hidden=true;$('primeExploreFeedTitle').textContent=category;status.hidden=false;status.textContent='Fetching feeds…';more.hidden=true;}
 try{
  const offset=append?Number(window.primeExploreOffset||0):0;
  const response=await db.rpc('prime_community_search',{p_query:query,p_category:null,p_tag:null,p_kind:'all',p_school_only:false,p_limit:10,p_offset:offset});
  if(response.error)throw response.error;
  const payload=response.data||{},rows=Array.isArray(payload.results)?payload.results:[];
  rows.forEach(row=>results.append(cardFor({...row,kind:row.kind||'post',body:row.body||row.description||'',category:row.category||row.event_type})));
  window.primeExploreOffset=offset+rows.length;
  status.hidden=rows.length>0||offset>0;
  if(!rows.length&&!offset){status.hidden=false;status.textContent='No feeds in this section yet. Check back soon.';}
  more.hidden=window.primeExploreOffset>=Number(payload.total_count||0);
 }catch(error){console.error('[Community Explore section]',error);status.hidden=false;status.textContent='Feeds could not be fetched. Please try again.';more.hidden=true;}
}
function renderStories(){
 const host=$('primeStoriesTrack');if(!host)return;host.querySelectorAll('.prime-story-item').forEach(x=>x.remove());
 const groups=new Map();stories.forEach(s=>{if(!groups.has(s.user_id))groups.set(s.user_id,[]);groups.get(s.user_id).push(s)});
 const people=[...groups.entries()].map(([userId,items])=>({userId,items,profile:items[0].profile||{}})).sort((a,b)=>Number(b.items.some(x=>x.is_official))-Number(a.items.some(x=>x.is_official)));
 people.forEach(person=>{
  const b=document.createElement('button');b.type='button';b.className='prime-story-item'+(person.items.some(x=>x.is_official)?' is-official':'');b.innerHTML='<span class="prime-story-ring"><span class="prime-story-avatar">'+(person.profile.avatar_url?'<img src="'+esc(person.profile.avatar_url)+'" alt="">':esc(initials(person.profile.full_name)))+'</span></span><span class="prime-story-name">'+esc(person.profile.full_name||'PRIME Student')+(person.items.some(x=>x.is_official)?' <i>Official</i>':'')+'</span>';
  b.addEventListener('click',()=>openStoryGroup(person.items));host.append(b);
 });
}
async function loadStories(){
 if(!db||!me)return;
 const {data,error}=await db.from('community_stories').select('id,user_id,media_path,media_type,caption,category,audience_scope,school_id,is_official,created_at,expires_at').or('expires_at.is.null,expires_at.gt.'+new Date().toISOString()).order('created_at',{ascending:false}).limit(150);
 if(error){if(!/does not exist|schema cache/i.test(error.message))console.warn('[Community stories]',error);return;}
 const rows=data||[],ids=[...new Set(rows.map(x=>x.user_id))];
 let profiles=[];if(ids.length){const p=await db.from('profiles').select('id,full_name,avatar_url').in('id',ids);profiles=p.data||[];}
 const byId=new Map(profiles.map(p=>[p.id,p]));stories=rows.map(s=>({...s,profile:byId.get(s.user_id)||{}}));renderStories();
}
function openStoryGroup(items){storyIndex=0;activeStory=items;showStoryAt(0)}
async function showStoryAt(index){
 if(!activeStory?.length)return;storyIndex=Math.max(0,Math.min(index,activeStory.length-1));const s=activeStory[storyIndex],v=$('primeStoryViewer'),media=$('primeStoryMedia');
 clearTimeout(storyTimer);media.replaceChildren();v.hidden=false;
 try{const url=await mediaUrl('community-stories',s.media_path);if(activeStory?.[storyIndex]?.id!==s.id)return;
 if(s.media_type==='video'){const video=document.createElement('video');video.src=url;video.autoplay=true;video.playsInline=true;video.controls=true;media.append(video);storyTimer=setTimeout(closeStory,15000);}
 else{const img=document.createElement('img');img.src=url;img.alt=s.caption||'Community story';media.append(img);storyTimer=setTimeout(closeStory,7000);}}catch(e){media.textContent='Story media is unavailable.';console.warn('[Story media]',e)}
 $('primeStoryAuthor').textContent=s.profile.full_name||'PRIME Student';$('primeStoryAuthorAvatar').textContent=initials(s.profile.full_name);$('primeStoryTime').textContent=(s.is_official?'Official · ':'')+({student:'Student life',campus:'Campus updates',opportunities:'Opportunities',academics:'Academic',tech_skills:'Tech & Skills'}[s.category]||'Student story')+' · '+ago(s.created_at)+(s.is_official?'':' ago · 24h story');$('primeStoryCaption').textContent=s.caption||'';$('primeStoryProgress').innerHTML=activeStory.map((_,i)=>'<span><i style="width:'+(i<storyIndex?100:i===storyIndex?12:0)+'%"></i></span>').join('');
 v.hidden=false;db.from('community_story_views').upsert({story_id:s.id,user_id:me.id},{onConflict:'story_id,user_id',ignoreDuplicates:true}).then(()=>{});
}
function closeStory(){clearTimeout(storyTimer);$('primeStoryViewer').hidden=true;activeStory=null}
async function publishStory(){
 const file=$('primeStoryFile').files?.[0];if(!file){toast('Choose a photo or video first.');return}
 if(file.size>50*1024*1024){toast('The file must be 50 MB or smaller.');return}
 const scope=$('primeStoryAudience').value,isOfficial=!!$('primeStoryOfficial')?.checked;if(scope==='school'&&!profile?.school_id){toast('Add your university to your profile before sharing with your school.');return}if(['campus','opportunities'].includes($('primeStoryCategory').value)&&!isOfficial){toast('Campus updates and opportunities must be published as official stories.');return}
 const button=$('primePublishStory');button.disabled=true;button.textContent='Uploading…';
 try{const ext=(file.name.split('.').pop()||'bin').toLowerCase(),path=me.id+'/'+Date.now()+'-'+crypto.randomUUID()+'.'+ext;
  const up=await db.storage.from('community-stories').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;
  const payload={p_media_path:path,p_media_type:file.type.startsWith('video/')?'video':'image',p_caption:$('primeStoryCaption').value.trim(),p_category:$('primeStoryCategory').value,p_audience_scope:scope,p_school_id:scope==='school'?profile.school_id:null};const ins=$('primeStoryOfficial')?.checked?await db.rpc('prime_community_publish_official_story',payload):await db.from('community_stories').insert({user_id:me.id,media_path:path,media_type:payload.p_media_type,caption:payload.p_caption,category:payload.p_category,audience_scope:scope,school_id:payload.p_school_id}).select('id').single();
  if(ins.error){await db.storage.from('community-stories').remove([path]);throw ins.error}
  $('primeStoryCreateModal').hidden=true;$('primeStoryFile').value='';$('primeStoryCaption').value='';$('primeStoryPreview').hidden=true;if($('primeStoryOfficial'))$('primeStoryOfficial').checked=false;toast(isOfficial?'Official announcement published.':'Your story is live for 24 hours.');await loadStories();
 }catch(e){console.error('[Community story publish]',e);toast(e.message||'Story could not be published.')}finally{button.disabled=false;button.textContent='Share story'}
}
function showFilePreview(file,target){target.replaceChildren();if(!file){target.hidden=true;return}const url=URL.createObjectURL(file),el=document.createElement(file.type.startsWith('video/')?'video':'img');el.src=url;if(el.tagName==='VIDEO'){el.controls=true;el.playsInline=true}else el.alt='Selected media preview';target.append(el);target.hidden=false;target.dataset.objectUrl=url}
async function publishPost(){
 const body=$('primePostBody').value.trim(),file=$('primePostFile').files?.[0],scope=$('primePostAudience').value;if(!body&&!file){toast('Write something or add a photo/video.');return}
 if(file&&file.size>50*1024*1024){toast('The file must be 50 MB or smaller.');return}
 if(scope==='school'&&!profile?.school_id){toast('Add your university to your profile before posting to your school.');return}
 const button=$('primePublishPost');button.disabled=true;button.textContent='Publishing…';let path=null;
 try{if(file){path=me.id+'/'+Date.now()+'-'+crypto.randomUUID()+'.'+(file.name.split('.').pop()||'bin').toLowerCase();const up=await db.storage.from('community-member-media').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error}
  const result=await db.from('community_member_posts').insert({author_id:me.id,body,media_path:path,media_type:file?(file.type.startsWith('video/')?'video':'image'):null,audience_scope:scope,school_id:scope==='school'?profile.school_id:null}).select('id').single();
  if(result.error)throw result.error;$('primeCommunityComposerModal').hidden=true;$('primePostBody').value='';$('primePostFile').value='';$('primePostPreview').hidden=true;toast('Your post has been published.');await loadMemberPosts();
 }catch(e){if(path)await db.storage.from('community-member-media').remove([path]);console.error('[Community post publish]',e);toast(e.message||'Post could not be published.')}finally{button.disabled=false;button.textContent='Publish post'}
}
async function loadMemberPosts(){
 if(!db||!me)return;const host=$('primeMemberFeed');if(!host)return;
 let query=db.from('community_member_posts').select('id,author_id,body,media_path,media_type,audience_scope,created_at').is('deleted_at',null).order('created_at',{ascending:false}).limit(40);if(window.primeCommunityCurrentTab==='saved'){const savedRows=await db.from('community_member_post_saves').select('post_id').eq('user_id',me.id);const savedIds=(savedRows.data||[]).map(x=>x.post_id);if(!savedIds.length){host.replaceChildren();return}query=query.in('id',savedIds)}const {data,error}=await query;
 if(error){if(!/does not exist|schema cache/i.test(error.message))console.warn('[Community member posts]',error);return}
 const rows=data||[],ids=[...new Set(rows.map(p=>p.author_id))],profiles=ids.length?(await db.from('profiles').select('id,full_name,avatar_url').in('id',ids)).data||[]:[],byId=new Map(profiles.map(p=>[p.id,p]));
 const likes=rows.length?(await db.from('community_member_post_likes').select('post_id,user_id').in('post_id',rows.map(p=>p.id))).data||[]:[],saves=rows.length?(await db.from('community_member_post_saves').select('post_id').eq('user_id',me.id).in('post_id',rows.map(p=>p.id))).data||[]:[];
 const liked=new Set(likes.filter(x=>x.user_id===me.id).map(x=>x.post_id)),counts=new Map();likes.forEach(x=>counts.set(x.post_id,(counts.get(x.post_id)||0)+1));const saved=new Set(saves.map(x=>x.post_id));
 host.replaceChildren();rows.forEach(p=>{const prof=byId.get(p.author_id)||{},card=document.createElement('article');card.className='prime-member-post';card.dataset.postId=p.id;
  const avatar=prof.avatar_url?'<img src="'+esc(prof.avatar_url)+'" alt="">':esc(initials(prof.full_name));
  card.innerHTML='<header><span class="prime-member-avatar">'+avatar+'</span><div><strong>'+esc(prof.full_name||'PRIME Student')+'</strong><small>'+ago(p.created_at)+' ago · '+(p.audience_scope==='school'?'My university':'All students')+'</small></div><button type="button" class="prime-member-more" aria-label="Post options">⋯</button></header><p class="prime-member-body">'+esc(p.body).replace(/\n/g,'<br>')+'</p>'+(p.media_path?'<div class="prime-member-media"></div>':'')+'<footer><button type="button" data-member-like="'+p.id+'" class="'+(liked.has(p.id)?'is-active':'')+'">♥ <span>'+ (counts.get(p.id)||0)+'</span></button><button type="button" data-member-comments="'+p.id+'">Comment</button><button type="button" data-member-save="'+p.id+'" class="'+(saved.has(p.id)?'is-active':'')+'">'+(saved.has(p.id)?'Saved':'Save')+'</button><button type="button" data-member-share="'+p.id+'">Share</button></footer><div class="prime-member-comments" data-member-comment-panel="'+p.id+'" hidden></div>';
  if(p.media_path){const box=card.querySelector('.prime-member-media');mediaUrl('community-member-media',p.media_path).then(url=>{const m=document.createElement(p.media_type==='video'?'video':'img');m.src=url;if(m.tagName==='VIDEO'){m.controls=true;m.playsInline=true}else m.alt='Student post media';m.onerror=()=>{box.replaceChildren();box.classList.add('prime-media-unavailable');box.textContent='Media is unavailable'};box.append(m)}).catch(()=>{box.classList.add('prime-media-unavailable');box.textContent='Media is unavailable'})}
  card.querySelector('[data-member-like]').addEventListener('click',async e=>{const b=e.currentTarget,was=b.classList.contains('is-active');b.disabled=true;const r=was?await db.from('community_member_post_likes').delete().eq('post_id',p.id).eq('user_id',me.id):await db.from('community_member_post_likes').insert({post_id:p.id,user_id:me.id});b.disabled=false;if(r.error){toast('Like could not be saved.');return}b.classList.toggle('is-active',!was);b.querySelector('span').textContent=Math.max(0,Number(b.querySelector('span').textContent)+(was?-1:1))});
  card.querySelector('[data-member-save]').addEventListener('click',async e=>{const b=e.currentTarget,was=b.classList.contains('is-active');const r=was?await db.from('community_member_post_saves').delete().eq('post_id',p.id).eq('user_id',me.id):await db.from('community_member_post_saves').insert({post_id:p.id,user_id:me.id});if(r.error){toast('Save could not be updated.');return}b.classList.toggle('is-active',!was);b.textContent=was?'Save':'Saved';if(was&&window.primeCommunityCurrentTab==='saved')card.remove()});
  card.querySelector('[data-member-comments]').addEventListener('click',()=>toggleMemberComments(p.id,card));
  card.querySelector('[data-member-share]').addEventListener('click',async()=>{const url=new URL('community.html#post-'+p.id,location.href).href;try{if(navigator.share)await navigator.share({title:'PRIME CBT Community',text:p.body,url});else{await navigator.clipboard.writeText(url);toast('Post link copied.')}}catch(e){}});
  card.querySelector('.prime-member-more').addEventListener('click',async()=>{if(p.author_id!==me.id){const reason=prompt('Report this post. Tell the PRIME team why it should be reviewed:');if(!reason||reason.trim().length<3)return;const report=await db.from('community_member_post_reports').insert({post_id:p.id,reporter_id:me.id,reason:reason.trim().slice(0,300)});toast(report.error?(report.error.code==='23505'?'You have already reported this post.':'Report could not be submitted.'):'Post reported for review.');return}if(confirm('Delete this post?')){const r=await db.from('community_member_posts').delete().eq('id',p.id).eq('author_id',me.id);if(r.error)toast('Post could not be deleted.');else{toast('Post deleted.');loadMemberPosts()}}});
  host.append(card);
 });
}
async function toggleMemberComments(id,card){
 const panel=card.querySelector('[data-member-comment-panel]');panel.hidden=!panel.hidden;if(panel.hidden)return;panel.replaceChildren();
 const {data,error}=await db.from('community_member_post_comments').select('id,user_id,body,created_at').eq('post_id',id).is('deleted_at',null).order('created_at').limit(100);
 if(error){panel.textContent='Comments could not load.';return}
 const ids=[...new Set((data||[]).map(c=>c.user_id))],ps=ids.length?(await db.from('profiles').select('id,full_name').in('id',ids)).data||[]:[],names=new Map(ps.map(p=>[p.id,p.full_name]));
 (data||[]).forEach(c=>{const line=document.createElement('p');line.innerHTML='<strong>'+esc(names.get(c.user_id)||'Student')+'</strong> '+esc(c.body);panel.append(line)});
 const form=document.createElement('form');form.className='prime-comment-form';form.innerHTML='<input maxlength="1200" placeholder="Write a comment…" required><button>Send</button>';form.addEventListener('submit',async e=>{e.preventDefault();const input=form.querySelector('input'),body=input.value.trim();if(!body)return;const r=await db.from('community_member_post_comments').insert({post_id:id,user_id:me.id,body});if(r.error){toast('Comment could not be sent.');return}const line=document.createElement('p');line.innerHTML='<strong>You</strong> '+esc(body);panel.insertBefore(line,form);input.value='';});panel.append(form);
}
function openPostComposer(){ $('primeCommunityComposerModal').hidden=false; $('primePostBody').focus()}
function openStoryCreator(){ $('primeStoryCreateModal').hidden=false}
function setupActions(){
 $('primeCreateStory').addEventListener('click',openStoryCreator);$('primeOpenComposer').addEventListener('click',openPostComposer);$('primeComposerMedia').addEventListener('click',openPostComposer);$('primeComposerAvatar').addEventListener('click',()=>location.href='profile.html');
 $('primePostFile').addEventListener('change',e=>showFilePreview(e.target.files?.[0],$('primePostPreview')));$('primeStoryFile').addEventListener('change',e=>showFilePreview(e.target.files?.[0],$('primeStoryPreview')));
 $('primePublishPost').addEventListener('click',publishPost);$('primePublishStory').addEventListener('click',publishStory);
 document.querySelectorAll('[data-prime-close]').forEach(b=>b.addEventListener('click',()=>b.closest('.prime-redesign-backdrop').hidden=true));
 ['primeCommunityComposerModal','primeStoryCreateModal'].forEach(id=>$(id).addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.hidden=true}));
 $('primeStoryClose').addEventListener('click',closeStory);$('primeStoryNext').addEventListener('click',()=>{if(storyIndex<activeStory.length-1)showStoryAt(storyIndex+1);else closeStory()});$('primeStoryPrev').addEventListener('click',()=>showStoryAt(storyIndex-1));
 $('primeStoryViewer').querySelectorAll('[data-story-reaction]').forEach(b=>b.addEventListener('click',async()=>{if(!activeStory)return;const {error}=await db.from('community_story_reactions').upsert({story_id:activeStory[storyIndex].id,user_id:me.id,reaction:b.dataset.storyReaction},{onConflict:'story_id,user_id'});toast(error?'Reaction could not be saved.':'Reaction sent.')}));
 $('primeStoryReplyForm').addEventListener('submit',async e=>{e.preventDefault();if(!activeStory)return;const field=$('primeStoryReply'),body=field.value.trim();if(!body)return;const {error}=await db.from('community_story_replies').insert({story_id:activeStory[storyIndex].id,user_id:me.id,body});if(error)toast('Reply could not be sent.');else{field.value='';toast('Reply sent.')}})
 document.querySelectorAll('.prime-explore-card').forEach(b=>b.addEventListener('click',()=>fetchExploreSection(b,false)));
 $('primeExploreBack')?.addEventListener('click',()=>{const feed=$('primeExploreFeed'),grid=document.querySelector('.prime-explore-grid');if(feed)feed.hidden=true;if(grid)grid.hidden=false;});
 $('primeExploreLoadMore')?.addEventListener('click',()=>fetchExploreSection(null,true));
}
function init(){
 addSpaces();buildCommunitySurface();setupActions();
 const avatar=$('primeComposerAvatar');if(avatar)avatar.textContent='You';
 document.addEventListener('click',e=>{if(e.target.closest('#primeExploreSpaceTab')){hideStories();showExplore()}});
 const ready=async()=>{if(!window.primeCommunityDb||!window.primeCommunitySession)return;db=window.primeCommunityDb;me=window.primeCommunitySession.user;
  const p=await db.from('profiles').select('id,full_name,avatar_url,school_id').eq('id',me.id).maybeSingle();profile=p.data||{};const admin=await db.rpc('connect_is_super_admin');isSuperAdmin=admin.data===true;if(isSuperAdmin)$('primeStoryOfficialRow').hidden=false;else{const category=$('primeStoryCategory');[...category.options].filter(o=>['campus','opportunities'].includes(o.value)).forEach(o=>o.disabled=true)}
  if(profile.avatar_url){const im=document.createElement('img');im.src=profile.avatar_url;avatar.replaceChildren(im);const headAvatar=document.createElement('img');headAvatar.src=profile.avatar_url;$('communityProfileShortcut').replaceChildren(headAvatar)}else{avatar.textContent=initials(profile.full_name);$('communityProfileShortcut').textContent=initials(profile.full_name)}$('communityProfileShortcut').addEventListener('click',()=>location.href='profile.html');
  await Promise.allSettled([loadStories(),loadMemberPosts()]);
  db.channel('prime-community-redesign-live').on('postgres_changes',{event:'*',schema:'public',table:'community_stories'},loadStories).on('postgres_changes',{event:'*',schema:'public',table:'community_member_posts'},loadMemberPosts).subscribe();
 };
 if(window.primeCommunityDb&&window.primeCommunitySession)ready().catch(e=>console.warn('[Community redesign init]',e));else window.addEventListener('prime-community-ready',()=>ready().catch(e=>console.warn('[Community redesign init]',e)),{once:true});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();