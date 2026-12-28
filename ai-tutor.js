(function(){'use strict';var $=function(id){return document.getElementById(id)},db=window.PrimeAuth&&window.PrimeAuth.client||window.supabaseClient;if(!db)throw new Error('PRIME Auth client is unavailable. Ensure prime-auth.js loads before the AI Tutor scripts.');var courses=[],materials=[],topics=[],chosenCourse=null;
var level=$('tutorLevel'),course=$('tutorCourse'),scopeStep=$('tutorScopeStep'),setup=$('tutorSetup');
var pdfList=$('tutorPdfList'),topicList=$('tutorTopicList'),explainBtn=$('tutorExplainBtn'),selectionSummary=$('tutorSelectionSummary');
var selectedPdfIds=new Set(),selectedTopics=new Set(),dropdowns=new Map();
function title(c){return [c.code,c.title].filter(Boolean).join(' — ')}
function animate(el){el.hidden=false;el.classList.remove('tutor-step');void el.offsetWidth;el.classList.add('tutor-step')}
function refreshDropdown(sel){var ui=dropdowns.get(sel);if(!ui)return;var trigger=ui.querySelector('.tutor-select-trigger'),value=ui.querySelector('.tutor-select-value'),menu=ui.querySelector('.tutor-select-menu'),chosen=sel.options[sel.selectedIndex];value.textContent=chosen?chosen.textContent:'Choose an option';trigger.setAttribute('aria-expanded','false');menu.hidden=true;menu.innerHTML='';Array.prototype.forEach.call(sel.options,function(opt){var btn=document.createElement('button');btn.type='button';btn.className='tutor-select-option';btn.textContent=opt.textContent;btn.disabled=opt.disabled||!opt.value;btn.setAttribute('aria-selected',String(opt.value===sel.value&&!!opt.value));btn.addEventListener('click',function(){if(btn.disabled)return;sel.value=opt.value;sel.dispatchEvent(new Event('change',{bubbles:true}));refreshDropdown(sel)});menu.appendChild(btn);});}
function enhanceDropdown(sel){if(dropdowns.has(sel))return;var ui=document.createElement('div');ui.className='tutor-select-ui';var trigger=document.createElement('button');trigger.type='button';trigger.className='tutor-select-trigger';trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');var value=document.createElement('span');value.className='tutor-select-value';var arrow=document.createElement('span');arrow.className='tutor-select-chevron';trigger.append(value,arrow);var menu=document.createElement('div');menu.className='tutor-select-menu';menu.setAttribute('role','listbox');menu.hidden=true;ui.append(trigger,menu);sel.classList.add('tutor-native-select');sel.insertAdjacentElement('afterend',ui);dropdowns.set(sel,ui);trigger.addEventListener('click',function(){var open=menu.hidden;document.querySelectorAll('.tutor-select-menu').forEach(function(m){m.hidden=true});document.querySelectorAll('.tutor-select-trigger').forEach(function(t){t.setAttribute('aria-expanded','false')});menu.hidden=!open;trigger.setAttribute('aria-expanded',String(open));});document.addEventListener('click',function(e){if(!ui.contains(e.target)){menu.hidden=true;trigger.setAttribute('aria-expanded','false');}});sel.addEventListener('change',function(){refreshDropdown(sel)});refreshDropdown(sel);}
[level,course].forEach(enhanceDropdown);
async function loadCourses(){var r=await db.from('courses').select('id,title,code,description').order('code',{ascending:true});if(r.error)throw r.error;courses=r.data||[];}
function matchesCourse(row,c){var key=String(c.code||c.title||'').trim().toLowerCase();return !!key&&String(row.course||'').toLowerCase().includes(key);}
function isPdf(m){return /\.pdf(?:[?#]|$)/i.test(String(m.file_url||''))||String(m.file_type||m.material_type||'').toLowerCase()==='pdf';}
function updateSelection(){var pc=selectedPdfIds.size,tc=selectedTopics.size;selectionSummary.hidden=!(pc||tc);selectionSummary.textContent=[pc+' PDF'+(pc===1?'':'s'),tc+' topic'+(tc===1?'':'s')].filter(function(x){return !/^0 /.test(x)}).join(' · ');explainBtn.disabled=!(pc||tc);explainBtn.textContent=explainBtn.disabled?'Choose PDFs or topics':'Explain with AI';}
function addRow(host,id,label,kind){var row=document.createElement('label');row.className='tutor-check-row';var box=document.createElement('input');box.type='checkbox';box.value=id;var text=document.createElement('span');text.textContent=label;row.append(box,text);box.addEventListener('change',function(){var set=kind==='pdf'?selectedPdfIds:selectedTopics;if(box.checked)set.add(id);else set.delete(id);var allId=kind==='pdf'?'tutorAllPdfs':'tutorAllTopics',rows=kind==='pdf'?materials:topics;$(allId).checked=rows.length>0&&rows.every(function(x){return set.has(kind==='pdf'?String(x.id):x);});updateSelection();});host.appendChild(row);}
function renderSelections(){pdfList.innerHTML='';topicList.innerHTML='';selectedPdfIds.clear();selectedTopics.clear();
function group(host,kind,rows){var heading=document.createElement('div');heading.className='tutor-list-heading';heading.textContent=kind==='pdf'?'PDF materials':'Course topics';host.appendChild(heading);var all=document.createElement('label');all.className='tutor-check-row tutor-check-all';var box=document.createElement('input');box.type='checkbox';box.id=kind==='pdf'?'tutorAllPdfs':'tutorAllTopics';var strong=document.createElement('strong');strong.textContent=(kind==='pdf'?'All PDFs':'All topics')+' ('+rows.length+')';all.append(box,strong);host.appendChild(all);rows.forEach(function(x){addRow(host,kind==='pdf'?String(x.id):x,kind==='pdf'?(x.title||'Untitled PDF'):x,kind);});box.addEventListener('change',function(){var set=kind==='pdf'?selectedPdfIds:selectedTopics;set.clear();if(box.checked)rows.forEach(function(x){set.add(kind==='pdf'?String(x.id):x);});host.querySelectorAll('input[type=checkbox]').forEach(function(i){if(i!==box)i.checked=box.checked;});updateSelection();});if(!rows.length)host.appendChild(document.createTextNode(kind==='pdf'?'No PDF materials are available for this course.':'No course topics are available.'));}
group(pdfList,'pdf',materials);group(topicList,'topic',topics);updateSelection();}
level.addEventListener('change',function(){course.value='';$('tutorCourseStep').hidden=true;scopeStep.hidden=true;chosenCourse=null;materials=[];topics=[];selectedPdfIds.clear();selectedTopics.clear();selectionSummary.hidden=true;explainBtn.disabled=true;if(!level.value)return;course.innerHTML='<option value="">Select your course</option>';courses.filter(function(c){var m=String(c.code||c.title||'').match(/(?:^|\D)([1-6])\d{2}(?:\D|$)/);return m&&Number(m[1])*100===Number(level.value)}).forEach(function(c){var o=document.createElement('option');o.value=c.id;o.textContent=title(c);course.appendChild(o);});refreshDropdown(course);animate($('tutorCourseStep'));});
course.addEventListener('change',async function(){chosenCourse=courses.find(function(c){return String(c.id)===course.value;});scopeStep.hidden=true;selectionSummary.hidden=true;explainBtn.disabled=true;selectedPdfIds.clear();selectedTopics.clear();if(!chosenCourse)return;scopeStep.hidden=false;pdfList.textContent='Loading course PDFs…';topicList.textContent='Loading course topics…';animate(scopeStep);try{var topicPromise=db.rpc('get_course_topics',{p_code:chosenCourse.code||chosenCourse.title}),allMaterials=[],offset=0,courseKey=String(chosenCourse.code||chosenCourse.title||'').trim();while(true){var materialQuery=db.from('materials').select('id,title,course,file_url,topic,file_type,material_type');if(courseKey)materialQuery=materialQuery.ilike('course','%'+courseKey+'%');var page=await materialQuery.order('created_at',{ascending:false}).range(offset,offset+499);if(page.error)throw page.error;var rows=page.data||[];allMaterials=allMaterials.concat(rows);if(rows.length<500)break;offset+=500;}var topicResult=await topicPromise;if(topicResult.error)throw topicResult.error;materials=allMaterials.filter(function(m){return matchesCourse(m,chosenCourse)&&isPdf(m)&&m.file_url;});topics=Array.from(new Set((topicResult.data||[]).map(function(x){return String(x.topic||'').trim();}).filter(Boolean)));renderSelections();}catch(e){pdfList.textContent='Could not load course materials or topics. Please try again.';topicList.textContent='';console.warn('Course materials lookup:',e);}});
explainBtn.addEventListener('click',async function(){if(explainBtn.disabled||explainBtn.dataset.running==='true')return;var chosenPdfs=materials.filter(function(m){return selectedPdfIds.has(String(m.id));}),chosenTopics=topics.filter(function(t){return selectedTopics.has(t);});if(!chosenPdfs.length&&!chosenTopics.length)return;explainBtn.dataset.running='true';explainBtn.disabled=true;explainBtn.textContent='Preparing…';setup.hidden=true;try{if(!window.PRIMEAI||!window.PRIMEAI.explainCourseMaterials)throw new Error('Course explanation is still loading. Refresh and try again.');await window.PRIMEAI.explainCourseMaterials({course:title(chosenCourse),courseId:chosenCourse.id,courseCode:chosenCourse.code,courseTitle:chosenCourse.title,level:level.value,materials:chosenPdfs,topics:chosenTopics});}catch(e){setup.hidden=false;alert(e.message||'Could not explain the selected materials.');console.error('Course explanation:',e);}finally{explainBtn.dataset.running='false';explainBtn.disabled=!(selectedPdfIds.size||selectedTopics.size);explainBtn.textContent='Explain with AI';}});
$('explainCourseBtn').addEventListener('click',function(){var menu=$('attachMenu'),attach=$('attachBtn');if(menu)menu.hidden=true;if(attach)attach.setAttribute('aria-expanded','false');setup.hidden=false;animate($('tutorLevelStep'));$('tutorLevel').focus();});
$('tutorMenuBtn').addEventListener('click',function(event){
 event.preventDefault();event.stopPropagation();
 if($('tutorMenuPanel')){removeMenu();return;}
 var backdrop=document.createElement('div');backdrop.className='tutor-drawer-backdrop';backdrop.id='tutorDrawerBackdrop';
 var p=document.createElement('aside');p.id='tutorMenuPanel';p.className='tutor-menu-panel';p.setAttribute('aria-label','Chat navigation');
 p.innerHTML='<div class="tutor-drawer-head"><div><strong>PRIME AI</strong><small>Your conversations</small></div><button type="button" id="tutorDrawerClose" class="tutor-drawer-close" aria-label="Close menu">×</button></div>'+
 '<button type="button" class="tutor-drawer-newchat tutor-menu-text-item" id="tutorDrawerNewChat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>New chat</span></button>'+
 '<button type="button" class="tutor-drawer-search-toggle tutor-menu-text-item" id="tutorSearchToggle"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><span>Search chats</span></button>'+
 '<label class="tutor-history-search" id="tutorHistorySearchWrap"><input id="tutorConversationSearch" type="search" placeholder="Search your chats…" aria-label="Search conversations"></label>'+
 '<div class="tutor-drawer-section"><div class="tutor-history-heading"><span class="history-title">Chats</span><button type="button" class="tutor-archive-text" id="tutorArchivedToggle">Archived</button></div><div id="tutorHistory">Loading conversations…</div></div>'+
 '<div class="tutor-account" id="tutorAccount"><div class="tutor-account-avatar">P</div><div><strong>Loading account…</strong><small></small></div><a href="/profile.html">Settings</a></div>';
 document.body.appendChild(backdrop);document.body.appendChild(p);
 function closeDrawer(){removeMenu();}
 backdrop.addEventListener('click',closeDrawer);$('tutorDrawerClose').addEventListener('click',closeDrawer);
 $('tutorDrawerNewChat').onclick=function(){closeDrawer();$('newChatBtn').click();};
 $('tutorSearchToggle').onclick=function(){var wrap=$('tutorHistorySearchWrap');wrap.classList.toggle('is-open');if(wrap.classList.contains('is-open'))$('tutorConversationSearch').focus();};
 var showArchived=false;
 $('tutorArchivedToggle').onclick=function(){showArchived=!showArchived;this.textContent=showArchived?'All chats':'Archived';renderHistory();};
 $('tutorConversationSearch').addEventListener('input',renderHistory);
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
   var q=$('tutorConversationSearch').value.trim().toLowerCase();
   var rows=q.length>=2&&window.PRIMEAI.searchConversations?await window.PRIMEAI.searchConversations(q,showArchived):await window.PRIMEAI.getConversations(showArchived);
   if(q.length<2)rows=rows.filter(function(c){return !q||String(c.title||'').toLowerCase().includes(q);});
   host.innerHTML='';
   if(!rows.length){host.textContent=q?'No matching conversations.':(showArchived?'No archived conversations.':'No conversations yet.');return;}
   var now=new Date(),today=new Date(now.getFullYear(),now.getMonth(),now.getDate()),yesterday=new Date(today.getTime()-86400000),week=new Date(today.getTime()-6*86400000),month=new Date(today.getTime()-29*86400000);
   var groups=[['Today',[]],['Yesterday',[]],['Previous 7 days',[]],['Previous 30 days',[]],['Older',[]]];
   rows.forEach(function(c){var d=new Date(c.last_message_at||c.updated_at||c.created_at),day=new Date(d.getFullYear(),d.getMonth(),d.getDate()),ix=day>=today?0:day>=yesterday?1:day>=week?2:day>=month?3:4;groups[ix][1].push(c);});
   groups.forEach(function(group){if(!group[1].length)return;var heading=document.createElement('div');heading.className='tutor-history-group';heading.textContent=group[0];host.appendChild(heading);
    group[1].forEach(function(c){
     var row=document.createElement('div');row.className='tutor-history-row';
     var open=document.createElement('button');open.type='button';open.className='history-item tutor-menu-text-item';open.textContent=c.title||'New chat';open.title=c.title||'New chat';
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