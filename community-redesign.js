/* PRIME CBT Community redesign layer: student feed, Explore and compact spaces. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const URL='https://ibuqvaqlkpcqqreybiec.supabase.co';
const KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
let db=null,me=null,profile=null,memberPosts=[];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials=v=>String(v||'Student').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'S';
const ago=v=>{const s=Math.max(0,(Date.now()-new Date(v).getTime())/1000);return s<60?'now':s<3600?Math.floor(s/60)+'m':s<86400?Math.floor(s/3600)+'h':Math.floor(s/86400)+'d'};
function toast(s){const el=$('communityToast');if(!el)return;el.textContent=s;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2600)}
function addSpaces(){
 const nav=document.querySelector('.community-top-switch');if(!nav||$('primeExploreSpaceTab'))return;
 const feed=$('announcementsSpaceTab'),connect=$('connectSpaceTab');if(feed)feed.textContent='Feed';
 const explore=document.createElement('button');explore.type='button';explore.id='primeExploreSpaceTab';explore.className='community-space-tab';explore.textContent='Explore';explore.setAttribute('role','tab');explore.setAttribute('aria-selected','false');
 const saved=document.createElement('button');saved.type='button';saved.id='primeSavedSpaceTab';saved.className='community-space-tab';saved.textContent='Saved';saved.setAttribute('role','tab');saved.setAttribute('aria-selected','false');
 nav.insertBefore(explore,nav.querySelector('#connectTopSearch'));nav.insertBefore(saved,nav.querySelector('#connectTopSearch'));
 if(connect)connect.addEventListener('click',()=>{hideExplore();hideStudentFeed();setActiveSpace('connect')});
 if(feed)feed.addEventListener('click',()=>{hideExplore();showStudentFeed();setActiveSpace('feed');if(typeof window.primeCommunitySetTab==='function')window.primeCommunitySetTab('all')});
 explore.addEventListener('click',()=>{feed?.click();hideStudentFeed();showExplore();setActiveSpace('explore');if(typeof window.primeCommunitySetTab==='function')window.primeCommunitySetTab('all')});
 saved.addEventListener('click',()=>{feed?.click();hideStudentFeed();hideExplore();if(typeof window.primeCommunitySetTab==='function')window.primeCommunitySetTab('saved');else document.querySelector('[data-tab="saved"]')?.click();setActiveSpace('saved');if($('primeMemberFeed'))$('primeMemberFeed').hidden=false;loadMemberPosts();});
 function setActiveSpace(name){nav.querySelectorAll('.community-space-tab').forEach(b=>{const active=(name==='feed'&&b===feed)||(name==='connect'&&b===connect)||(name==='explore'&&b===explore)||(name==='saved'&&b===saved);b.classList.toggle('is-active',active);b.setAttribute('aria-selected',String(active));});}
 window.primeCommunitySpace=setActiveSpace;
}
function buildCommunitySurface(){
 const content=document.querySelector('.community-content');if(!content||$('primeMemberComposer'))return;
 const composer=document.createElement('section');composer.id='primeMemberComposer';composer.className='prime-member-composer';
 composer.innerHTML='<button type="button" class="prime-composer-avatar" id="primeComposerAvatar" aria-label="Your profile"></button><button type="button" class="prime-composer-open" id="primeOpenComposer">Share something with your campus…</button><button type="button" class="prime-composer-media" id="primeComposerMedia" aria-label="Add a photo or video">＋</button>';
 const posts=document.createElement('div');posts.id='primeMemberFeed';posts.className='prime-member-feed';
 const explore=document.createElement('section');explore.id='primeExplorePanel';explore.className='prime-explore-panel';explore.hidden=true;
 explore.innerHTML='<div class="prime-explore-heading"><span class="community-section-label">DISCOVER MORE</span><h2>Explore</h2><p>Find useful things happening across student life.</p></div><div class="prime-explore-grid">'+[
 ['Scholarships & grants','Scholarships, bursaries, fellowships and student funding','🎓','scholarship bursary fellowship student grant financial aid fully funded'],['Jobs & internships','Jobs, internships, graduate roles and remote opportunities','💼','job jobs internship internships vacancy recruitment graduate trainee remote work'],['Technology','AI, software, cybersecurity, startups and tech opportunities','💻','technology tech artificial intelligence AI software developer cybersecurity startup digital skills'],['Events','Conferences, workshops, webinars and campus programmes','📅','event events conference summit workshop webinar seminar campus programme'],['Research','Research calls, fellowships, publications and funding','🔬','research research opportunity fellowship research grant publication call for papers academic'],['Competitions','Student contests, hackathons, awards and challenges','🏆','competition contest hackathon challenge award prize innovation student']
  ].map(x=>'<button type="button" class="prime-explore-card" data-explore-category="'+esc(x[0])+'" data-explore-query="'+esc(x[3])+'"><span>'+x[2]+'</span><strong>'+esc(x[0])+'</strong><small>'+esc(x[1])+'</small></button>').join('')+'</div><div class="prime-explore-feed" id="primeExploreFeed" hidden><div class="prime-explore-feed-head"><button type="button" id="primeExploreBack">← All Explore sections</button><h3 id="primeExploreFeedTitle"></h3></div><div class="prime-explore-feed-status" id="primeExploreFeedStatus" hidden></div><div class="prime-explore-feed-results" id="primeExploreFeedResults"></div><button type="button" id="primeExploreLoadMore" hidden>Load more</button></div>';
 const heading=content.querySelector('.community-feed-heading');
 if(heading){content.insertBefore(composer,heading);content.insertBefore(posts,content.querySelector('#feedList').nextSibling);content.insertBefore(explore,heading);}
 const modal=document.createElement('div');modal.id='primeCommunityComposerModal';modal.className='prime-redesign-backdrop';modal.hidden=true;
 modal.innerHTML='<section class="prime-redesign-modal" role="dialog" aria-modal="true" aria-labelledby="primeComposerTitle"><header><div><span class="community-section-label">STUDENT COMMUNITY</span><h2 id="primeComposerTitle">Create a post</h2></div><button type="button" data-prime-close aria-label="Close">×</button></header><textarea id="primePostBody" maxlength="3000" placeholder="What would you like to share with students?"></textarea><div class="prime-compose-preview" id="primePostPreview" hidden></div><div class="prime-compose-controls"><label class="prime-compose-file">＋ Add photo/video<input type="file" id="primePostFile" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" hidden></label><select id="primePostAudience" aria-label="Post audience"><option value="global">All students</option><option value="school">My university only</option></select></div><footer><small>Be respectful. Posts must be education or student-life related.</small><button type="button" id="primePublishPost">Publish post</button></footer></section>';
 document.body.append(modal);
}
function showStudentFeed(){if($('primeMemberComposer'))$('primeMemberComposer').hidden=false;if($('primeMemberFeed'))$('primeMemberFeed').hidden=false}
function hideStudentFeed(){['primeMemberComposer','primeMemberFeed'].forEach(id=>{if($(id))$(id).hidden=true})}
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
  const political=/\b(election|electoral|presidential|president|presidency|governor|governorship|senator|senate|house of representatives|political party|opposition party|campaign|candidate|vote|voting|ballot|politician|politics|political crisis|political defection|impeachment|ministerial appointment|cabinet reshuffle|state assembly|national assembly|inec|pvc|apc|pdp|labour party|nnpp|adc|political debate|political rally|party primary|constituency|legislative|lawmakers|political endorsement|election tribunal|polling unit)\b/i;
  const safeRows=rows.filter(row=>!political.test([row.title,row.body,row.description,row.full_content].filter(Boolean).join(' ')));
  safeRows.sort((a,b)=>new Date(b.created_at||b.published_at||b.starts_at||0)-new Date(a.created_at||a.published_at||a.starts_at||0));
  safeRows.forEach(row=>results.append(cardFor({...row,kind:row.kind||'post',body:row.body||row.description||'',category:row.category||row.event_type})));
  window.primeExploreOffset=offset+rows.length;
  status.hidden=rows.length>0||offset>0;
  if(!rows.length&&!offset){status.hidden=false;status.textContent='No feeds in this section yet. Check back soon.';}
  more.hidden=window.primeExploreOffset>=Number(payload.total_count||0);
 }catch(error){console.error('[Community Explore section]',error);status.hidden=false;status.textContent='Feeds could not be fetched. Please try again.';more.hidden=true;}
}
function showFilePreview(file,target){if(target.dataset.objectUrl){URL.revokeObjectURL(target.dataset.objectUrl);delete target.dataset.objectUrl}target.replaceChildren();if(!file){target.hidden=true;return}const url=URL.createObjectURL(file),el=document.createElement(file.type.startsWith('video/')?'video':'img');el.src=url;if(el.tagName==='IMG'){el.loading='lazy';el.decoding='async'}if(el.tagName==='VIDEO'){el.controls=true;el.playsInline=true}else el.alt='Selected media preview';target.append(el);target.hidden=false;target.dataset.objectUrl=url}
async function publishPost(){
 const body=$('primePostBody').value.trim(),file=$('primePostFile').files?.[0],scope=$('primePostAudience').value;if(!body&&!file){toast('Write something or add a photo/video.');return}
 if(file&&file.size>50*1024*1024){toast('The file must be 50 MB or smaller.');return}
 if(scope==='school'&&!profile?.school_id){toast('Add your university to your profile before posting to your school.');return}
 const button=$('primePublishPost');button.disabled=true;button.textContent='Publishing…';let path=null;
 try{if(file){const uploadFile=file.type.startsWith('image/')&&window.PrimeMediaOptimizer?await window.PrimeMediaOptimizer.optimizeImage(file):file;path=me.id+'/'+Date.now()+'-'+crypto.randomUUID()+'.'+(uploadFile.name.split('.').pop()||'bin').toLowerCase();const up=await db.storage.from('community-member-media').upload(path,uploadFile,{contentType:uploadFile.type||file.type,upsert:false});if(up.error)throw up.error}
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
  const avatar=prof.avatar_url?'<img src="'+esc(prof.avatar_url)+'" alt="" loading="lazy" decoding="async">':esc(initials(prof.full_name));
  card.innerHTML='<header><span class="prime-member-avatar">'+avatar+'</span><div><strong>'+esc(prof.full_name||'PRIME Student')+'</strong><small>'+ago(p.created_at)+' ago · '+(p.audience_scope==='school'?'My university':'All students')+'</small></div><button type="button" class="prime-member-more" aria-label="Post options">⋯</button></header><p class="prime-member-body">'+esc(p.body).replace(/\n/g,'<br>')+'</p>'+(p.media_path?'<div class="prime-member-media"></div>':'')+'<footer><button type="button" data-member-like="'+p.id+'" class="'+(liked.has(p.id)?'is-active':'')+'">♥ <span>'+ (counts.get(p.id)||0)+'</span></button><button type="button" data-member-comments="'+p.id+'">Comment</button><button type="button" data-member-save="'+p.id+'" class="'+(saved.has(p.id)?'is-active':'')+'">'+(saved.has(p.id)?'Saved':'Save')+'</button><button type="button" data-member-share="'+p.id+'">Share</button></footer><div class="prime-member-comments" data-member-comment-panel="'+p.id+'" hidden></div>';
  if(p.media_path){const box=card.querySelector('.prime-member-media');mediaUrl('community-member-media',p.media_path).then(url=>{const m=document.createElement(p.media_type==='video'?'video':'img');m.src=url;if(m.tagName==='IMG'){m.loading='lazy';m.decoding='async'}if(m.tagName==='VIDEO'){m.controls=true;m.playsInline=true}else m.alt='Student post media';m.onerror=()=>{box.replaceChildren();box.classList.add('prime-media-unavailable');box.textContent='Media is unavailable'};box.append(m)}).catch(()=>{box.classList.add('prime-media-unavailable');box.textContent='Media is unavailable'})}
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
function setupActions(){
$('primeOpenComposer').addEventListener('click',openPostComposer);$('primeComposerMedia').addEventListener('click',openPostComposer);$('primeComposerAvatar').addEventListener('click',()=>location.href='profile.html');
 $('primePostFile').addEventListener('change',e=>showFilePreview(e.target.files?.[0],$('primePostPreview')));
 $('primePublishPost').addEventListener('click',publishPost);
 document.querySelectorAll('[data-prime-close]').forEach(b=>b.addEventListener('click',()=>b.closest('.prime-redesign-backdrop').hidden=true));
 $('primeCommunityComposerModal').addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.hidden=true});

 document.querySelectorAll('.prime-explore-card').forEach(b=>b.addEventListener('click',()=>fetchExploreSection(b,false)));
 $('primeExploreBack')?.addEventListener('click',()=>{const feed=$('primeExploreFeed'),grid=document.querySelector('.prime-explore-grid');if(feed)feed.hidden=true;if(grid)grid.hidden=false;});
 $('primeExploreLoadMore')?.addEventListener('click',()=>fetchExploreSection(null,true));
 // Keep an open Explore category fresh without interrupting users elsewhere.
 if(!window.primeExploreRefreshTimer)window.primeExploreRefreshTimer=window.setInterval(()=>{const panel=$('primeExplorePanel'),feed=$('primeExploreFeed');if(!document.hidden&&db&&me&&panel&&!panel.hidden&&feed&&!feed.hidden)fetchExploreSection(null,false).catch(error=>console.warn('[Community Explore refresh]',error));},10*60*1000);
}
function init(){
 addSpaces();buildCommunitySurface();setupActions();
 const avatar=$('primeComposerAvatar');if(avatar)avatar.textContent='You';
 document.addEventListener('click',e=>{if(e.target.closest('#primeExploreSpaceTab')){hideStudentFeed();showExplore()}});
 const ready=async()=>{if(!window.primeCommunityDb||!window.primeCommunitySession)return;db=window.primeCommunityDb;me=window.primeCommunitySession.user;
  const p=await db.from('profiles').select('id,full_name,avatar_url,school_id').eq('id',me.id).maybeSingle();profile=p.data||{};
  if(profile.avatar_url){const im=document.createElement('img');im.src=profile.avatar_url;avatar.replaceChildren(im);const headAvatar=document.createElement('img');headAvatar.src=profile.avatar_url;$('communityProfileShortcut').replaceChildren(headAvatar)}else{avatar.textContent=initials(profile.full_name);$('communityProfileShortcut').textContent=initials(profile.full_name)}$('communityProfileShortcut').addEventListener('click',()=>location.href='profile.html');
  await Promise.allSettled([loadMemberPosts()]);
  db.channel('prime-community-redesign-live').on('postgres_changes',{event:'*',schema:'public',table:'community_member_posts'},loadMemberPosts).subscribe();
 };
 if(window.primeCommunityDb&&window.primeCommunitySession)ready().catch(e=>console.warn('[Community redesign init]',e));else window.addEventListener('prime-community-ready',()=>ready().catch(e=>console.warn('[Community redesign init]',e)),{once:true});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();