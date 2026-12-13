/* PRIME CBT theme preference: one saved choice shared by all student pages. */
(function(){
 'use strict';
 var KEY='prime-cbt-theme';
 var root=document.documentElement;
 var toggleId='themeToggle';
 function current(){return root.getAttribute('data-prime-theme')==='light'?'light':'dark'}
 function paint(mode){
  mode=mode==='light'?'light':'dark';
  root.setAttribute('data-prime-theme',mode);
  try{localStorage.setItem(KEY,mode)}catch(_){}
  var meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute('content',mode==='light'?'#F6F5F3':'#000000');
  var btn=document.getElementById(toggleId);
  if(btn){
   var light=mode==='light';
   btn.setAttribute('aria-pressed',String(light));
   btn.setAttribute('aria-label',light?'Switch to dark mode':'Switch to light mode');
   btn.title=light?'Switch to dark mode':'Switch to light mode';
   btn.innerHTML=light
    ? '<svg class="theme-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>'
    : '<svg class="theme-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/><path d="M19 3v4M17 5h4"/></svg>';
  }
  window.dispatchEvent(new Event('prime:theme-change'));
 }
 try{paint(localStorage.getItem(KEY)==='light'?'light':'dark')}catch(_){paint('dark')}
 document.addEventListener('click',function(e){
  var btn=e.target.closest('#'+toggleId);
  if(!btn)return;
  e.preventDefault();
  paint(current()==='dark'?'light':'dark');
 });
 window.addEventListener('storage',function(e){if(e.key===KEY)paint(e.newValue==='light'?'light':'dark')});
 window.addEventListener('pageshow',function(){paint(current())});
})();