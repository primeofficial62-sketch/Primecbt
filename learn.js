(async()=>{'use strict';
const $=id=>document.getElementById(id);let db=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const levelOf=c=>{const m=String(c.code||c.title||'').match(/(?:^|\D)([1-6])\d{2}(?:\D|$)/);return m?Number(m[1])*100:0;};
const cacheKey=(c,t)=>'primecbt_learn_lesson_v2:'+String(c||'')+':'+String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
let user=null,session=null,courses=[],levelCourses=[],selectedCourse=null,departmentCourse=null,topics=[],selectedTopic=null,courseMaterials=[],materialTopics=new Map(),lesson=null,lessonText='',chatHistory=[],answerText='',bookmarked=false,lessonCompleted=false,progressTimer=null,currentLevel=100,restoringLearnRoute=false;
function setLessonGenerating(active,message){const el=$('learnGenerationStatus');if(!el)return;el.hidden=!active;if(message){const label=el.querySelector('.learn-generation-label');if(label)label.textContent=message;}}

function scrollLearnToTop(){const reset=()=>{const content=document.querySelector('.content');if(content)content.scrollTo({top:0,left:0,behavior:'instant'});const scroller=document.scrollingElement;if(scroller)scroller.scrollTop=0;window.scrollTo({top:0,left:0,behavior:'instant'});};reset();requestAnimationFrame(()=>{reset();requestAnimationFrame(reset);});}
function learnRouteState(page){return {primeLearnRoute:true,learnPage:page,level:currentLevel,courseId:selectedCourse?.id?String(selectedCourse.id):null,topicId:page==='learnReaderSection'&&selectedTopic?.id?String(selectedTopic.id):null};}
function show(id,track=true){const previous=['learnLevels','learnCourses','learnTopics','learnReaderSection'].find(x=>$(x)&&!$(x).hidden);['learnLevels','learnCourses','learnTopics','learnReaderSection'].forEach(x=>$(x).hidden=x!==id);$('learnState').hidden=true;if(!restoringLearnRoute)persistLearnRoute(id,track&&previous!==id);scrollLearnToTop();}
function persistLearnRoute(page,push=false){const u=new URL(location.href);u.searchParams.set('learnPage',page==='learnReaderSection'?'reader':page==='learnTopics'?'topics':page==='learnCourses'?'courses':'levels');if(currentLevel)u.searchParams.set('level',String(currentLevel));else u.searchParams.delete('level');if(selectedCourse?.id)u.searchParams.set('courseId',String(selectedCourse.id));else u.searchParams.delete('courseId');if(page==='learnReaderSection'&&selectedTopic?.id)u.searchParams.set('topicId',String(selectedTopic.id));else u.searchParams.delete('topicId');const state=learnRouteState(page);if(push)history.pushState(state,'',u.pathname+u.search+u.hash);else history.replaceState(state,'',u.pathname+u.search+u.hash);}
async function restoreLearnRoute(state){const params=new URLSearchParams(location.search),page=state?.learnPage||({reader:'learnReaderSection',topics:'learnTopics',courses:'learnCourses',levels:'learnLevels'}[params.get('learnPage')]||'learnLevels'),level=Number(state?.level||params.get('level'))||100,courseId=state?.courseId||params.get('courseId'),topicId=state?.topicId||params.get('topicId');restoringLearnRoute=true;try{currentLevel=level;selectedCourse=null;selectedTopic=null;departmentCourse=null;topics=[];if(page==='learnLevels'){show('learnLevels',false);renderLevels();return;}openLevel(level);if(page==='learnCourses'){show('learnCourses',false);renderCourses();return;}if(courseId&&courses.some(c=>String(c.id)===String(courseId))){await openCourse(courseId);if(page==='learnReaderSection'&&topicId){await openTopic(topicId);return;}show(page==='learnReaderSection'?'learnTopics':'learnTopics',false);renderTopics();return;}show('learnCourses',false);renderCourses();}finally{restoringLearnRoute=false;}}
function markdown(s){
 const source=String(s??'');
 const imagePrompts=[];
 const withSlots=source.replace(/\[\[PRIME_IMAGE:\s*([\s\S]*?)\]\]/g,(_,prompt)=>{const i=imagePrompts.push(String(prompt).trim())-1;return '<span class="prime-image-slot" data-image-index="'+i+'">Preparing educational illustration…</span>';});
 window.__primeLessonImagePrompts=imagePrompts;
 let html='';
 if(window.marked?.parse&&window.DOMPurify){
  html=window.marked.parse(withSlots,{gfm:true,breaks:false});
  html=window.DOMPurify.sanitize(html,{USE_PROFILES:{html:true}});
 }else{
  let x=esc(withSlots).replace(/\r\n/g,'\n');
  x=x.replace(/^### (.+)$/gm,'<h3>$1</h3>').replace(/^## (.+)$/gm,'<h2>$1</h2>').replace(/^# (.+)$/gm,'<h1>$1</h1>');
  x=x.replace(/^\|(.+)\|$/gm,line=>{const a=line.split('|').slice(1,-1).map(v=>v.trim());if(a.every(v=>/^:?-{3,}:?$/.test(v)))return '';return '<tr>'+a.map(v=>'<td>'+v+'</td>').join('')+'</tr>';});
  x=x.replace(/(?:<tr>.*<\/tr>\n?)+/g,m=>'<table><tbody>'+m+'</tbody></table>');
  x=x.replace(/^[-*] (.+)$/gm,'<li>$1</li>').replace(/(?:<li>.*<\/li>\n?)+/g,m=>'<ul>'+m+'</ul>').replace(/^\d+\. (.+)$/gm,'<li>$1</li>').replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>').replace(/\*(.*?)\*/g,'<em>$1</em>');
  html=x.split(/\n{2,}/).map(p=>{p=p.trim();if(!p)return '';if(/^<(h[1-3]|ul|ol|table|blockquote|pre|span)/i.test(p))return p;return '<p>'+p.replace(/\n/g,'<br>')+'</p>';}).join('');
 }
 return html;
}
function renderMath(root){
 if(!root||!window.renderMathInElement)return;
 try{window.renderMathInElement(root,{delimiters:[{left:'$$',right:'$$',display:true},{left:'\\[',right:'\\]',display:true},{left:'\\(',right:'\\)',display:false},{left:'$',right:'$',display:false}],throwOnError:false,strict:'ignore',ignoredTags:['script','noscript','style','textarea','pre','code']});}
 catch(e){console.warn('Math rendering:',e.message);}
}
async function generateLessonImages(root){
 const prompts=window.__primeLessonImagePrompts||[];
 const allSlots=[...(root?.querySelectorAll('.prime-image-slot')||[])];
 allSlots.slice(2).forEach(slot=>slot.remove());
 const slots=allSlots.slice(0,2);
 await Promise.all(slots.map(async slot=>{
  const prompt=prompts[Number(slot.dataset.imageIndex)];
  if(!prompt)return;
  try{
   const r=await fetch('/api/lesson-image',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({prompt})});
   const data=await r.json();
   if(!r.ok||!data.image)throw new Error(data.error||'Image generation unavailable.');
   const img=document.createElement('img');img.src=data.image;img.alt='Educational illustration';img.loading='lazy';img.className='learn-generated-image';
   const figure=document.createElement('figure');figure.className='learn-generated-figure';figure.appendChild(img);slot.replaceWith(figure);
  }catch(e){slot.textContent='This illustration could not be generated right now.';slot.classList.add('is-unavailable');console.warn('Lesson illustration:',e.message);}
 }));
}
function renderLevels(){const q=$('searchInput').value.trim().toLowerCase(),a=[100,200,300,400,500,600].filter(n=>!q||(String(n)+' level').includes(q));$('learnLevelGrid').innerHTML=a.map(n=>'<article class="learn-choice-card level-card" data-open-level="'+n+'" role="button" tabindex="0" aria-label="Open '+n+' Level courses"><span class="learn-choice-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h5a4 4 0 0 1 4 4v11a3.5 3.5 0 0 0-3.5-3H3z"/><path d="M21 4.5h-5a4 4 0 0 0-4 4v11a3.5 3.5 0 0 1 3.5-3H21z"/></svg></span><span class="learn-choice-copy"><strong>'+n+' Level</strong><small>Explore courses and detailed lessons</small></span></article>').join('')||'<div class="learn-status">No matching level.</div>';document.querySelectorAll('[data-open-level]').forEach(card=>{const open=()=>openLevel(Number(card.dataset.openLevel));card.onclick=open;card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};});}
function renderCourses(){const q=$('searchInput').value.trim().toLowerCase(),a=levelCourses.filter(c=>[c.code,c.title,c.description].join(' ').toLowerCase().includes(q));$('learnCourseHeading').textContent=currentLevel+' Level Courses';$('learnCourseCount').textContent=a.length+' courses';$('learnCourseGrid').innerHTML=a.length?a.map(c=>{const code=String(c.code||c.title||'').trim(),title=String(c.title||'').trim(),subtitle=title&&title.toLowerCase()!==code.toLowerCase()?title:'';return '<article class="learn-choice-card course-card" data-open-course="'+esc(c.id)+'" role="button" tabindex="0" aria-label="Open '+esc(code)+' topics"><span class="learn-choice-icon course-thumb" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5V21M8 7h8M8 11h7"/></svg></span><span class="learn-choice-copy"><strong>'+esc(code)+'</strong>'+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</span></article>';}).join(''):'<div class="learn-status">No courses found for this level.</div>';$('learnCourseGrid').querySelectorAll('.course-card').forEach(card=>{const css=card.style;css.setProperty('box-sizing','border-box','important');css.setProperty('width','100%','important');css.setProperty('min-height','88px','important');css.setProperty('padding','16px','important');css.setProperty('border','1.5px solid #365578','important');css.setProperty('border-radius','17px','important');css.setProperty('background','linear-gradient(145deg,#122746,#0C1D37)','important');css.setProperty('box-shadow','inset 0 1px 0 rgba(255,255,255,.08),0 8px 20px rgba(0,0,0,.24)','important');});document.querySelectorAll('[data-open-course]').forEach(card=>{const open=()=>openCourse(card.dataset.openCourse);card.onclick=open;card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};});}
function openLevel(n){currentLevel=n;selectedCourse=null;selectedTopic=null;levelCourses=courses.filter(c=>levelOf(c)===n);renderCourses();show('learnCourses');window.scrollTo(0,0);}

function topicKey(value){return String(value||'').toLowerCase().replace(/&/g,' and ').replace(/^the /,'').replace(/[^a-z0-9]+/g,' ').trim().split(' ').map(w=>w.length>3&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w).join(' ');}
async function ensurePdfJs(){if(window.pdfjsLib)return;await new Promise((resolve,reject)=>{const el=document.createElement('script');el.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';el.onload=resolve;el.onerror=()=>reject(new Error('PDF topic reader could not load.'));document.head.appendChild(el);});}
async function extractMaterialTopics(url){
 await ensurePdfJs();pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
 const pdf=await pdfjsLib.getDocument({url}).promise;let raw=[];
 try{
  const outline=await pdf.getOutline();const walk=(items)=>{(items||[]).forEach(x=>{if(x.title)raw.push(x.title);if(x.items?.length)walk(x.items);});};walk(outline);
  if(raw.length<3){const lines=[],sizes=[];for(let p=1;p<=Math.min(pdf.numPages,60);p++){const tc=await(await pdf.getPage(p)).getTextContent(),rows=new Map();tc.items.forEach(it=>{if(!it.str.trim())return;const y=Math.round(it.transform[5]),r=rows.get(y)||{text:'',size:0};r.text+=it.str+' ';r.size=Math.max(r.size,it.height||0);rows.set(y,r);});rows.forEach(r=>{lines.push(r);sizes.push(r.size);});}sizes.sort((a,b)=>a-b);const median=sizes[Math.floor(sizes.length/2)]||10;raw=lines.filter(x=>x.size>=median*1.25||/^(chapter|unit|module|lesson|topic|section)\s+[\w.]+/i.test(x.text.trim())).map(x=>x.text);}
 }finally{try{pdf.destroy();}catch(_){}}
 const stop=/^(contents?|table of contents|references?|bibliography|index|preface|foreword|acknowledg\w*|summary|conclusions?|objectives?|review questions?|exercises?|answers?|appendix.*|further reading|abstract|glossary)$/i,seen=new Set(),out=[];
 raw.forEach(value=>{let t=String(value||'').replace(/\s+/g,' ').replace(/^\s*((chapter|topic|unit|module|lesson|section)\s*)?([0-9]+(\.[0-9]+)*|[ivxl]+)[.):\-\s]+/i,'').replace(/[.:\s]+$/,'').trim();const k=topicKey(t);if(t.length>=4&&t.length<=100&&!stop.test(t)&&/[a-z]/i.test(t)&&k&&!seen.has(k)){seen.add(k);out.push(t);}});
 return out.slice(0,50);
}
function isPastQuestionMaterial(material){
 const category=String(material?.category||'').toLowerCase().replace(/[-_]+/g,' ');
 return /\b(past questions?|previous questions?|question papers?)\b/.test(category);
}
function renderCoursePdfMaterials(){
 const box=$('learnPdfMaterials');if(!box)return;box.replaceChildren();
 if(!courseMaterials.length)return;
 const courseCode=String(selectedCourse?.code||selectedCourse?.title||'COURSE').trim();
 const studyMaterials=courseMaterials.filter(m=>!isPastQuestionMaterial(m));
 const pastQuestions=courseMaterials.filter(isPastQuestionMaterial);
 const appendGroup=(headingText,items,ariaLabel)=>{
  if(!items.length)return;
  const heading=document.createElement('h3');heading.className='section-title';heading.textContent=headingText;box.append(heading);
  items.forEach(m=>{
   const card=document.createElement('article');card.className='learn-pdf-card';
   const head=document.createElement('div');head.className='learn-pdf-head';
   const title=document.createElement('b');title.className='learn-pdf-title';title.textContent=String(m.title||headingText).trim();
   const open=document.createElement('button');open.type='button';open.className='learn-pdf-open';open.textContent='Open PDF';open.setAttribute('aria-label','Open '+courseCode+' '+ariaLabel);
   open.addEventListener('click',()=>{location.href='pdf-reader.html?id='+encodeURIComponent(m.id);});
   head.append(title,open);card.append(head);box.append(card);
  });
 };
 appendGroup('Study PDFs',studyMaterials,'study PDF');
 appendGroup('Past Questions',pastQuestions,'past-question PDF');
}
function normalizeMaterialCourse(value){return String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');}
function isPrimeR2MaterialUrl(value){
 try{
  const url=new URL(String(value||''),location.origin);
  const path=decodeURIComponent(url.pathname);
  return url.origin===location.origin && path.startsWith('/api/material-pdf/course-materials/') && /\.pdf$/i.test(path);
 }catch(_){return false;}
}
async function loadCoursePdfMaterials(){
 courseMaterials=[];materialTopics=new Map();const box=$('learnPdfMaterials');if(box)box.replaceChildren();
 if(!selectedCourse)return;
 const courseCode=String(selectedCourse.code||selectedCourse.title||'').trim();
 const courseKey=normalizeMaterialCourse(courseCode);
 if(!courseKey)return;
 const status=document.createElement('div');
 status.className='learn-status';
 status.textContent='Loading course PDFs…';
 if(box)box.append(status);
 try{
  // Query by course first. Filtering by the URL route here hid valid PDFs when
  // storage URLs differed (legacy Supabase URLs, encoded R2 object paths, etc.).
  const r=await db.from('materials')
   .select('id,title,course,category,file_url,topic,created_at')
   .ilike('course','%'+courseKey.split('').join('%')+'%')
   .order('created_at',{ascending:true});
  if(r.error)throw r.error;
  courseMaterials=(r.data||[]).filter(m=>{
   const url=String(m.file_url||'').trim();
   let path=url.split(/[?#]/,1)[0].toLowerCase();
   try{path=decodeURIComponent(path);}catch(_){}
   return normalizeMaterialCourse(m.course)===courseKey && path.endsWith('.pdf') && isPrimeR2MaterialUrl(url);
  }).sort((a,b)=>{
   const titleA=String(a.title||'').trim(),titleB=String(b.title||'').trim();
   const markers=/\b(part|module|unit|chapter|section|volume|vol)\s*[-.#:]?\s*(\d+)\b/ig;
   const partsA=[...titleA.matchAll(markers)],partsB=[...titleB.matchAll(markers)];
   if(partsA.length&&partsB.length){
    const count=Math.min(partsA.length,partsB.length);
    for(let i=0;i<count;i++){
     const typeA=partsA[i][1].toLowerCase(),typeB=partsB[i][1].toLowerCase();
     const rank={module:0,part:1,unit:2,chapter:3,section:4,volume:5,vol:5};
     const typeDiff=(rank[typeA]??9)-(rank[typeB]??9);
     if(typeDiff)return typeDiff;
     const numberDiff=Number(partsA[i][2])-Number(partsB[i][2]);
     if(numberDiff)return numberDiff;
    }
    if(partsA.length!==partsB.length)return partsA.length-partsB.length;
   }
   const byTitle=titleA.localeCompare(titleB,undefined,{numeric:true,sensitivity:'base'});
   if(byTitle)return byTitle;
   return String(a.created_at||'').localeCompare(String(b.created_at||''));
  });
  if(!courseMaterials.length){
   if(box){status.textContent='No PDF materials have been added for '+courseCode+' yet.';}
   return;
  }
  const studyMaterials=courseMaterials.filter(m=>!isPastQuestionMaterial(m));
  const ids=studyMaterials.map(m=>String(m.id));
  if(ids.length){
   try{
    const t=await db.from('material_topics').select('material_id,topic').in('material_id',ids);
    if(!t.error)(t.data||[]).forEach(row=>{
     const id=String(row.material_id);
     if(!materialTopics.has(id))materialTopics.set(id,[]);
     if(row.topic&&!materialTopics.get(id).includes(row.topic))materialTopics.get(id).push(row.topic);
    });
   }catch(e){console.warn('PDF topic lookup:',e.message);}
  }
  renderCoursePdfMaterials();
  // Only study PDFs can contribute Practice topics; past-question papers stay separate.
  for(const m of studyMaterials){
   if((materialTopics.get(String(m.id))||[]).length)continue;
   m._extracting=true;renderCoursePdfMaterials();
   try{
    const found=await extractMaterialTopics(m.file_url);
    if(found.length){
     const rows=found.map(topic=>({material_id:String(m.id),course:courseCode,course_key:courseKey,topic,topic_key:topicKey(topic)}));
     const saved=await db.from('material_topics').upsert(rows,{onConflict:'material_id,topic_key',ignoreDuplicates:true});
     if(saved.error)throw saved.error;
     materialTopics.set(String(m.id),found);
     await refreshMergedCourseTopics(found);
    }
    m._extracting=false;
   }catch(e){m._extracting=false;console.warn('PDF topic extraction:',m.title,e.message);}
   renderCoursePdfMaterials();
  }
 }catch(e){
  console.error('Course PDF loading failed:',e);
  if(box){status.textContent='Could not load PDFs for '+courseCode+'. Please try again. '+(e.message||'');}
 }
}
const topicCacheKey=c=>'primecbt_learn_topics_v2:'+String(c.id);
function isReadableLearnTopic(value){const s=String(value||'').trim();if(s.length<4)return false;if(/^(in|of|and|or|the|to|with|from|for|by|as|at|on|is|are|was|were|into|between|because|which|that|but|it|they|he|she)\b/i.test(s))return false;if(/\b(of|and|or|the|for|to|with|between|by|from|into|during|if|because|which|that|but|as|on|in|at|must|known|making|people|italicized|be)$/i.test(s))return false;if(/^(godspeed|poseidon|presido|midzzy|study tip|likely examination areas|learning objectives?|course contents?|chapter (one|two|three|four|five|six|seven|eight|nine|ten|[0-9]+)|module|section|ikenweiwe bolatito|nafisat)$/i.test(s))return false;if(/^[a-z]/.test(s))return false;return true;}
function mergeCourseTopicRows(baseRows,sourceRows,extraRows){
 const merged=new Map();
 const add=row=>{const title=String(row?.title||row?.topic||'').trim(),key=topicKey(title);if(!key||!isReadableLearnTopic(title))return;const current=merged.get(key);if(!current){merged.set(key,{...row,id:String(row.id||row.topic_key||key),title,source:row.source||'course'});return;}if((!current.description||current.description==='Open detailed lesson, examples and revision notes')&&row.description)current.description=row.description;};
 (baseRows||[]).forEach(add);(sourceRows||[]).forEach(add);(extraRows||[]).forEach(title=>add({title,source:'pdf'}));
 return Array.from(merged.values());
}
async function refreshMergedCourseTopics(extraRows=[]){
 if(!selectedCourse)return;
 let sourceRows=[];
 try{const r=await db.rpc('get_course_topics',{p_code:selectedCourse.code||selectedCourse.title});if(r.error)throw r.error;sourceRows=(r.data||[]).map(x=>({id:x.topic_key||x.topic,title:x.topic,description:Number(x.question_count)>0?Number(x.question_count)+' practice questions · complete lesson available':(Number(x.material_count)>0?'From '+Number(x.material_count)+' PDF material(s)':'Open detailed lesson, examples and revision notes'),source:'pdf'}));}
 catch(e){console.warn('Merged course topics:',e.message);}
 topics=mergeCourseTopicRows(topics,sourceRows,extraRows);
 localStorage.setItem(topicCacheKey(selectedCourse),JSON.stringify({topics,departmentCourse}));
 renderTopics();
}
async function openCourse(id){selectedCourse=courses.find(c=>String(c.id)===String(id));if(!selectedCourse)return;selectedTopic=null;show('learnTopics');scrollLearnToTop();loadCoursePdfMaterials();$('learnTopicHeading').textContent='Topics';$('learnTopicIntro').textContent=[selectedCourse.code,selectedCourse.title].filter(Boolean).join(' · ')+' — choose a topic to open its complete lesson.';const cached=localStorage.getItem(topicCacheKey(selectedCourse));if(cached){try{const v=JSON.parse(cached);topics=v.topics||[];departmentCourse=v.departmentCourse||null;renderTopics();}catch(_){$('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';}}else $('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';try{const [d,p]=await Promise.all([db.from('department_courses').select('id,course_id,course_code,course_title,level,department_key,department,semester').eq('course_id',selectedCourse.id),db.from('profiles').select('department').eq('id',user.id).maybeSingle()]);if(d.error)throw d.error;const rows=d.data||[],dept=String(p.data?.department||'').trim().toLowerCase();departmentCourse=rows.find(x=>String(x.department_key||x.department||'').trim().toLowerCase()===dept)||rows[0]||null;let fresh=[];if(departmentCourse){const t=await db.from('learning_topics').select('id,title,description,sort_order').eq('department_course_id',departmentCourse.id).eq('status','published').order('sort_order',{ascending:true});if(t.error)throw t.error;fresh=(t.data||[]).map(x=>({...x,source:'lesson'}));}let sourceRows=[];const merged=await db.rpc('get_course_topics',{p_code:selectedCourse.code||selectedCourse.title});if(!merged.error)sourceRows=(merged.data||[]).map(x=>({id:x.topic_key||x.topic,title:x.topic,description:Number(x.question_count)>0?Number(x.question_count)+' practice questions · complete lesson available':(Number(x.material_count)>0?'From '+Number(x.material_count)+' PDF material(s)':'Open detailed lesson, examples and revision notes'),source:'pdf'}));topics=mergeCourseTopicRows(fresh,sourceRows);localStorage.setItem(topicCacheKey(selectedCourse),JSON.stringify({topics,departmentCourse}));renderTopics();scrollLearnToTop();}catch(e){if(!cached)$('learnTopicGrid').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load topics.')+'</div>';}}
function renderTopics(){const q=$('searchInput').value.trim().toLowerCase(),a=topics.filter(t=>(t.title+' '+(t.description||'')).toLowerCase().includes(q));$('learnTopicCount').textContent=a.length+' topics';$('learnTopicGrid').innerHTML=a.length?a.map((t,i)=>'<article class="learn-choice-card learn-topic-card" data-open-topic="'+esc(t.id)+'" role="button" tabindex="0" aria-label="Open '+esc(t.title)+' lesson"><span class="learn-choice-icon topic-number" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h7a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H3z"/><path d="M21 5h-7a3 3 0 0 0-1 0v15a3 3 0 0 1 3-3h5z"/></svg><b>'+String(i+1).padStart(2,'0')+'</b></span><span class="learn-choice-copy"><strong>'+esc(t.title)+'</strong><small>'+esc(t.description||'Open detailed lesson, examples and revision notes')+'</small></span></article>').join(''):'<div class="learn-status">No topics have been published or registered for this course yet.</div>';document.querySelectorAll('[data-open-topic]').forEach(card=>{const open=()=>openTopic(card.dataset.openTopic);card.onclick=open;card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};});}
function makeLessonParts(){
const base='Create a rigorous, detailed university-level teaching chapter for this exact course topic. Teach for genuine understanding, not a short summary. Explain technical terms, build ideas from foundations to advanced understanding, use clear Markdown headings, and never invent course-specific facts. Include relevant equations with units and derivations. Write all mathematics as valid LaTeX: use $...$ for inline equations and \\[...\\] on separate lines for display equations, including fractions, exponents, subscripts, roots, matrices, summations and chemical equations. Do not write mathematical formulas as ordinary prose. Use proper GitHub-flavoured Markdown tables with a header row and separator row whenever tabular comparison or data presentation improves understanding. Where an accurate scientific, anatomical, biological, chemical, physical or process illustration is genuinely needed to teach the concept, insert a standalone marker in this exact format: [[PRIME_IMAGE: detailed description of the visual to generate]]. Use no more than two essential images per complete lesson. Do not replace a necessary visual with ASCII art or a text-only description. Keep generated images free of labels and lettering; explain the illustration in the surrounding lesson. Use realistic examples. Course: '+selectedCourse.code+' — '+selectedCourse.title+'. Academic level: '+currentLevel+' level. Topic: '+selectedTopic.title+'. Topic description: '+(selectedTopic.description||'Not supplied')+'.';
return [
{title:'1. Foundations and core concepts',prompt:base+'\n\nWrite section 1 only: learning objectives; prerequisite knowledge; context and importance; precise definitions; foundational principles; terminology; and a careful step-by-step explanation of the central concepts. Explain why each idea matters and how concepts connect. Give enough depth for a university student to learn this topic properly. End with a short bridge to the next section.'},
{title:'2. Detailed explanation, mechanisms and worked examples',prompt:base+'\n\nWrite section 2 only: cover the major subtopics, classifications, processes, structures, mechanisms and relationships in depth. Explain each step and cause/effect relationship. Include relevant equations, derivations, comparison tables and at least two fully worked examples where appropriate. Show calculations and units. Avoid repeating section 1; deepen and extend it.'},
{title:'3. Diagrams, applications and examination mastery',prompt:base+'\n\nWrite section 3 only: include clear labelled text/ASCII diagrams, flowcharts or schematic representations wherever they help (do not merely say a diagram is needed); practical, laboratory, field or real-world applications; common misconceptions and difficult points; examination-focused reasoning and likely question styles without claiming to know the lecturer’s paper; a thorough recap; and revision questions with answers and explanations. Be specific and educational. Avoid repeating earlier sections.'}
];
}
async function ai(messages,onChunk,learningPart){const r=await fetch('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({messages,learning_mode:true,learning_part:learningPart||null})});if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.error||'PRIME AI is unavailable.');}const reader=r.body.getReader(),decoder=new TextDecoder();let buf='',out='';while(true){const part=await reader.read();if(part.done)break;buf+=decoder.decode(part.value,{stream:true});const lines=buf.split('\n');buf=lines.pop()||'';for(const line of lines){if(!line.startsWith('data:'))continue;const raw=line.slice(5).trim();if(!raw||raw==='[DONE]')continue;try{const d=JSON.parse(raw),delta=d.choices?.[0]?.delta?.content||'';if(delta){out+=delta;if(onChunk)onChunk(out);}}catch(_){}}}return out;}
async function openTopic(id){
setLessonGenerating(false);
selectedTopic=topics.find(t=>String(t.id)===String(id));if(!selectedTopic)return;
lesson=null;lessonText='';chatHistory=[];answerText='';bookmarked=false;lessonCompleted=false;stopLessonSpeech(false);syncSpeechControls('');syncLearnControlStates();
$('learnChat').innerHTML='<p class="course-library-intro">Your tutor is ready. Ask anything about this lesson.</p>';
$('learnReaderHeading').textContent=selectedTopic.title;
$('learnReaderMeta').textContent=selectedCourse.code+' · '+currentLevel+' Level';
$('learnSummary').textContent='';show('learnReaderSection');

if(selectedTopic.source==='lesson'){
try{
const r=await db.rpc('get_learning_lesson',{p_topic_id:selectedTopic.id});
if(r.error)throw r.error;
if(r.data){
lesson=r.data;
$('learnReaderHeading').textContent=lesson.title||selectedTopic.title;
$('learnReaderMeta').textContent=(lesson.estimated_minutes||5)+' min read';
$('learnSummary').textContent=lesson.summary||'';
if(lesson.is_premium_locked){lessonText='';}
else{lessonText=lesson.content||'';if(lessonText)renderLesson();}
const [saved]=await Promise.all([
db.from('learning_progress').select('last_position,completed').eq('user_id',user.id).eq('lesson_id',lesson.id).maybeSingle(),
loadBookmark()
]);
if(saved.data){
lessonCompleted=!!saved.data.completed;syncLearnControlStates();
const ratio=Number(saved.data.last_position||0);
requestAnimationFrame(()=>{$('learnReader').scrollTop=ratio*Math.max(0,$('learnReader').scrollHeight-$('learnReader').clientHeight);updateProgress();});
$('learnProgressLabel').textContent=saved.data.completed?'Lesson completed ✓':'Reading progress restored.';
}
if(lessonText)return;
}
}catch(e){console.warn('Published lesson lookup:',e.message);}
}
await loadBookmark();
// Full AI-generated lessons are available to every signed-in student.
const cached=localStorage.getItem(cacheKey(selectedCourse.code,selectedTopic.title));
if(cached){lessonText=cached;lessonCompleted=localStorage.getItem(completionKey())==='1';syncLearnControlStates();renderLesson();updateProgress();return;}
await generateLesson();updateProgress();
}
async function generateLesson(){
lessonText='';
const topicAtStart=selectedTopic, courseAtStart=selectedCourse, cacheAtStart=cacheKey(selectedCourse.code,selectedTopic.title);
const parts=makeLessonParts(), chunks=parts.map(()=>''), results=[];
setLessonGenerating(true,'PRIME AI is building your detailed lesson');
$('learnReader').innerHTML='';
let paintPending=false;
const paint=()=>{
if(selectedTopic!==topicAtStart)return;
if(paintPending)return;
paintPending=true;
requestAnimationFrame(()=>{
paintPending=false;
if(selectedTopic!==topicAtStart)return;
const rendered=parts.map((p,i)=>chunks[i]?'## '+p.title+'\n\n'+chunks[i]:'').filter(Boolean).join('\n\n');
if(rendered){$('learnReader').innerHTML=markdown(rendered);renderMath($('learnReader'));}
});
};
const settled=await Promise.allSettled(parts.map(async(part,index)=>{
const out=await ai([{role:'user',content:part.prompt}],value=>{chunks[index]=value;paint();},'lesson_section');
if(!out.trim())throw new Error('An empty lesson section was returned.');
chunks[index]=out;
results[index]=out;
paint();
return out;
}));
if(selectedTopic!==topicAtStart||selectedCourse!==courseAtStart)return;
setLessonGenerating(false);
const failed=settled.some(x=>x.status==='rejected');
lessonText=parts.map((p,i)=>chunks[i]?'## '+p.title+'\n\n'+chunks[i]:'').filter(Boolean).join('\n\n');
if(!lessonText){
const message=settled.find(x=>x.status==='rejected')?.reason?.message||'PRIME AI could not generate this lesson.';
$('learnReader').innerHTML='<div class="learn-status">'+esc(message)+' <button class="course-library-tab" id="learnRetryAll">Try again</button></div>';
const retry=$('learnRetryAll');if(retry)retry.onclick=generateLesson;
return;
}
if(!failed)localStorage.setItem(cacheAtStart,lessonText);
renderLesson();
if(failed){
const notice=document.createElement('div');
notice.className='learn-status';
notice.textContent='Some lesson sections could not be generated. Your available sections are shown above.';
const retry=document.createElement('button');retry.className='course-library-tab';retry.textContent='Regenerate lesson';retry.onclick=generateLesson;notice.appendChild(retry);$('learnReader').appendChild(notice);
}
}
function renderLesson(){$('learnReader').innerHTML=markdown(lessonText);renderMath($('learnReader'));generateLessonImages($('learnReader'));$('learnReader').scrollTop=0;$('learnProgressLabel').textContent=lesson?.id?'Reading progress syncs to your account.':'Lesson cached on this device.';const local=Number(localStorage.getItem(progressKey())||0);if(local>0)requestAnimationFrame(()=>{$('learnReader').scrollTop=local/100*Math.max(0,$('learnReader').scrollHeight-$('learnReader').clientHeight);updateProgress();});updateProgress();}
function progressKey(){return 'primecbt_learn_progress:'+cacheKey(selectedCourse?.code,selectedTopic?.title);}
function completionKey(){return 'primecbt_learn_complete:'+cacheKey(selectedCourse?.code,selectedTopic?.title);}
function setControlActive(id,active){const el=$(id);if(!el)return;el.classList.toggle('is-active',!!active);el.setAttribute('aria-pressed',active?'true':'false');}
function syncLearnControlStates(){setControlActive('learnBookmark',bookmarked);setControlActive('learnDone',lessonCompleted);const done=$('learnDone');if(done)done.textContent=lessonCompleted?'✓ Completed':'Mark complete';}
function syncSpeechControls(mode){setControlActive('learnListen',mode==='playing');setControlActive('learnPause',mode==='paused');setControlActive('learnStop',mode==='stopped');}
function stopLessonSpeech(showStatus=true){speechRun++;speechActive=false;speechChunks=[];speechIndex=0;if(window.speechSynthesis)window.speechSynthesis.cancel();syncSpeechControls('stopped');if(showStatus&&$('learnProgressLabel'))$('learnProgressLabel').textContent='Audio stopped. Playback is reset to the beginning.';}
function updateProgress(){const el=$('learnReader');if(!el||!lessonText)return;const pct=Math.round(100*el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight));$('learnProgressPercent').textContent=pct+'%';localStorage.setItem(progressKey(),String(pct));}
async function loadBookmark(){bookmarked=false;if(lesson?.id){const r=await db.from('learning_bookmarks').select('lesson_id').eq('user_id',user.id).eq('lesson_id',lesson.id).maybeSingle();if(r.error)console.warn('Bookmark lookup:',r.error.message);bookmarked=!!r.data;}else{bookmarked=localStorage.getItem(bookmarkLocalKey())==='1';}$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';setControlActive('learnBookmark',bookmarked);}
function bookmarkLocalKey(){return 'primecbt_learn_bookmark:'+cacheKey(selectedCourse?.code,selectedTopic?.title);}
async function saveProgress(done){const complete=!!done||lessonCompleted,el=$('learnReader'),ratio=complete?1:Math.max(0,Math.min(1,el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight)));if(lesson?.id){const now=new Date().toISOString(),r=await db.from('learning_progress').upsert({user_id:user.id,lesson_id:lesson.id,last_position:ratio,completed:complete,last_opened_at:now,updated_at:now,completed_at:complete?(lessonCompleted&& !done?undefined:now):null},{onConflict:'user_id,lesson_id'});if(r.error){console.warn('Learning progress sync:',r.error.message);$('learnProgressLabel').textContent='Progress could not sync. Please try again.';return false;}}else{localStorage.setItem(progressKey(),String(Math.round(ratio*100)));}if(complete){lessonCompleted=true;localStorage.setItem(completionKey(),'1');}syncLearnControlStates();$('learnProgressLabel').textContent=complete?'Lesson completed ✓':'Reading progress saved';if(complete)$('learnProgressPercent').textContent='100%';return true;}
let speechChunks=[],speechIndex=0,speechActive=false,speechRun=0;
function speechClean(value){const node=document.createElement('div');node.innerHTML=String(value||'').replace(/<[^>]+>/g,' ');return (node.textContent||node.innerText||'').replace(/[#*_>|~]/g,' ').replace(/\$[^$]+\$/g,' ').replace(/\s+/g,' ').trim();}
function splitSpeech(text,max=190){const sentences=text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[text],out=[];let part='';for(const sentence of sentences){for(const word of sentence.trim().split(/\s+/)){if(!word)continue;if((part+' '+word).trim().length>max&&part){out.push(part.trim());part=word;}else part+=(part?' ':'')+word;}}if(part.trim())out.push(part.trim());return out;}
function speak(t){const text=speechClean(t);if(!text){$('learnProgressLabel').textContent='There is no lesson text available to read yet.';return;}if(!('speechSynthesis'in window)||!window.SpeechSynthesisUtterance){$('learnProgressLabel').textContent='Text-to-speech is not supported by this browser.';return;}const synth=window.speechSynthesis;speechRun++;const run=speechRun;synth.cancel();speechChunks=splitSpeech(text);speechIndex=0;speechActive=true;syncSpeechControls('playing');$('learnProgressLabel').textContent='Preparing audio…';const voices=synth.getVoices();const voice=voices.find(v=>/^en-NG/i.test(v.lang))||voices.find(v=>/^en-GB/i.test(v.lang))||voices.find(v=>/^en-US/i.test(v.lang))||voices.find(v=>/^en/i.test(v.lang))||null;const playNext=()=>{if(run!==speechRun||!speechActive)return;if(speechIndex>=speechChunks.length){speechActive=false;syncSpeechControls('');$('learnProgressLabel').textContent='Audio finished.';return;}const utterance=new SpeechSynthesisUtterance(speechChunks[speechIndex++]);utterance.lang=voice?.lang||'en-GB';if(voice)utterance.voice=voice;utterance.rate=0.96;utterance.pitch=1;utterance.onend=()=>{if(run===speechRun&&speechActive)playNext();};utterance.onerror=e=>{if(run!==speechRun||!speechActive)return;speechActive=false;syncSpeechControls('');$('learnProgressLabel').textContent='Audio playback stopped: '+(e.error||'speech error')+'. Tap Listen to try again.';};synth.speak(utterance);};if(!voices.length){const start=()=>{synth.removeEventListener?.('voiceschanged',start);if(speechActive)playNext();};synth.addEventListener?.('voiceschanged',start);setTimeout(()=>{if(speechActive&&speechIndex===0){synth.removeEventListener?.('voiceschanged',start);playNext();}},700);}else playNext();}
$('learnListen').onclick=()=>speak(lessonText);$('learnPause').onclick=()=>{const synth=window.speechSynthesis;if(!synth)return;if(synth.paused){synth.resume();syncSpeechControls('playing');$('learnProgressLabel').textContent='Audio resumed.';}else if(synth.speaking){synth.pause();syncSpeechControls('paused');$('learnProgressLabel').textContent='Audio paused. Tap Pause again to continue.';}else{$('learnProgressLabel').textContent='Start the lesson audio before pausing.';}};$('learnStop').onclick=()=>stopLessonSpeech(true);$('learnSpeakAnswer').onclick=()=>speak(answerText);
$('learnBookmark').onclick=async()=>{if(lesson?.id){if(bookmarked){const r=await db.from('learning_bookmarks').delete().eq('user_id',user.id).eq('lesson_id',lesson.id);if(r.error){$('learnProgressLabel').textContent='Bookmark could not be removed. '+r.error.message;return;}}else{const r=await db.from('learning_bookmarks').insert({user_id:user.id,lesson_id:lesson.id});if(r.error){$('learnProgressLabel').textContent='Bookmark could not be saved. '+r.error.message;return;}}}else{if(bookmarked)localStorage.removeItem(bookmarkLocalKey());else localStorage.setItem(bookmarkLocalKey(),'1');}bookmarked=!bookmarked;$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';setControlActive('learnBookmark',bookmarked);$('learnProgressLabel').textContent=bookmarked?'Lesson bookmarked.':'Bookmark removed.';};
$('learnDone').onclick=async()=>{const ok=await saveProgress(true);if(ok){$('learnDone').textContent='✓ Completed';$('learnProgressLabel').textContent='Lesson completed and progress saved.';}};$('learnReader').addEventListener('scroll',()=>{clearTimeout(progressTimer);progressTimer=setTimeout(()=>{updateProgress();saveProgress(false);},850);});
$('learnAskForm').addEventListener('submit',async e=>{e.preventDefault();const q=$('learnQuestion').value.trim();if(!q)return;if(!lessonText){$('learnChat').innerHTML='<div class="learn-status">Open or generate the lesson first.</div>';return;}const b=$('learnAskButton');b.disabled=true;b.textContent='Thinking…';const prompt='You are Ask PRIME AI, a patient and highly capable university tutor. Teach accurately and in depth. Treat the supplied lesson as the primary source. Explain in plain language first, then build to university-level depth. Use step-by-step explanations, worked examples, analogies, equations or tables when useful. Answer follow-up questions using conversation context. Correct misconceptions gently. Do not merely repeat the lesson. If the lesson lacks information, say so rather than inventing course-specific facts. COURSE: '+selectedCourse.code+' — '+selectedCourse.title+'. LEVEL: '+currentLevel+'. TOPIC: '+selectedTopic.title+'. LESSON CONTEXT:\n'+lessonText.slice(0,18000)+'\nSTUDENT QUESTION: '+q;chatHistory.push({role:'user',content:prompt});$('learnChat').innerHTML+='<div class="learn-chat-message user"><b>You</b>'+esc(q)+'</div><section class="learn-ai-answer-card" id="learnPending" aria-live="polite"><div class="learn-ai-answer-heading"><b>PRIME AI RESPONSE</b><span class="learn-ai-live-dot">●</span></div><div class="learn-ai-answer-content">Thinking…</div></section>';try{const out=await ai(chatHistory,part=>{const p=$('learnPending');if(p){const body=p.querySelector('.learn-ai-answer-content');if(body){body.innerHTML=markdown(part);renderMath(body);}}},'ask_prime_ai');if(!out.trim())throw new Error('No answer returned.');answerText=out;chatHistory.push({role:'assistant',content:out});const p=$('learnPending');if(p){const body=p.querySelector('.learn-ai-answer-content');if(body){body.innerHTML=markdown(out);renderMath(body);}}$('learnQuestion').value='';}catch(err){const p=$('learnPending');if(p){p.classList.add('is-error');const body=p.querySelector('.learn-ai-answer-content');if(body)body.textContent=err.message||'Could not reach PRIME AI.';}chatHistory.pop();}finally{b.disabled=false;b.textContent='Ask PRIME AI';}});
$('learnClearChat').onclick=()=>{chatHistory=[];answerText='';$('learnChat').innerHTML='<p class="course-library-intro">Conversation cleared. Ask another question about this lesson.</p>';};
function goLearnBack(fallback){if(history.state?.primeLearnRoute&&history.length>1){history.back();return;}restoringLearnRoute=true;try{if(fallback==='learnLevels'){selectedCourse=null;selectedTopic=null;show('learnLevels',false);renderLevels();}else if(fallback==='learnCourses'){selectedCourse=null;selectedTopic=null;show('learnCourses',false);renderCourses();}else{selectedTopic=null;show('learnTopics',false);renderTopics();}}finally{restoringLearnRoute=false;persistLearnRoute(fallback,false);}}$('learnBackLevels').onclick=()=>goLearnBack('learnLevels');$('learnBackCourses').onclick=()=>goLearnBack('learnCourses');$('learnBackTopics').onclick=()=>goLearnBack('learnTopics');
window.addEventListener('popstate',event=>{restoreLearnRoute(event.state).catch(error=>{console.warn('Materials navigation restore:',error);});});
$('searchInput').addEventListener('input',()=>{if(!$('learnCourses').hidden)renderCourses();else if(!$('learnTopics').hidden)renderTopics();else if(!$('learnLevels').hidden)renderLevels();});
async function init(){restoringLearnRoute=true;if(!window.supabase?.createClient)throw new Error('The learning service did not load. Check your connection and tap Try again.');db=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_ANON_KEY);const x=await db.auth.getSession();session=x.data.session;if(!session){location.replace('auth.html?mode=login&next=materials.html');return;}user=session.user;
const courseCacheKey='prime_material_course_catalog_v2';
let hasCourseCache=false;
try{const cached=JSON.parse(localStorage.getItem(courseCacheKey)||'null');if(Array.isArray(cached)&&cached.length){courses=cached;hasCourseCache=true;renderLevels();}}catch(_){}
const refreshCourses=()=>db.from('courses').select('id,title,code,description').order('code',{ascending:true});
let catalogResult;
if(hasCourseCache){
  // A warm catalogue should be enough to enter Materials immediately.
  // Refresh it in the background instead of holding the first screen open.
  catalogResult=refreshCourses();
  catalogResult.then(({data,error})=>{
    if(error){console.warn('[materials] background course refresh:',error.message);return;}
    courses=data||[];
    try{localStorage.setItem(courseCacheKey,JSON.stringify(courses));}catch(_){}
    if($('learnLevels')&&!$('learnLevels').hidden)renderLevels();
  }).catch(error=>console.warn('[materials] background course refresh:',error.message));
}else{
  const result=await refreshCourses();
  if(result.error)throw result.error;
  courses=result.data||[];
  try{localStorage.setItem(courseCacheKey,JSON.stringify(courses));}catch(_){}
  renderLevels();
}
const params=new URLSearchParams(location.search);const requestedLevel=Number(params.get('level'));if([100,200,300,400,500,600].includes(requestedLevel))currentLevel=requestedLevel;const courseId=params.get('courseId'),topicId=params.get('topicId'),requestedPage=params.get('learnPage');if(courseId){const c=courses.find(v=>String(v.id)===String(courseId));if(c){openLevel(levelOf(c)||currentLevel);await openCourse(c.id);if(topicId)await openTopic(topicId);else if(requestedPage==='courses'){show('learnCourses',false);renderCourses();}else if(requestedPage==='topics'){show('learnTopics',false);renderTopics();}restoringLearnRoute=false;persistLearnRoute(requestedPage==='courses'?'learnCourses':requestedPage==='topics'?'learnTopics':topicId?'learnReaderSection':'learnTopics',false);return;}}if(requestedPage==='levels'||!requestedPage){show('learnLevels',false);restoringLearnRoute=false;persistLearnRoute('learnLevels',false);return;}openLevel(currentLevel);if(requestedPage==='levels'){show('learnLevels',false);restoringLearnRoute=false;persistLearnRoute('learnLevels',false);return;}show('learnCourses',false);restoringLearnRoute=false;persistLearnRoute('learnCourses',false);}
try{await init();}catch(e){console.error('PRIME Materials failed to initialise:',e);['learnCourses','learnTopics','learnReaderSection'].forEach(id=>$(id).hidden=true);$('learnLevels').hidden=false;$('learnLevelGrid').innerHTML='<div class="learn-load-error"><span class="learn-load-error-icon" aria-hidden="true">!</span><strong>Materials could not load</strong><p>'+esc(e.message||'Please check your connection and try again.')+'</p><button type="button" id="learnRetryLoad">Try again</button></div>';$('learnRetryLoad').onclick=()=>location.reload();}
})();