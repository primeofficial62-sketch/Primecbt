(function(){'use strict';var $=function(id){return document.getElementById(id)},db=window.supabase.createClient('https://ibuqvaqlkpcqqreybiec.supabase.co','sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV');var courses=[],materials=[],topics=[],chosenCourse=null,scope='',extra=null;var level=$('tutorLevel'),course=$('tutorCourse'),scopeStep=$('tutorScopeStep'),extraStep=$('tutorExtraStep'),actions=$('tutorActions'),setup=$('tutorSetup'),chatForm=$('chatForm'),chatInput=$('chatInput'),stream=$('chatStream');
$('welcomeBlock').hidden=true;$('promptSuggestions').hidden=true;
function animate(el){el.hidden=false;el.classList.remove('tutor-step');void el.offsetWidth;el.classList.add('tutor-step')}
function title(c){return [c.code,c.title].filter(Boolean).join(' — ')}
var dropdowns=new Map();
function refreshDropdown(sel){
 var ui=dropdowns.get(sel);if(!ui)return;
 var trigger=ui.querySelector('.tutor-select-trigger'),value=ui.querySelector('.tutor-select-value'),menu=ui.querySelector('.tutor-select-menu'),chosen=sel.options[sel.selectedIndex];
 value.textContent=chosen?chosen.textContent:'Choose an option';trigger.setAttribute('aria-expanded','false');menu.hidden=true;menu.innerHTML='';
 Array.prototype.forEach.call(sel.options,function(opt){
  var b=document.createElement('button');b.type='button';b.className='tutor-select-option';b.textContent=opt.textContent;b.disabled=opt.disabled||!opt.value;b.setAttribute('aria-selected',String(opt.value===sel.value&&!!opt.value));
  b.addEventListener('click',function(){if(b.disabled)return;sel.value=opt.value;sel.dispatchEvent(new Event('change',{bubbles:true}));refreshDropdown(sel)});menu.appendChild(b);
 });
}
function enhanceDropdown(sel){
 if(dropdowns.has(sel))return;
 var ui=document.createElement('div');ui.className='tutor-select-ui';
 var trigger=document.createElement('button');trigger.type='button';trigger.className='tutor-select-trigger';trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
 var value=document.createElement('span');value.className='tutor-select-value';var arrow=document.createElement('span');arrow.className='tutor-select-chevron';trigger.append(value,arrow);
 var menu=document.createElement('div');menu.className='tutor-select-menu';menu.setAttribute('role','listbox');menu.hidden=true;ui.append(trigger,menu);
 sel.classList.add('tutor-native-select');sel.insertAdjacentElement('afterend',ui);dropdowns.set(sel,ui);
 trigger.addEventListener('click',function(){var opening=menu.hidden;document.querySelectorAll('.tutor-select-menu').forEach(function(m){m.hidden=true});document.querySelectorAll('.tutor-select-trigger').forEach(function(t){t.setAttribute('aria-expanded','false')});menu.hidden=!opening;trigger.setAttribute('aria-expanded',String(opening))});
 document.addEventListener('click',function(e){if(!ui.contains(e.target)){menu.hidden=true;trigger.setAttribute('aria-expanded','false')}});
 sel.addEventListener('change',function(){refreshDropdown(sel)});refreshDropdown(sel);
}
[level,course,$('tutorExtra')].forEach(enhanceDropdown);
async function loadCourses(){var r=await db.from('courses').select('id,title,code,description').order('code',{ascending:true});if(r.error)throw r.error;courses=r.data||[];}
level.addEventListener('change',function(){course.value='';$('tutorCourseStep').hidden=true;scopeStep.hidden=true;extraStep.hidden=true;actions.hidden=true;chosenCourse=null;scope='';if(!level.value)return;course.innerHTML='<option value="">Select your course</option>';courses.filter(function(c){var m=String(c.code||c.title||'').match(/(?:^|\D)([1-6])\d{2}(?:\D|$)/);return m&&Number(m[1])*100===Number(level.value)}).forEach(function(c){var o=document.createElement('option');o.value=c.id;o.textContent=title(c);course.appendChild(o)});refreshDropdown(course);animate($('tutorCourseStep'));});
course.addEventListener('change',async function(){chosenCourse=courses.find(function(c){return String(c.id)===course.value});scopeStep.hidden=true;extraStep.hidden=true;actions.hidden=true;scope='';if(!chosenCourse)return;animate(scopeStep);try{var [m,t]=await Promise.all([db.from('materials').select('id,title,course,file_url,topic').ilike('course','%'+(chosenCourse.code||chosenCourse.title)+'%'),db.rpc('get_course_topics',{p_code:chosenCourse.code||chosenCourse.title})]);materials=m.error?[]:(m.data||[]);topics=t.error?[]:(t.data||[]).map(function(x){return x.topic}).filter(Boolean);}catch(e){console.warn('Tutor source lookup',e)}});
document.querySelectorAll('[data-scope]').forEach(function(btn){btn.addEventListener('click',function(){scope=btn.dataset.scope;document.querySelectorAll('[data-scope]').forEach(function(b){b.setAttribute('aria-pressed',String(b===btn))});extraStep.hidden=true;extra=null;if(scope==='pdf'||scope==='topics'){var rows=scope==='pdf'?materials:topics;var sel=$('tutorExtra');sel.innerHTML='<option value="">Select '+(scope==='pdf'?'a PDF':'a topic')+'</option>';rows.forEach(function(row){var o=document.createElement('option');o.value=scope==='pdf'?row.id:row;o.textContent=scope==='pdf'?row.title:row;sel.appendChild(o)});animate(extraStep);if(!rows.length)sel.innerHTML='<option value="">No '+(scope==='pdf'?'PDF materials':'topics')+' found for this course</option>';refreshDropdown(sel);}else{actions.hidden=false;$('tutorSelectionSummary').hidden=false;$('tutorSelectionSummary').textContent=title(chosenCourse)+' · '+(scope==='all'?'All course materials':'All course topics');}})});
$('tutorExtra').addEventListener('change',function(){extra=$('tutorExtra').value;if(extra){actions.hidden=false;$('tutorSelectionSummary').hidden=false;$('tutorSelectionSummary').textContent=title(chosenCourse)+' · '+$('tutorExtra').selectedOptions[0].textContent;}else actions.hidden=true;});
function begin(action){if(!chosenCourse||!scope)return;var detail=scope==='all'?'all uploaded PDF materials':scope==='pdf'?'the PDF '+$('tutorExtra').selectedOptions[0].textContent:scope==='topics'?'the topic '+$('tutorExtra').selectedOptions[0].textContent:'all course topics';var prompt=action+' for '+title(chosenCourse)+' ('+level.value+' Level). Learning scope: '+detail+'. Use PRIME CBT course materials as the primary source. Teach clearly, step by step, with examples, definitions and page/source references where available. If several PDFs are involved, process them one at a time and explain the progress.';setup.hidden=true;actions.hidden=true;document.body.classList.add('tutor-explain-state');chatInput.value=prompt;chatForm.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));}
document.querySelectorAll('[data-tutor-action]').forEach(function(b){b.addEventListener('click',function(){begin(b.dataset.tutorAction)})});
var observer=new MutationObserver(function(){var assistant=stream.querySelector('.message.assistant');if(assistant&&assistant.textContent.trim()&&document.body.classList.contains('tutor-explain-state')){var typing=stream.querySelector('.typing');if(!typing){actions.hidden=false;document.body.classList.remove('tutor-explain-state');}}});observer.observe(stream,{childList:true,subtree:true,characterData:true});
$('tutorMenuBtn').addEventListener('click',function(event){
 event.preventDefault();event.stopPropagation();
 if($('tutorMenuPanel')){removeMenu();return;}
 var backdrop=document.createElement('div');backdrop.className='tutor-drawer-backdrop';backdrop.id='tutorDrawerBackdrop';
 var p=document.createElement('aside');p.id='tutorMenuPanel';p.className='tutor-menu-panel';p.setAttribute('aria-label','PRIME AI navigation');
 p.innerHTML='<div class="tutor-drawer-head"><div><strong>PRIME AI</strong><small>Your learning workspace</small></div><button type="button" id="tutorDrawerClose" aria-label="Close menu">×</button></div>'+
 '<button type="button" id="tutorNewChat" class="drawer-primary">＋ New chat</button>'+
 '<label class="tutor-history-search"><span>Search conversations</span><input id="tutorConversationSearch" type="search" placeholder="Find a chat…"></label>'+
 '<div class="tutor-drawer-section"><span class="history-title">Workspace</span><a href="/home.html">Home</a><a href="/practice.html">Practice</a><a href="/materials.html">Materials</a><a href="/ai-learning-tools.html">Apps and tools · Study and learn</a><button type="button" id="tutorImages">Images · Create image</button><button type="button" id="tutorWebSearch">Web search</button><button type="button" id="tutorDeepResearch">Deep research</button><button type="button" id="tutorReset">↻ Change learning selection</button><a href="/ai-tutor.html" aria-current="page">AI Tutor</a></div>'+
 '<div class="tutor-drawer-section"><div class="tutor-history-heading"><span class="history-title">Your conversations</span><button type="button" id="tutorArchivedToggle">Archived</button></div><div id="tutorHistory">Loading conversations…</div></div>'+
 '<div class="tutor-account" id="tutorAccount"><div class="tutor-account-avatar">P</div><div><strong>Loading account…</strong><small></small></div><a href="/profile.html">Settings</a></div>';
 document.body.appendChild(backdrop);document.body.appendChild(p);
 function closeDrawer(){removeMenu();}
 backdrop.addEventListener('click',closeDrawer);$('tutorDrawerClose').addEventListener('click',closeDrawer);
 $('tutorNewChat').onclick=function(){closeDrawer();setup.hidden=false;actions.hidden=true;document.body.classList.remove('tutor-explain-state');if(window.PRIMEAI)window.PRIMEAI.newChat();};
 $('tutorImages').onclick=function(){closeDrawer();$('createImageBtn').click();};
 $('tutorWebSearch').onclick=function(){closeDrawer();$('webSearchBtn').click();};
 $('tutorDeepResearch').onclick=function(){closeDrawer();$('deepResearchBtn').click();};
 var showArchived=false;
 $('tutorArchivedToggle').onclick=function(){showArchived=!showArchived;this.textContent=showArchived?'Active chats':'Archived';renderHistory();};
 $('tutorConversationSearch').addEventListener('input',renderHistory);
 $('tutorReset').onclick=function(){setup.hidden=false;actions.hidden=true;document.body.classList.remove('tutor-explain-state');closeDrawer();};
 loadAccount();renderHistory();
 async function loadAccount(){
  try{
   var auth=await db.auth.getUser(),u=auth.data&&auth.data.user;if(!u)return;
   var profile=await db.from('profiles').select('full_name,avatar_url,student_id,level,department').eq('id',u.id).maybeSingle();
   var host=$('tutorAccount');if(!host)return;
   var name=profile.data&&profile.data.full_name||u.user_metadata&&u.user_metadata.full_name||'Student';
   host.querySelector('.tutor-account-avatar').textContent=(name.trim()[0]||'P').toUpperCase();
   host.querySelector('strong').textContent=name;host.querySelector('small').textContent=u.email||'';
  }catch(e){console.warn('PRIME AI account details:',e);}
 }
 async function renderHistory(){
  var host=$('tutorHistory');if(!host||!window.PRIMEAI)return;
  host.innerHTML='<div class="tutor-history-empty">Loading…</div>';
  try{
   var rows=await window.PRIMEAI.getConversations(showArchived),q=$('tutorConversationSearch').value.trim().toLowerCase();
   rows=rows.filter(function(c){return !q||String(c.title||'').toLowerCase().includes(q);});
   host.innerHTML='';
   if(!rows.length){host.textContent=q?'No matching conversations.':(showArchived?'No archived conversations.':'No conversations yet.');return;}
   var now=new Date(),today=new Date(now.getFullYear(),now.getMonth(),now.getDate()),yesterday=new Date(today.getTime()-86400000),week=new Date(today.getTime()-6*86400000),month=new Date(today.getTime()-29*86400000);
   var groups=[['Today',[]],['Yesterday',[]],['Previous 7 days',[]],['Previous 30 days',[]],['Older',[]]];
   rows.forEach(function(c){var d=new Date(c.last_message_at||c.updated_at||c.created_at),day=new Date(d.getFullYear(),d.getMonth(),d.getDate()),ix=day>=today?0:day>=yesterday?1:day>=week?2:day>=month?3:4;groups[ix][1].push(c);});
   groups.forEach(function(group){if(!group[1].length)return;var heading=document.createElement('div');heading.className='tutor-history-group';heading.textContent=group[0];host.appendChild(heading);
    group[1].forEach(function(c){
     var row=document.createElement('div');row.className='tutor-history-row';
     var open=document.createElement('button');open.type='button';open.className='history-item';open.textContent=c.title||'New chat';open.title=c.title||'New chat';
     open.onclick=async function(){var ok=await window.PRIMEAI.loadConversation(c.id);if(ok){setup.hidden=true;document.body.classList.remove('tutor-explain-state');closeDrawer();}};
     var more=document.createElement('button');more.type='button';more.className='history-more';more.textContent='⋯';more.setAttribute('aria-label','Conversation actions');
     var box=document.createElement('div');box.className='tutor-history-actions';box.hidden=true;more.onclick=function(){box.hidden=!box.hidden;};
     var rename=document.createElement('button');rename.type='button';rename.textContent='Rename';rename.onclick=async function(){var next=window.prompt('Rename conversation',c.title||'');if(next&&next.trim()){await window.PRIMEAI.renameConversation(c.id,next);renderHistory();}};
     var archive=document.createElement('button');archive.type='button';archive.textContent=showArchived?'Restore':'Archive';archive.onclick=async function(){if(showArchived)await window.PRIMEAI.restoreConversation(c.id);else await window.PRIMEAI.archiveConversation(c.id);renderHistory();};
     var del=document.createElement('button');del.type='button';del.textContent='Delete';del.onclick=async function(){if(!window.confirm('Delete this conversation permanently?'))return;await window.PRIMEAI.deleteConversation(c.id);renderHistory();};
     box.appendChild(rename);box.appendChild(archive);box.appendChild(del);row.appendChild(open);row.appendChild(more);row.appendChild(box);host.appendChild(row);
    });
   });
  }catch(e){host.textContent='Could not load conversations. Please try again.';console.warn('PRIME AI history:',e);}
 }
});
function removeMenu(){var p=$('tutorMenuPanel');if(p)p.remove();var b=$('tutorDrawerBackdrop');if(b)b.remove()}
document.addEventListener('keydown',function(e){if(e.key==='Escape')removeMenu()});
loadCourses().catch(function(e){console.error('AI Tutor courses:',e)});
})();