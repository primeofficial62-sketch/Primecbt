(()=>{'use strict';
const URL_BASE='https://ibuqvaqlkpcqqreybiec.supabase.co';
const KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const type=params.get('type'),id=params.get('id');
function node(tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=String(value??'');return n;}
function safeUrl(value){try{const u=new URL(String(value||''),location.href);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch(e){return'';}}
function dateLabel(value,withTime){const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleString([],withTime?{dateStyle:'full',timeStyle:'short'}:{dateStyle:'medium'}):'';}
function state(title,description){const host=$('readerState');host.replaceChildren(node('h2','',title),node('p','',description));host.hidden=false;$('readerArticle').hidden=true;}
async function init(){
 if(!['post','event'].includes(type)||!id){state('Update not found','The link is missing a valid post or event reference.');return;}
 if(!window.supabase?.createClient){state('Connection unavailable','Refresh this page to try again.');return;}
 const db=window.supabase.createClient(URL_BASE,KEY);
 const {data:auth}=await db.auth.getSession();
 if(!auth?.session){location.replace('auth.html?mode=login&next='+encodeURIComponent(location.pathname+location.search));return;}
 const table=type==='event'?'connect_campus_events':'connect_campus_posts';
 const columns=type==='event'
  ? 'id,title,description,event_type,starts_at,ends_at,venue,image_url,registration_url,created_by,created_at,source_tag,content_tags'
  : 'id,title,body,full_content,application_steps,application_url,category,image_url,attachment_url,attachment_name,attachment_type,attachment_size,is_pinned,pinned_at,created_by,created_at,source_tag,source_url,content_tags,application_deadline,opportunity_status,source_verified,employer_name,job_location,job_state,job_type,job_work_mode,job_industry,job_qualifications,job_experience,salary_range,eligibility_text,offer_business_name,offer_discount,offer_valid_until,offer_terms,offer_status,grant_provider,grant_amount,grant_coverage,grant_industry,event_organiser,event_location,event_mode,competition_prize,competition_theme';
 const {data,error}=await db.from(table).select(columns).eq('id',id).eq('is_published',true).maybeSingle();
 if(error||!data){state('This update is unavailable','It may have been removed, unpublished, or is not available to your account.');return;}
 $('readerState').hidden=true;$('readerArticle').hidden=false;
 const categoryValue=String(type==='event'?(data.event_type||'Event'):(data.category||'Community update'));
 const categoryResult=await db.from('community_categories').select('name').eq('slug',categoryValue).maybeSingle();
 $('readerMeta').append(node('span','community-reader-category',categoryResult.data?.name||categoryValue));
 if(data.is_pinned)$('readerMeta').append(node('span','community-pinned-badge','Pinned announcement'));$('readerMeta').append(node('span','',data.source_tag||'PRIME CBT'));
 $('readerMeta').append(node('time','',dateLabel(type==='event'?data.starts_at:data.created_at,type==='event')));
 $('readerTitle').textContent=data.title||'Community update';
 if(data.employer_name||data.job_location||data.job_state||data.job_type||data.job_work_mode||data.job_industry||data.job_qualifications||data.job_experience||data.salary_range||data.eligibility_text){
  const details=$('readerEventDetails');details.hidden=false;
  [['Employer',data.employer_name],['Location',data.job_location||data.job_state],['Job type',data.job_type],['Work mode',data.job_work_mode],['Industry',data.job_industry],['Experience',data.job_experience],['Salary',data.salary_range],['Qualifications',data.job_qualifications],['Eligibility',data.eligibility_text]].forEach(([label,value])=>{if(value)details.append(node('div','',label+': '+value));});
 }
 if(data.grant_provider||data.grant_amount||data.grant_coverage||data.grant_industry||data.event_organiser||data.event_location||data.event_mode||data.competition_prize||data.competition_theme){
  const details=$('readerEventDetails');details.hidden=false;
  [['Grant provider',data.grant_provider],['Award amount',data.grant_amount],['Coverage',data.grant_coverage],['Funding industry',data.grant_industry],['Organiser',data.event_organiser],['Event location',data.event_location],['Event mode',data.event_mode],['Prize',data.competition_prize],['Theme',data.competition_theme]].forEach(([label,value])=>{if(value)details.append(node('div','',label+': '+value));});
 }
 if(data.offer_business_name||data.offer_discount||data.offer_valid_until||data.offer_terms){
  const details=$('readerEventDetails');details.hidden=false;
  [['Business',data.offer_business_name],['Offer',data.offer_discount],['Valid until',data.offer_valid_until?dateLabel(data.offer_valid_until):''],['Terms',data.offer_terms]].forEach(([label,value])=>{if(value)details.append(node('div','',label+': '+value));});
 }
 if(data.opportunity_status||data.application_deadline||data.source_verified){const details=$('readerEventDetails');details.hidden=false;if(data.opportunity_status)details.append(node('div','',({open:'Applications open',upcoming:'Applications upcoming',expired:'Applications expired',deadline_unconfirmed:'Application deadline not confirmed'}[data.opportunity_status]||'Opportunity status')));if(data.application_deadline)details.append(node('div','','Application deadline: '+dateLabel(data.application_deadline)));if(data.source_verified)details.append(node('div','','Verified source'));}
 const image=safeUrl(data.image_url);
 if(image){
  const imageOrigin=new URL(image).origin,source=safeUrl(data.source_url);
  const proxy=imageOrigin===location.origin?image:'/api/community-image?url='+encodeURIComponent(image)+(source?'&source='+encodeURIComponent(source):'');
  const readerImage=$('readerImage');readerImage.referrerPolicy='strict-origin-when-cross-origin';readerImage.alt=data.title||'Community image';readerImage.hidden=false;
  readerImage.addEventListener('error',()=>{if(!readerImage.dataset.directFallback){readerImage.dataset.directFallback='1';readerImage.src=image;return;}readerImage.hidden=true;});
  readerImage.src=proxy;
 }
 $('readerBody').textContent=type==='event'?(data.description||'No additional description was provided.'): (data.full_content||data.body||'No additional information was provided.');
 if(type==='post'&&data.attachment_url){const a=document.createElement('a');a.className='community-document-attachment';a.href=safeUrl(data.attachment_url);a.target='_blank';a.rel='noopener noreferrer';const icon=node('span','community-document-icon','FILE');const copy=node('span','community-document-copy',data.attachment_name||'Download attached document');const size=data.attachment_size?(data.attachment_size<1048576?(data.attachment_size/1024).toFixed(1)+' KB':(data.attachment_size/1048576).toFixed(1)+' MB'):'';copy.append(node('small','community-document-meta',(data.attachment_type||'Document').toUpperCase()+(size?' · '+size:'')));a.append(icon,copy);$('readerBody').insertAdjacentElement('afterend',a)}
 if(type==='post'){
  const steps=Array.isArray(data.application_steps)?data.application_steps.filter(x=>typeof x==='string'&&x.trim()):[];
  if(steps.length){
   const section=node('section','community-reader-application','');
   section.append(node('h2','community-reader-section-title','How to Apply'));
   const list=document.createElement('ol');list.className='community-reader-steps';
   steps.forEach(step=>list.append(node('li','',step)));
   section.append(list);$('readerBody').insertAdjacentElement('afterend',section);
  } else if(/scholarship|bursary|grant|fellowship|internship|vacancy|recruitment|competition/i.test((data.category||'')+' '+(data.title||''))){
   const note=node('p','community-reader-application-note','The publisher did not provide complete application steps in the information PRIME CBT could retrieve. Please review the official source for the latest instructions.');
   $('readerBody').insertAdjacentElement('afterend',note);
  }
  const applyUrl=safeUrl(data.application_url),viewUrl=safeUrl(data.source_url);
  const actionUrl=applyUrl||viewUrl;
  if(actionUrl){$('readerAction').href=actionUrl;$('readerAction').textContent=applyUrl?'Apply for Opportunity':'View';$('readerAction').hidden=false;}
 }
 if(type==='post'){const sourceUrl=safeUrl(data.source_url);if(sourceUrl){const sourceLink=node('a','community-reader-link','View Official Source');sourceLink.href=sourceUrl;sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';$('readerTags').insertAdjacentElement('beforebegin',sourceLink);}}
 if(type==='event'){
  const details=$('readerEventDetails');details.hidden=false;
  if(data.starts_at)details.append(node('div','', 'Starts: '+dateLabel(data.starts_at,true)));
  if(data.ends_at)details.append(node('div','', 'Ends: '+dateLabel(data.ends_at,true)));
  if(data.venue)details.append(node('div','', 'Venue: '+data.venue));
  const link=safeUrl(data.registration_url);
  if(link){$('readerAction').href=link;$('readerAction').textContent='Register for this event';$('readerAction').hidden=false;}
 }
 if(data.created_by)$('readerMeta').append(node('span','','Published by '+data.created_by));
 (Array.isArray(data.content_tags)?data.content_tags:[]).forEach(tag=>$('readerTags').append(node('span','community-content-tag',tag)));
}
$('readerBack').addEventListener('click',event=>{event.preventDefault();location.href='community.html';});
init().catch(error=>{console.error('[community reader]',error);state('Could not open this update','Check your connection and try again.');});
})();