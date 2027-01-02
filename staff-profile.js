(()=>{'use strict';
const URL='https://ndwoatgzmrsvedvgbrpe.supabase.co';
const KEY='sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y';
const $=id=>document.getElementById(id);
const clean=v=>String(v??'').trim();
function showError(message){$('profileStatus').textContent=message;$('profileStatus').hidden=false}
function initials(name){return clean(name).split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'S'}
async function api(action,token){
 const response=await fetch('/api/staff-roles?action='+encodeURIComponent(action),{cache:'no-store',headers:{authorization:'Bearer '+token}});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'Staff profile could not be loaded.');
 return data;
}
const roleCopy={
 lecturer:{title:'Teaching information',heading:'Lecturer workspace',body:'Your lecturer workspace is where you manage your teaching responsibilities, assigned courses and academic support activities. Use the staff workspace to access the tools available to your approved role.'},
 hoc:{title:'Class leadership information',heading:'Head of Class workspace',body:'Your HOC workspace supports your approved class-representation responsibilities, course coordination and communication with the relevant academic community.'},
 ahoc:{title:'Assistant class leadership information',heading:'Assistant HOC workspace',body:'Your AHOC workspace supports your assistant class-representation responsibilities and the tasks assigned to your approved role.'}
};
async function init(){
 if(!window.supabase?.createClient){showError('The account service could not load. Check your connection and retry.');return}
 try{
  const db=window.supabase.createClient(URL,KEY);
  const {data,error}=await db.auth.getSession();if(error)throw error;
  if(!data.session){location.replace('auth.html?mode=login');return}
  const user=data.session.user,token=data.session.access_token;
  const signOut=$('staffSignOut');
  if(signOut)signOut.addEventListener('click',async()=>{signOut.disabled=true;try{const result=await db.auth.signOut();if(result.error)throw result.error;location.replace('auth.html?mode=login')}catch(error){console.error('[staff-profile] sign out failed:',error);signOut.disabled=false;showError(error?.message||'Could not sign out. Please try again.')}});
  const access=await api('status',token),role=clean(access.primary_role).toLowerCase();
  if(!['lecturer','hoc','ahoc'].includes(role)){location.replace('profile.html');return}
  const result=await api('profile',token),p=result.profile||{},meta=user.user_metadata||{};
  const name=p.display_name||meta.full_name||meta.name||user.email?.split('@')[0]||'Staff member';
  const avatar=$('avatar'),avatarValue=p.avatar_url||meta.avatar_url||meta.avatar||meta.picture||'';
  avatar.textContent=initials(name);
  if(avatarValue){let avatarUrl=String(avatarValue).trim();if(!/^(https?:|data:|blob:|\/)/i.test(avatarUrl))avatarUrl='';const image=document.createElement('img');image.alt='';image.src=avatarUrl;image.style.cssText='width:100%;height:100%;object-fit:cover;border-radius:50%';image.addEventListener('error',()=>{image.remove();avatar.textContent=initials(name)},{once:true});avatar.replaceChildren(image)}
  $('fullName').textContent=name;$('email').textContent=user.email||'';
  $('roleName').textContent=role.toUpperCase();
  const details=roleCopy[role];$('roleSectionTitle').textContent=details.title;$('responsibilityTitle').textContent=details.heading;$('responsibilityText').textContent=details.body;
  const fields=role==='lecturer'
   ?[['Staff ID',p.staff_id],['Institution',p.institution_name],['Teaching department',p.department_name],['College / Faculty',p.faculty_name]]
   :[['Staff ID',p.staff_id],['Student ID',p.matriculation_number],['Institution',p.institution_name],['College / Faculty',p.faculty_name],['Department',p.department_name],['Represented class',p.academic_level_name]];
  const root=$('staffFields');root.replaceChildren();
  fields.filter(x=>clean(x[1])).forEach(([label,value])=>{const item=document.createElement('div');item.className='field';const small=document.createElement('small');small.textContent=label;const strong=document.createElement('strong');strong.textContent=clean(value);item.append(small,strong);root.append(item)});
  if(!root.children.length){const item=document.createElement('div');item.className='field';item.textContent='Your verified staff details will appear here.';root.append(item)}
  $('profileContent').hidden=false;$('profileStatus').hidden=true;
 }catch(e){console.error('[staff-profile]',e);showError(e?.message||'Could not load your staff profile. Please retry.')}
}
document.addEventListener('DOMContentLoaded',init);
})();