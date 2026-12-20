(()=>{'use strict';
const SUPABASE_URL='https://ibuqvaqlkpcqqreybiec.supabase.co';
const SUPABASE_KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
const $=id=>document.getElementById(id);
const tabs=[...document.querySelectorAll('[data-tab]')];
const copy={
 all:{eyebrow:'YOUR COMMUNITY FEED',title:'All Updates',description:'Published school updates, opportunities and campus events in one feed.',label:'YOUR FEED STARTS HERE',emptyTitle:'No updates published yet',emptyDescription:'When the PRIME team publishes a school update, opportunity or event, it will appear here.'},
 school:{eyebrow:'SCHOOL UPDATES',title:'My School',description:'Campus notices and academic information published for students.',label:'SCHOOL FEED',emptyTitle:'No school updates yet',emptyDescription:'School notices will appear here when they are published.'},
 network:{eyebrow:'STUDENT CONNECTIONS',title:'Network',description:'Discover students and build your academic network.',label:'STUDENT NETWORK',emptyTitle:'No students found',emptyDescription:'Try another name, department or institution.'},
 opportunities:{eyebrow:'STUDENT OPPORTUNITIES',title:'Opportunities',description:'Scholarships, grants, internships, jobs and student support programmes.',label:'OPPORTUNITY CENTRE',emptyTitle:'No opportunities published yet',emptyDescription:'Verified opportunities will appear here when the PRIME team publishes them.'},
 events:{eyebrow:'CAMPUS ACTIVITIES',title:'Events',description:'Discover upcoming programmes and events.',label:'CAMPUS EVENTS',emptyTitle:'No upcoming events',emptyDescription:'Published campus events will appear here with their dates, venues and registration links.'},
 saved:{eyebrow:'YOUR BOOKMARKS',title:'Saved',description:'Keep useful community information close at hand.',label:'SAVED INFORMATION',emptyTitle:'Nothing saved yet',emptyDescription:'Bookmark a Community post or event and it will be kept here.'}
};
let currentTab='all',modalToClose=null,toastTimer=null,refreshing=false,db=null,session=null,posts=[],events=[],channel=null,searchTerm='',mySchoolId=null,savedRows=[],savedKeys=new Set(),networkProfiles=[],networkConnections=[],networkRelatedProfiles=new Map(),networkLoading=false,networkLoaded=false,networkOffset=0,networkTotal=0,networkHasMore=false,networkView='discover',networkQuery='',networkInstitution='',networkDepartment='',networkLevel='',networkSearchTimer=null,notificationChannel=null,notificationPopupTimer=null,feedRefreshTimer=null,interactionRefreshTimer=null;
let communityCategories=[],categoryLabels=new Map(),selectedCategory='',selectedTag='',selectedSort='personalized';
const FEED_PAGE_SIZE=10,FEED_CACHE_PREFIX='prime-community-feed-v7-phase7-student-experience:';
const ANNOUNCEMENT_CATEGORIES=['Scholarships & Grants','Grant','Job Vacancies','Tech','Competitions','Events & Programmes','Deals & Bonanzas','Education News'];
let feedCacheKey='',postOffset=0,eventOffset=0,hasMorePosts=true,hasMoreEvents=true,loadingMore=false,feedMoreObserver=null;
let postLikes=new Map(),postLikeCounts=new Map(),commentCounts=new Map(),postViewCounts=new Map(),viewedPostIds=new Set(),expandedPosts=new Set(),commentChannels=null;
let opportunityPreferences={location_state:'',interest_categories:[],preferred_job_types:[],personalized_feed:true,deadline_reminders:true};
const EMOJIS=['😀','😂','🥰','😍','😭','😊','🔥','❤️','👏','🙌','🙏','💯','🎉','🤔','😎','🥳','😢','👍','👎','✨','💪','🤝','💖','🤣','😅','😉','🤗','😮','😴','💀','✅','📚','🎓','🚀','💡','🌟'];
function toast(message){const node=$('communityToast');if(!node)return;node.textContent=message;node.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('show'),2600)}
function textNode(tag,cls,value){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=String(value??'');return el}
function safeUrl(value){try{const u=new URL(String(value||''),location.href);return ['https:','http:'].includes(u.protocol)?u.href:''}catch(e){return''}}
function dateLabel(value,withTime){const d=new Date(value);if(!Number.isFinite(d.getTime()))return'';return d.toLocaleString([],withTime?{dateStyle:'medium',timeStyle:'short'}:{dateStyle:'medium'})}
function timeAgo(value){const d=new Date(value),s=Math.max(0,(Date.now()-d.getTime())/1000);if(!Number.isFinite(s))return'';if(s<60)return'now';if(s<3600)return Math.floor(s/60)+'m';if(s<86400)return Math.floor(s/3600)+'h';if(s<604800)return Math.floor(s/86400)+'d';return dateLabel(value)}
function categoryKey(value){return String(value||'').toLowerCase()}
function matchesTab(item,tab){
 const category=categoryKey([item.category,item.event_type,item.source_tag,...(Array.isArray(item.content_tags)?item.content_tags:[])].filter(Boolean).join(' '));
 if(tab==='school')return item.audience_scope==='global'||(item.audience_scope==='school'&&String(item.school_id||'')===String(mySchoolId||''));
 if(tab==='opportunities'){const isOpportunity=ANNOUNCEMENT_CATEGORIES.includes(String(item.category||''));if(!isOpportunity)return false;if(item.source_url&&item.opportunity_status==='expired')return false;return true;}
 if(tab==='events')return item.kind==='event'||/event|seminar|workshop|conference|competition/.test(category);
 return true;
}
function icon(name){const paths={like:'<path d="M7 10v11H3V10h4Zm4 11h6.2a2 2 0 0 0 2-1.6l1.5-7A2 2 0 0 0 18.8 10H14l.7-3.1A2.4 2.4 0 0 0 12.4 4L7 10v11"/>',save:'<path d="M6 4h12v17l-6-4-6 4z"/>',comment:'<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/>',share:'<path d="M12 16V3m-5 5 5-5 5 5"/><path d="M5 12v8h14v-8"/>',send:'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',smile:'<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',reply:'<path d="m9 17-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',trash:'<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/>',gif:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 10h3v4H8v-4Zm8 0h-2v4h2v-2h-1"/>',eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>'};
 return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||'')+'</svg>';
}
function actionButton(kind,label,count,active){const b=document.createElement('button');b.type='button';b.className='community-action community-action-'+kind+(active?' is-active':'');b.setAttribute('aria-label',label);b.innerHTML=icon(kind)+(count!==null?'<span class="community-action-count">'+count+'</span>':'');return b}
function makeTags(item){
 const wrap=textNode('div','community-content-tags','');
 const category=String(item.category||item.event_type||'').trim();
 if(category)wrap.append(textNode('span','community-content-tag community-category-tag',categoryLabels.get(category)||category));
 const tags=Array.isArray(item.content_tags)?item.content_tags:[];
 const seen=new Set(category?[category.toLowerCase()]:[]);
 tags.slice(0,3).forEach(value=>{const tag=String(value||'').trim(),key=tag.toLowerCase();if(!tag||seen.has(key))return;seen.add(key);wrap.append(textNode('span','community-content-tag community-filter-tag',tag));});
 if(!wrap.childElementCount)wrap.append(textNode('span','community-content-tag','Community update'));
 return wrap;
}
function cleanPreview(value){return String(value||'').replace(/\r/g,'').replace(/\*\*|__|~~|^\s{0,3}#{1,6}\s*/gm,'').replace(/^\s*[-*+]\s+/gm,'').replace(/^\s*>\s?/gm,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/\s+/g,' ').trim();}
function shortText(value,max){const s=cleanPreview(value);if(s.length<=max)return s;return s.slice(0,max).replace(/\s+\S*$/,'')+'…'}
function thumbnailUrl(value,sourceUrl){const url=safeUrl(value);if(!url)return"";try{const parsed=new URL(url);if(parsed.origin===location.origin)return url;return "/api/community-image?url="+encodeURIComponent(url)+(sourceUrl?"&source="+encodeURIComponent(sourceUrl):"")}catch(e){return""}}
function imagePlaceholder(item){const node=textNode('div','community-image-placeholder','');node.setAttribute('aria-label','No publisher image supplied');node.append(textNode('span','community-image-placeholder-mark','✦'),textNode('span','community-image-placeholder-label',categoryLabels.get(String(item.category||''))||String(item.category||'Student update')));return node;}
function bindDoubleTapLike(node,postId,card){let last=0;node.addEventListener('click',event=>{if(event.target.closest('a,button'))return;const now=Date.now();if(last&&now-last<330){togglePostLike(postId,card);last=0;}else last=now;});}
function cardFor(item){
 const card=document.createElement('article');card.className='community-post-card';card.dataset.postId=item.kind==='post'?item.id:'';
 const authorName=String(item.created_by||'PRIME CBT').trim(),isPrimeAdmin=/prime\\s*(?:cbt\\s*)?admin/i.test(authorName);
 const isAutomatedFeed=Boolean(item.source_tag)||/automated|auto\\s*feed|news\\s*bot/i.test(authorName);
 const useBrandAvatar=isPrimeAdmin||isAutomatedFeed;
 const author=document.createElement('div');author.className='community-post-authorline';
 const avatar=document.createElement(useBrandAvatar?'img':'span');avatar.className='community-avatar'+(useBrandAvatar?' community-brand-avatar':'');if(useBrandAvatar){avatar.src='/prime-cbt-app-icon.svg?v=20261217-community-avatar-2';avatar.alt='PRIME CBT';}else avatar.textContent=authorName.charAt(0).toUpperCase()||'P';author.append(avatar);
 const authorCopy=textNode('div','community-author-copy',''),nameRow=textNode('div','community-author-name-row','');
 nameRow.append(textNode('strong','',isPrimeAdmin?'PRIME ADMIN':authorName));
 if(item.source_tag){const sourceName=String(item.source_tag).replace(/^(?:Official source|Verified publisher)\s*[•·:-]\s*/i,'').trim();const sourceBadge=textNode('span','community-source-badge',sourceName);nameRow.append(sourceBadge);if(item.source_url)nameRow.append(textNode('span',item.source_verified?'community-source-verified':'community-source-unverified',item.source_verified?'Verified source':'Publisher source'));}
 if(isPrimeAdmin)nameRow.append(textNode('span','community-admin-badge','ADMIN'));
 authorCopy.append(nameRow,textNode('time','community-author-time',timeAgo(item.created_at||item.starts_at)));
const publishedAt=item.created_at||item.starts_at;
 if(publishedAt){const published=document.createElement('time');published.className='community-post-date-full';published.dateTime=new Date(publishedAt).toISOString();published.textContent='Published '+dateLabel(publishedAt,true);authorCopy.append(published);}
 author.append(authorCopy);card.append(author,makeTags(item));
 if(item.kind==='post'&&item.is_pinned){const pinned=textNode('span','community-pinned-badge','Pinned announcement');card.append(pinned)}
 const postTitle=textNode('h3','community-post-title',item.title);card.append(postTitle);bindDoubleTapLike(postTitle,item.id,card);
 const image=thumbnailUrl(item.image_url,item.source_url);
 if(image){
  const img=document.createElement('img');img.className='community-post-image';img.src=image;img.alt=item.title||'Community update';img.loading='lazy';img.decoding='async';img.fetchPriority='low';img.referrerPolicy='strict-origin-when-cross-origin';
  img.addEventListener('error',()=>{if(!img.dataset.directFallback){img.dataset.directFallback='1';img.src=safeUrl(item.image_url);return;}img.replaceWith(imagePlaceholder(item));});
  card.append(img);img.addEventListener('click',()=>{const now=Date.now();if(img._lastTap&&now-img._lastTap<330){togglePostLike(item.id,card);img._lastTap=0}else img._lastTap=now;});
 }else card.append(imagePlaceholder(item));
 if(item.attachment_url){const link=document.createElement('a');link.className='community-document-attachment';link.href=safeUrl(item.attachment_url);link.target='_blank';link.rel='noopener noreferrer';const icon=textNode('span','community-document-icon','FILE');const copy=textNode('span','community-document-copy',item.attachment_name||'Open attached document');const size=item.attachment_size? (item.attachment_size<1048576?(item.attachment_size/1024).toFixed(1)+' KB':(item.attachment_size/1048576).toFixed(1)+' MB'):'';copy.append(textNode('small','community-document-meta',(item.attachment_type||'Document').replace('application/','').toUpperCase()+(size?' · '+size:'')));link.append(icon,copy);card.append(link)}
 const fullText=String(item.body||item.description||'').trim();
 if(fullText){const p=textNode('p','community-post-body community-post-excerpt',shortText(fullText,220));card.append(p);bindDoubleTapLike(p,item.id,card);}
 const read=document.createElement('a');read.className='community-read-more';read.href='community-read.html?type='+encodeURIComponent(item.kind)+'&id='+encodeURIComponent(item.id);read.textContent='Read more';read.rel='noopener noreferrer';
 read.addEventListener('click',()=>{try{sessionStorage.setItem('primeCommunityReturn',JSON.stringify({scrollY:window.scrollY,tab:currentTab}));}catch(e){}});
 card.append(read);
 if(item.job_type||item.employer_name||item.job_location||item.job_state||item.salary_range){
  const details=document.createElement('div');details.className='community-opportunity-details community-job-details';
  const fields=[['Employer',item.employer_name],['Location',item.job_location||item.job_state],['Role type',item.job_type],['Work mode',item.job_work_mode],['Industry',item.job_industry],['Experience',item.job_experience],['Salary',item.salary_range],['Qualifications',item.job_qualifications],['Eligibility',item.eligibility_text]];
  fields.forEach(([label,value])=>{if(!value)return;const line=document.createElement('div');line.className='community-opportunity-detail';line.append(textNode('strong','',label),textNode('span','',value));details.append(line)});
  card.insertBefore(details,read);
 }
 if(item.grant_provider||item.grant_amount||item.grant_coverage||item.grant_industry||item.event_organiser||item.event_location||item.event_mode||item.competition_prize||item.competition_theme){
  const details=document.createElement('div');details.className='community-opportunity-details community-structured-details';
  const fields=[['Funding provider',item.grant_provider],['Funding amount',item.grant_amount],['What it covers',item.grant_coverage],['Focus area',item.grant_industry],['Organiser',item.event_organiser],['Event location',item.event_location],['Event format',item.event_mode],['Prize',item.competition_prize],['Competition theme',item.competition_theme]];
  fields.forEach(([label,value])=>{if(!value)return;const line=document.createElement('div');line.className='community-opportunity-detail';line.append(textNode('strong','',label),textNode('span','',value));details.append(line)});
  card.insertBefore(details,read);
 }
 if(item.offer_business_name||item.offer_discount||item.offer_valid_until||item.offer_terms){
  const details=document.createElement('div');details.className='community-opportunity-details community-offer-details';
  [['Business',item.offer_business_name],['Offer',item.offer_discount],['Valid until',item.offer_valid_until?dateLabel(item.offer_valid_until,false):''],['Terms',item.offer_terms]].forEach(([label,value])=>{if(!value)return;const line=document.createElement('div');line.className='community-opportunity-detail';line.append(textNode('strong','',label),textNode('span','',value));details.append(line)});
  card.insertBefore(details,read);
 }
 if(item.opportunity_status||item.application_deadline){const info=document.createElement('div');info.className='community-opportunity-meta';if(item.opportunity_status){const status=textNode('span','community-opportunity-status status-'+String(item.opportunity_status).replace(/[^a-z_]/g,''),({open:'Applications open',upcoming:'Upcoming',expired:'Expired',deadline_unconfirmed:'Deadline unconfirmed'}[item.opportunity_status]||'Opportunity'));info.append(status);}if(item.application_deadline){info.append(textNode('span','community-opportunity-deadline','Deadline: '+dateLabel(item.application_deadline,false)));}card.insertBefore(info,read);}
 const applicationUrl=safeUrl(item.application_url),registrationUrl=safeUrl(item.registration_url),viewUrl=safeUrl(item.source_url)||read.href;
 const actionUrl=registrationUrl||applicationUrl||viewUrl;
 if(actionUrl){const cta=document.createElement('a');cta.className='community-primary-link';cta.href=actionUrl;cta.rel='noopener noreferrer';if(/^https:\/\//i.test(actionUrl))cta.target='_blank';cta.textContent=registrationUrl?'Register for Event':applicationUrl?'Apply for Opportunity':'View';card.append(cta);}
 const actions=document.createElement('div');actions.className='community-post-actions';
 const like=actionButton('like','Like',postLikeCounts.get(item.id)||0,postLikes.has(item.id));like.addEventListener('click',()=>togglePostLike(item.id,card));
 const comment=actionButton('comment','Comments',commentCounts.get(item.id)||0,false);comment.addEventListener('click',()=>toggleComments(item.id,card));
 const save=actionButton('save',savedKeys.has(item.kind+':'+item.id)?'Remove saved item':'Save item',null,savedKeys.has(item.kind+':'+item.id));save.addEventListener('click',()=>toggleSavedItem(item,save));
 const views=actionButton('eye','Views',item.kind==='post'?(postViewCounts.get(item.id)||0):null,false);views.disabled=true;views.classList.add('community-action-views');const viewCount=views.querySelector('.community-action-count');if(viewCount)viewCount.classList.add('community-view-count');
 const share=actionButton('share','Share',null,false);share.addEventListener('click',()=>sharePost(item));
 actions.append(like,comment,save,...(item.kind==='post'?[views]:[]),share);card.append(actions);
 if(expandedPosts.has(item.id)){const panel=document.createElement('section');panel.className='community-comments-panel';panel.dataset.commentsFor=item.id;panel.append(textNode('div','community-comments-loading','Loading conversation…'));card.append(panel);loadComments(item.id,panel).catch(e=>{console.error(e);panel.replaceChildren(textNode('p','community-comments-error','Comments could not load. Please try again.'));});}
 return card;
}


function savedKey(kind,id){return kind+':'+id;}
async function loadSavedItems(){
 if(!db||!session)return;
 const {data,error}=await db.from('community_saved_items').select('item_type,item_id,created_at').eq('user_id',session.user.id).order('created_at',{ascending:false});
 if(error)throw error;
 const rows=data||[];savedKeys=new Set(rows.map(x=>savedKey(x.item_type,x.item_id)));
 const postIds=rows.filter(x=>x.item_type==='post').map(x=>x.item_id),eventIds=rows.filter(x=>x.item_type==='event').map(x=>x.item_id);
 const [p,e]=await Promise.all([
  postIds.length?db.from('connect_campus_posts').select('id,title,body,image_url,attachment_url,attachment_name,attachment_type,attachment_size,is_pinned,pinned_at,category,created_by,created_at,audience_scope,school_id,source_tag,content_tags,source_url,application_deadline,opportunity_status,source_verified,application_url,employer_name,job_location,job_state,job_type,job_work_mode,job_industry,job_qualifications,job_experience,salary_range,eligibility_text,offer_business_name,offer_discount,offer_valid_until,offer_terms,offer_status,grant_provider,grant_amount,grant_coverage,grant_industry,event_organiser,event_location,event_mode,competition_prize,competition_theme').in('id',postIds).eq('is_published',true).in('category',ANNOUNCEMENT_CATEGORIES):Promise.resolve({data:[],error:null}),
  eventIds.length?db.from('connect_campus_events').select('id,title,description,event_type,starts_at,ends_at,venue,image_url,registration_url,created_by,created_at,audience_scope,school_id,source_tag,content_tags').in('id',eventIds).eq('is_published',true):Promise.resolve({data:[],error:null})
 ]);
 if(p.error||e.error)throw(p.error||e.error);
 const order=new Map(rows.map((x,i)=>[savedKey(x.item_type,x.item_id),i]));
 savedRows=[...(p.data||[]).map(x=>({...x,kind:'post'})),...(e.data||[]).map(x=>({...x,kind:'event',body:x.description,category:x.event_type}))].sort((a,b)=>(order.get(savedKey(a.kind,a.id))??9999)-(order.get(savedKey(b.kind,b.id))??9999));
}
async function toggleSavedItem(item,button){
 if(!session?.user||button?.disabled)return;
 const key=savedKey(item.kind,item.id),was=savedKeys.has(key);if(button)button.disabled=true;
 try{
  const result=was?await db.from('community_saved_items').delete().eq('user_id',session.user.id).eq('item_type',item.kind).eq('item_id',item.id):await db.from('community_saved_items').insert({user_id:session.user.id,item_type:item.kind,item_id:item.id});
  if(result.error)throw result.error;
  if(was)savedKeys.delete(key);else savedKeys.add(key);
  await loadSavedItems();toast(was?'Removed from Saved.':'Saved to your Community bookmarks.');renderFeed();
 }catch(error){console.error('[community bookmark]',error);toast('Could not update Saved. Please try again.');}
 finally{if(button)button.disabled=false;}
}
async function loadNetwork(reset=true){
 if(!db||!session)return;
 if(reset){networkOffset=0;networkProfiles=[];}
 networkLoading=true;
 try{
  const [directory,connections]=await Promise.all([
   networkView==='discover'?db.rpc('prime_community_student_directory',{p_query:networkQuery||null,p_institution:networkInstitution||null,p_department:networkDepartment||null,p_level:networkLevel||null,p_limit:24,p_offset:networkOffset}):Promise.resolve({data:[],error:null}),
   db.from('community_connections').select('id,requester_id,recipient_id,status,created_at,updated_at').or('requester_id.eq.'+session.user.id+',recipient_id.eq.'+session.user.id).order('updated_at',{ascending:false}).limit(500)
  ]);
  if(directory.error)throw directory.error;if(connections.error)throw connections.error;
  const rows=directory.data||[];
  if(reset)networkProfiles=rows;else networkProfiles.push(...rows);
  networkTotal=Number(rows[0]?.total_count)|| (reset&&rows.length===0?0:networkTotal);
  networkOffset+=rows.length;networkHasMore=rows.length===24&&networkOffset<networkTotal;
  networkConnections=connections.data||[];
  const ids=[...new Set(networkConnections.map(x=>x.requester_id===session.user.id?x.recipient_id:x.requester_id).filter(Boolean))];
  if(ids.length){
   const {data,error}=await db.rpc('prime_community_public_profiles',{p_profile_ids:ids});
   if(error)throw error;networkRelatedProfiles=new Map((data||[]).map(p=>[p.profile_id,p]));
  }else networkRelatedProfiles=new Map();
  networkLoaded=true;
 }finally{networkLoading=false;}
}
function networkRelation(userId){
 return networkConnections.filter(x=>x.requester_id===userId||x.recipient_id===userId)
  .sort((a,b)=>({pending:3,accepted:2,rejected:1}[b.status]||0)-({pending:3,accepted:2,rejected:1}[a.status]||0))[0]||null;
}
function communityAvatarUrl(value){const direct=safeUrl(value);if(direct)return direct;const path=String(value||'').trim();if(path&&!path.includes('://')){try{return db.storage.from('avatars').getPublicUrl(path).data.publicUrl||'';}catch(e){}}return '';}
function networkAvatar(profile){
 const wrap=document.createElement('div');wrap.className='community-network-avatar';
 const url=communityAvatarUrl(profile.avatar_url);
 if(url){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';wrap.append(img);}
 else wrap.textContent=String(profile.full_name||'S').trim().charAt(0).toUpperCase();
 return wrap;
}
function networkProfileCard(profile,mode='discover'){
 const card=document.createElement('article');card.className='community-network-card';
 const link=document.createElement('a');link.className='community-network-profile-link';link.href='student-profile.html?id='+encodeURIComponent(profile.profile_id||profile.id);link.setAttribute('aria-label','View '+(profile.full_name||'student')+' profile');
 link.append(networkAvatar(profile));
 const info=document.createElement('div');info.className='community-network-profile-info';
 info.append(textNode('h3','community-network-name',profile.full_name||'PRIME CBT Student'));
 if(profile.show_bio!==false&&profile.bio)info.append(textNode('p','community-network-bio',profile.bio));
 const details=profile.show_academic_details===false?[]:[profile.department,profile.college||profile.institution,profile.study_level||profile.level].filter(Boolean);
 if(details.length)info.append(textNode('p','community-network-details',details.join(' · ')));
 link.append(info);card.append(link);
 const relation=networkRelation(profile.profile_id||profile.id),action=document.createElement('div');action.className='community-network-actions';
 if(mode==='incoming'&&relation?.status==='pending'){
  const accept=document.createElement('button');accept.type='button';accept.className='community-network-button';accept.textContent='Accept';accept.addEventListener('click',()=>respondConnection(relation.id,'accepted',accept));
  const decline=document.createElement('button');decline.type='button';decline.className='community-network-secondary';decline.textContent='Decline';decline.addEventListener('click',()=>respondConnection(relation.id,'rejected',decline));action.append(accept,decline);
 }else if(mode==='sent'&&relation?.status==='pending'){
  const cancel=document.createElement('button');cancel.type='button';cancel.className='community-network-button is-pending';cancel.textContent='Cancel request';cancel.addEventListener('click',()=>cancelConnection(relation.id,cancel));action.append(cancel);
 }else if(mode==='connected'&&relation?.status==='accepted'){
  const remove=document.createElement('button');remove.type='button';remove.className='community-network-button is-connected';remove.textContent='Connected · Manage';remove.addEventListener('click',()=>removeConnection(relation.id,remove));action.append(remove);
 }else{
  const button=document.createElement('button');button.type='button';button.className='community-network-button';
  if(!relation||relation.status==='rejected'){button.textContent='Connect';button.addEventListener('click',()=>sendConnectionRequest(profile.profile_id||profile.id,button));}
  else if(relation.status==='accepted'){button.textContent='Connected';button.classList.add('is-connected');button.addEventListener('click',()=>removeConnection(relation.id,button));}
  else if(relation.requester_id===session.user.id){button.textContent='Request sent';button.classList.add('is-pending');button.addEventListener('click',()=>cancelConnection(relation.id,button));}
  else{button.textContent='Accept request';button.addEventListener('click',()=>respondConnection(relation.id,'accepted',button));}
  action.append(button);
 }
 card.append(action);return card;
}
function renderNetwork(host){
 host.hidden=false;
 const toolbar=document.createElement('section');toolbar.className='community-network-toolbar';
 const links=document.createElement('div');links.className='community-network-toolbar-links';const myProfile=document.createElement('a');myProfile.href='student-profile.html?id='+encodeURIComponent(session.user.id);myProfile.textContent='View my profile';const privacyLink=document.createElement('a');privacyLink.href='community-profile-settings.html';privacyLink.textContent='Profile privacy settings';links.append(myProfile,privacyLink);toolbar.append(links);
 const search=document.createElement('input');search.type='search';search.className='community-network-search';search.placeholder='Find students by name, school or department';search.value=networkQuery;search.setAttribute('aria-label','Search students');
 const filters=document.createElement('div');filters.className='community-network-filters';
 const institution=document.createElement('input');institution.placeholder='Institution';institution.value=networkInstitution;institution.setAttribute('aria-label','Filter by institution');
 const department=document.createElement('input');department.placeholder='Department';department.value=networkDepartment;department.setAttribute('aria-label','Filter by department');
 const level=document.createElement('input');level.placeholder='Level';level.value=networkLevel;level.setAttribute('aria-label','Filter by level');
 filters.append(institution,department,level);
 const views=document.createElement('div');views.className='community-network-views';
 const labels=[['discover','Discover'],['incoming','Incoming'],['sent','Sent'],['connected','Connected']];
 const counts={incoming:networkConnections.filter(x=>x.status==='pending'&&x.recipient_id===session.user.id).length,sent:networkConnections.filter(x=>x.status==='pending'&&x.requester_id===session.user.id).length,connected:networkConnections.filter(x=>x.status==='accepted').length};
 labels.forEach(([key,label])=>{const b=document.createElement('button');b.type='button';b.className='community-network-view'+(networkView===key?' is-active':'');b.textContent=label+(key==='discover'?'': ' '+(counts[key]||0));b.setAttribute('aria-pressed',String(networkView===key));b.addEventListener('click',()=>{networkView=key;loadNetwork(true).then(renderFeed).catch(e=>{console.error('[network view]',e);toast('Could not load this Network section.');});});views.append(b);});
 toolbar.append(search,filters,views);host.append(toolbar);
 const schedule=()=>{clearTimeout(networkSearchTimer);networkSearchTimer=setTimeout(()=>{networkQuery=search.value.trim();networkInstitution=institution.value.trim();networkDepartment=department.value.trim();networkLevel=level.value.trim();loadNetwork(true).then(renderFeed).catch(e=>{console.error('[network search]',e);toast('Student search is temporarily unavailable.');});},300);};
 [search,institution,department,level].forEach(input=>input.addEventListener('input',schedule));
 if(networkLoading){host.append(textNode('p','community-network-state','Loading students…'));$('feedEmpty').hidden=true;return;}
 let rows=[];
 if(networkView==='discover')rows=networkProfiles;
 else{
  const relevant=networkConnections.filter(x=>networkView==='incoming'?x.status==='pending'&&x.recipient_id===session.user.id:networkView==='sent'?x.status==='pending'&&x.requester_id===session.user.id:x.status==='accepted');
  rows=relevant.map(x=>networkRelatedProfiles.get(x.requester_id===session.user.id?x.recipient_id:x.requester_id)).filter(Boolean);
 }
 if(!rows.length){
  const message=networkView==='incoming'?'No incoming connection requests yet.':networkView==='sent'?'You have no pending sent requests.':networkView==='connected'?'Your accepted connections will appear here.':'No students match those search filters.';
  host.append(textNode('p','community-network-state',message));$('feedEmpty').hidden=true;host.hidden=false;return;
 }
 $('feedEmpty').hidden=true;$('feedList').hidden=false;
 const grid=document.createElement('div');grid.className='community-network-grid';
 rows.forEach(profile=>grid.append(networkProfileCard(profile,networkView)));host.append(grid);
 if(networkView==='discover'&&networkHasMore){const more=document.createElement('button');more.type='button';more.className='community-network-more';more.textContent='Load more students';more.addEventListener('click',async()=>{more.disabled=true;more.textContent='Loading…';try{await loadNetwork(false);renderFeed();}catch(e){console.error(e);toast('Could not load more students.');}});host.append(more);}
}
async function sendConnectionRequest(userId,button){
 if(button?.disabled)return;button.disabled=true;
 try{const {error}=await db.from('community_connections').insert({requester_id:session.user.id,recipient_id:userId,status:'pending'});if(error)throw error;await loadNetwork(true);renderFeed();toast('Connection request sent.');refreshStudentSearchIfOpen();}
 catch(e){console.error('[community connection request]',e);toast(e.code==='23505'?'A connection request already exists.':'Could not send request. Please try again.');}
 finally{button.disabled=false;}
}
async function respondConnection(id,status,button){
 if(button?.disabled)return;button.disabled=true;
 try{const {error}=await db.from('community_connections').update({status,updated_at:new Date().toISOString()}).eq('id',id).eq('recipient_id',session.user.id);if(error)throw error;await loadNetwork(true);renderFeed();toast(status==='accepted'?'Connection accepted.':'Request declined.');refreshStudentSearchIfOpen();}
 catch(e){console.error('[community connection response]',e);toast('Could not update this request.');}
 finally{button.disabled=false;}
}
async function cancelConnection(id,button){
 if(button?.disabled)return;button.disabled=true;
 try{const {error}=await db.from('community_connections').delete().eq('id',id).eq('requester_id',session.user.id);if(error)throw error;await loadNetwork(true);renderFeed();toast('Connection request cancelled.');refreshStudentSearchIfOpen();}
 catch(e){console.error('[community cancel request]',e);toast('Could not cancel the request.');}
 finally{button.disabled=false;}
}
async function removeConnection(id,button){
 if(button?.disabled||!window.confirm('Remove this student from your connections?'))return;button.disabled=true;
 try{const {error}=await db.from('community_connections').delete().eq('id',id);if(error)throw error;await loadNetwork(true);renderFeed();toast('Connection removed.');refreshStudentSearchIfOpen();}
 catch(e){console.error('[community remove connection]',e);toast('Could not remove this connection.');}
 finally{button.disabled=false;}
}
function refreshStudentSearchIfOpen(){if($('searchDialog')&&!$('searchDialog').hidden&&$('communitySearchKind')?.value==='students')runCommunitySearch(true);}
function showCommunityNotification(n){
 const popup=$('communityLiveNotification');if(!popup||!n)return;
 $('communityLiveNotificationTitle').textContent=n.title||'PRIME CBT notification';
 $('communityLiveNotificationBody').textContent=n.body||'You have a new update.';
 popup.hidden=false;popup.classList.add('show');
 clearTimeout(notificationPopupTimer);notificationPopupTimer=setTimeout(()=>{popup.classList.remove('show');setTimeout(()=>popup.hidden=true,250);},8000);
 popup.onclick=()=>{location.href='notification.html';};
}
async function refreshCommunityUnread(){
 if(!session?.user)return;
 const {count,error}=await db.from('notifications').select('id',{count:'exact',head:true}).eq('user_id',session.user.id).eq('is_read',false);
 if(!error){const dot=document.querySelector('.notification-dot');if(dot)dot.hidden=!count;}
}
function startCommunityNotifications(){
 if(!session?.user)return;
 refreshCommunityUnread();
 db.from('notifications').select('id,title,body,popup_shown,created_at').eq('user_id',session.user.id).eq('popup_shown',false).order('created_at',{ascending:true}).limit(5).then(({data,error})=>{
  if(!error&&data?.length){const n=data[0];showCommunityNotification(n);db.from('notifications').update({popup_shown:true}).eq('id',n.id).eq('user_id',session.user.id).then(()=>{});}
 });
 notificationChannel=db.channel('prime-shared-notifications-'+session.user.id)
 .on('postgres_changes',{event:'*',schema:'public',table:'notifications',filter:'user_id=eq.'+session.user.id},payload=>{
  if(payload.eventType==='INSERT'){
   const n=payload.new;if(!n.popup_shown){showCommunityNotification(n);db.from('notifications').update({popup_shown:true}).eq('id',n.id).eq('user_id',session.user.id).then(()=>{});}
  }
  refreshCommunityUnread();
 }).subscribe();
 const close=$('communityLiveNotificationClose');if(close)close.addEventListener('click',event=>{event.stopPropagation();const p=$('communityLiveNotification');p.classList.remove('show');setTimeout(()=>p.hidden=true,250);});
}

function updateFilterTrigger(){
 const count=(currentTab!=='all'?1:0)+(selectedCategory?1:0)+(selectedTag?1:0)+(selectedSort!=='latest'?1:0)+(searchTerm?1:0),badge=$('communityFilterCount'),trigger=$('communityFilterTrigger');
 if(badge){badge.textContent=String(count);badge.hidden=count===0;}
 if(trigger)trigger.setAttribute('aria-label',count?'Filter community feed, '+count+' active':'Filter community feed');
}
function closeCommunityFilter(){
 const panel=$('communityFilterPanel'),backdrop=$('communityFilterBackdrop'),trigger=$('communityFilterTrigger');
 if(panel)panel.hidden=true;if(backdrop)backdrop.hidden=true;
 document.body.classList.remove('community-filter-open');
 if(trigger){trigger.setAttribute('aria-expanded','false');trigger.focus({preventScroll:true});}
}
function setTab(name,focus=false){
 if(!copy[name])return;currentTab=name;tabs.forEach(tab=>{const active=tab.dataset.tab===name;tab.classList.toggle('is-active',active);tab.setAttribute('aria-selected',String(active));if(active&&focus)tab.focus({preventScroll:true});});
 const content=copy[name];$('sectionEyebrow').textContent=content.eyebrow;$('sectionTitle').textContent=content.title;$('sectionDescription').textContent=content.description;$('emptyLabel').textContent=content.label;$('emptyTitle').textContent=content.emptyTitle;$('emptyDescription').textContent=content.emptyDescription;renderFeed();updateFilterTrigger();
 if(name==='saved')loadSavedItems().then(renderFeed).catch(e=>{console.error('[community saved]',e);toast('Saved items could not load.');});
 if(name==='network')loadNetwork(true).then(renderFeed).catch(e=>{console.error('[community network]',e);toast('Student Network could not load.');});
 closeCommunityFilter();
}
async function loadCommunityCategories(){
 const {data,error}=await db.from('community_categories').select('slug,name,content_type,sort_order,is_active').order('sort_order').order('name');
 if(error){console.warn('[community categories]',error.message);return;}
 communityCategories=data||[];categoryLabels=new Map(communityCategories.map(row=>[String(row.slug),String(row.name)]));
 renderFilterOptions();
}
function renderFilterOptions(){
 const categorySelect=$('communityCategoryFilter');if(!categorySelect)return;
 // Keep the selector aligned with the new opportunity taxonomy; never repopulate
 // it from legacy/general-news rows or arbitrary historical tags.
 const categories=[
  ['Scholarships & Grants','Scholarships'],['Grant','Business & startup grants'],
  ['Job Vacancies','Jobs & internships'],['Tech','Tech & hackathons'],
  ['Competitions','Competitions & challenges'],['Events & Programmes','Conferences & events'],
  ['Deals & Bonanzas','Deals & student offers'],['Education News','Education opportunities & updates']
 ];
 const previousCategory=selectedCategory||categorySelect.value;
 categorySelect.replaceChildren(new Option('All opportunities',''));
 categories.forEach(([value,label])=>categorySelect.add(new Option(label,value)));
 selectedCategory=categories.some(([value])=>value===previousCategory)?previousCategory:'';
 categorySelect.value=selectedCategory;
 const clear=$('clearCommunityFilters');if(clear)clear.hidden=!selectedCategory;
 renderQuickCategoryChips();
 updateFilterTrigger();
}
function renderQuickCategoryChips(){
 const host=$('announcementCategoryChips');if(!host)return;
 const options=[['','All'],['Scholarships & Grants','Scholarships'],['Grant','Grants'],['Job Vacancies','Jobs'],['Tech','Tech'],['Competitions','Competitions'],['Events & Programmes','Events'],['Deals & Bonanzas','Student deals'],['Education News','Education']];
 host.replaceChildren();
 options.forEach(([value,label])=>{
  const button=document.createElement('button');button.type='button';button.className='community-quick-chip'+(selectedCategory===value?' is-active':'');
  button.textContent=label;button.setAttribute('aria-pressed',String(selectedCategory===value));
  button.addEventListener('click',()=>{selectedCategory=value;const select=$('communityCategoryFilter');if(select)select.value=value;const clear=$('clearCommunityFilters');if(clear)clear.hidden=!selectedCategory&&!selectedTag;renderQuickCategoryChips();renderFeed();updateFilterTrigger();});
  host.append(button);
 });
}
function renderOpportunityPreferenceControls(){
 const prefs=opportunityPreferences||{};
 const state=$('opportunityLocationState');if(state)state.value=prefs.location_state||'';
 document.querySelectorAll('[data-opportunity-interest]').forEach(input=>{input.checked=(prefs.interest_categories||[]).includes(input.getAttribute('data-opportunity-interest'));});
 document.querySelectorAll('[data-opportunity-job]').forEach(input=>{input.checked=(prefs.preferred_job_types||[]).includes(input.getAttribute('data-opportunity-job'));});
 const personalised=$('personalizedFeedToggle'),reminders=$('deadlineRemindersToggle');
 if(personalised)personalised.checked=prefs.personalized_feed!==false;
 if(reminders)reminders.checked=prefs.deadline_reminders!==false;
}
async function saveOpportunityPreferences(){
 const button=$('saveOpportunityPreferences'),status=$('opportunityPreferencesStatus');
 if(!session?.user?.id){if(status)status.textContent='Sign in to save your opportunity preferences.';return;}
 if(button){button.disabled=true;button.textContent='Saving…';}
 if(status)status.textContent='Saving your preferences…';
 const next={
  profile_id:session.user.id,
  location_state:$('opportunityLocationState')?.value||null,
  interest_categories:[...document.querySelectorAll('[data-opportunity-interest]:checked')].map(input=>input.getAttribute('data-opportunity-interest')),
  preferred_job_types:[...document.querySelectorAll('[data-opportunity-job]:checked')].map(input=>input.getAttribute('data-opportunity-job')),
  personalized_feed:$('personalizedFeedToggle')?.checked!==false,
  deadline_reminders:$('deadlineRemindersToggle')?.checked!==false,
  updated_at:new Date().toISOString()
 };
 try{
  const {error}=await db.from('community_student_profiles').upsert(next,{onConflict:'profile_id'});
  if(error)throw error;
  opportunityPreferences={location_state:next.location_state||'',interest_categories:next.interest_categories,preferred_job_types:next.preferred_job_types,personalized_feed:next.personalized_feed,deadline_reminders:next.deadline_reminders};
  renderFeed();
  if(status)status.textContent='Saved. Your feed ranking and deadline reminders will use these preferences.';
  toast('Opportunity preferences saved.');
 }catch(error){
  console.error('[community preferences save]',error);
  if(status)status.textContent=error?.message||'Could not save preferences. Please try again.';
  toast('Could not save preferences.',true);
 }finally{if(button){button.disabled=false;button.textContent='Save my preferences';}}
}
function bindCommunityFilters(){
 const category=$('communityCategoryFilter'),tag=$('communityTagFilter'),sort=$('communitySortFilter'),clear=$('clearCommunityFilters');
 const quickSearch=$('announcementSearchInput'),quickSort=$('announcementSortQuick');
 if(quickSearch){quickSearch.value=searchTerm;quickSearch.addEventListener('input',()=>{searchTerm=quickSearch.value;renderFeed();updateFilterTrigger();});}
 if(quickSort){quickSort.value=selectedSort;quickSort.addEventListener('change',()=>{selectedSort=quickSort.value||'personalized';if(sort)sort.value=selectedSort;renderFeed();updateFilterTrigger();});}
 if(category)category.addEventListener('change',()=>{selectedCategory=category.value;renderQuickCategoryChips();renderFeed();if(clear)clear.hidden=!selectedCategory&&!selectedTag;updateFilterTrigger();});
 if(sort)sort.addEventListener('change',()=>{selectedSort=sort.value||'latest';if(quickSort)quickSort.value=selectedSort;renderFeed();updateFilterTrigger();});
 if(tag)tag.addEventListener('change',()=>{selectedTag=tag.value;renderFeed();if(clear)clear.hidden=!selectedCategory&&!selectedTag;updateFilterTrigger();});
 if(clear)clear.addEventListener('click',()=>{selectedCategory='';selectedTag='';selectedSort='personalized';searchTerm='';if(category)category.value='';if(tag)tag.value='';if(sort)sort.value='personalized';if(quickSort)quickSort.value='personalized';if(quickSearch)quickSearch.value='';clear.hidden=true;renderQuickCategoryChips();renderFeed();updateFilterTrigger();});
 const trigger=$('communityFilterTrigger'),panel=$('communityFilterPanel'),backdrop=$('communityFilterBackdrop');
 const open=()=>{if(!panel)return;panel.hidden=false;if(backdrop)backdrop.hidden=false;document.body.classList.add('community-filter-open');if(trigger){trigger.setAttribute('aria-expanded','true');}const first=panel.querySelector('button,select');if(first)first.focus();};
 if(trigger)trigger.addEventListener('click',()=>panel&&panel.hidden?open():closeCommunityFilter());
 const close=$('communityFilterClose'),done=$('communityFilterDone');
 if(close)close.addEventListener('click',closeCommunityFilter);
 if(done)done.addEventListener('click',closeCommunityFilter);
 const savePrefs=$('saveOpportunityPreferences');if(savePrefs)savePrefs.addEventListener('click',saveOpportunityPreferences);
 if(backdrop)backdrop.addEventListener('click',closeCommunityFilter);
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&panel&&!panel.hidden)closeCommunityFilter();});
}
function opportunityMatchScore(item){
 if(!opportunityPreferences||!opportunityPreferences.personalized_feed)return 0;
 let score=0;
 const interests=Array.isArray(opportunityPreferences.interest_categories)?opportunityPreferences.interest_categories:[];
 const category=String(item.category||item.event_type||'').toLowerCase();
 if(interests.length&&interests.some(value=>String(value).toLowerCase()===category))score+=5;
 const state=String(opportunityPreferences.location_state||'').toLowerCase();
 if(state&&item.job_state){const itemState=String(item.job_state).toLowerCase();if(itemState===state||itemState==='remote')score+=4;}
 const types=Array.isArray(opportunityPreferences.preferred_job_types)?opportunityPreferences.preferred_job_types:[];
 if(types.length&&types.some(value=>[item.job_type,item.job_work_mode].some(actual=>actual&&String(value).toLowerCase()===String(actual).toLowerCase())))score+=3;
 const institution=String(mySchoolId||'');
 if(institution&&item.audience_scope==='school'&&String(item.school_id||'')===institution)score+=2;
 return score;
}
function renderFeed(){
 const host=$('feedList');if(!host)return;host.replaceChildren();
 const tools=$('announcementTools');if(tools)tools.hidden=currentTab==='network';
 if(currentTab==='network'){renderNetwork(host);return;}
 const rows=currentTab==='saved'?savedRows:[...posts.map(p=>({...p,kind:'post'})),...events.map(e=>({...e,kind:'event',body:e.description,category:e.event_type}))],q=searchTerm.trim().toLowerCase();
 const filtered=rows.filter(item=>currentTab==='saved'?savedKeys.has(item.kind+':'+item.id):matchesTab(item,currentTab))
  .filter(item=>item.kind!=='post'||ANNOUNCEMENT_CATEGORIES.includes(String(item.category||'')))
  .filter(item=>!selectedCategory||String(item.category||item.event_type||'')===selectedCategory)
  .filter(item=>!(item.source_url&&item.opportunity_status==='expired'))
  .filter(item=>!(item.source_url&&item.application_deadline&&new Date(item.application_deadline+'T23:59:59Z').getTime()<Date.now()))
  .filter(item=>!(item.source_url&&item.offer_valid_until&&new Date(item.offer_valid_until+'T23:59:59Z').getTime()<Date.now()))
  .filter(item=>item.offer_status!=='expired')
  .filter(item=>!selectedTag||(Array.isArray(item.content_tags)&&item.content_tags.some(tag=>String(tag||'').toLowerCase()===selectedTag.toLowerCase())))
  .filter(item=>!q||[item.title,item.body,item.description,item.category,item.event_type,item.source_tag,item.employer_name,item.job_location,item.job_state,item.job_type,item.grant_provider,item.event_organiser,item.event_location,item.competition_theme,...(Array.isArray(item.content_tags)?item.content_tags:[]),item.venue].some(v=>String(v||'').toLowerCase().includes(q)))
  .filter(item=>selectedSort!=='closing'||(item.application_deadline&&new Date(item.application_deadline+'T23:59:59Z').getTime()>=Date.now()&&new Date(item.application_deadline+'T23:59:59Z').getTime()<=Date.now()+7*86400000))
  .sort((a,b)=>selectedSort==='closing'
    ?new Date(a.application_deadline||'9999-12-31')-new Date(b.application_deadline||'9999-12-31')
    :selectedSort==='personalized'
      ?opportunityMatchScore(b)-opportunityMatchScore(a)||Number(Boolean(b.is_pinned))-Number(Boolean(a.is_pinned))||new Date(b.created_at||b.starts_at||0)-new Date(a.created_at||a.starts_at||0)
      :Number(Boolean(b.is_pinned))-Number(Boolean(a.is_pinned))||new Date(b.created_at||b.starts_at||0)-new Date(a.created_at||a.starts_at||0));
 filtered.forEach(item=>host.append(cardFor(item)));
 $('feedEmpty').hidden=filtered.length>0;host.hidden=filtered.length===0;
 const more=$('feedLoadMore');if(more){more.hidden=!(hasMorePosts||hasMoreEvents)||currentTab==='network'||currentTab==='saved';more.textContent=loadingMore?'Loading more announcements…':'Load more announcements';}
 const countNode=$('announcementResultCount');if(countNode)countNode.textContent=filtered.length+' announcement'+(filtered.length===1?'':'s')+' shown';
 observePostViews(host);observeFeedMore();
}
function showFeedSkeleton(){
 const host=$('feedLoading');if(!host)return;
 host.innerHTML=Array.from({length:4},()=>'<div class="skeleton-card community-feed-skeleton"><span class="skeleton-avatar"></span><span></span><span></span><span></span></div>').join('');
 host.hidden=false;$('feedList').hidden=true;$('feedEmpty').hidden=true;
}
function readFeedCache(){
 if(!feedCacheKey)return false;
 try{const saved=JSON.parse(localStorage.getItem(feedCacheKey)||'null');if(!saved||!Array.isArray(saved.posts)||!Array.isArray(saved.events))return false;
  posts=saved.posts;events=saved.events;postOffset=posts.length;eventOffset=events.length;hasMorePosts=saved.hasMorePosts!==false;hasMoreEvents=saved.hasMoreEvents!==false;
  renderFeed();$('feedLoading').hidden=true;return posts.length+events.length>0;
 }catch(e){return false;}
}
function writeFeedCache(){
 if(!feedCacheKey)return;
 try{localStorage.setItem(feedCacheKey,JSON.stringify({posts:posts.slice(0,FEED_PAGE_SIZE),events:events.slice(0,FEED_PAGE_SIZE),hasMorePosts,hasMoreEvents,savedAt:Date.now()}));}catch(e){}
}
function observeFeedMore(){
 const target=$('feedLoadMore');if(!target||target.hidden||!('IntersectionObserver' in window))return;
 if(feedMoreObserver)feedMoreObserver.disconnect();
 feedMoreObserver=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting))loadMoreFeed();},{rootMargin:'500px 0px'});feedMoreObserver.observe(target);
}
async function loadMoreFeed(){
 if(loadingMore||(!hasMorePosts&&!hasMoreEvents)||!db)return;loadingMore=true;renderFeed();
 try{
  const now=new Date().toISOString();
  const [pr,er]=await Promise.all([
   hasMorePosts?db.from('connect_campus_posts').select('id,title,body,image_url,attachment_url,attachment_name,attachment_type,attachment_size,is_pinned,pinned_at,category,created_by,created_at,updated_at,audience_scope,school_id,source_tag,content_tags,source_url,application_deadline,opportunity_status,source_verified,application_url,employer_name,job_location,job_state,job_type,job_work_mode,job_industry,job_qualifications,job_experience,salary_range,eligibility_text,offer_business_name,offer_discount,offer_valid_until,offer_terms,offer_status,grant_provider,grant_amount,grant_coverage,grant_industry,event_organiser,event_location,event_mode,competition_prize,competition_theme').eq('is_published',true).in('category',ANNOUNCEMENT_CATEGORIES).order('is_pinned',{ascending:false}).order('created_at',{ascending:false}).range(postOffset,postOffset+FEED_PAGE_SIZE-1):Promise.resolve({data:[],error:null}),
   hasMoreEvents?db.from('connect_campus_events').select('id,title,description,event_type,starts_at,ends_at,venue,image_url,registration_url,created_by,created_at,audience_scope,school_id,source_tag,content_tags').eq('is_published',true).or('starts_at.is.null,starts_at.gte.'+now).order('starts_at',{ascending:true,nullsFirst:false}).range(eventOffset,eventOffset+FEED_PAGE_SIZE-1):Promise.resolve({data:[],error:null})
  ]);
  if(pr.error||er.error)throw(pr.error||er.error);
  const pids=new Set(posts.map(x=>x.id)),eids=new Set(events.map(x=>x.id));
  (pr.data||[]).forEach(x=>{if(!pids.has(x.id))posts.push(x)});(er.data||[]).forEach(x=>{if(!eids.has(x.id))events.push(x)});
  postOffset+=(pr.data||[]).length;eventOffset+=(er.data||[]).length;
  hasMorePosts=(pr.data||[]).length===FEED_PAGE_SIZE;hasMoreEvents=(er.data||[]).length===FEED_PAGE_SIZE;
  writeFeedCache();renderFilterOptions();await loadInteractionCounts();renderFeed();
 }catch(e){console.warn('[community pagination]',e);toast('Could not load more announcements.');}
 finally{loadingMore=false;renderFeed();}
}

function observePostViews(host){
 if(!('IntersectionObserver' in window)||!db||!session)return;
 const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
  if(!entry.isIntersecting||entry.intersectionRatio<.55)return;
  const id=entry.target.dataset.postId;if(!id||viewedPostIds.has(id))return;viewedPostIds.add(id);observer.unobserve(entry.target);
  db.rpc('record_connect_campus_post_view',{p_post_id:id}).then(({data,error})=>{if(error){console.warn('[community views]',error.message);return;}postViewCounts.set(id,Number(data)||0);const count=entry.target.querySelector('.community-view-count');if(count)count.textContent=String(Number(data)||0);}).catch(error=>console.warn('[community views]',error));
 }));
 host.querySelectorAll('.community-post-card[data-post-id]').forEach(card=>{if(!viewedPostIds.has(card.dataset.postId))observer.observe(card);});
}
async function loadInteractionCounts(){
 const ids=posts.map(p=>p.id);if(!ids.length)return;
 const [likes,comments,viewResult]=await Promise.all([
  db.from('connect_campus_post_likes').select('post_id,user_id').in('post_id',ids),
  db.from('connect_campus_post_comments').select('post_id').in('post_id',ids),
  db.rpc('get_connect_campus_post_view_counts',{p_post_ids:ids})
 ]);
 if(likes.error)throw likes.error;if(comments.error)throw comments.error;
 postLikes.clear();postLikeCounts.clear();commentCounts.clear();postViewCounts.clear();
 (likes.data||[]).forEach(x=>{postLikeCounts.set(x.post_id,(postLikeCounts.get(x.post_id)||0)+1);if(x.user_id===session.user.id)postLikes.set(x.post_id,true);});
 (comments.data||[]).forEach(x=>commentCounts.set(x.post_id,(commentCounts.get(x.post_id)||0)+1));
 if(!viewResult.error)(viewResult.data||[]).forEach(x=>postViewCounts.set(x.post_id,Number(x.view_count)||0));
}
async function loadFeed(){
 if(!db||!session)return;
 const hasCache=posts.length+events.length>0||readFeedCache();
 if(!hasCache)showFeedSkeleton();
 const now=new Date().toISOString();
 const [postResult,eventResult]=await Promise.all([
  db.from('connect_campus_posts').select('id,title,body,image_url,attachment_url,attachment_name,attachment_type,attachment_size,is_pinned,pinned_at,category,created_by,created_at,updated_at,audience_scope,school_id,source_tag,content_tags,source_url,application_deadline,opportunity_status,source_verified,application_url,employer_name,job_location,job_state,job_type,job_work_mode,job_industry,job_qualifications,job_experience,salary_range,eligibility_text,offer_business_name,offer_discount,offer_valid_until,offer_terms,offer_status,grant_provider,grant_amount,grant_coverage,grant_industry,event_organiser,event_location,event_mode,competition_prize,competition_theme').eq('is_published',true).in('category',ANNOUNCEMENT_CATEGORIES).order('is_pinned',{ascending:false}).order('created_at',{ascending:false}).range(0,FEED_PAGE_SIZE-1),
  db.from('connect_campus_events').select('id,title,description,event_type,starts_at,ends_at,venue,image_url,registration_url,created_by,created_at,audience_scope,school_id,source_tag,content_tags').eq('is_published',true).or('starts_at.is.null,starts_at.gte.'+now).order('starts_at',{ascending:true,nullsFirst:false}).range(0,FEED_PAGE_SIZE-1)
 ]);
 if(postResult.error||eventResult.error){
  $('feedLoading').hidden=true;
  if(!hasCache){$('feedList').hidden=true;$('feedEmpty').hidden=false;$('emptyTitle').textContent='Community updates could not load';$('emptyDescription').textContent=(postResult.error||eventResult.error).message||'Check your connection and try again.';toast('Could not load the Community feed.');}
  return;
 }
 posts=postResult.data||[];events=eventResult.data||[];postOffset=posts.length;eventOffset=events.length;
 hasMorePosts=posts.length===FEED_PAGE_SIZE;hasMoreEvents=events.length===FEED_PAGE_SIZE;
 writeFeedCache();renderFilterOptions();$('feedLoading').hidden=true;
 let restoreState=null;try{restoreState=JSON.parse(sessionStorage.getItem('primeCommunityReturn')||'null')}catch(e){}
 if(restoreState&&copy[restoreState.tab])currentTab=restoreState.tab;
 setTab(currentTab);
 if(restoreState){sessionStorage.removeItem('primeCommunityReturn');requestAnimationFrame(()=>window.scrollTo(0,Math.max(0,Number(restoreState.scrollY)||0)));}
 loadInteractionCounts().then(()=>renderFeed()).catch(e=>console.warn('[community counts]',e));
}

async function togglePostLike(postId,card){
 if(!session?.user||!card)return;
 const button=card.querySelector('.community-action-like');if(button?.disabled)return;
 if(button)button.disabled=true;
 const was=postLikes.has(postId),previousCount=postLikeCounts.get(postId)||0;
 const nextCount=Math.max(0,previousCount+(was?-1:1));
 if(was)postLikes.delete(postId);else postLikes.set(postId,true);
 postLikeCounts.set(postId,nextCount);
 const paint=()=>{if(!button)return;button.classList.toggle('is-active',postLikes.has(postId));const count=button.querySelector('.community-action-count');if(count)count.textContent=postLikeCounts.get(postId)||0;};
 paint();
 try{
  const result=was?await db.from('connect_campus_post_likes').delete().eq('post_id',postId).eq('user_id',session.user.id):await db.from('connect_campus_post_likes').insert({post_id:postId,user_id:session.user.id});
  if(result.error)throw result.error;
 }catch(error){
  if(was)postLikes.set(postId,true);else postLikes.delete(postId);
  postLikeCounts.set(postId,previousCount);paint();
  console.error('[community post like]',error);toast('Your like could not be saved. Please try again.');
 }finally{if(button)button.disabled=false;}
}
async function sharePost(item){
 const url=new URL('community-read.html?type='+encodeURIComponent(item.kind)+'&id='+encodeURIComponent(item.id),location.href).href;
 const data={title:item.title||'PRIME CBT Community',text:shortText(item.body||item.description,160),url};
 try{if(navigator.share)await navigator.share(data);else{await navigator.clipboard.writeText(url);toast('Post link copied. Share it anywhere.')}}catch(e){if(e.name!=='AbortError')toast('Sharing is not available on this device.')}
}
function toggleComments(id,card){
 if(expandedPosts.has(id)){expandedPosts.delete(id);const panel=card.querySelector('.community-comments-panel');if(panel)panel.remove();return;}
 expandedPosts.add(id);const panel=document.createElement('section');panel.className='community-comments-panel';panel.dataset.commentsFor=id;panel.append(textNode('div','community-comments-loading','Loading conversation…'));const actions=card.querySelector('.community-post-actions');if(actions)actions.insertAdjacentElement('afterend',panel);else card.append(panel);loadComments(id,panel).catch(e=>{console.error('[community comments]',e);panel.replaceChildren(textNode('p','community-comments-error','Comments could not load. Check your connection and try again.'));});
}
function avatarFor(profile,userId){
 const url=safeUrl(profile&&profile.avatar_url);if(url){const img=document.createElement('img');img.src=url;img.alt='';img.className='community-comment-avatar';return img;}
 const name=(profile&&profile.full_name)||'Student';return textNode('span','community-comment-avatar community-avatar-fallback',name.trim().charAt(0).toUpperCase()||'P');
}
function buildCommentNode(comment,children,profiles,likes,postId,depth){
 const profile=profiles.get(comment.user_id)||{};const name=profile.full_name||'PRIME Student';const username='@'+(name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'.').replace(/^\.|\.$/g,'')||'student');
 const item=document.createElement('article');item.className='community-comment';item.dataset.commentId=comment.id;
 const row=document.createElement('div');row.className='community-comment-row';row.append(avatarFor(profile,comment.user_id));
 const main=document.createElement('div');main.className='community-comment-main';
 const heading=document.createElement('div');heading.className='community-comment-heading';heading.append(textNode('strong','',name),textNode('span','community-comment-username',username),textNode('time','community-comment-time',timeAgo(comment.created_at)));main.append(heading);
 if(comment.deleted_at){main.append(textNode('p','community-comment-text community-comment-deleted','This comment was deleted.'));}else if(comment.body&&comment.body.trim())main.append(textNode('p','community-comment-text',comment.body));
 const actions=document.createElement('div');actions.className='community-comment-actions';
 if(!comment.deleted_at){const liked=likes.has(comment.id);const like=actionButton('like','Like comment',likes.get(comment.id+'_count')||0,liked);like.addEventListener('click',()=>toggleCommentLike(comment.id,postId,item,likes));
 const reply=textNode('button','community-inline-action','Reply');reply.type='button';reply.addEventListener('click',()=>setReplyTarget(postId,comment.id,name));
 const reshare=textNode('button','community-inline-action','Reshare');reshare.type='button';reshare.addEventListener('click',()=>reshareComment(postId,comment.id,comment.body));
 actions.append(like,reply,reshare);
 if(comment.user_id===session.user.id){const del=textNode('button','community-inline-action community-delete-action','Delete');del.type='button';del.addEventListener('click',()=>deleteComment(comment.id,postId));actions.append(del);}}
 if(actions.childNodes.length)main.append(actions);row.append(main);item.append(row);
 const nested=children.get(comment.id)||[];if(nested.length){const nest=document.createElement('div');nest.className='community-comment-replies';nested.forEach(child=>nest.append(buildCommentNode(child,children,profiles,likes,postId,depth+1)));item.append(nest);}
 return item;
}
async function loadComments(postId,panel){
 const [result]=await Promise.all([db.from('connect_campus_post_comments').select('id,post_id,user_id,body,created_at,parent_comment_id,deleted_at').eq('post_id',postId).order('created_at',{ascending:true})]);
 if(result.error)throw result.error;const comments=result.data||[];const userIds=[...new Set(comments.map(c=>c.user_id))];let profiles=new Map();
 if(userIds.length){const pr=await db.rpc('prime_community_public_profiles',{p_profile_ids:userIds});if(!pr.error)(pr.data||[]).forEach(p=>profiles.set(p.profile_id,p));}
 const likes=new Map();const commentIds=comments.map(c=>c.id);if(commentIds.length){const likeResult=await db.from('connect_campus_post_comment_likes').select('comment_id,user_id').in('comment_id',commentIds);if(likeResult.error)throw likeResult.error;(likeResult.data||[]).forEach(l=>{likes.set(l.comment_id+'_count',(likes.get(l.comment_id+'_count')||0)+1);if(l.user_id===session.user.id)likes.set(l.comment_id,true);});}
 const chronological=[...comments].sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0));
 const children=new Map();const roots=[];chronological.forEach(c=>{if(c.parent_comment_id){if(!children.has(c.parent_comment_id))children.set(c.parent_comment_id,[]);children.get(c.parent_comment_id).push(c)}else roots.push(c)});
 for(const replies of children.values())replies.sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0));
 panel.replaceChildren();const top=textNode('div','community-comments-heading',comments.length+' '+(comments.length===1?'comment':'comments'));panel.append(top);
 const list=textNode('div','community-comments-list','');roots.forEach(c=>list.append(buildCommentNode(c,children,profiles,likes,postId,0)));if(!roots.length)list.append(textNode('p','community-no-comments','No comments yet. Start the conversation.'));panel.append(list);
 panel.append(buildComposer(postId));commentCounts.set(postId,comments.length);const card=panel.closest('.community-post-card');const count=card&&card.querySelector('.community-action-comment .community-action-count');if(count)count.textContent=comments.length;
}
function buildComposer(postId){
 const wrap=document.createElement('div');wrap.className='community-composer-wrap';wrap.dataset.composerFor=postId;
 const replyLine=textNode('div','community-replying-to','');replyLine.hidden=true;const replyLabel=textNode('span','community-replying-label','');const cancel=textNode('button','community-cancel-reply','Cancel');cancel.type='button';cancel.addEventListener('click',()=>{wrap.dataset.parentId='';replyLine.hidden=true;replyLabel.textContent='';wrap.querySelector('textarea').placeholder='Write a comment…'});replyLine.append(replyLabel,cancel);wrap.append(replyLine);
 const tools=document.createElement('div');tools.className='community-composer';const emoji=textNode('button','community-composer-icon','');emoji.type='button';emoji.setAttribute('aria-label','Add emoji');emoji.innerHTML=icon('smile');
 const input=document.createElement('textarea');input.rows=1;input.maxLength=5000;input.placeholder='Write a comment…';input.setAttribute('aria-label','Write a comment');
 const send=textNode('button','community-send-button','');send.type='button';send.setAttribute('aria-label','Send comment');send.innerHTML=icon('send');
 const emojiPanel=document.createElement('div');emojiPanel.className='community-emoji-panel';emojiPanel.hidden=true;EMOJIS.forEach(e=>{const b=textNode('button','',e);b.type='button';b.addEventListener('click',()=>{input.value+=e;input.focus()});emojiPanel.append(b)});
 emoji.addEventListener('click',()=>{emojiPanel.hidden=!emojiPanel.hidden;});send.addEventListener('click',()=>sendComment(postId,wrap,input,send,panelForPost(postId)));input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send.click()}});
 tools.append(emoji,input,send);wrap.append(tools,emojiPanel);return wrap;
}
function panelForPost(postId){return document.querySelector('[data-comments-for="'+postId+'"]');}
function setReplyTarget(postId,commentId,name){
 const panel=document.querySelector('[data-comments-for="'+postId+'"]');if(!panel)return;const composer=panel.querySelector('.community-composer-wrap');if(!composer)return;composer.dataset.parentId=commentId;const line=composer.querySelector('.community-replying-to');line.hidden=false;line.querySelector('.community-replying-label').textContent='Replying to '+name;composer.querySelector('textarea').placeholder='Write your reply…';composer.querySelector('textarea').focus();
}

async function sendComment(postId,wrap,input,send,panel){
 if(send.disabled||!session?.user)return;
 const body=input.value.trim();if(!body){toast('Write a comment first.');return;}
 send.disabled=true;input.disabled=true;send.classList.add('is-sending');
 try{
  const row={post_id:postId,user_id:session.user.id,body,parent_comment_id:wrap.dataset.parentId||null};
  const {error}=await db.from('connect_campus_post_comments').insert(row);if(error)throw error;
  input.value='';wrap.querySelector('.community-replying-to').hidden=true;wrap.dataset.parentId='';input.placeholder='Write a comment…';
  try{await loadComments(postId,panel);toast('Comment sent.');}
  catch(refreshError){console.error('[community comment refresh]',refreshError);toast('Comment sent, but the conversation could not refresh. Reopen it to see your comment.');}
 }catch(e){console.error('[community send comment]',e);toast('Could not send comment: '+(e.message||'Please try again.'))}
 finally{send.disabled=false;input.disabled=false;send.classList.remove('is-sending');}
}
async function toggleCommentLike(commentId,postId,item,likes){
 if(!session?.user||!item)return;
 const button=item.querySelector('.community-action-like');if(button?.disabled)return;
 if(button)button.disabled=true;
 const was=likes.has(commentId),previousCount=likes.get(commentId+'_count')||0;
 const nextCount=Math.max(0,previousCount+(was?-1:1));
 if(was)likes.delete(commentId);else likes.set(commentId,true);
 likes.set(commentId+'_count',nextCount);
 const paint=()=>{if(!button)return;button.classList.toggle('is-active',likes.has(commentId));const count=button.querySelector('.community-action-count');if(count)count.textContent=likes.get(commentId+'_count')||0;};
 paint();
 try{
  const result=was?await db.from('connect_campus_post_comment_likes').delete().eq('comment_id',commentId).eq('user_id',session.user.id):await db.from('connect_campus_post_comment_likes').insert({comment_id:commentId,user_id:session.user.id});
  if(result.error)throw result.error;
 }catch(error){
  if(was)likes.set(commentId,true);else likes.delete(commentId);
  likes.set(commentId+'_count',previousCount);paint();
  console.error('[community comment like]',error);toast('Could not update this like. Please try again.');
 }finally{if(button)button.disabled=false;}
}
async function deleteComment(commentId,postId){
 if(!session?.user||!commentId||!postId)return;
 const confirmed=window.confirm('Delete this comment? Replies will remain in the conversation.');
 if(!confirmed)return;
 const {data,error}=await db.from('connect_campus_post_comments')
  .update({deleted_at:new Date().toISOString()}).eq('id',commentId).eq('user_id',session.user.id).is('deleted_at',null).select('id').maybeSingle();
 if(error){console.error('[community delete comment]',error);toast('Could not delete your comment. Please try again.');return;}
 if(!data){toast('This comment may already be deleted, or it does not belong to you.');return;}
 const panel=document.querySelector('[data-comments-for="'+postId+'"]');
 if(panel){try{await loadComments(postId,panel);}catch(refreshError){console.error('[community deleted comment refresh]',refreshError);}}
 toast('Your comment was deleted.');
}
async function reshareComment(postId,commentId,body){
 const {error}=await db.from('connect_campus_post_reshares').insert({post_id:postId,comment_id:commentId,user_id:session.user.id});if(error&&error.code!=='23505'){toast('Could not reshare this reply.');return;}
 const url=new URL('community-read.html?type=post&id='+encodeURIComponent(postId)+'#comment-'+encodeURIComponent(commentId),location.href).href;
 try{if(navigator.share)await navigator.share({title:'PRIME CBT Community reply',text:shortText(body,160),url});else{await navigator.clipboard.writeText(url);toast('Reply link copied.')}}catch(e){if(e.name!=='AbortError')toast('Reply reshared.')}
}

let searchTimer=null,searchOffset=0,searchTotal=0,searchBusy=false,searchLastKey='',searchRequestSeq=0;
function searchControls(){const category=$('communitySearchCategory');if(category&&!category.dataset.ready){const vals=new Set([...communityCategories.map(x=>x.slug),...posts.map(x=>x.category),...events.map(x=>x.event_type)].filter(Boolean));[...vals].sort().forEach(v=>category.add(new Option(categoryLabels.get(v)||v,v)));category.dataset.ready='1';}updateSearchControlsForKind();}
function updateSearchControlsForKind(){const students=$('communitySearchKind').value==='students';['communitySearchCategoryControl','communitySearchTagControl','communitySearchSchoolControl'].forEach(id=>{const el=$(id);if(el)el.hidden=students;});const discovery=document.querySelector('.community-search-discovery');if(discovery)discovery.hidden=students;$('searchHint').textContent=students?'Search students by name, institution, department or level.':'Search all published school updates, opportunities and events.';}
function searchFilterArgs(){return {p_query:$('communitySearchInput').value.trim(),p_category:$('communitySearchCategory').value||null,p_tag:$('communitySearchTag').value.trim()||null,p_kind:$('communitySearchKind').value||'all',p_school_only:$('communitySearchSchool').checked,p_limit:10,p_offset:searchOffset};}
function paintSearchChips(host,values){host.replaceChildren();(values||[]).slice(0,8).forEach(value=>{const label=typeof value==='string'?value:value.topic;if(!label)return;const b=textNode('button','community-discovery-chip',label);b.type='button';b.addEventListener('click',()=>{$('communitySearchInput').value=label;runCommunitySearch(true)});host.append(b);});}
function renderSearchResults(payload,append=false){const host=$('communitySearchResults'),rows=Array.isArray(payload.results)?payload.results:[];if(!append)host.replaceChildren();rows.forEach(row=>host.append(row.kind==='student'?networkProfileCard(row,'discover'):cardFor({...row,kind:row.kind||'post',body:row.body||row.description||'',category:row.category||row.event_type})));searchTotal=Number(payload.total_count)||0;$('communitySearchCount').textContent=searchTotal+' '+(searchTotal===1?'result':'results');$('communitySearchCount').hidden=false;$('communitySearchEmpty').hidden=searchTotal>0;host.hidden=searchTotal===0;if(!searchTotal&&!append)$('communitySearchEmpty').textContent=$('communitySearchKind').value==='students'?'No students matched that search. Try another name, institution, department or level.':($('communitySearchInput').value.trim()?'No matching published information. Try another keyword or remove a filter.':'No published information is available for these filters yet.');}
async function runCommunitySearch(reset=true){if(!db||!session)return;if(reset){searchOffset=0;searchLastKey='';}const args=searchFilterArgs(),key=JSON.stringify({...args,p_offset:0});if(searchBusy&&key===searchLastKey)return;searchLastKey=key;searchBusy=true;const requestId=++searchRequestSeq;$('communitySearchLoading').textContent=args.p_kind==='students'?'Searching students…':'Searching published information…';$('communitySearchLoading').hidden=false;$('communitySearchMore').hidden=true;if(!searchOffset){$('communitySearchResults').hidden=true;$('communitySearchEmpty').hidden=true;$('communitySearchCount').hidden=true;}try{let payload;if(args.p_kind==='students'){if(!networkLoaded)await loadNetwork(true);const result=await db.rpc('prime_community_student_directory',{p_query:args.p_query||null,p_institution:null,p_department:null,p_level:null,p_limit:10,p_offset:searchOffset});if(result.error)throw result.error;const rows=result.data||[];payload={results:rows.map(row=>({...row,id:row.profile_id,kind:'student'})),total_count:Number(rows[0]?.total_count)||0,suggestions:[],trending:[]};}else{const result=await db.rpc('prime_community_search',args);if(result.error)throw result.error;payload=result.data||{results:[],total_count:0,suggestions:[],trending:[]};}if(requestId!==searchRequestSeq)return;renderSearchResults(payload,searchOffset>0);$('searchHint').textContent=args.p_kind==='students'?'Student search results. Open a profile to learn more or send a connection request.':(args.p_query?'Results from all published Community information.':'Recent published Community information.');if(!searchOffset){const q=args.p_query;$('communitySearchSuggestionsTitle').textContent=q?'Matching topics':'Explore topics';paintSearchChips($('communitySearchSuggestions'),payload.suggestions);paintSearchChips($('communitySearchTrending'),payload.trending);}searchOffset+=(payload.results||[]).length;$('communitySearchMore').hidden=searchOffset>=searchTotal;}catch(error){console.error('[community search]',error);$('communitySearchCount').hidden=true;$('communitySearchResults').hidden=true;$('communitySearchEmpty').hidden=false;$('communitySearchEmpty').textContent='Search is temporarily unavailable. Please try again.';}finally{if(requestId===searchRequestSeq){$('communitySearchLoading').hidden=true;searchBusy=false;}}}
function scheduleCommunitySearch(){clearTimeout(searchTimer);searchTimer=setTimeout(()=>runCommunitySearch(true),220);}
function openDialog(id){const el=$(id);if(!el)return;modalToClose=document.activeElement;el.hidden=false;document.body.classList.add('community-dialog-open');const focus=el.querySelector('input,button');if(focus)focus.focus()}
function closeDialog(el){if(!el)return;el.hidden=true;document.body.classList.remove('community-dialog-open');if(modalToClose&&typeof modalToClose.focus==='function')modalToClose.focus();modalToClose=null}
function bindDialogs(){
 $('openSearch').addEventListener('click',()=>{openDialog('searchDialog');searchControls();runCommunitySearch(true);});
 document.querySelectorAll('[data-close-dialog]').forEach(btn=>btn.addEventListener('click',()=>closeDialog(btn.closest('.community-modal-backdrop'))));
 document.querySelectorAll('.community-modal-backdrop').forEach(backdrop=>backdrop.addEventListener('click',event=>{if(event.target===backdrop)closeDialog(backdrop)}));
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){const open=document.querySelector('.community-modal-backdrop:not([hidden])');if(open)closeDialog(open)}});
 $('communitySearchInput').addEventListener('input',()=>{ $('searchHint').textContent='Searching published Community information…';scheduleCommunitySearch();});
  ['communitySearchCategory','communitySearchKind','communitySearchSchool'].forEach(id=>$(id).addEventListener('change',()=>{if(id==='communitySearchKind')updateSearchControlsForKind();runCommunitySearch(true)}));
  $('communitySearchTag').addEventListener('input',scheduleCommunitySearch);
  $('communitySearchMore').addEventListener('click',()=>{if(!searchBusy&&searchOffset<searchTotal)runCommunitySearch(false);});
  $('communitySearchClear').addEventListener('click',()=>{$('communitySearchInput').value='';$('communitySearchTag').value='';$('communitySearchCategory').value='';$('communitySearchKind').value='all';$('communitySearchSchool').checked=false;updateSearchControlsForKind();runCommunitySearch(true);});
}
function scheduleFeedRefresh(delay=700){clearTimeout(feedRefreshTimer);feedRefreshTimer=window.setTimeout(()=>{if(!document.hidden&&db&&session&&!refreshing)loadFeed().catch(error=>console.warn('[community scheduled feed refresh]',error));},delay);}
function scheduleInteractionRefresh(delay=500){clearTimeout(interactionRefreshTimer);interactionRefreshTimer=window.setTimeout(()=>{if(!document.hidden&&db&&session)loadInteractionCounts().then(renderFeed).catch(error=>console.warn('[community scheduled interaction refresh]',error));},delay);}
async function refreshFeed(){if(refreshing)return;refreshing=true;try{await loadFeed();toast('Community feed updated.')}finally{refreshing=false}}
async function initialiseAuth(){
 if(!window.supabase||typeof window.supabase.createClient!=='function'){toast('Community could not connect. Check your connection and try again.');$('feedLoading').hidden=true;$('feedEmpty').hidden=false;$('emptyTitle').textContent='Community could not connect';$('emptyDescription').textContent='Check your internet connection and reopen Community.';return}
 db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
 const {data,error}=await db.auth.getSession();
 if(error||!data?.session){const next=location.pathname+location.search;location.replace('auth.html?mode=login&next='+encodeURIComponent(next));return;}
 session=data.session;feedCacheKey=FEED_CACHE_PREFIX+session.user.id;
 // Paint the last successful feed immediately; refresh it in the background.
 const hasCachedFeed=readFeedCache();
 if(!hasCachedFeed)showFeedSkeleton();
 const profileTask=db.from('profiles').select('school_id').eq('id',session.user.id).maybeSingle().then(profileResult=>{
  if(profileResult.error)console.warn('[community] institution lookup failed',profileResult.error.message);
  mySchoolId=profileResult.data?.school_id||null;
  if(!mySchoolId)copy.school.emptyDescription='Your account is not linked to an institution yet. Global updates will still appear here; select your institution in your profile to receive school-specific posts.';
 }).catch(error=>console.warn('[community] institution lookup failed',error));
 const categoriesTask=loadCommunityCategories().catch(error=>console.warn('[community categories initial load]',error));
 const preferencesTask=db.from('community_student_profiles').select('location_state,interest_categories,preferred_job_types,personalized_feed,deadline_reminders').eq('profile_id',session.user.id).maybeSingle().then(result=>{if(result.error)throw result.error;if(result.data)opportunityPreferences=Object.assign(opportunityPreferences,result.data);renderOpportunityPreferenceControls();}).catch(error=>console.warn('[community preferences]',error));
 const feedTask=loadFeed().catch(error=>{console.error('[community feed initial load]',error);$('feedLoading').hidden=true;if(!hasCachedFeed){$('feedEmpty').hidden=false;$('emptyTitle').textContent='Community updates could not load';$('emptyDescription').textContent='Please check your connection and try again.';}});
 const savedTask=loadSavedItems().catch(e=>console.warn('[community saved initial load]',e));
 await Promise.allSettled([profileTask,categoriesTask,feedTask,savedTask,preferencesTask]);
 if(currentTab==='network')loadNetwork(true).then(renderFeed).catch(e=>{console.warn('[community network initial load]',e);toast('Student Network could not load.');});
 renderFeed();startCommunityNotifications();
 channel=db.channel('prime-community-live-social')
 .on('postgres_changes',{event:'*',schema:'public',table:'connect_campus_posts'},()=>scheduleFeedRefresh())
 .on('postgres_changes',{event:'*',schema:'public',table:'connect_campus_events'},()=>scheduleFeedRefresh())
 .on('postgres_changes',{event:'*',schema:'public',table:'community_categories'},()=>{if(!document.hidden)loadCommunityCategories().then(()=>renderFeed())})
 .on('postgres_changes',{event:'*',schema:'public',table:'connect_campus_post_comments'},payload=>{const id=payload.new?.post_id||payload.old?.post_id;if(id&&expandedPosts.has(id)){const p=document.querySelector('[data-comments-for="'+id+'"]');if(p&&!p.contains(document.activeElement))loadComments(id,p).catch(console.warn)}})
 .on('postgres_changes',{event:'*',schema:'public',table:'connect_campus_post_likes'},payload=>{const id=payload.new?.post_id||payload.old?.post_id;if(id&&posts.some(post=>post.id===id))scheduleInteractionRefresh();})
 .on('postgres_changes',{event:'*',schema:'public',table:'connect_campus_post_comment_likes'},payload=>{const cid=payload.new?.comment_id||payload.old?.comment_id;const c=document.querySelector('[data-comment-id="'+cid+'"]');if(c){const post=c.closest('[data-comments-for]');if(post)loadComments(post.dataset.commentsFor,post).catch(console.warn)}})
 .on('postgres_changes',{event:'*',schema:'public',table:'community_saved_items',filter:'user_id=eq.'+session.user.id},()=>loadSavedItems().then(()=>{if(currentTab==='saved')renderFeed();else if(currentTab!=='network')renderFeed();}))
 .on('postgres_changes',{event:'*',schema:'public',table:'community_connections'},payload=>{const row=payload.new&&Object.keys(payload.new).length?payload.new:payload.old;if(currentTab==='network'&&row&&(row.requester_id===session.user.id||row.recipient_id===session.user.id))loadNetwork(true).then(renderFeed).catch(console.warn)})
 .on('postgres_changes',{event:'*',schema:'public',table:'community_student_profiles',filter:'profile_id=eq.'+session.user.id},()=>{if(currentTab==='network')loadNetwork(true).then(renderFeed).catch(console.warn)})
 .subscribe();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleFeedRefresh(350)});
 // Reconcile the live feed periodically even if a Realtime event is missed.
 window.setInterval(()=>{if(!document.hidden&&db&&session&&!refreshing)scheduleFeedRefresh(0);},5*60*1000);
}
function init(){
 tabs.forEach(tab=>tab.addEventListener('click',()=>setTab(tab.dataset.tab)));
 tabs.forEach((tab,index)=>tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();let next=index;if(event.key==='ArrowLeft')next=(index-1+tabs.length)%tabs.length;if(event.key==='ArrowRight')next=(index+1)%tabs.length;if(event.key==='Home')next=0;if(event.key==='End')next=tabs.length-1;setTab(tabs[next].dataset.tab,true)}));
 bindDialogs();bindCommunityFilters();let startY=0,startX=0;const scroller=$('communityMain');
 scroller.addEventListener('touchstart',event=>{if(window.scrollY<=2){startY=event.touches[0].clientY;startX=event.touches[0].clientX}},{passive:true});
 scroller.addEventListener('touchend',event=>{if(!startY)return;const dy=event.changedTouches[0].clientY-startY,dx=event.changedTouches[0].clientX-startX;if(dy>90&&Math.abs(dx)<55&&window.scrollY<=2)refreshFeed();startY=0;startX=0},{passive:true});
 const requestedTab=new URLSearchParams(location.search).get('tab');if(copy[requestedTab])currentTab=requestedTab;setTab(currentTab);initialiseAuth().catch(error=>{console.error('[community] initialisation failed',error);toast('Could not connect to Community. Pull down to try again.')});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();