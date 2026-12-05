(async()=>{'use strict';
const $=id=>document.getElementById(id),db=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_ANON_KEY);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const levelOf=c=>{const m=String(c.code||c.title||'').match(/(?:^|\D)([1-5])\d{2}(?:\D|$)/);return m?Number(m[1])*100:0;};
const cacheKey=(c,t)=>'primecbt_learn_lesson_v2:'+String(c||'')+':'+String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
let user=null,session=null,courses=[],levelCourses=[],selectedCourse=null,departmentCourse=null,topics=[],selectedTopic=null,lesson=null,lessonText='',chatHistory=[],answerText='',bookmarked=false,progressTimer=null,currentLevel=100,lessonPreviewMode=false,premiumState={launch_mode:'off',can_view_premium:false,has_premium_access:false,feature_flags:{}};
async function refreshPremiumStatus(){try{const r=await db.rpc('premium_access_status');if(!r.error&&r.data)premiumState=r.data;}catch(e){console.warn('Learn Premium status:',e.message);}}
function learnPremiumActive(){return premiumState.launch_mode==='live'||(premiumState.launch_mode==='private'&&premiumState.can_view_premium===true);}
function canUseLearnFeature(key){if(!learnPremiumActive())return true;return premiumState.has_premium_access===true&&premiumState.feature_flags?.[key]===true;}
function showLearnPremiumLock(){const el=$('learnPremiumLock');if(!el)return;el.hidden=false;}
function clearLearnPremiumLock(){const el=$('learnPremiumLock');if(el)el.hidden=true;}
function setLessonGenerating(active,message){const el=$('learnGenerationStatus');if(!el)return;el.hidden=!active;if(message){const label=el.querySelector('.learn-generation-label');if(label)label.textContent=message;}}

function show(id){['learnLevels','learnCourses','learnTopics','learnReaderSection'].forEach(x=>$(x).hidden=x!==id);$('learnState').hidden=true;persistLearnRoute(id);}
function persistLearnRoute(page){const u=new URL(location.href);u.searchParams.set('learnPage',page==='learnReaderSection'?'reader':page==='learnTopics'?'topics':page==='learnCourses'?'courses':'levels');if(currentLevel)u.searchParams.set('level',String(currentLevel));else u.searchParams.delete('level');if(selectedCourse?.id)u.searchParams.set('courseId',String(selectedCourse.id));else u.searchParams.delete('courseId');if(page==='learnReaderSection'&&selectedTopic?.id)u.searchParams.set('topicId',String(selectedTopic.id));else u.searchParams.delete('topicId');history.replaceState({learnPage:page},'',u.pathname+u.search+u.hash);}
function markdown(s){
 const source=String(s??'');
 const imagePrompts=[];
 const withSlots=source.replace(/\\[\\[PRIME_IMAGE:\\s*([\\s\\S]*?)\\]\\]/g,(_,prompt)=>{const i=imagePrompts.push(String(prompt).trim())-1;return '![PRIME_IMAGE_SLOT_'+i+'](prime-image-slot:'+i+')';});
 window.__primeLessonImagePrompts=imagePrompts;
 let html='';
 if(window.marked?.parse){
  html=window.marked.parse(withSlots,{gfm:true,breaks:false,headerIds:false,mangle:false});
  if(window.DOMPurify)html=window.DOMPurify.sanitize(html,{USE_PROFILES:{html:true}});
 }else{
  let x=esc(withSlots).replace(/\\r\\n/g,'\\n');
  x=x.replace(/^### (.+)$/gm,'<h3>$1</h3>').replace(/^## (.+)$/gm,'<h2>$1</h2>').replace(/^# (.+)$/gm,'<h1>$1</h1>');
  x=x.replace(/^\\|(.+)\\|$/gm,line=>{const a=line.split('|').slice(1,-1).map(v=>v.trim());if(a.every(v=>/^:?-{3,}:?$/.test(v)))return '';return '<tr>'+a.map(v=>'<td>'+v+'</td>').join('')+'</tr>';});
  x=x.replace(/(?:<tr>.*<\\/tr>\\n?)+/g,m=>'<table><tbody>'+m+'</tbody></table>');
  x=x.replace(/^[-*] (.+)$/gm,'<li>$1</li>').replace(/(?:<li>.*<\\/li>\\n?)+/g,m=>'<ul>'+m+'</ul>').replace(/^\\d+\\. (.+)$/gm,'<li>$1</li>').replace(/\\*\\*(.*?)\\*\\*/g,'<strong>$1</strong>').replace(/\\*(.*?)\\*/g,'<em>$1</em>');
  html=x.split(/\\n{2,}/).map(p=>{p=p.trim();if(!p)return '';if(/^<(h[1-3]|ul|ol|table|blockquote|pre)/i.test(p))return p;return '<p>'+p.replace(/\\n/g,'<br>')+'</p>';}).join('');
 }
 html=html.replace(/<img src="prime-image-slot:(\\d+)" alt="PRIME_IMAGE_SLOT_\\d+">/g,(_,i)=>'<span class="prime-image-slot" data-image-index="'+i+'">Preparing educational illustration…</span>');
 return html;
}
function renderMath(root){if(!root||!window.renderMathInElement)return;try{window.renderMathInElement(root,{delimiters:[{left:'$',right:'$',display:true},{left:'\\\\[',right:'\\\\]',display:true},{left:'\\\\(',right:'\\\\)',display:false},{left:'(){const q=$('searchInput').value.trim().toLowerCase(),a=[100,200,300,400,500].filter(n=>!q||(String(n)+' level').includes(q));$('learnLevelGrid').innerHTML=a.map(n=>'<button class="level-card" data-level="'+n+'"><b>'+n+'</b><em>Level</em><span>Explore courses and detailed lessons</span></button>').join('')||'<div class="learn-status">No matching level.</div>';document.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>openLevel(Number(b.dataset.level)));}
function renderCourses(){const q=$('searchInput').value.trim().toLowerCase(),a=levelCourses.filter(c=>[c.code,c.title,c.description].join(' ').toLowerCase().includes(q));$('learnCourseHeading').textContent=currentLevel+' Level Courses';$('learnCourseCount').textContent=a.length+' courses';$('learnCourseGrid').innerHTML=a.length?a.map(c=>'<button class="material-card course-card" data-course="'+esc(c.id)+'"><span class="course-thumb">'+esc(String(c.code||'📘').slice(0,4))+'</span><span class="material-body"><span class="material-title">'+esc(c.code||c.title)+'</span><span class="material-meta"><span>'+esc(c.title||'')+'</span></span></span><span class="material-arrow">›</span></button>').join(''):'<div class="learn-status">No courses found for this level.</div>';document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>openCourse(b.dataset.course));}
function openLevel(n){currentLevel=n;selectedCourse=null;selectedTopic=null;levelCourses=courses.filter(c=>levelOf(c)===n);renderCourses();show('learnCourses');window.scrollTo(0,0);}
const topicCacheKey=c=>'primecbt_learn_topics_v1:'+String(c.id);
async function openCourse(id){selectedCourse=courses.find(c=>String(c.id)===String(id));if(!selectedCourse)return;selectedTopic=null;show('learnTopics');$('learnTopicHeading').textContent='Topics';$('learnTopicIntro').textContent=[selectedCourse.code,selectedCourse.title].filter(Boolean).join(' · ')+' — choose a topic to open its complete lesson.';const cached=localStorage.getItem(topicCacheKey(selectedCourse));if(cached){try{const v=JSON.parse(cached);topics=v.topics||[];departmentCourse=v.departmentCourse||null;renderTopics();}catch(_){$('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';}}else $('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';try{const [d,p]=await Promise.all([db.from('department_courses').select('id,course_id,course_code,course_title,level,department_key,department,semester').eq('course_id',selectedCourse.id),db.from('profiles').select('department').eq('id',user.id).maybeSingle()]);if(d.error)throw d.error;const rows=d.data||[],dept=String(p.data?.department||'').trim().toLowerCase();departmentCourse=rows.find(x=>String(x.department_key||x.department||'').trim().toLowerCase()===dept)||rows[0]||null;let fresh=[];if(departmentCourse){const t=await db.from('learning_topics').select('id,title,description,sort_order').eq('department_course_id',departmentCourse.id).eq('status','published').order('sort_order',{ascending:true});if(t.error)throw t.error;fresh=(t.data||[]).map(x=>({...x,source:'lesson'}));}if(!fresh.length){const old=await db.rpc('get_course_topics',{p_code:selectedCourse.code||selectedCourse.title});if(!old.error)fresh=(old.data||[]).map(x=>({id:x.topic_key,title:x.topic,description:(Number(x.question_count)||0)+' practice questions · complete lesson available',source:'practice'}));}topics=fresh;localStorage.setItem(topicCacheKey(selectedCourse),JSON.stringify({topics,departmentCourse}));renderTopics();}catch(e){if(!cached)$('learnTopicGrid').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load topics.')+'</div>';}}
function renderTopics(){const q=$('searchInput').value.trim().toLowerCase(),a=topics.filter(t=>(t.title+' '+(t.description||'')).toLowerCase().includes(q));$('learnTopicCount').textContent=a.length+' topics';$('learnTopicGrid').innerHTML=a.length?a.map((t,i)=>'<button class="material-card course-card learn-topic-card" data-topic="'+esc(t.id)+'"><span class="course-thumb">'+String(i+1).padStart(2,'0')+'</span><span class="material-body"><span class="material-title">'+esc(t.title)+'</span><span class="material-meta"><span>'+esc(t.description||'Open detailed lesson, examples and revision notes')+'</span></span></span><span class="material-arrow">›</span></button>').join(''):'<div class="learn-status">No topics have been published or registered for this course yet.</div>';document.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>openTopic(b.dataset.topic));}
function makeLessonParts(){
const base='Create a rigorous, detailed university-level teaching chapter for this exact course topic. Teach for genuine understanding, not a short summary. Explain technical terms, build ideas from foundations to advanced understanding, use clear Markdown headings, and never invent course-specific facts. Include relevant equations with units and derivations. Write every mathematical expression in valid LaTeX: use $...$ for inline mathematics and $...$ on separate lines for displayed equations, including fractions, powers, subscripts, roots, summations, matrices and reaction equations where appropriate. Never spell out a formula that should be typeset. Use proper Markdown tables with a header row and separator row for comparisons or structured data. When a genuine scientific, anatomical, biological, chemical, physical or process diagram would materially improve understanding, insert a marker in this exact format on its own line: [[PRIME_IMAGE: detailed visual description for a clean, accurate educational illustration]]. Use this only when a visual is genuinely useful, not for decoration; do not substitute ASCII art or a text description for an essential visual. Limit to two essential illustrations per complete lesson. Do not put text labels inside generated images; explain the visual in the surrounding lesson. Course: '+selectedCourse.code+' — '+selectedCourse.title+'. Academic level: '+currentLevel+' level. Topic: '+selectedTopic.title+'. Topic description: '+(selectedTopic.description||'Not supplied')+'.';
return [
{title:'1. Foundations and core concepts',prompt:base+'\n\nWrite section 1 only: learning objectives; prerequisite knowledge; context and importance; precise definitions; foundational principles; terminology; and a careful step-by-step explanation of the central concepts. Explain why each idea matters and how concepts connect. Give enough depth for a university student to learn this topic properly. End with a short bridge to the next section.'},
{title:'2. Detailed explanation, mechanisms and worked examples',prompt:base+'\n\nWrite section 2 only: cover the major subtopics, classifications, processes, structures, mechanisms and relationships in depth. Explain each step and cause/effect relationship. Include relevant equations, derivations, properly formatted Markdown comparison tables and at least two fully worked examples where appropriate. Show calculations and units using LaTeX display equations. Avoid repeating section 1; deepen and extend it.'},
{title:'3. Diagrams, applications and examination mastery',prompt:base+'\n\nWrite section 3 only: insert [[PRIME_IMAGE: ...]] markers for essential scientific diagrams, flowcharts or schematics; do not replace a genuinely necessary visual with ASCII art or a text-only description; practical, laboratory, field or real-world applications; common misconceptions and difficult points; examination-focused reasoning and likely question styles without claiming to know the lecturer’s paper; a thorough recap; and revision questions with answers and explanations. Be specific and educational. Avoid repeating earlier sections.'}
];
}
async function ai(messages,onChunk,learningPart){const r=await fetch('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({messages,learning_mode:true,learning_part:learningPart||null})});if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.error||'PRIME AI is unavailable.');}const reader=r.body.getReader(),decoder=new TextDecoder();let buf='',out='';while(true){const part=await reader.read();if(part.done)break;buf+=decoder.decode(part.value,{stream:true});const lines=buf.split('\n');buf=lines.pop()||'';for(const line of lines){if(!line.startsWith('data:'))continue;const raw=line.slice(5).trim();if(!raw||raw==='[DONE]')continue;try{const d=JSON.parse(raw),delta=d.choices?.[0]?.delta?.content||'';if(delta){out+=delta;if(onChunk)onChunk(out);}}catch(_){}}}return out;}
async function openTopic(id){
setLessonGenerating(false);
selectedTopic=topics.find(t=>String(t.id)===String(id));if(!selectedTopic)return;
lesson=null;lessonText='';lessonPreviewMode=false;chatHistory=[];answerText='';clearLearnPremiumLock();
$('learnChat').innerHTML='<p class="course-library-intro">Your tutor is ready. Ask anything about this lesson.</p>';
$('learnReaderHeading').textContent=selectedTopic.title;
$('learnReaderMeta').textContent=selectedCourse.code+' · '+currentLevel+' Level';
$('learnSummary').textContent='';show('learnReaderSection');
await refreshPremiumStatus();
if(selectedTopic.source==='lesson'){
try{
const r=await db.rpc('get_learning_lesson',{p_topic_id:selectedTopic.id});
if(r.error)throw r.error;
if(r.data){
lesson=r.data;lessonPreviewMode=lesson.is_premium_locked===true;lessonText=lesson.content||'';
$('learnReaderHeading').textContent=lesson.title||selectedTopic.title;
$('learnReaderMeta').textContent=(lesson.estimated_minutes||5)+' min read';
$('learnSummary').textContent=lesson.summary||'';
if(lessonText)renderLesson();
if(lesson.is_premium_locked)showLearnPremiumLock();
const [saved]=await Promise.all([
db.from('learning_progress').select('last_position,completed').eq('user_id',user.id).eq('lesson_id',lesson.id).maybeSingle(),
loadBookmark()
]);
if(saved.data){
const ratio=Number(saved.data.last_position||0);
requestAnimationFrame(()=>{$('learnReader').scrollTop=ratio*Math.max(0,$('learnReader').scrollHeight-$('learnReader').clientHeight);updateProgress();});
$('learnProgressLabel').textContent=saved.data.completed?'Lesson completed ✓':'Reading progress restored.';
}
if(lessonText)return;
}
}catch(e){console.warn('Published lesson lookup:',e.message);}
}
if(!canUseLearnFeature('learn_full_lessons')){
try{await generateLessonPreview();showLearnPremiumLock();}
catch(e){setLessonGenerating(false);$('learnReader').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load the free lesson preview.')+'</div>';showLearnPremiumLock();}
updateProgress();return;
}
const cached=localStorage.getItem(cacheKey(selectedCourse.code,selectedTopic.title));
if(cached){lessonText=cached;renderLesson();updateProgress();return;}
await generateLesson();updateProgress();
}
async function generateLessonPreview(){
const prompt='You are PRIME-CBT, a university learning tutor. Create a useful FREE INTRODUCTORY PREVIEW for the following topic, not the complete lesson. Explain the topic purpose, provide a clear introduction, define the most essential terms, explain one foundational concept and give one short illustrative example. Keep it self-contained and valuable, but do not include the full syllabus coverage, advanced mechanisms, multiple worked examples, full revision notes or examination mastery section. End naturally and make clear that this is an introduction. Course: '+selectedCourse.code+' — '+selectedCourse.title+'. Level: '+currentLevel+'. Topic: '+selectedTopic.title+'. Description: '+(selectedTopic.description||'Not supplied')+'.';
setLessonGenerating(true,'Preparing your free topic introduction');
const out=await ai([{role:'user',content:prompt}],null,'lesson_preview');
if(!out.trim())throw new Error('The lesson preview was empty. Please try again.');
setLessonGenerating(false);
lessonText=out;lessonPreviewMode=true;renderLesson();$('learnProgressLabel').textContent='Free introductory preview · unlock Premium for the complete lesson.';
}
async function generateLesson(){
lessonPreviewMode=false;lessonText='';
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
function updateProgress(){const el=$('learnReader');if(!el||!lessonText)return;const pct=Math.round(100*el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight));$('learnProgressPercent').textContent=pct+'%';localStorage.setItem(progressKey(),String(pct));}
async function loadBookmark(){bookmarked=false;if(lesson?.id){const r=await db.from('learning_bookmarks').select('lesson_id').eq('user_id',user.id).eq('lesson_id',lesson.id).maybeSingle();bookmarked=!!r.data;}$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';}
async function saveProgress(done){if(lesson?.id){const el=$('learnReader'),ratio=done?1:Math.max(0,Math.min(1,el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight)));const r=await db.from('learning_progress').upsert({user_id:user.id,lesson_id:lesson.id,last_position:ratio,completed:!!done,last_opened_at:new Date().toISOString(),updated_at:new Date().toISOString(),completed_at:done?new Date().toISOString():null},{onConflict:'user_id,lesson_id'});if(r.error)console.warn('Learning progress sync:',r.error.message);}$('learnProgressLabel').textContent=done?'Lesson completed ✓':'Reading progress saved';if(done)$('learnProgressPercent').textContent='100%';}
let speechChunks=[],speechIndex=0,speechActive=false;
function speechClean(value){const node=document.createElement('div');node.innerHTML=String(value||'').replace(/<[^>]+>/g,' ');return (node.textContent||node.innerText||'').replace(/[#*_>|~]/g,' ').replace(/\$[^$]+\$/g,' ').replace(/\s+/g,' ').trim();}
function splitSpeech(text,max=190){const sentences=text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[text],out=[];let part='';for(const sentence of sentences){for(const word of sentence.trim().split(/\s+/)){if(!word)continue;if((part+' '+word).trim().length>max&&part){out.push(part.trim());part=word;}else part+=(part?' ':'')+word;}}if(part.trim())out.push(part.trim());return out;}
function speak(t){const text=speechClean(t);if(!text){$('learnProgressLabel').textContent='There is no lesson text available to read yet.';return;}if(!('speechSynthesis'in window)||!window.SpeechSynthesisUtterance){$('learnProgressLabel').textContent='Text-to-speech is not supported by this browser.';return;}const synth=window.speechSynthesis;synth.cancel();speechChunks=splitSpeech(text);speechIndex=0;speechActive=true;$('learnProgressLabel').textContent='Preparing audio…';const voices=synth.getVoices();const voice=voices.find(v=>/^en-NG/i.test(v.lang))||voices.find(v=>/^en-GB/i.test(v.lang))||voices.find(v=>/^en-US/i.test(v.lang))||voices.find(v=>/^en/i.test(v.lang))||null;const playNext=()=>{if(!speechActive||speechIndex>=speechChunks.length){speechActive=false;$('learnProgressLabel').textContent='Audio finished.';return;}const utterance=new SpeechSynthesisUtterance(speechChunks[speechIndex++]);utterance.lang=voice?.lang||'en-GB';if(voice)utterance.voice=voice;utterance.rate=0.96;utterance.pitch=1;utterance.onend=()=>{if(speechActive)playNext();};utterance.onerror=e=>{speechActive=false;$('learnProgressLabel').textContent='Audio playback stopped: '+(e.error||'speech error')+'. Tap Listen to try again.';};synth.speak(utterance);};if(!voices.length){const start=()=>{synth.removeEventListener?.('voiceschanged',start);if(speechActive)playNext();};synth.addEventListener?.('voiceschanged',start);setTimeout(()=>{if(speechActive&&speechIndex===0){synth.removeEventListener?.('voiceschanged',start);playNext();}},700);}else playNext();}
$('learnListen').onclick=()=>{if(learnPremiumActive()&&!lessonPreviewMode&&!canUseLearnFeature('learn_audio_learning')){showLearnPremiumLock();$('learnProgressLabel').textContent='Full lesson audio is a PRIME Premium feature.';return;}speak(lessonText);};$('learnPause').onclick=()=>{if(window.speechSynthesis){if(window.speechSynthesis.paused)window.speechSynthesis.resume();else if(window.speechSynthesis.speaking)window.speechSynthesis.pause();}};$('learnStop').onclick=()=>{speechActive=false;speechChunks=[];speechIndex=0;if(window.speechSynthesis)window.speechSynthesis.cancel();$('learnProgressLabel').textContent='Audio stopped.';};$('learnSpeakAnswer').onclick=()=>speak(answerText);
$('learnBookmark').onclick=async()=>{if(!lesson?.id){alert('Bookmarks are available for published lessons. This generated lesson is already saved on this device.');return;}if(bookmarked){const r=await db.from('learning_bookmarks').delete().eq('user_id',user.id).eq('lesson_id',lesson.id);if(r.error)return alert(r.error.message);bookmarked=false;}else{const r=await db.from('learning_bookmarks').insert({user_id:user.id,lesson_id:lesson.id});if(r.error)return alert(r.error.message);bookmarked=true;}$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';};
$('learnDone').onclick=()=>saveProgress(true);$('learnReader').addEventListener('scroll',()=>{clearTimeout(progressTimer);progressTimer=setTimeout(()=>{updateProgress();saveProgress(false);},850);});
$('learnAskForm').addEventListener('submit',async e=>{e.preventDefault();const q=$('learnQuestion').value.trim();if(!q)return;if(!lessonText){$('learnChat').innerHTML='<div class="learn-status">Open or generate the lesson first.</div>';return;}const b=$('learnAskButton');b.disabled=true;b.textContent='Thinking…';const prompt='You are Ask PRIME AI, a patient and highly capable university tutor. Teach accurately and in depth. Treat the supplied lesson as the primary source. Explain in plain language first, then build to university-level depth. Use step-by-step explanations, worked examples, analogies, equations or tables when useful. Answer follow-up questions using conversation context. Correct misconceptions gently. Do not merely repeat the lesson. If the lesson lacks information, say so rather than inventing course-specific facts. COURSE: '+selectedCourse.code+' — '+selectedCourse.title+'. LEVEL: '+currentLevel+'. TOPIC: '+selectedTopic.title+'. LESSON CONTEXT:\n'+lessonText.slice(0,18000)+'\nSTUDENT QUESTION: '+q;chatHistory.push({role:'user',content:prompt});$('learnChat').innerHTML+='<div class="learn-chat-message user"><b>You</b>'+esc(q)+'</div><section class="learn-ai-answer-card" id="learnPending" aria-live="polite"><div class="learn-ai-answer-heading"><b>PRIME AI RESPONSE</b><span class="learn-ai-live-dot">●</span></div><div class="learn-ai-answer-content">Thinking…</div></section>';try{const out=await ai(chatHistory,part=>{const p=$('learnPending');if(p){const body=p.querySelector('.learn-ai-answer-content');if(body)body.innerHTML=markdown(part);renderMath(body);}},'ask_prime_ai');if(!out.trim())throw new Error('No answer returned.');answerText=out;chatHistory.push({role:'assistant',content:out});const p=$('learnPending');if(p){const body=p.querySelector('.learn-ai-answer-content');if(body)body.innerHTML=markdown(out);renderMath(body);}$('learnQuestion').value='';}catch(err){const p=$('learnPending');if(p){p.classList.add('is-error');const body=p.querySelector('.learn-ai-answer-content');if(body)body.textContent=err.message||'Could not reach PRIME AI.';}chatHistory.pop();}finally{b.disabled=false;b.textContent='Ask PRIME AI';}});
$('learnClearChat').onclick=()=>{chatHistory=[];answerText='';$('learnChat').innerHTML='<p class="course-library-intro">Conversation cleared. Ask another question about this lesson.</p>';};
$('learnBackLevels').onclick=()=>{selectedCourse=null;selectedTopic=null;show('learnLevels');renderLevels();};$('learnBackCourses').onclick=()=>{selectedTopic=null;show('learnCourses');renderCourses();};$('learnBackTopics').onclick=()=>{show('learnTopics');renderTopics();};
$('searchInput').addEventListener('input',()=>{if(!$('learnCourses').hidden)renderCourses();else if(!$('learnTopics').hidden)renderTopics();else if(!$('learnLevels').hidden)renderLevels();});
async function init(){const x=await db.auth.getSession();session=x.data.session;if(!session){location.replace('auth.html?mode=login&next=materials.html');return;}user=session.user;await refreshPremiumStatus();const r=await db.from('courses').select('id,title,code,description').order('code',{ascending:true});if(r.error)throw r.error;courses=r.data||[];renderLevels();const params=new URLSearchParams(location.search);const requestedLevel=Number(params.get('level'));if([100,200,300,400,500].includes(requestedLevel))currentLevel=requestedLevel;const courseId=params.get('courseId'),topicId=params.get('topicId'),requestedPage=params.get('learnPage');if(courseId){const c=courses.find(v=>String(v.id)===String(courseId));if(c){openLevel(levelOf(c)||currentLevel);await openCourse(c.id);if(topicId)await openTopic(topicId);else if(requestedPage==='courses'){show('learnCourses');renderCourses();}else if(requestedPage==='topics'){show('learnTopics');renderTopics();}return;}}if(requestedPage==='levels'||!requestedPage){show('learnLevels');return;}openLevel(currentLevel);if(requestedPage==='levels'){show('learnLevels');return;}show('learnCourses');}
try{await init();}catch(e){$('learnLevelGrid').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load PRIME Learn.')+'</div>';}
})();,right:'(){const q=$('searchInput').value.trim().toLowerCase(),a=[100,200,300,400,500].filter(n=>!q||(String(n)+' level').includes(q));$('learnLevelGrid').innerHTML=a.map(n=>'<button class="level-card" data-level="'+n+'"><b>'+n+'</b><em>Level</em><span>Explore courses and detailed lessons</span></button>').join('')||'<div class="learn-status">No matching level.</div>';document.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>openLevel(Number(b.dataset.level)));}
function renderCourses(){const q=$('searchInput').value.trim().toLowerCase(),a=levelCourses.filter(c=>[c.code,c.title,c.description].join(' ').toLowerCase().includes(q));$('learnCourseHeading').textContent=currentLevel+' Level Courses';$('learnCourseCount').textContent=a.length+' courses';$('learnCourseGrid').innerHTML=a.length?a.map(c=>'<button class="material-card course-card" data-course="'+esc(c.id)+'"><span class="course-thumb">'+esc(String(c.code||'📘').slice(0,4))+'</span><span class="material-body"><span class="material-title">'+esc(c.code||c.title)+'</span><span class="material-meta"><span>'+esc(c.title||'')+'</span></span></span><span class="material-arrow">›</span></button>').join(''):'<div class="learn-status">No courses found for this level.</div>';document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>openCourse(b.dataset.course));}
function openLevel(n){currentLevel=n;selectedCourse=null;selectedTopic=null;levelCourses=courses.filter(c=>levelOf(c)===n);renderCourses();show('learnCourses');window.scrollTo(0,0);}
const topicCacheKey=c=>'primecbt_learn_topics_v1:'+String(c.id);
async function openCourse(id){selectedCourse=courses.find(c=>String(c.id)===String(id));if(!selectedCourse)return;selectedTopic=null;show('learnTopics');$('learnTopicHeading').textContent='Topics';$('learnTopicIntro').textContent=[selectedCourse.code,selectedCourse.title].filter(Boolean).join(' · ')+' — choose a topic to open its complete lesson.';const cached=localStorage.getItem(topicCacheKey(selectedCourse));if(cached){try{const v=JSON.parse(cached);topics=v.topics||[];departmentCourse=v.departmentCourse||null;renderTopics();}catch(_){$('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';}}else $('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';try{const [d,p]=await Promise.all([db.from('department_courses').select('id,course_id,course_code,course_title,level,department_key,department,semester').eq('course_id',selectedCourse.id),db.from('profiles').select('department').eq('id',user.id).maybeSingle()]);if(d.error)throw d.error;const rows=d.data||[],dept=String(p.data?.department||'').trim().toLowerCase();departmentCourse=rows.find(x=>String(x.department_key||x.department||'').trim().toLowerCase()===dept)||rows[0]||null;let fresh=[];if(departmentCourse){const t=await db.from('learning_topics').select('id,title,description,sort_order').eq('department_course_id',departmentCourse.id).eq('status','published').order('sort_order',{ascending:true});if(t.error)throw t.error;fresh=(t.data||[]).map(x=>({...x,source:'lesson'}));}if(!fresh.length){const old=await db.rpc('get_course_topics',{p_code:selectedCourse.code||selectedCourse.title});if(!old.error)fresh=(old.data||[]).map(x=>({id:x.topic_key,title:x.topic,description:(Number(x.question_count)||0)+' practice questions · complete lesson available',source:'practice'}));}topics=fresh;localStorage.setItem(topicCacheKey(selectedCourse),JSON.stringify({topics,departmentCourse}));renderTopics();}catch(e){if(!cached)$('learnTopicGrid').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load topics.')+'</div>';}}
function renderTopics(){const q=$('searchInput').value.trim().toLowerCase(),a=topics.filter(t=>(t.title+' '+(t.description||'')).toLowerCase().includes(q));$('learnTopicCount').textContent=a.length+' topics';$('learnTopicGrid').innerHTML=a.length?a.map((t,i)=>'<button class="material-card course-card learn-topic-card" data-topic="'+esc(t.id)+'"><span class="course-thumb">'+String(i+1).padStart(2,'0')+'</span><span class="material-body"><span class="material-title">'+esc(t.title)+'</span><span class="material-meta"><span>'+esc(t.description||'Open detailed lesson, examples and revision notes')+'</span></span></span><span class="material-arrow">›</span></button>').join(''):'<div class="learn-status">No topics have been published or registered for this course yet.</div>';document.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>openTopic(b.dataset.topic));}
function makeLessonParts(){
const base='Create a rigorous, detailed university-level teaching chapter for this exact course topic. Teach for genuine understanding, not a short summary. Explain technical terms, build ideas from foundations to advanced understanding, use clear Markdown headings, and never invent course-specific facts. Include relevant equations with units and derivations. Use realistic examples. Course: '+selectedCourse.code+' — '+selectedCourse.title+'. Academic level: '+currentLevel+' level. Topic: '+selectedTopic.title+'. Topic description: '+(selectedTopic.description||'Not supplied')+'.';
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
lesson=null;lessonText='';lessonPreviewMode=false;chatHistory=[];answerText='';clearLearnPremiumLock();
$('learnChat').innerHTML='<p class="course-library-intro">Your tutor is ready. Ask anything about this lesson.</p>';
$('learnReaderHeading').textContent=selectedTopic.title;
$('learnReaderMeta').textContent=selectedCourse.code+' · '+currentLevel+' Level';
$('learnSummary').textContent='';show('learnReaderSection');
await refreshPremiumStatus();
if(selectedTopic.source==='lesson'){
try{
const r=await db.rpc('get_learning_lesson',{p_topic_id:selectedTopic.id});
if(r.error)throw r.error;
if(r.data){
lesson=r.data;lessonPreviewMode=lesson.is_premium_locked===true;lessonText=lesson.content||'';
$('learnReaderHeading').textContent=lesson.title||selectedTopic.title;
$('learnReaderMeta').textContent=(lesson.estimated_minutes||5)+' min read';
$('learnSummary').textContent=lesson.summary||'';
if(lessonText)renderLesson();
if(lesson.is_premium_locked)showLearnPremiumLock();
const [saved]=await Promise.all([
db.from('learning_progress').select('last_position,completed').eq('user_id',user.id).eq('lesson_id',lesson.id).maybeSingle(),
loadBookmark()
]);
if(saved.data){
const ratio=Number(saved.data.last_position||0);
requestAnimationFrame(()=>{$('learnReader').scrollTop=ratio*Math.max(0,$('learnReader').scrollHeight-$('learnReader').clientHeight);updateProgress();});
$('learnProgressLabel').textContent=saved.data.completed?'Lesson completed ✓':'Reading progress restored.';
}
if(lessonText)return;
}
}catch(e){console.warn('Published lesson lookup:',e.message);}
}
if(!canUseLearnFeature('learn_full_lessons')){
try{await generateLessonPreview();showLearnPremiumLock();}
catch(e){setLessonGenerating(false);$('learnReader').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load the free lesson preview.')+'</div>';showLearnPremiumLock();}
updateProgress();return;
}
const cached=localStorage.getItem(cacheKey(selectedCourse.code,selectedTopic.title));
if(cached){lessonText=cached;renderLesson();updateProgress();return;}
await generateLesson();updateProgress();
}
async function generateLessonPreview(){
const prompt='You are PRIME-CBT, a university learning tutor. Create a useful FREE INTRODUCTORY PREVIEW for the following topic, not the complete lesson. Explain the topic purpose, provide a clear introduction, define the most essential terms, explain one foundational concept and give one short illustrative example. Keep it self-contained and valuable, but do not include the full syllabus coverage, advanced mechanisms, multiple worked examples, full revision notes or examination mastery section. End naturally and make clear that this is an introduction. Course: '+selectedCourse.code+' — '+selectedCourse.title+'. Level: '+currentLevel+'. Topic: '+selectedTopic.title+'. Description: '+(selectedTopic.description||'Not supplied')+'.';
setLessonGenerating(true,'Preparing your free topic introduction');
const out=await ai([{role:'user',content:prompt}],null,'lesson_preview');
if(!out.trim())throw new Error('The lesson preview was empty. Please try again.');
setLessonGenerating(false);
lessonText=out;lessonPreviewMode=true;renderLesson();$('learnProgressLabel').textContent='Free introductory preview · unlock Premium for the complete lesson.';
}
async function generateLesson(){
lessonPreviewMode=false;lessonText='';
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
if(rendered)$('learnReader').innerHTML=markdown(rendered);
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
function renderLesson(){$('learnReader').innerHTML=markdown(lessonText);$('learnReader').scrollTop=0;$('learnProgressLabel').textContent=lesson?.id?'Reading progress syncs to your account.':'Lesson cached on this device.';const local=Number(localStorage.getItem(progressKey())||0);if(local>0)requestAnimationFrame(()=>{$('learnReader').scrollTop=local/100*Math.max(0,$('learnReader').scrollHeight-$('learnReader').clientHeight);updateProgress();});updateProgress();}
function progressKey(){return 'primecbt_learn_progress:'+cacheKey(selectedCourse?.code,selectedTopic?.title);}
function updateProgress(){const el=$('learnReader');if(!el||!lessonText)return;const pct=Math.round(100*el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight));$('learnProgressPercent').textContent=pct+'%';localStorage.setItem(progressKey(),String(pct));}
async function loadBookmark(){bookmarked=false;if(lesson?.id){const r=await db.from('learning_bookmarks').select('lesson_id').eq('user_id',user.id).eq('lesson_id',lesson.id).maybeSingle();bookmarked=!!r.data;}$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';}
async function saveProgress(done){if(lesson?.id){const el=$('learnReader'),ratio=done?1:Math.max(0,Math.min(1,el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight)));const r=await db.from('learning_progress').upsert({user_id:user.id,lesson_id:lesson.id,last_position:ratio,completed:!!done,last_opened_at:new Date().toISOString(),updated_at:new Date().toISOString(),completed_at:done?new Date().toISOString():null},{onConflict:'user_id,lesson_id'});if(r.error)console.warn('Learning progress sync:',r.error.message);}$('learnProgressLabel').textContent=done?'Lesson completed ✓':'Reading progress saved';if(done)$('learnProgressPercent').textContent='100%';}
let speechChunks=[],speechIndex=0,speechActive=false;
function speechClean(value){const node=document.createElement('div');node.innerHTML=String(value||'').replace(/<[^>]+>/g,' ');return (node.textContent||node.innerText||'').replace(/[#*_>|~]/g,' ').replace(/\$[^$]+\$/g,' ').replace(/\s+/g,' ').trim();}
function splitSpeech(text,max=190){const sentences=text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[text],out=[];let part='';for(const sentence of sentences){for(const word of sentence.trim().split(/\s+/)){if(!word)continue;if((part+' '+word).trim().length>max&&part){out.push(part.trim());part=word;}else part+=(part?' ':'')+word;}}if(part.trim())out.push(part.trim());return out;}
function speak(t){const text=speechClean(t);if(!text){$('learnProgressLabel').textContent='There is no lesson text available to read yet.';return;}if(!('speechSynthesis'in window)||!window.SpeechSynthesisUtterance){$('learnProgressLabel').textContent='Text-to-speech is not supported by this browser.';return;}const synth=window.speechSynthesis;synth.cancel();speechChunks=splitSpeech(text);speechIndex=0;speechActive=true;$('learnProgressLabel').textContent='Preparing audio…';const voices=synth.getVoices();const voice=voices.find(v=>/^en-NG/i.test(v.lang))||voices.find(v=>/^en-GB/i.test(v.lang))||voices.find(v=>/^en-US/i.test(v.lang))||voices.find(v=>/^en/i.test(v.lang))||null;const playNext=()=>{if(!speechActive||speechIndex>=speechChunks.length){speechActive=false;$('learnProgressLabel').textContent='Audio finished.';return;}const utterance=new SpeechSynthesisUtterance(speechChunks[speechIndex++]);utterance.lang=voice?.lang||'en-GB';if(voice)utterance.voice=voice;utterance.rate=0.96;utterance.pitch=1;utterance.onend=()=>{if(speechActive)playNext();};utterance.onerror=e=>{speechActive=false;$('learnProgressLabel').textContent='Audio playback stopped: '+(e.error||'speech error')+'. Tap Listen to try again.';};synth.speak(utterance);};if(!voices.length){const start=()=>{synth.removeEventListener?.('voiceschanged',start);if(speechActive)playNext();};synth.addEventListener?.('voiceschanged',start);setTimeout(()=>{if(speechActive&&speechIndex===0){synth.removeEventListener?.('voiceschanged',start);playNext();}},700);}else playNext();}
$('learnListen').onclick=()=>{if(learnPremiumActive()&&!lessonPreviewMode&&!canUseLearnFeature('learn_audio_learning')){showLearnPremiumLock();$('learnProgressLabel').textContent='Full lesson audio is a PRIME Premium feature.';return;}speak(lessonText);};$('learnPause').onclick=()=>{if(window.speechSynthesis){if(window.speechSynthesis.paused)window.speechSynthesis.resume();else if(window.speechSynthesis.speaking)window.speechSynthesis.pause();}};$('learnStop').onclick=()=>{speechActive=false;speechChunks=[];speechIndex=0;if(window.speechSynthesis)window.speechSynthesis.cancel();$('learnProgressLabel').textContent='Audio stopped.';};$('learnSpeakAnswer').onclick=()=>speak(answerText);
$('learnBookmark').onclick=async()=>{if(!lesson?.id){alert('Bookmarks are available for published lessons. This generated lesson is already saved on this device.');return;}if(bookmarked){const r=await db.from('learning_bookmarks').delete().eq('user_id',user.id).eq('lesson_id',lesson.id);if(r.error)return alert(r.error.message);bookmarked=false;}else{const r=await db.from('learning_bookmarks').insert({user_id:user.id,lesson_id:lesson.id});if(r.error)return alert(r.error.message);bookmarked=true;}$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';};
$('learnDone').onclick=()=>saveProgress(true);$('learnReader').addEventListener('scroll',()=>{clearTimeout(progressTimer);progressTimer=setTimeout(()=>{updateProgress();saveProgress(false);},850);});
$('learnAskForm').addEventListener('submit',async e=>{e.preventDefault();const q=$('learnQuestion').value.trim();if(!q)return;if(!lessonText){$('learnChat').innerHTML='<div class="learn-status">Open or generate the lesson first.</div>';return;}const b=$('learnAskButton');b.disabled=true;b.textContent='Thinking…';const prompt='You are Ask PRIME AI, a patient and highly capable university tutor. Teach accurately and in depth. Treat the supplied lesson as the primary source. Explain in plain language first, then build to university-level depth. Use step-by-step explanations, worked examples, analogies, equations or tables when useful. Answer follow-up questions using conversation context. Correct misconceptions gently. Do not merely repeat the lesson. If the lesson lacks information, say so rather than inventing course-specific facts. COURSE: '+selectedCourse.code+' — '+selectedCourse.title+'. LEVEL: '+currentLevel+'. TOPIC: '+selectedTopic.title+'. LESSON CONTEXT:\n'+lessonText.slice(0,18000)+'\nSTUDENT QUESTION: '+q;chatHistory.push({role:'user',content:prompt});$('learnChat').innerHTML+='<div class="learn-chat-message user"><b>You</b>'+esc(q)+'</div><section class="learn-ai-answer-card" id="learnPending" aria-live="polite"><div class="learn-ai-answer-heading"><b>PRIME AI RESPONSE</b><span class="learn-ai-live-dot">●</span></div><div class="learn-ai-answer-content">Thinking…</div></section>';try{const out=await ai(chatHistory,part=>{const p=$('learnPending');if(p){const body=p.querySelector('.learn-ai-answer-content');if(body)body.innerHTML=markdown(part);}},'ask_prime_ai');if(!out.trim())throw new Error('No answer returned.');answerText=out;chatHistory.push({role:'assistant',content:out});const p=$('learnPending');if(p){const body=p.querySelector('.learn-ai-answer-content');if(body)body.innerHTML=markdown(out);}$('learnQuestion').value='';}catch(err){const p=$('learnPending');if(p){p.classList.add('is-error');const body=p.querySelector('.learn-ai-answer-content');if(body)body.textContent=err.message||'Could not reach PRIME AI.';}chatHistory.pop();}finally{b.disabled=false;b.textContent='Ask PRIME AI';}});
$('learnClearChat').onclick=()=>{chatHistory=[];answerText='';$('learnChat').innerHTML='<p class="course-library-intro">Conversation cleared. Ask another question about this lesson.</p>';};
$('learnBackLevels').onclick=()=>{selectedCourse=null;selectedTopic=null;show('learnLevels');renderLevels();};$('learnBackCourses').onclick=()=>{selectedTopic=null;show('learnCourses');renderCourses();};$('learnBackTopics').onclick=()=>{show('learnTopics');renderTopics();};
$('searchInput').addEventListener('input',()=>{if(!$('learnCourses').hidden)renderCourses();else if(!$('learnTopics').hidden)renderTopics();else if(!$('learnLevels').hidden)renderLevels();});
async function init(){const x=await db.auth.getSession();session=x.data.session;if(!session){location.replace('auth.html?mode=login&next=materials.html');return;}user=session.user;await refreshPremiumStatus();const r=await db.from('courses').select('id,title,code,description').order('code',{ascending:true});if(r.error)throw r.error;courses=r.data||[];renderLevels();const params=new URLSearchParams(location.search);const requestedLevel=Number(params.get('level'));if([100,200,300,400,500].includes(requestedLevel))currentLevel=requestedLevel;const courseId=params.get('courseId'),topicId=params.get('topicId'),requestedPage=params.get('learnPage');if(courseId){const c=courses.find(v=>String(v.id)===String(courseId));if(c){openLevel(levelOf(c)||currentLevel);await openCourse(c.id);if(topicId)await openTopic(topicId);else if(requestedPage==='courses'){show('learnCourses');renderCourses();}else if(requestedPage==='topics'){show('learnTopics');renderTopics();}return;}}if(requestedPage==='levels'||!requestedPage){show('learnLevels');return;}openLevel(currentLevel);if(requestedPage==='levels'){show('learnLevels');return;}show('learnCourses');}
try{await init();}catch(e){$('learnLevelGrid').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load PRIME Learn.')+'</div>';}
})();,display:false}],throwOnError:false,strict:'ignore',ignoredTags:['script','noscript','style','textarea','pre','code']});}catch(e){console.warn('Math rendering:',e.message);}}
async function generateLessonImages(root){
 const prompts=window.__primeLessonImagePrompts||[],slots=root?.querySelectorAll('.prime-image-slot')||[];
 await Promise.all([...slots].map(async slot=>{
  const prompt=prompts[Number(slot.dataset.imageIndex)];
  if(!prompt)return;
  try{
   const r=await fetch('/api/lesson-image',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({prompt})});
   const data=await r.json();if(!r.ok||!data.image)throw new Error(data.error||'Image generation unavailable.');
   const img=document.createElement('img');img.src=data.image;img.alt='Educational illustration';img.loading='lazy';img.className='learn-generated-image';
   const figure=document.createElement('figure');figure.className='learn-generated-figure';figure.appendChild(img);slot.replaceWith(figure);
  }catch(e){slot.textContent='This illustration could not be generated right now.';slot.classList.add('is-unavailable');console.warn('Lesson illustration:',e.message);}
 }));
}
function renderLevels(){const q=$('searchInput').value.trim().toLowerCase(),a=[100,200,300,400,500].filter(n=>!q||(String(n)+' level').includes(q));$('learnLevelGrid').innerHTML=a.map(n=>'<button class="level-card" data-level="'+n+'"><b>'+n+'</b><em>Level</em><span>Explore courses and detailed lessons</span></button>').join('')||'<div class="learn-status">No matching level.</div>';document.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>openLevel(Number(b.dataset.level)));}
function renderCourses(){const q=$('searchInput').value.trim().toLowerCase(),a=levelCourses.filter(c=>[c.code,c.title,c.description].join(' ').toLowerCase().includes(q));$('learnCourseHeading').textContent=currentLevel+' Level Courses';$('learnCourseCount').textContent=a.length+' courses';$('learnCourseGrid').innerHTML=a.length?a.map(c=>'<button class="material-card course-card" data-course="'+esc(c.id)+'"><span class="course-thumb">'+esc(String(c.code||'📘').slice(0,4))+'</span><span class="material-body"><span class="material-title">'+esc(c.code||c.title)+'</span><span class="material-meta"><span>'+esc(c.title||'')+'</span></span></span><span class="material-arrow">›</span></button>').join(''):'<div class="learn-status">No courses found for this level.</div>';document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>openCourse(b.dataset.course));}
function openLevel(n){currentLevel=n;selectedCourse=null;selectedTopic=null;levelCourses=courses.filter(c=>levelOf(c)===n);renderCourses();show('learnCourses');window.scrollTo(0,0);}
const topicCacheKey=c=>'primecbt_learn_topics_v1:'+String(c.id);
async function openCourse(id){selectedCourse=courses.find(c=>String(c.id)===String(id));if(!selectedCourse)return;selectedTopic=null;show('learnTopics');$('learnTopicHeading').textContent='Topics';$('learnTopicIntro').textContent=[selectedCourse.code,selectedCourse.title].filter(Boolean).join(' · ')+' — choose a topic to open its complete lesson.';const cached=localStorage.getItem(topicCacheKey(selectedCourse));if(cached){try{const v=JSON.parse(cached);topics=v.topics||[];departmentCourse=v.departmentCourse||null;renderTopics();}catch(_){$('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';}}else $('learnTopicGrid').innerHTML='<div class="learn-status">Loading topics…</div>';try{const [d,p]=await Promise.all([db.from('department_courses').select('id,course_id,course_code,course_title,level,department_key,department,semester').eq('course_id',selectedCourse.id),db.from('profiles').select('department').eq('id',user.id).maybeSingle()]);if(d.error)throw d.error;const rows=d.data||[],dept=String(p.data?.department||'').trim().toLowerCase();departmentCourse=rows.find(x=>String(x.department_key||x.department||'').trim().toLowerCase()===dept)||rows[0]||null;let fresh=[];if(departmentCourse){const t=await db.from('learning_topics').select('id,title,description,sort_order').eq('department_course_id',departmentCourse.id).eq('status','published').order('sort_order',{ascending:true});if(t.error)throw t.error;fresh=(t.data||[]).map(x=>({...x,source:'lesson'}));}if(!fresh.length){const old=await db.rpc('get_course_topics',{p_code:selectedCourse.code||selectedCourse.title});if(!old.error)fresh=(old.data||[]).map(x=>({id:x.topic_key,title:x.topic,description:(Number(x.question_count)||0)+' practice questions · complete lesson available',source:'practice'}));}topics=fresh;localStorage.setItem(topicCacheKey(selectedCourse),JSON.stringify({topics,departmentCourse}));renderTopics();}catch(e){if(!cached)$('learnTopicGrid').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load topics.')+'</div>';}}
function renderTopics(){const q=$('searchInput').value.trim().toLowerCase(),a=topics.filter(t=>(t.title+' '+(t.description||'')).toLowerCase().includes(q));$('learnTopicCount').textContent=a.length+' topics';$('learnTopicGrid').innerHTML=a.length?a.map((t,i)=>'<button class="material-card course-card learn-topic-card" data-topic="'+esc(t.id)+'"><span class="course-thumb">'+String(i+1).padStart(2,'0')+'</span><span class="material-body"><span class="material-title">'+esc(t.title)+'</span><span class="material-meta"><span>'+esc(t.description||'Open detailed lesson, examples and revision notes')+'</span></span></span><span class="material-arrow">›</span></button>').join(''):'<div class="learn-status">No topics have been published or registered for this course yet.</div>';document.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>openTopic(b.dataset.topic));}
function makeLessonParts(){
const base='Create a rigorous, detailed university-level teaching chapter for this exact course topic. Teach for genuine understanding, not a short summary. Explain technical terms, build ideas from foundations to advanced understanding, use clear Markdown headings, and never invent course-specific facts. Include relevant equations with units and derivations. Use realistic examples. Course: '+selectedCourse.code+' — '+selectedCourse.title+'. Academic level: '+currentLevel+' level. Topic: '+selectedTopic.title+'. Topic description: '+(selectedTopic.description||'Not supplied')+'.';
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
lesson=null;lessonText='';lessonPreviewMode=false;chatHistory=[];answerText='';clearLearnPremiumLock();
$('learnChat').innerHTML='<p class="course-library-intro">Your tutor is ready. Ask anything about this lesson.</p>';
$('learnReaderHeading').textContent=selectedTopic.title;
$('learnReaderMeta').textContent=selectedCourse.code+' · '+currentLevel+' Level';
$('learnSummary').textContent='';show('learnReaderSection');
await refreshPremiumStatus();
if(selectedTopic.source==='lesson'){
try{
const r=await db.rpc('get_learning_lesson',{p_topic_id:selectedTopic.id});
if(r.error)throw r.error;
if(r.data){
lesson=r.data;lessonPreviewMode=lesson.is_premium_locked===true;lessonText=lesson.content||'';
$('learnReaderHeading').textContent=lesson.title||selectedTopic.title;
$('learnReaderMeta').textContent=(lesson.estimated_minutes||5)+' min read';
$('learnSummary').textContent=lesson.summary||'';
if(lessonText)renderLesson();
if(lesson.is_premium_locked)showLearnPremiumLock();
const [saved]=await Promise.all([
db.from('learning_progress').select('last_position,completed').eq('user_id',user.id).eq('lesson_id',lesson.id).maybeSingle(),
loadBookmark()
]);
if(saved.data){
const ratio=Number(saved.data.last_position||0);
requestAnimationFrame(()=>{$('learnReader').scrollTop=ratio*Math.max(0,$('learnReader').scrollHeight-$('learnReader').clientHeight);updateProgress();});
$('learnProgressLabel').textContent=saved.data.completed?'Lesson completed ✓':'Reading progress restored.';
}
if(lessonText)return;
}
}catch(e){console.warn('Published lesson lookup:',e.message);}
}
if(!canUseLearnFeature('learn_full_lessons')){
try{await generateLessonPreview();showLearnPremiumLock();}
catch(e){setLessonGenerating(false);$('learnReader').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load the free lesson preview.')+'</div>';showLearnPremiumLock();}
updateProgress();return;
}
const cached=localStorage.getItem(cacheKey(selectedCourse.code,selectedTopic.title));
if(cached){lessonText=cached;renderLesson();updateProgress();return;}
await generateLesson();updateProgress();
}
async function generateLessonPreview(){
const prompt='You are PRIME-CBT, a university learning tutor. Create a useful FREE INTRODUCTORY PREVIEW for the following topic, not the complete lesson. Explain the topic purpose, provide a clear introduction, define the most essential terms, explain one foundational concept and give one short illustrative example. Keep it self-contained and valuable, but do not include the full syllabus coverage, advanced mechanisms, multiple worked examples, full revision notes or examination mastery section. End naturally and make clear that this is an introduction. Course: '+selectedCourse.code+' — '+selectedCourse.title+'. Level: '+currentLevel+'. Topic: '+selectedTopic.title+'. Description: '+(selectedTopic.description||'Not supplied')+'.';
setLessonGenerating(true,'Preparing your free topic introduction');
const out=await ai([{role:'user',content:prompt}],null,'lesson_preview');
if(!out.trim())throw new Error('The lesson preview was empty. Please try again.');
setLessonGenerating(false);
lessonText=out;lessonPreviewMode=true;renderLesson();$('learnProgressLabel').textContent='Free introductory preview · unlock Premium for the complete lesson.';
}
async function generateLesson(){
lessonPreviewMode=false;lessonText='';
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
if(rendered)$('learnReader').innerHTML=markdown(rendered);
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
function renderLesson(){$('learnReader').innerHTML=markdown(lessonText);$('learnReader').scrollTop=0;$('learnProgressLabel').textContent=lesson?.id?'Reading progress syncs to your account.':'Lesson cached on this device.';const local=Number(localStorage.getItem(progressKey())||0);if(local>0)requestAnimationFrame(()=>{$('learnReader').scrollTop=local/100*Math.max(0,$('learnReader').scrollHeight-$('learnReader').clientHeight);updateProgress();});updateProgress();}
function progressKey(){return 'primecbt_learn_progress:'+cacheKey(selectedCourse?.code,selectedTopic?.title);}
function updateProgress(){const el=$('learnReader');if(!el||!lessonText)return;const pct=Math.round(100*el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight));$('learnProgressPercent').textContent=pct+'%';localStorage.setItem(progressKey(),String(pct));}
async function loadBookmark(){bookmarked=false;if(lesson?.id){const r=await db.from('learning_bookmarks').select('lesson_id').eq('user_id',user.id).eq('lesson_id',lesson.id).maybeSingle();bookmarked=!!r.data;}$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';}
async function saveProgress(done){if(lesson?.id){const el=$('learnReader'),ratio=done?1:Math.max(0,Math.min(1,el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight)));const r=await db.from('learning_progress').upsert({user_id:user.id,lesson_id:lesson.id,last_position:ratio,completed:!!done,last_opened_at:new Date().toISOString(),updated_at:new Date().toISOString(),completed_at:done?new Date().toISOString():null},{onConflict:'user_id,lesson_id'});if(r.error)console.warn('Learning progress sync:',r.error.message);}$('learnProgressLabel').textContent=done?'Lesson completed ✓':'Reading progress saved';if(done)$('learnProgressPercent').textContent='100%';}
let speechChunks=[],speechIndex=0,speechActive=false;
function speechClean(value){const node=document.createElement('div');node.innerHTML=String(value||'').replace(/<[^>]+>/g,' ');return (node.textContent||node.innerText||'').replace(/[#*_>|~]/g,' ').replace(/\$[^$]+\$/g,' ').replace(/\s+/g,' ').trim();}
function splitSpeech(text,max=190){const sentences=text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[text],out=[];let part='';for(const sentence of sentences){for(const word of sentence.trim().split(/\s+/)){if(!word)continue;if((part+' '+word).trim().length>max&&part){out.push(part.trim());part=word;}else part+=(part?' ':'')+word;}}if(part.trim())out.push(part.trim());return out;}
function speak(t){const text=speechClean(t);if(!text){$('learnProgressLabel').textContent='There is no lesson text available to read yet.';return;}if(!('speechSynthesis'in window)||!window.SpeechSynthesisUtterance){$('learnProgressLabel').textContent='Text-to-speech is not supported by this browser.';return;}const synth=window.speechSynthesis;synth.cancel();speechChunks=splitSpeech(text);speechIndex=0;speechActive=true;$('learnProgressLabel').textContent='Preparing audio…';const voices=synth.getVoices();const voice=voices.find(v=>/^en-NG/i.test(v.lang))||voices.find(v=>/^en-GB/i.test(v.lang))||voices.find(v=>/^en-US/i.test(v.lang))||voices.find(v=>/^en/i.test(v.lang))||null;const playNext=()=>{if(!speechActive||speechIndex>=speechChunks.length){speechActive=false;$('learnProgressLabel').textContent='Audio finished.';return;}const utterance=new SpeechSynthesisUtterance(speechChunks[speechIndex++]);utterance.lang=voice?.lang||'en-GB';if(voice)utterance.voice=voice;utterance.rate=0.96;utterance.pitch=1;utterance.onend=()=>{if(speechActive)playNext();};utterance.onerror=e=>{speechActive=false;$('learnProgressLabel').textContent='Audio playback stopped: '+(e.error||'speech error')+'. Tap Listen to try again.';};synth.speak(utterance);};if(!voices.length){const start=()=>{synth.removeEventListener?.('voiceschanged',start);if(speechActive)playNext();};synth.addEventListener?.('voiceschanged',start);setTimeout(()=>{if(speechActive&&speechIndex===0){synth.removeEventListener?.('voiceschanged',start);playNext();}},700);}else playNext();}
$('learnListen').onclick=()=>{if(learnPremiumActive()&&!lessonPreviewMode&&!canUseLearnFeature('learn_audio_learning')){showLearnPremiumLock();$('learnProgressLabel').textContent='Full lesson audio is a PRIME Premium feature.';return;}speak(lessonText);};$('learnPause').onclick=()=>{if(window.speechSynthesis){if(window.speechSynthesis.paused)window.speechSynthesis.resume();else if(window.speechSynthesis.speaking)window.speechSynthesis.pause();}};$('learnStop').onclick=()=>{speechActive=false;speechChunks=[];speechIndex=0;if(window.speechSynthesis)window.speechSynthesis.cancel();$('learnProgressLabel').textContent='Audio stopped.';};$('learnSpeakAnswer').onclick=()=>speak(answerText);
$('learnBookmark').onclick=async()=>{if(!lesson?.id){alert('Bookmarks are available for published lessons. This generated lesson is already saved on this device.');return;}if(bookmarked){const r=await db.from('learning_bookmarks').delete().eq('user_id',user.id).eq('lesson_id',lesson.id);if(r.error)return alert(r.error.message);bookmarked=false;}else{const r=await db.from('learning_bookmarks').insert({user_id:user.id,lesson_id:lesson.id});if(r.error)return alert(r.error.message);bookmarked=true;}$('learnBookmark').textContent=bookmarked?'★ Bookmarked':'☆ Bookmark';};
$('learnDone').onclick=()=>saveProgress(true);$('learnReader').addEventListener('scroll',()=>{clearTimeout(progressTimer);progressTimer=setTimeout(()=>{updateProgress();saveProgress(false);},850);});
$('learnAskForm').addEventListener('submit',async e=>{e.preventDefault();const q=$('learnQuestion').value.trim();if(!q)return;if(!lessonText){$('learnChat').innerHTML='<div class="learn-status">Open or generate the lesson first.</div>';return;}const b=$('learnAskButton');b.disabled=true;b.textContent='Thinking…';const prompt='You are Ask PRIME AI, a patient and highly capable university tutor. Teach accurately and in depth. Treat the supplied lesson as the primary source. Explain in plain language first, then build to university-level depth. Use step-by-step explanations, worked examples, analogies, equations or tables when useful. Answer follow-up questions using conversation context. Correct misconceptions gently. Do not merely repeat the lesson. If the lesson lacks information, say so rather than inventing course-specific facts. COURSE: '+selectedCourse.code+' — '+selectedCourse.title+'. LEVEL: '+currentLevel+'. TOPIC: '+selectedTopic.title+'. LESSON CONTEXT:\n'+lessonText.slice(0,18000)+'\nSTUDENT QUESTION: '+q;chatHistory.push({role:'user',content:prompt});$('learnChat').innerHTML+='<div class="learn-chat-message user"><b>You</b>'+esc(q)+'</div><section class="learn-ai-answer-card" id="learnPending" aria-live="polite"><div class="learn-ai-answer-heading"><b>PRIME AI RESPONSE</b><span class="learn-ai-live-dot">●</span></div><div class="learn-ai-answer-content">Thinking…</div></section>';try{const out=await ai(chatHistory,part=>{const p=$('learnPending');if(p){const body=p.querySelector('.learn-ai-answer-content');if(body)body.innerHTML=markdown(part);}},'ask_prime_ai');if(!out.trim())throw new Error('No answer returned.');answerText=out;chatHistory.push({role:'assistant',content:out});const p=$('learnPending');if(p){const body=p.querySelector('.learn-ai-answer-content');if(body)body.innerHTML=markdown(out);}$('learnQuestion').value='';}catch(err){const p=$('learnPending');if(p){p.classList.add('is-error');const body=p.querySelector('.learn-ai-answer-content');if(body)body.textContent=err.message||'Could not reach PRIME AI.';}chatHistory.pop();}finally{b.disabled=false;b.textContent='Ask PRIME AI';}});
$('learnClearChat').onclick=()=>{chatHistory=[];answerText='';$('learnChat').innerHTML='<p class="course-library-intro">Conversation cleared. Ask another question about this lesson.</p>';};
$('learnBackLevels').onclick=()=>{selectedCourse=null;selectedTopic=null;show('learnLevels');renderLevels();};$('learnBackCourses').onclick=()=>{selectedTopic=null;show('learnCourses');renderCourses();};$('learnBackTopics').onclick=()=>{show('learnTopics');renderTopics();};
$('searchInput').addEventListener('input',()=>{if(!$('learnCourses').hidden)renderCourses();else if(!$('learnTopics').hidden)renderTopics();else if(!$('learnLevels').hidden)renderLevels();});
async function init(){const x=await db.auth.getSession();session=x.data.session;if(!session){location.replace('auth.html?mode=login&next=materials.html');return;}user=session.user;await refreshPremiumStatus();const r=await db.from('courses').select('id,title,code,description').order('code',{ascending:true});if(r.error)throw r.error;courses=r.data||[];renderLevels();const params=new URLSearchParams(location.search);const requestedLevel=Number(params.get('level'));if([100,200,300,400,500].includes(requestedLevel))currentLevel=requestedLevel;const courseId=params.get('courseId'),topicId=params.get('topicId'),requestedPage=params.get('learnPage');if(courseId){const c=courses.find(v=>String(v.id)===String(courseId));if(c){openLevel(levelOf(c)||currentLevel);await openCourse(c.id);if(topicId)await openTopic(topicId);else if(requestedPage==='courses'){show('learnCourses');renderCourses();}else if(requestedPage==='topics'){show('learnTopics');renderTopics();}return;}}if(requestedPage==='levels'||!requestedPage){show('learnLevels');return;}openLevel(currentLevel);if(requestedPage==='levels'){show('learnLevels');return;}show('learnCourses');}
try{await init();}catch(e){$('learnLevelGrid').innerHTML='<div class="learn-status">'+esc(e.message||'Could not load PRIME Learn.')+'</div>';}
})();