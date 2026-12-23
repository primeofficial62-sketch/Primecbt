/* PRIME CBT fixed dark theme: deep navy surfaces and emerald-teal accents only. */
(function(){
 'use strict';
 var root=document.documentElement;
 var KEY='prime-cbt-theme';
 function lockDark(){
  root.setAttribute('data-prime-theme','dark');
  try{localStorage.setItem(KEY,'dark')}catch(_){}
  var meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute('content','#070D1C');
  window.dispatchEvent(new Event('prime:theme-change'));
 }
 lockDark();
 window.addEventListener('storage',function(e){if(e.key===KEY)lockDark()});
 window.addEventListener('pageshow',lockDark);
 document.addEventListener('click',function(e){
  var btn=e.target.closest('#themeToggle,.theme-toggle');
  if(!btn)return;
  e.preventDefault();
  lockDark();
 });
})();
