(()=>{'use strict';
const URL='https://ibuqvaqlkpcqqreybiec.supabase.co',KEY='sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
const $=id=>document.getElementById(id),esc=s=>String(s||'').trim();
let db,user,profile,relation;
function node(tag,cls,value){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=value||'';return el}
function status(msg){$('profileStatus').textContent=msg;$('profileStatus').hidden=false}
function avatar(p){const box=node('div','community-profile-avatar','');let url=p.avatar_url||'';if(url&&!(url.startsWith('https://')||url.startsWith('http://'))){try{url=db.storage.from('avatars').getPublicUrl(url).data.publicUrl||'';}catch(e){url='';}}if(url){const img=document.createElement('img');img.src=url;img.alt='';img.onerror=()=>{img.remove();box.textContent=esc(p.full_name).charAt(0).toUpperCase()||'S'};box.append(img)}else box.textContent=esc(p.full_name).charAt(0).toUpperCase()||'S';return box}
function action(label,fn,secondary=false){const b=node('button',secondary?'secondary':'',label);b.type='button';b.addEventListener('click',fn);return b}
async function connectionAction(){
 const host=$('profileActions');host.replaceChildren();
 if(profile.profile_id===user.id){const a=document.createElement('a');a.href='community-profile-settings.html';a.textContent='Profile visibility & privacy';host.append(a);return}
 const {data,error}=await db.from('community_connections').select('id,requester_id,recipient_id,status').or('and(requester_id.eq.'+user.id+',recipient_id.eq.'+profile.profile_id+'),and(requester_id.eq.'+profile.profile_id+',recipient_id.eq.'+user.id+')').order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(error)throw error;relation=data;
 if(!relation||relation.status==='rejected')host.append(action('Connect',async()=>{const r=await db.from('community_connections').insert({requester_id:user.id,recipient_id:profile.profile_id,status:'pending'});if(r.error)throw r.error;await connectionAction();}));
 else if(relation.status==='accepted')host.append(action('Connected · Remove',async()=>{if(!confirm('Remove this student from your connections?'))return;const r=await db.from('community_connections').delete().eq('id',relation.id);if(r.error)throw r.error;await connectionAction()},true));
 else if(relation.requester_id===user.id)host.append(action('Cancel request',async()=>{const r=await db.from('community_connections').delete().eq('id',relation.id);if(r.error)throw r.error;await connectionAction()},true));
 else{host.append(action('Accept request',async()=>{const r=await db.from('community_connections').update({status:'accepted'}).eq('id',relation.id);if(r.error)throw r.error;await connectionAction()}),action('Decline',async()=>{const r=await db.from('community_connections').update({status:'rejected'}).eq('id',relation.id);if(r.error)throw r.error},true))}
}
async function load(){
 db=window.supabase.createClient(URL,KEY);const auth=await db.auth.getSession();user=auth.data?.session?.user;if(!user){location.replace('auth.html?mode=login&next='+encodeURIComponent(location.pathname+location.search));return}
 const id=new URLSearchParams(location.search).get('id');if(!id){status('No student profile was selected.');return}
 const result=await db.rpc('prime_community_public_profiles',{p_profile_ids:[id]});
 if(result.error)throw result.error;if(!result.data?.length){status('This profile is unavailable or the student has chosen to hide it.');return}
 profile=result.data[0];const card=$('profileCard');card.hidden=false;card.replaceChildren();
 const hero=node('div','community-profile-hero','');hero.append(avatar(profile));const identity=document.createElement('div');identity.append(node('h2','community-profile-name',profile.full_name||'PRIME CBT Student'));identity.append(node('p','community-profile-meta',profile.show_academic_details?[profile.institution,profile.college,profile.department,profile.study_level||profile.level].filter(Boolean).join(' · '):'PRIME CBT student'));hero.append(identity);card.append(hero);
 if(profile.show_bio!==false&&profile.bio)card.append(node('p','community-profile-bio',profile.bio));
 const actions=node('div','community-profile-actions','');actions.id='profileActions';card.append(actions);await connectionAction();
 if(profile.show_activity){$('activityPanel').hidden=false;const activity=$('profileActivity');const [posts,events]=await Promise.all([
  db.from('connect_campus_posts').select('id,title,body,created_at').eq('created_by',id).eq('is_published',true).order('created_at',{ascending:false}).limit(10),
  db.from('connect_campus_events').select('id,title,description,event_type,starts_at,venue').eq('created_by',id).eq('is_published',true).order('starts_at',{ascending:false}).limit(6)
 ]);if(posts.error||events.error)throw(posts.error||events.error);
  const items=[...(posts.data||[]).map(x=>({...x,kind:'post',summary:x.body,stamp:x.created_at})),...(events.data||[]).map(x=>({...x,kind:'event',summary:[x.event_type,x.venue,x.description].filter(Boolean).join(' · '),stamp:x.starts_at}))].sort((a,b)=>new Date(b.stamp||0)-new Date(a.stamp||0));
  if(!items.length)activity.append(node('p','community-profile-meta','No public Community posts or events yet.'));
  items.forEach(item=>{const a=document.createElement('a');a.className='community-profile-post';a.href='community-read.html?type='+item.kind+'&id='+encodeURIComponent(item.id);a.append(node('strong','',item.title||'Community update'));a.append(node('span','',String(item.summary||'').replace(/\s+/g,' ').slice(0,180)));activity.append(a)});
 }else $('activityPanel').hidden=true;
 $('profileStatus').hidden=true;
}
document.addEventListener('DOMContentLoaded',()=>load().catch(e=>{console.error('[student profile]',e);status('Could not load this profile. Please try again.')}),{once:true});
})();