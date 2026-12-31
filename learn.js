(async()=>{'use strict';
const $=id=>document.getElementById(id);let db=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const levelOf=c=>{const m=String(c.code||c.title||'').match(/(?:^|\D)([1-6])\d{2}(?:\D|$)/);return m?Number(m[1])*100:0;};
const cacheKey=(c,t)=>'primecbt_learn_lesson_v2:'+String(c||'')+':'+String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
let user=null,session=null,courses=[],levelCourses=[],selectedCourse=null,departmentCourse=null,topics=[],selectedTopic=null,courseMaterials=[],materialTopics=new Map(),lesson=null,lessonText='',chatHistory=[],answerText='',bookmarked=false,lessonCompleted=false,progressTimer=null,currentLevel=100,pdfExtractionRun=0,learnResourcesAllowed=false,learnResourcesCheckError='',learnAudioAllowed=false,learnAudioCheckError='';
let savedCourseIds=new Set(),savedCourseKeys=new Set(),courseScope='saved',courseScopeTouched=false,courseScopeReady=false;
function setLessonGenerating(active,message){const el=$('learnGenerationStatus');if(!el)return;el.hidden=!active;if(message){const label=el.querySelector('.learn-generation-label');if(label)label.textContent=message;}}

function scrollLearnToTop(){const reset=()=>{const content=document.querySelector('.content');if(content)content.scrollTo({top:0,left:0,behavior:'instant'});const scroller=document.scrollingElement;if(scroller)scroller.scrollTop=0;window.scrollTo({top:0,left:0,behavior:'instant'});};reset();requestAnimationFrame(()=>{reset();requestAnimationFrame(reset);});}
function learnRoute(page){return {section:'materials',page,level:Number(currentLevel)||100,courseId:selectedCourse?.id?String(selectedCourse.id):null,topicId:page==='learnReaderSection'&&selectedTopic?.id?String(selectedTopic.id):null};}
function persistLearnRoute(page,mode='push'){
 const u=new URL(location.href);
 u.searchParams.set('learnPage',page==='learnReaderSection'?'reader':page==='learnTopics'?'topics':page==='learnCourses'?'courses':'levels');
 if(currentLevel)u.searchParams.set('level',String(currentLevel));else u.searchParams.delete('level');
 if(selectedCourse?.id)u.searchParams.set('courseId',String(selectedCourse.id));else u.searchParams.delete('courseId');
 if(page==='learnReaderSection'&&selectedTopic?.id)u.searchParams.set('topicId',String(selectedTopic.id));else u.searchParams.delete('topicId');
 const state={...(history.state||{}),primeMaterialsRoute:learnRoute(page)};
 if(mode==='push')history.pushState(state,'',u.pathname+u.search+u.hash);
 else if(mode==='replace')history.replaceState(state,'',u.pathname+u.search+u.hash);
}
function show(id,options={}){['learnLevels','learnCourses','learnTopics','learnReaderSection'].forEach(x=>$(x).hidden=x!==id);$('learnState').hidden=true;if(options.historyMode!=='none')persistLearnRoute(id,options.historyMode||'push');scrollLearnToTop();}
function routeFromUrl(){const p=new URLSearchParams(location.search),page=p.get('learnPage'),courseId=p.get('courseId'),topicId=p.get('topicId');return {section:'materials',page:page==='reader'||(!page&&topicId)?'learnReaderSection':page==='topics'||(!page&&courseId)?'learnTopics':page==='courses'?'learnCourses':'learnLevels',level:Number(p.get('level'))||100,courseId,topicId};}
function seedLearnHistory(route){
 const root={section:'materials',page:'learnLevels',level:route.level||100,courseId:null,topicId:null};
 const urlFor=r=>{const u=new URL(location.href);u.searchParams.set('learnPage',r.page==='learnReaderSection'?'reader':r.page==='learnTopics'?'topics':r.page==='learnCourses'?'courses':'levels');u.searchParams.set('level',String(r.level||100));if(r.courseId)u.searchParams.set('courseId',String(r.courseId));else u.searchParams.delete('courseId');if(r.page==='learnReaderSection'&&r.topicId)u.searchParams.set('topicId',String(r.topicId));else u.searchParams.delete('topicId');return u.pathname+u.search+u.hash;};
 history.replaceState({...history.state,primeMaterialsRoute:root},'',urlFor(root));
 if(route.page!=='learnLevels'){const coursesRoute={...root,page:'learnCourses'};history.pushState({...history.state,primeMaterialsRoute:coursesRoute},'',urlFor(coursesRoute));}
 if(route.courseId&&(route.page==='learnTopics'||route.page==='learnReaderSection')){const topicsRoute={...root,page:'learnTopics',courseId:String(route.courseId)};history.pushState({...history.state,primeMaterialsRoute:topicsRoute},'',urlFor(topicsRoute));}
 if(route.page==='learnReaderSection'&&route.courseId&&route.topicId){const readerRoute={...root,page:'learnReaderSection',courseId:String(route.courseId),topicId:String(route.topicId)};history.pushState({...history.state,primeMaterialsRoute:readerRoute},'',urlFor(readerRoute));}
}
async function restoreLearnRoute(route){
 const target=route||routeFromUrl();
 if(selectedCourse?.id&&String(selectedCourse.id)!==String(target.courseId||''))pdfExtractionRun++;
 currentLevel=[100,200,300,400,500,600].includes(Number(target.level))?Number(target.level):100;
 selectedCourse=null;selectedTopic=null;
 if(target.page==='learnLevels'){show('learnLevels',{historyMode:'none'});renderLevels();return;}
 levelCourses=courses.filter(c=>levelOf(c)===currentLevel);renderCourses();
 if(target.courseId){const course=courses.find(c=>String(c.id)===String(target.courseId));if(course){await openCourse(course.id,{historyMode:'none'});
  if(target.page==='learnReaderSection'&&target.topicId){await openTopic(target.topicId,{historyMode:'none'});return;}
  if(target.page==='learnCourses'){selectedCourse=null;selectedTopic=null;show('learnCourses',{historyMode:'none'});renderCourses();return;}
  show('learnTopics',{historyMode:'none'});renderTopics();return;
 }}
 selectedCourse=null;selectedTopic=null;show('learnCourses',{historyMode:'none'});renderCourses();
}
window.addEventListener('popstate',event=>{if(!courses.length)return;restoreLearnRoute(event.state?.primeMaterialsRoute||routeFromUrl()).catch(error=>console.warn('Materials history restore:',error));});
let lessonRendererPromise=null;
function loadLessonScript(src,ready){
 if(ready())return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=src;script.async=true;script.dataset.primeLessonRenderer='1';
  script.onload=()=>resolve();
  script.onerror=()=>reject(new Error('A lesson formatting library could not be loaded.'));
  document.head.appendChild(script);
 });
}
function ensureLessonMathStyles(){
 if(document.querySelector('link[data-prime-lesson-katex]'))return;
 const link=document.createElement('link');
 link.rel='stylesheet';
 link.href='https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css';
 link.dataset.primeLessonKatex='1';
 document.head.appendChild(link);
}
function ensureLessonRenderer(){
 if(!lessonRendererPromise){
  lessonRendererPromise=(async()=>{
   await Promise.all([
    loadLessonScript('https://cdn.jsdelivr.net/npm/marked/marked.min.js',()=>!!window.marked?.parse),
    loadLessonScript('https://cdn.jsdelivr.net/npm/dompurify@3.2.6/dist/purify.min.js',()=>!!window.DOMPurify?.sanitize),
    loadLessonScript('https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.js',()=>!!window.katex?.render)
   ]);
   await loadLessonScript('https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/contrib/auto-render.min.js',()=>!!window.renderMathInElement);
   ensureLessonMathStyles();
  })().catch(error=>{
   lessonRendererPromise=null;
   console.warn('Lesson formatting libraries unavailable; using the safe built-in renderer.',error);
  });
 }
 return lessonRendererPromise;
}
function normalizeMathSource(value){
 const lines=String(value??'').replace(/\r\n/g,'\n').split('\n');
 let inFence=false;
 return lines.map(line=>{
  if(line.trimStart().slice(0,3)===String.fromCharCode(96,96,96)){inFence=!inFence;return line;}
  if(inFence)return line;
  const trimmed=line.trim();
  if(!trimmed||trimmed.startsWith("$$")||trimmed.startsWith("\\[")||trimmed.startsWith("\\(")||trimmed.startsWith("$"))return line;
  const rawLatex=/^\\(?:frac|sqrt|sum|int|lim|prod|begin|mathrm|text|alpha|beta|theta|pi|times|cdot|left|right|overline|underline|Delta|pm|leq|geq|neq|approx|partial)\b/.test(trimmed);
  const equation=trimmed.length<=180&&/=/.test(trimmed)&&/(?:\d|[×*/^]|\b[xX]\b|\\(?:times|cdot|frac|sqrt|sum|int|pi|theta))/.test(trimmed)&&!/^[-*#>]\s/.test(trimmed);
  return rawLatex||equation?'$$'+trimmed+'$$':line;
 }).join('\n');
}
function markdown(s){
 const source=normalizeMathSource(s);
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
function normalCourseKey(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,'');}
async function getLocalCachedValue(namespace,key,loader,ttlMs,ownerId){
 const cache=window.PrimeLocalStore;
 if(!cache||typeof cache.getOrFetch!=='function')return loader();
 const result=await cache.getOrFetch(namespace,key,loader,{ttlMs,userId:ownerId});
 return result.value;
}
async function loadStudentCourseScope(){
 savedCourseIds=new Set();savedCourseKeys=new Set();courseScopeReady=false;
 try{
  const selection=await db.from('student_department_courses').select('course_id').eq('user_id',user.id);
  if(selection.error)throw selection.error;
  const departmentIds=[...new Set((selection.data||[]).map(row=>row.course_id).filter(Boolean).map(String))];
  if(!departmentIds.length){courseScopeReady=true;courseScope='all';return;}
  const details=await db.from('department_courses').select('id,course_id,course_code,course_code_key,course_title').in('id',departmentIds);
  if(details.error)throw details.error;
  (details.data||[]).forEach(row=>{
   if(row.course_id)savedCourseIds.add(String(row.course_id));
   [row.course_code_key,row.course_code,row.course_title].forEach(value=>{const key=normalCourseKey(value);if(key)savedCourseKeys.add(key);});
  });
  courseScopeReady=true;courseScope=savedCourseIds.size||savedCourseKeys.size?'saved':'all';
 }catch(error){
  // Course selection is optional: a failed lookup must never hide the catalogue.
  console.warn('Materials course selection unavailable; showing all courses.',error);
  savedCourseIds=new Set();savedCourseKeys=new Set();courseScopeReady=false;courseScope='all';
 }
}
function renderCourses(){
 const q=$('searchInput').value.trim().toLowerCase();
 const allForLevel=levelCourses.slice();
 const savedForLevel=allForLevel.filter(c=>savedCourseIds.has(String(c.id))||[c.code,c.title].some(value=>savedCourseKeys.has(normalCourseKey(value))));
 const hasSavedForLevel=savedForLevel.length>0;
 const otherForLevel=allForLevel.filter(course=>!savedForLevel.some(saved=>String(saved.id)===String(course.id)));
 if(!hasSavedForLevel)courseScope='all';
 else if(!courseScopeTouched)courseScope='saved';
 const tabs=$('learnCourseScopeTabs');
 tabs.hidden=!courseScopeReady||!hasSavedForLevel;
 $('learnMyCourseCount').textContent=String(savedForLevel.length);
 $('learnAllCourseCount').textContent=String(otherForLevel.length);
 tabs.querySelectorAll('[data-learn-course-scope]').forEach(button=>{
  const active=button.dataset.learnCourseScope===courseScope;
  button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));
 });
 const source=hasSavedForLevel&&courseScope==='saved'?savedForLevel:hasSavedForLevel?otherForLevel:allForLevel;
 const visible=source.filter(c=>[c.code,c.title,c.description].join(' ').toLowerCase().includes(q));
 $('learnCourseHeading').textContent=currentLevel+' Level Courses';
 $('learnCourseCount').textContent=visible.length+' courses';
 $('learnCourseGrid').innerHTML=visible.length?visible.map(c=>{
  const code=String(c.code||c.title||'').trim();
  const title=String(c.title||'').trim();
  const subtitle=title&&title.toLowerCase()!==code.toLowerCase()?title:'';
  return '<article class="learn-choice-card course-card" data-open-course="'+esc(c.id)+'" role="button" tabindex="0" aria-label="Open '+esc(code)+' topics"><span class="learn-choice-icon course-thumb" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5V21M8 7h8M8 11h7"/></svg></span><span class="learn-choice-copy"><strong>'+esc(code)+'</strong>'+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</span></article>';
 }).join(''):'<div class="learn-status">'+(hasSavedForLevel&&courseScope==='saved'?'No selected courses match your search.':hasSavedForLevel&&courseScope==='all'?'No other courses are available in this level.':'No courses found for this level.')+'</div>';
 document.querySelectorAll('[data-open-course]').forEach(card=>{
  const open=()=>openCourse(card.dataset.openCourse);
  card.onclick=open;
  card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};
 });
}
function openLevel(n){pdfExtractionRun++;currentLevel=n;selectedCourse=null;selectedTopic=null;courseScopeTouched=false;courseScope='saved';levelCourses=courses.filter(c=>levelOf(c)===n);renderCourses();show('learnCourses');window.scrollTo(0,0);}

function topicKey(value){return String(value||'').toLowerCase().replace(/&/g,' and ').replace(/^the /,'').replace(/[^a-z0-9]+/g,' ').trim().split(' ').map(w=>w.length>3&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w).join(' ');}
let pdfJsLoadPromise=null;
async function ensurePdfJs(){
 if(window.pdfjsLib){if(!pdfjsLib.GlobalWorkerOptions.workerSrc)pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';return;}
 if(!pdfJsLoadPromise){
  pdfJsLoadPromise=(async()=>{
   const sources=[
    {script:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',worker:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'},
    {script:'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js',worker:'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js'}
   ];
   let lastError=null;
   for(const source of sources){
    try{
     await new Promise((resolve,reject)=>{
      const el=document.createElement('script');el.src=source.script;el.async=true;
      let settled=false;
      const timer=setTimeout(()=>{if(settled)return;settled=true;el.remove();reject(new Error('PDF engine CDN timed out.'));},15000);
      el.onload=()=>{if(settled)return;settled=true;clearTimeout(timer);pdfjsLib.GlobalWorkerOptions.workerSrc=source.worker;resolve();};
      el.onerror=()=>{if(settled)return;settled=true;clearTimeout(timer);el.remove();reject(new Error('PDF engine CDN failed.'));};
      document.head.appendChild(el);
     });
     return;
    }catch(error){lastError=error;}
   }
   throw lastError||new Error('PDF topic reader could not load.');
  })().catch(error=>{pdfJsLoadPromise=null;throw error;});
 }
 await pdfJsLoadPromise;
}
async function extractMaterialTopics(url){
 await ensurePdfJs(); // Keep the worker URL paired with whichever CDN script loaded successfully.
 const loadingTask=pdfjsLib.getDocument({url,rangeChunkSize:131072,disableAutoFetch:true});
 let timeoutId=null,pdf=null;
 const timeout=new Promise((_,reject)=>{timeoutId=setTimeout(()=>{try{loadingTask.destroy().catch(()=>{});}catch(_){}reject(new Error('PDF topic extraction timed out after 45 seconds.'));},45000);});
 const work=(async()=>{
  pdf=await loadingTask.promise;
  let raw=[];
  const outline=await pdf.getOutline();const walk=(items)=>{(items||[]).forEach(x=>{if(x.title)raw.push(x.title);if(x.items?.length)walk(x.items);});};walk(outline);
  if(raw.length<3){const lines=[],sizes=[];for(let p=1;p<=Math.min(pdf.numPages,60);p++){const tc=await(await pdf.getPage(p)).getTextContent(),rows=new Map();tc.items.forEach(it=>{if(!it.str.trim())return;const y=Math.round(it.transform[5]),r=rows.get(y)||{text:'',size:0};r.text+=it.str+' ';r.size=Math.max(r.size,it.height||0);rows.set(y,r);});rows.forEach(r=>{lines.push(r);sizes.push(r.size);});}sizes.sort((a,b)=>a-b);const median=sizes[Math.floor(sizes.length/2)]||10;raw=lines.filter(x=>x.size>=median*1.25||/^(chapter|unit|module|lesson|topic|section)\s+[\w.]+/i.test(x.text.trim())).map(x=>x.text);}
  return raw;
 })();
 let raw=[];
 try{raw=await Promise.race([work,timeout]);}
 finally{clearTimeout(timeoutId);try{if(pdf)await pdf.destroy();else await loadingTask.destroy();}catch(_){}}
 const stop=/^(contents?|table of contents|references?|bibliography|index|preface|foreword|acknowledg\w*|summary|conclusions?|objectives?|review questions?|exercises?|answers?|appendix.*|further reading|abstract|glossary)$/i,seen=new Set(),out=[];
 raw.forEach(value=>{let t=String(value||'').replace(/\s+/g,' ').replace(/^\s*((chapter|topic|unit|module|lesson|section)\s*)?([0-9]+(\.[0-9]+)*|[ivxl]+)[.):\-\s]+/i,'').replace(/[.:\s]+$/,'').trim();const k=materialTopicDbKey(t);if(t.length>=2&&t.length<=100&&!stop.test(t)&&/[a-z]/i.test(t)&&k&&!seen.has(k)){seen.add(k);out.push(t);}});
 return out.slice(0,120);
}
function materialTopicDbKey(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function normalizeExtractedMaterialTopics(values){
 const seen=new Set(),valid=[];
 (Array.isArray(values)?values:[]).forEach(value=>{
  const topic=String(value||'').replace(/\s+/g,' ').trim();
  const key=materialTopicDbKey(topic);
  // Match the material_topics INSERT policy before sending any batch to Supabase.
  if(topic.length<2||topic.length>80||!key||!isReadableLearnTopic(topic)||seen.has(key))return;
  seen.add(key);valid.push(topic);
 });
 return valid.slice(0,120);
}
function renderCoursePdfMaterials(){
  const box=$('learnPdfMaterials');if(!box)return;box.replaceChildren();
  // Course PDFs are learning resources, not a paid-plan entitlement.
  // Keep this catalogue visible to every authenticated student.
  if(!courseMaterials.length){const empty=document.createElement('p');empty.className='learn-status';empty.textContent='No PDF materials are currently available for this course.';box.append(empty);return;}
  const query=$('searchInput')?.value.trim().toLowerCase()||'';
  const visible=courseMaterials.filter(m=>[m.title,m.topic].join(' ').toLowerCase().includes(query));
  if(!visible.length){const empty=document.createElement('p');empty.className='learn-status';empty.textContent='No matching PDF materials.';box.append(empty);return;}
  const heading=document.createElement('h3');heading.className='section-title';heading.textContent='PDF materials ('+visible.length+')';box.append(heading);
  const courseCode=String(selectedCourse?.code||selectedCourse?.title||'COURSE').trim();
  visible.forEach(m=>{
   const card=document.createElement('article');card.className='learn-pdf-card';
   const head=document.createElement('div');head.className='learn-pdf-head';
   const title=document.createElement('b');title.className='learn-pdf-title';title.textContent=String(m.title||'PDF material').trim();
   const open=document.createElement('button');open.type='button';open.className='learn-pdf-open';open.textContent='Open PDF';open.setAttribute('aria-label','Open '+courseCode+' PDF');
   open.addEventListener('click',()=>{location.href='pdf-reader.html?id='+encodeURIComponent(m.id);});
   head.append(title,open);card.append(head);
   if(m._extracting){const status=document.createElement('small');status.textContent='Finding topics…';status.style.cssText='display:block;margin-top:8px;color:var(--muted);font-size:11px';card.append(status);}
   box.append(card);
  });
}
function normalizeMaterialCourse(value){return String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');}
function isPdfMaterial(material){const url=String(material&&material.file_url||'').split(/[?#]/)[0],type=String(material&&material.file_type||'').toLowerCase();return !!material?.file_url&&(/\.pdf$/i.test(url)||/\/api\/material-pdf\//i.test(url)||/application\/pdf|(^|[^a-z])pdf($|[^a-z])/i.test(type));}
function courseTopicDisplayKey(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();}
async function loadGeneralPdfMaterials(){
 const section=$('learnGeneralPdfMaterials'),box=$('learnGeneralPdfGrid');
 if(!section||!box||!user)return;
 try{
  const result=await getCourseMaterialsCatalog(String(user.id));
  if(result.error)throw result.error;
  const query=$('searchInput')?.value.trim().toLowerCase()||'';
  const unassigned=(result.data||[]).filter(m=>isPdfMaterial(m)&&!normalizeMaterialCourse(m.course))
   .filter(m=>!query||String(m.title||'').toLowerCase().includes(query))
   .sort((a,b)=>String(a.title||'').localeCompare(String(b.title||''),undefined,{numeric:true,sensitivity:'base'}));
  box.replaceChildren();
  if(!unassigned.length){section.hidden=true;return;}
  section.hidden=false;
  unassigned.forEach(m=>{
   const card=document.createElement('article');card.className='learn-pdf-card';
   const head=document.createElement('div');head.className='learn-pdf-head';
   const title=document.createElement('b');title.className='learn-pdf-title';title.textContent=String(m.title||'PDF material').trim();
   const open=document.createElement('button');open.type='button';open.className='learn-pdf-open';open.textContent='Open PDF';
   open.setAttribute('aria-label','Open '+String(m.title||'PDF material'));
   open.addEventListener('click',()=>{location.href='pdf-reader.html?id='+encodeURIComponent(m.id);});
   head.append(title,open);card.append(head);
   const status=document.createElement('small');status.textContent='Not linked to a course yet';status.style.cssText='display:block;margin-top:8px;color:var(--muted);font-size:11px';card.append(status);
   box.append(card);
  });
 }catch(error){section.hidden=true;console.warn('Other PDF resources could not be loaded:',error);}
}
const materialsCatalogRequests=new Map();
let materialsCatalogCache={userId:null,expiresAt:0,data:null};
async function getCourseMaterialsCatalog(ownerId){
 const now=Date.now();
 if(materialsCatalogCache.userId===ownerId&&materialsCatalogCache.expiresAt>now&&Array.isArray(materialsCatalogCache.data)){
  return {data:materialsCatalogCache.data,error:null};
 }
 if(materialsCatalogRequests.has(ownerId))return materialsCatalogRequests.get(ownerId);
 const pending=(async()=>{
  // Supabase REST applies a per-request row cap. Page through the R2 catalogue
  // so older course PDFs do not silently disappear as the library grows.
  const pageSize=500,maxRows=50000,rows=[];
  // Past-question PDFs remain private import sources. Filter each page before
  // it enters the browser cache so their source URLs are never persisted locally.
  const isStudentMaterial=function(item){
   const category=String(item.category||'').trim().toLowerCase();
   const type=String(item.material_type||'').trim().toLowerCase();
   const title=String(item.title||'');
   const titleOnlyPast=/past[\\s_-]*questions?/i.test(title)&&!/\\b(summary|lecture notes?|study material|revision|study guide)\\b/i.test(title);
   return !/past[\\s_-]*questions?/i.test(category) && !/past[\\s_-]*questions?/i.test(type) && !titleOnlyPast;
  };
  for(let offset=0;offset<maxRows;offset+=pageSize){
   let page;
   try{
    page=await getLocalCachedValue('materials-index','student-visible-catalog-'+offset,async()=>{
     const result=await db.from('materials').select('id,title,course,file_url,file_type,category,topic,created_at')
      .order('created_at',{ascending:true})
      .range(offset,offset+pageSize-1);
     if(result.error)throw result.error;
     return (Array.isArray(result.data)?result.data:[]).filter(isStudentMaterial);
    },2*60*1000,ownerId);
   }catch(error){return {data:null,error};}
   rows.push(...page);
   if(page.length<pageSize)break;
   if(offset+pageSize>=maxRows)return {data:null,error:new Error('The materials catalogue exceeded the safe pagination limit. Please contact support.')};
  }
  const result={data:rows,error:null};
  if(String(user?.id||'')===ownerId){
   materialsCatalogCache={userId:ownerId,expiresAt:Date.now()+45000,data:studentRows};
  }
  return result;
 })().finally(()=>materialsCatalogRequests.delete(ownerId));
 materialsCatalogRequests.set(ownerId,pending);
 return pending;
}
async function loadCoursePdfMaterials(){
 courseMaterials=[];materialTopics=new Map();const box=$('learnPdfMaterials');if(box)box.replaceChildren();
 if(!selectedCourse)return;
 const runId=++pdfExtractionRun,courseId=String(selectedCourse.id);
 const courseCode=String(selectedCourse.code||selectedCourse.title||'').trim();
 const courseKey=normalizeMaterialCourse(courseCode);
 if(!courseKey)return;
 // Show every course PDF to every authenticated student, regardless of plan.
 // Include both current PRIME-CBT Worker/R2 URLs and supported legacy Supabase URLs.
 const ownerId=String(user?.id||'');
 const r=await getCourseMaterialsCatalog(ownerId);
 if(r.error){
  console.warn('Course PDFs:',r.error.message);
  const target=$('learnPdfMaterials');if(target){target.replaceChildren();const message=document.createElement('p');message.className='learn-status';message.textContent='Could not load this course’s PDFs. Check your connection and try again.';const retry=document.createElement('button');retry.type='button';retry.className='course-library-tab';retry.textContent='Retry';retry.addEventListener('click',()=>loadCoursePdfMaterials());target.append(message,retry);}
  return;
 }
 if(runId!==pdfExtractionRun||String(selectedCourse?.id)!==courseId)return;
 courseMaterials=(r.data||[]).filter(m=>
  normalizeMaterialCourse(m.course)===courseKey && isPdfMaterial(m)
 ).sort((a,b)=>{
  // Compare numbered Part / Module / Unit / Chapter labels by their actual
  // numbers first, then use a natural title comparison for the remaining text.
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
 if(!courseMaterials.length){renderCoursePdfMaterials();return;}
 const ids=courseMaterials.map(m=>String(m.id));
 try{let offset=0;while(offset<50000){const t=await db.from('material_topics').select('material_id,topic').in('material_id',ids).order('material_id',{ascending:true}).order('topic',{ascending:true}).range(offset,offset+499);if(t.error)throw t.error;const page=t.data||[];page.forEach(row=>{const id=String(row.material_id);if(!materialTopics.has(id))materialTopics.set(id,[]);if(row.topic&&!materialTopics.get(id).includes(row.topic))materialTopics.get(id).push(row.topic);});if(page.length<500)break;offset+=500;}}catch(e){console.warn('PDF topic lookup:',e.message);}
 if(runId!==pdfExtractionRun||String(selectedCourse?.id)!==courseId)return;
 renderCoursePdfMaterials();
 // Process at most two PDFs concurrently. A navigation to another course invalidates this run.
 const pending=courseMaterials.filter(m=>(materialTopics.get(String(m.id))||[]).length===0);
 if(['AGR207','FRM211'].includes(courseKey))return;
 let cursor=0;
 const extractWorker=async()=>{
  while(cursor<pending.length){
   if(runId!==pdfExtractionRun||String(selectedCourse?.id)!==courseId)return;
   const m=pending[cursor++];
   m._extracting=true;renderCoursePdfMaterials();
   try{
    const found=normalizeExtractedMaterialTopics(await extractMaterialTopics(m.file_url));
    if(runId!==pdfExtractionRun||String(selectedCourse?.id)!==courseId)return;
    if(found.length){
     const rows=found.map(topic=>({material_id:String(m.id),course:courseCode,course_key:courseKey,topic,topic_key:materialTopicDbKey(topic)}));
     const saved=await db.from('material_topics').upsert(rows,{onConflict:'material_id,topic_key',ignoreDuplicates:true});
     if(saved.error)throw saved.error;
     if(runId!==pdfExtractionRun||String(selectedCourse?.id)!==courseId)return;
     materialTopics.set(String(m.id),found);
     await refreshMergedCourseTopics(found,courseId);
    }
   }catch(e){console.warn('PDF topic extraction:',m.title,e.message);}
   finally{m._extracting=false;if(runId===pdfExtractionRun)renderCoursePdfMaterials();}
  }
 };
 await Promise.all([extractWorker(),extractWorker()]);
}
const topicCacheKey=c=>'primecbt_learn_topics_v3:'+String(c.id);
function isReadableLearnTopic(value){const s=String(value||'').trim();if(s.length<2)return false;if(/^(godspeed|poseidon|presido|midzzy|study tip|likely examination areas|learning objectives?|course contents?|chapter (one|two|three|four|five|six|seven|eight|nine|ten|[0-9]+)|module|section|ikenweiwe bolatito|nafisat)(\b|$)/i.test(s))return false;if(/^(at the end of this class|students should be able to|and you.?re capable of achieving|common types and examples|importance|how it is studied|concise course summary)$/i.test(s))return false;return true;}
function mergeCourseTopicRows(baseRows,sourceRows,extraRows){
 const merged=new Map();
 const add=row=>{const title=String(row?.title||row?.topic||'').trim(),key=courseTopicDisplayKey(title);if(!key||!isReadableLearnTopic(title))return;const current=merged.get(key);if(!current){merged.set(key,{...row,id:String(row.id||row.topic_key||key),title,source:row.source||'course'});return;}current.subtopics=[...new Set([...(current.subtopics||[]),...(row.subtopics||[])].map(value=>String(value||'').trim()).filter(Boolean))];if((!current.description||current.description==='Open detailed lesson, examples and revision notes')&&row.description)current.description=row.description;};
 (baseRows||[]).forEach(add);(sourceRows||[]).forEach(add);(extraRows||[]).forEach(title=>add({title,source:'pdf'}));
 return Array.from(merged.values());
}
async function refreshMergedCourseTopics(extraRows=[],expectedCourseId=null){
 const targetCourse=selectedCourse;
 if(!targetCourse||(expectedCourseId&&String(targetCourse.id)!==String(expectedCourseId)))return;
 const targetId=String(targetCourse.id);
 let sourceRows=[];
 try{const r=await db.rpc('get_course_topics_catalog',{p_code:targetCourse.code||targetCourse.title});if(r.error)throw r.error;sourceRows=(r.data||[]).map(x=>({id:x.topic_key||x.topic,title:x.topic,subtopics:Array.isArray(x.subtopics)?x.subtopics:[],description:Number(x.question_count)>0?Number(x.question_count)+' practice questions · complete lesson available':(Number(x.material_count)>0?'From '+Number(x.material_count)+' PDF material(s)':'Open detailed lesson, examples and revision notes'),source:'pdf'}));}
 catch(e){console.warn('Merged course topics:',e.message);}
 if(String(selectedCourse?.id)!==targetId)return;
 topics=mergeCourseTopicRows(topics,sourceRows,['AGR207','FRM211'].includes(normalCourseKey(targetCourse.code||targetCourse.title))?[]:extraRows);
 localStorage.setItem(topicCacheKey(targetCourse),JSON.stringify({topics,departmentCourse}));
 renderTopics();
}
async function openCourse(id,options={}){pdfExtractionRun++;selectedCourse=courses.find(c=>String(c.id)===String(id));if(!selectedCourse)return;selectedTopic=null;show('learnTopics',options);scrollLearnToTop();loadCoursePdfMaterials();$('learnTopicHeading').textContent='Topics';$('learnTopicIntro').textContent=[selectedCourse.code,selectedCourse.title].filter(Boolean).join(' · ')+' — choose a topic to open its complete lesson.';const cached=localStorage.getItem(topicCacheKey(selectedCourse));if(cached){try{const v=JSON.parse(cached);topics=v.topics||[];departmentCourse=v.departmentCourse||null;renderTopics();}catch(_){$('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';}}else $('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';try{const [d,p]=await Promise.all([db.from('department_courses').select('id,course_id,course_code,course_title,level,department_key,department,semester').eq('course_id',selectedCourse.id),db.from('profiles').select('department').eq('id',user.id).maybeSingle()]);if(d.error)throw d.error;const rows=d.data||[],dept=String(p.data?.department||'').trim().toLowerCase();departmentCourse=rows.find(x=>String(x.department_key||x.department||'').trim().toLowerCase()===dept)||rows[0]||null;let fresh=[];if(departmentCourse){const t=await db.from('learning_topics').select('id,title,description,sort_order').eq('department_course_id',departmentCourse.id).eq('status','published').order('sort_order',{ascending:true});if(t.error)throw t.error;fresh=(t.data||[]).map(x=>({...x,source:'lesson'}));}let sourceRows=[];const merged=await db.rpc('get_course_topics_catalog',{p_code:selectedCourse.code||selectedCourse.title});if(merged.error)throw merged.error;sourceRows=(merged.data||[]).map(x=>({id:x.topic_key||x.topic,title:x.topic,subtopics:Array.isArray(x.subtopics)?x.subtopics:[],description:Number(x.question_count)>0?Number(x.question_count)+' practice questions · complete lesson available':(Number(x.material_count)>0?'From '+Number(x.material_count)+' PDF material(s)':'Open detailed lesson, examples and revision notes'),source:'pdf'}));topics=mergeCourseTopicRows(['AGR207','FRM211'].includes(normalCourseKey(selectedCourse.code||selectedCourse.title))?[]:fresh,sourceRows);localStorage.setItem(topicCacheKey(selectedCourse),JSON.stringify({topics,departmentCourse}));renderTopics();scrollLearnToTop();}catch(e){if(!cached){const box=$('learnTopicGrid');box.replaceChildren();const status=document.createElement('div');status.className='learn-status';status.textContent='Could not load topics. '+String(e.message||'Please try again.');const retry=document.createElement('button');retry.type='button';retry.className='state-btn';retry.textContent='Try again';retry.addEventListener('click',()=>openCourse(String(selectedCourse.id)));status.append(retry);box.append(status);}}}
function renderTopics(){const q=$('searchInput').value.trim().toLowerCase(),a=topics.filter(t=>(t.title+' '+(t.description||'')+' '+(t.subtopics||[]).join(' ')).toLowerCase().includes(q));$('learnTopicCount').textContent=a.length+' main topics';$('learnTopicGrid').innerHTML=a.length?a.map((t,i)=>'<article class="learn-choice-card learn-topic-card" data-open-topic="'+esc(t.id)+'" role="button" tabindex="0" aria-label="Open '+esc(t.title)+' lesson"><span class="learn-choice-icon topic-number" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h7a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H3z"/><path d="M21 5h-7a3 3 0 0 0-1 0v15a3 3 0 0 1 3-3h5z"/></svg><b>'+String(i+1).padStart(2,'0')+'</b></span><span class="learn-choice-copy"><strong>'+esc(t.title)+'</strong><small>'+esc(t.description||'Open detailed lesson, examples and revision notes')+'</small>'+(t.subtopics?.length?'<details class="learn-topic-subtopic-details"><summary>View '+t.subtopics.length+' subtopics</summary><ul>'+t.subtopics.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul></details>':'')+'</span></article>').join(''):'<div class="learn-status">No main topics have been published or registered for this course yet.</div>';document.querySelectorAll('[data-open-topic]').forEach(card=>{const open=()=>openTopic(card.dataset.openTopic);card.querySelectorAll('.learn-topic-subtopic-details').forEach(details=>details.addEventListener('click',event=>event.stopPropagation()));card.onclick=open;card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};});}
function makeLessonParts(){
const base='Create a rigorous, detailed university-level teaching chapter for this exact course topic. Teach for genuine understanding, not a short summary. Explain technical terms, build ideas from foundations to advanced understanding, use clear Markdown headings, and never invent course-specific facts. Include relevant equations with units and derivations. Write all mathematics as valid LaTeX: use $...$ for inline equations and \\[...\\] on separate lines for display equations, including fractions, exponents, subscripts, roots, matrices, summations and chemical equations. Do not write mathematical formulas as ordinary prose. Use proper GitHub-flavoured Markdown tables with a header row and separator row whenever tabular comparison or data presentation improves understanding. Where an accurate scientific, anatomical, biological, chemical, physical or process illustration is genuinely needed to teach the concept, insert a standalone marker in this exact format: [[PRIME_IMAGE: detailed description of the visual to generate]]. Use no more than two essential images per complete lesson. Do not replace a necessary visual with ASCII art or a text-only description. Keep generated images free of labels and lettering; explain the illustration in the surrounding lesson. Use realistic examples. Course: '+selectedCourse.code+' — '+selectedCourse.title+'. Academic level: '+currentLevel+' level. Topic: '+selectedTopic.title+'. Topic description: '+(selectedTopic.description||'Not supplied')+'. Required subtopics to cover within this main topic: '+((selectedTopic.subtopics||[]).join('; ')||'No separately listed subtopics')+'. Teach these as sections of this main topic; do not create separate course-level topics for them.';
return [
{title:'1. Foundations and core concepts',prompt:base+'\n\nWrite section 1 only: learning objectives; prerequisite knowledge; context and importance; precise definitions; foundational principles; terminology; and a careful step-by-step explanation of the central concepts. Explain why each idea matters and how concepts connect. Give enough depth for a university student to learn this topic properly. End with a short bridge to the next section.'},
{title:'2. Detailed explanation, mechanisms and worked examples',prompt:base+'\n\nWrite section 2 only: cover the major subtopics, classifications, processes, structures, mechanisms and relationships in depth. Explain each step and cause/effect relationship. Include relevant equations, derivations, comparison tables and at least two fully worked examples where appropriate. Show calculations and units. Avoid repeating section 1; deepen and extend it.'},
{title:'3. Diagrams, applications and examination mastery',prompt:base+'\n\nWrite section 3 only: include clear labelled text/ASCII diagrams, flowcharts or schematic representations wherever they help (do not merely say a diagram is needed); practical, laboratory, field or real-world applications; common misconceptions and difficult points; examination-focused reasoning and likely question styles without claiming to know the lecturer’s paper; a thorough recap; and revision questions with answers and explanations. Be specific and educational. Avoid repeating earlier sections.'}
];
}
async function ai(messages,onChunk,learningPart){const r=await fetch('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({messages,learning_mode:true,learning_part:learningPart||null})});if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.error||'PRIME AI is unavailable.');}const reader=r.body.getReader(),decoder=new TextDecoder();let buf='',out='';while(true){const part=await reader.read();if(part.done)break;buf+=decoder.decode(part.value,{stream:true});const lines=buf.split('\n');buf=lines.pop()||'';for(const line of lines){if(!line.startsWith('data:'))continue;const raw=line.slice(5).trim();if(!raw||raw==='[DONE]')continue;try{const d=JSON.parse(raw),delta=d.choices?.[0]?.delta?.content||'';if(delta){out+=delta;if(onChunk)onChunk(out);}}catch(_){}}}return out;}
async function openTopic(id,options={}){
setLessonGenerating(false);
selectedTopic=topics.find(t=>String(t.id)===String(id));if(!selectedTopic)return;
lesson=null;lessonText='';chatHistory=[];answerText='';bookmarked=false;lessonCompleted=false;stopLessonSpeech(false);syncSpeechControls('');syncLearnControlStates();
$('learnChat').innerHTML='<p class="course-library-intro">Your tutor is ready. Ask anything about this lesson.</p>';
$('learnReaderHeading').textContent=selectedTopic.title;
$('learnReaderMeta').textContent=selectedCourse.code+' · '+currentLevel+' Level';
$('learnSummary').textContent='';$('learnSummaryToolOutput').hidden=true;$('learnSummaryToolOutput').replaceChildren();$('learnSummaryToolStatus').textContent='';$('learnFlashcardToolOutput').hidden=true;$('learnFlashcardToolOutput').replaceChildren();$('learnFlashcardToolStatus').textContent='';show('learnReaderSection',options);
const rendererReady=ensureLessonRenderer();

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
else{lessonText=lesson.content||'';if(lessonText){await rendererReady;renderLesson();}}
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
if(cached){await rendererReady;lessonText=cached;lessonCompleted=localStorage.getItem(completionKey())==='1';syncLearnControlStates();renderLesson();updateProgress();return;}
await rendererReady;await generateLesson();updateProgress();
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
async function speak(t){const text=speechClean(t);if(!text){$('learnProgressLabel').textContent='There is no lesson text available to read yet.';return;}const access=await db.rpc('prime_premium_feature_allowed',{p_feature_key:'learn_audio_learning'});if(access.error||access.data!==true){if(speechActive)stopLessonSpeech(false);learnAudioAllowed=false;['learnListen','learnPause','learnStop'].forEach(id=>$(id).hidden=true);$('learnProgressLabel').textContent='Lesson audio is not included in your current plan, or this feature has been switched off.';return;}learnAudioAllowed=true;if(!('speechSynthesis'in window)||!window.SpeechSynthesisUtterance){$('learnProgressLabel').textContent='Text-to-speech is not supported by this browser.';return;}const synth=window.speechSynthesis;speechRun++;const run=speechRun;synth.cancel();speechChunks=splitSpeech(text);speechIndex=0;speechActive=true;syncSpeechControls('playing');$('learnProgressLabel').textContent='Preparing audio…';const voices=synth.getVoices();const voice=voices.find(v=>/^en-NG/i.test(v.lang))||voices.find(v=>/^en-GB/i.test(v.lang))||voices.find(v=>/^en-US/i.test(v.lang))||voices.find(v=>/^en/i.test(v.lang))||null;const playNext=()=>{if(run!==speechRun||!speechActive)return;if(speechIndex>=speechChunks.length){speechActive=false;syncSpeechControls('');$('learnProgressLabel').textContent='Audio finished.';return;}const utterance=new SpeechSynthesisUtterance(speechChunks[speechIndex++]);utterance.lang=voice?.lang||'en-GB';if(voice)utterance.voice=voice;utterance.rate=0.96;utterance.pitch=1;utterance.onend=()=>{if(run===speechRun&&speechActive)playNext();};utterance.onerror=e=>{if(run!==speechRun||!speechActive)return;speechActive=false;syncSpeechControls('');$('learnProgressLabel').textContent='Audio playback stopped: '+(e.error||'speech error')+'. Tap Listen to try again.';};synth.speak(utterance);};if(!voices.length){const start=()=>{synth.removeEventListener?.('voiceschanged',start);if(speechActive)playNext();};synth.addEventListener?.('voiceschanged',start);setTimeout(()=>{if(speechActive&&speechIndex===0){synth.removeEventListener?.('voiceschanged',start);playNext();}},700);}else playNext();}
$('learnGenerateSummary').addEventListener('click',async()=>{
 const button=$('learnGenerateSummary'),status=$('learnSummaryToolStatus'),output=$('learnSummaryToolOutput');
 if(!lessonText||lessonText.trim().length<80){status.textContent='Open or generate the lesson first, then create its revision summary.';return;}
 button.disabled=true;button.textContent='Preparing summary…';status.textContent='PRIME AI is reviewing the selected lesson…';output.hidden=true;output.replaceChildren();
 try{
  const response=await fetch('/api/study-tools',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'learn_summary',lesson_text:lessonText.slice(0,16000),lesson_title:lesson?.title||selectedTopic?.title||'PRIME Learn lesson',course_code:selectedCourse?.code||'',topic:selectedTopic?.title||''})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'Could not generate the lesson summary.');
  const title=document.createElement('h3');title.textContent='Revision summary';output.append(title);
  const summary=document.createElement('div');summary.className='learn-ai-answer-content';summary.innerHTML=markdown(data.summary||'');renderMath(summary);output.append(summary);
  if(Array.isArray(data.key_points)&&data.key_points.length){const h=document.createElement('h3');h.textContent='Key points';const list=document.createElement('ul');data.key_points.forEach(item=>{const li=document.createElement('li');li.innerHTML=markdown(String(item));renderMath(li);list.append(li);});output.append(h,list);}
  if(Array.isArray(data.likely_questions)&&data.likely_questions.length){const h=document.createElement('h3');h.textContent='Revision questions';const list=document.createElement('ol');data.likely_questions.forEach(item=>{const li=document.createElement('li');li.innerHTML=markdown(String(item));renderMath(li);list.append(li);});output.append(h,list);}
  output.hidden=false;status.textContent=data.clipped?'Summary generated from the first 16,000 characters of this lesson.':'Summary generated from the selected lesson.';
 }catch(error){status.textContent=error.message||'Could not generate the summary. Please try again.';}
 finally{button.disabled=false;button.textContent='Generate lesson summary';}
});
$('learnGenerateFlashcards').addEventListener('click',async()=>{
 const button=$('learnGenerateFlashcards'),status=$('learnFlashcardToolStatus'),output=$('learnFlashcardToolOutput');
 if(!lessonText||lessonText.trim().length<80){status.textContent='Open or generate the lesson first, then create flashcards.';return;}
 button.disabled=true;button.textContent='Creating flashcards…';status.textContent='PRIME AI is building active-recall cards from this lesson…';output.hidden=true;output.replaceChildren();
 try{
  const response=await fetch('/api/study-tools',{method:'POST',signal:AbortSignal.timeout(90000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'learn_flashcards',lesson_text:lessonText.slice(0,16000),lesson_title:lesson?.title||selectedTopic?.title||'PRIME Learn lesson',course_code:selectedCourse?.code||'',topic:selectedTopic?.title||''})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'Could not create lesson flashcards.');
  (Array.isArray(data.flashcards)?data.flashcards:[]).forEach((item,index)=>{
   const card=document.createElement('button');card.type='button';card.className='learn-flashcard';card.setAttribute('aria-pressed','false');
   const label=document.createElement('small');label.textContent='Question · Tap to reveal';const content=document.createElement('span');content.innerHTML=markdown(String(item.front||''));renderMath(content);
   card.append(label,content);card.addEventListener('click',()=>{const flipped=card.getAttribute('aria-pressed')!=='true';card.setAttribute('aria-pressed',flipped?'true':'false');card.classList.toggle('is-flipped',flipped);label.textContent=flipped?'Answer · Tap to return':'Question · Tap to reveal';content.innerHTML=markdown(String(flipped?item.back:item.front||''));renderMath(content);});output.append(card);
  });
  output.hidden=false;status.textContent=(data.flashcards||[]).length+' flashcards ready. Tap each card to reveal its answer.'+(data.clipped?' Lesson text was shortened to fit.':'');
 }catch(error){status.textContent=error.message||'Could not create flashcards. Please try again.';const retry=document.createElement('button');retry.type='button';retry.className='course-library-tab';retry.textContent='Try again';retry.addEventListener('click',()=>button.click());status.append(' ',retry);}
 finally{button.disabled=false;button.textContent='Create lesson flashcards';}
});
$('learnListen').onclick=()=>speak(lessonText);$('learnPause').onclick=()=>{const synth=window.speechSynthesis;if(!synth)return;if(synth.paused){synth.resume();syncSpeechControls('playing');$('learnProgressLabel').textContent='Audio resumed.';}else if(synth.speaking){synth.pause();syncSpeechControls('paused');$('learnProgressLabel').textContent='Audio paused. Tap Pause again to continue.';}else{$('learnProgressLabel').textContent='Start the lesson audio before pausing.';}};$('learnStop').onclick=()=>stopLessonSpeech(true);
$('learnBookmark').onclick=async()=>{if(lesson?.id){if(bookmarked){const r=await db.from('learning_bookmarks').delete().eq('user_id',user.id).eq('lesson_id',lesson.id);if(r.error){$('learnProgressLabel').textContent='Bookmark could not be removed. '+r.error.message;return;}}else{const r=await db.from('learning_bookmarks').insert({user_id:user.id,lesson_id:lesson.id});if(r.error){$('learnProgressLabel').textContent='Bookmark could not be saved. '+r.error.message;return;}}}else{if(bookmarked)localStorage.removeItem(bookmarkLocalKey());else localStorage.setItem(bookmarkLocalKey(),'1');}bookmarked=!bookmarked;$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';setControlActive('learnBookmark',bookmarked);$('learnProgressLabel').textContent=bookmarked?'Lesson bookmarked.':'Bookmark removed.';};
$('learnDone').onclick=async()=>{const ok=await saveProgress(true);if(ok){$('learnDone').textContent='✓ Completed';$('learnProgressLabel').textContent='Lesson completed and progress saved.';}};$('learnReader').addEventListener('scroll',()=>{clearTimeout(progressTimer);progressTimer=setTimeout(()=>{updateProgress();saveProgress(false);},850);});
const learnQuestionInput=$('learnQuestion');
function resizeLearnQuestion(){if(!learnQuestionInput)return;learnQuestionInput.style.height='48px';learnQuestionInput.style.height=Math.min(180,Math.max(48,learnQuestionInput.scrollHeight))+'px';learnQuestionInput.style.overflowY=learnQuestionInput.scrollHeight>180?'auto':'hidden';}
learnQuestionInput?.addEventListener('input',resizeLearnQuestion);
learnQuestionInput?.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('learnAskForm').requestSubmit();}});
$('learnAskForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const input=$('learnQuestion'),q=input.value.trim(),chat=$('learnChat');
 if(!q)return;
 if(!lessonText){chat.innerHTML='<div class="learn-status">Open or generate the lesson first.</div>';return;}
 const button=$('learnAskButton');
 button.disabled=true;button.textContent='Thinking…';
 const prompt='You are PRIME AI, an exceptionally capable university tutor. Combine the strongest qualities of deep reasoning, clear teaching, broad problem-solving, multimodal academic understanding and creative analysis. Teach accurately and in depth. Treat the supplied lesson as the primary source. Explain in plain language first, then build to university-level depth. Use step-by-step explanations, worked examples, analogies, equations or tables when useful. Render every mathematical expression in LaTeX: use $...$ for inline maths and $$...$$ for standalone equations; never leave raw LaTeX commands unwrapped. Answer follow-up questions using conversation context. Correct misconceptions gently. Do not merely repeat the lesson. If the lesson lacks information, say so rather than inventing course-specific facts. COURSE: '+selectedCourse.code+' — '+selectedCourse.title+'. LEVEL: '+currentLevel+'. TOPIC: '+selectedTopic.title+'. LESSON CONTEXT:\n'+lessonText.slice(0,18000)+'\nSTUDENT QUESTION: '+q;
 chatHistory.push({role:'user',content:prompt});
 const question=document.createElement('div');question.className='learn-chat-message user';
 const questionLabel=document.createElement('b');questionLabel.textContent='You';
 const questionText=document.createElement('div');questionText.textContent=q;
 question.append(questionLabel,questionText);
 const answer=document.createElement('section');answer.className='learn-ai-answer-card';answer.setAttribute('aria-live','polite');answer.setAttribute('aria-busy','true');
 const heading=document.createElement('div');heading.className='learn-ai-answer-heading';
 const headingText=document.createElement('b');headingText.textContent='PRIME AI';
 const live=document.createElement('span');live.className='learn-ai-live-dot';live.textContent='●';heading.append(headingText,live);
 const body=document.createElement('div');body.className='learn-ai-answer-content';body.textContent='Thinking…';answer.append(heading,body);
 chat.append(question,answer);
 input.value='';resizeLearnQuestion();chat.scrollTo({top:chat.scrollHeight,behavior:'smooth'});
 try{
  const out=await ai(chatHistory,part=>{body.innerHTML=markdown(part);renderMath(body);chat.scrollTo({top:chat.scrollHeight,behavior:'smooth'});},'ask_prime_ai');
  if(!out.trim())throw new Error('PRIME AI returned an empty answer. Please try again.');
  answerText=out;chatHistory.push({role:'assistant',content:out});
  body.innerHTML=markdown(out);renderMath(body);answer.setAttribute('aria-busy','false');
 }catch(err){
  answer.classList.add('is-error');answer.setAttribute('aria-busy','false');
  body.textContent=err.message||'Could not reach PRIME AI. Please try again.';
  chatHistory.pop();
 }finally{button.disabled=false;button.textContent='Ask PRIME AI';}
});
$('learnClearChat').onclick=()=>{chatHistory=[];answerText='';$('learnChat').innerHTML='<p class="course-library-intro">Conversation cleared. Ask another question about this lesson.</p>';};
$('learnBackLevels').onclick=()=>{if(history.state?.primeMaterialsRoute)history.back();else{show('learnLevels',{historyMode:'none'});renderLevels();}};$('learnCourseScopeTabs').addEventListener('click',event=>{const button=event.target.closest('[data-learn-course-scope]');if(!button)return;courseScope=button.dataset.learnCourseScope;courseScopeTouched=true;renderCourses();});$('learnBackCourses').onclick=()=>{pdfExtractionRun++;if(history.state?.primeMaterialsRoute)history.back();else{show('learnCourses',{historyMode:'none'});renderCourses();}};$('learnBackTopics').onclick=()=>{if(history.state?.primeMaterialsRoute)history.back();else{show('learnTopics',{historyMode:'none'});renderTopics();}};
$('searchInput').addEventListener('input',()=>{if(!$('learnCourses').hidden){renderCourses();loadGeneralPdfMaterials();}else if(!$('learnTopics').hidden){renderTopics();renderCoursePdfMaterials();}else if(!$('learnLevels').hidden){renderLevels();loadGeneralPdfMaterials();}});
async function init(){if(!window.supabase?.createClient)throw new Error('The learning service did not load. Check your connection and tap Try again.');db=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_ANON_KEY);const x=await db.auth.getSession();session=x.data.session;if(!session){location.replace('auth.html?mode=login&next=materials.html');return;}user=session.user;learnResourcesAllowed=true;const accessTasks=Promise.all([db.rpc('prime_premium_feature_allowed',{p_feature_key:'learn_ai_summaries'}),db.rpc('prime_premium_feature_allowed',{p_feature_key:'learn_ai_flashcards'}),db.rpc('prime_premium_feature_allowed',{p_feature_key:'learn_audio_learning'})]);const catalogueTask=db.from('courses').select('id,title,code,description').order('code',{ascending:true});const scopeTask=loadStudentCourseScope();const [access,r]=await Promise.all([accessTasks,catalogueTask,scopeTask]);const [summaryAccess,flashcardAccess,audioAccess]=access;if(!summaryAccess.error&&summaryAccess.data===true)$('learnSummaryToolPanel').hidden=false;if(!flashcardAccess.error&&flashcardAccess.data===true)$('learnFlashcardToolPanel').hidden=false;learnAudioAllowed=!audioAccess.error&&audioAccess.data===true;learnAudioCheckError=audioAccess.error?.message||'';if(learnAudioAllowed)['learnListen','learnPause','learnStop'].forEach(id=>$(id).hidden=false);if(r.error)throw r.error;courses=r.data||[];renderLevels();await loadGeneralPdfMaterials();const route=routeFromUrl();if(route.courseId){const c=courses.find(v=>String(v.id)===String(route.courseId));if(c)route.level=levelOf(c)||route.level;else route.courseId=null;}if(!history.state?.primeMaterialsRoute)seedLearnHistory(route);await restoreLearnRoute(route);}
try{await init();}catch(e){console.error('PRIME Materials failed to initialise:',e);['learnCourses','learnTopics','learnReaderSection'].forEach(id=>$(id).hidden=true);$('learnLevels').hidden=false;$('learnLevelGrid').innerHTML='<div class="learn-load-error"><span class="learn-load-error-icon" aria-hidden="true">!</span><strong>Materials could not load</strong><p>'+esc(e.message||'Please check your connection and try again.')+'</p><button type="button" id="learnRetryLoad">Try again</button></div>';$('learnRetryLoad').onclick=()=>location.reload();}
})();