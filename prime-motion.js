/* PRIME Motion System — interaction-only enhancement; never gates first paint. */
(function(){
  'use strict';
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse=window.matchMedia&&window.matchMedia('(pointer: coarse)').matches;
  document.documentElement.classList.add('pm-motion');
  function init(){
    var root=document.documentElement;
    root.classList.add('pm-motion');
    document.querySelectorAll('.auth-card,.story-art,.story-point,.info-card,.trust,.card,.stat-card,.metric-card,.course-card,.question-card,.announcement-card,.activity-card,.rank-card,.profile-card,.dashboard-card,.section-card,.exam-card,.topic-card,.material-card,.message-card,.chat-panel,.settings-card,.feature-card').forEach(function(el){
      el.classList.add('pm-surface','pm-lift');
    });
    document.querySelectorAll('.cta,.btn-oauth,.switch-btn,.icon-btn,[type="submit"]').forEach(function(el){
      el.classList.add('pm-focus-ring');
    });
    document.querySelectorAll('.auth-card,.story-art').forEach(function(el){el.classList.add('pm-ambient')});
    document.querySelectorAll('button,a,[role="button"],[role="tab"]').forEach(function(el){el.classList.add('pm-focus-ring')});
    if(reduce)return;
    document.addEventListener('click',function(event){
      var target=event.target.closest('.cta,.btn-oauth,.switch-btn,.icon-btn,[type="submit"]');
      if(!target||target.disabled||target.getAttribute('aria-disabled')==='true')return;
      var rect=target.getBoundingClientRect();
      var ripple=document.createElement('span');
      ripple.className='pm-ripple';
      ripple.style.left=(event.clientX?event.clientX-rect.left:rect.width/2)+'px';
      ripple.style.top=(event.clientY?event.clientY-rect.top:rect.height/2)+'px';
      target.appendChild(ripple);
      window.setTimeout(function(){ripple.remove()},560);
    },{passive:true});
    if(!coarse){
      document.querySelectorAll('.auth-card').forEach(function(card){
        card.addEventListener('pointermove',function(event){
          if(event.pointerType!=='mouse')return;
          var r=card.getBoundingClientRect();
          var x=(event.clientX-r.left)/r.width;
          var y=(event.clientY-r.top)/r.height;
          card.style.setProperty('--pm-pointer-x',(x*100).toFixed(1)+'%');
          card.style.setProperty('--pm-pointer-y',(y*100).toFixed(1)+'%');
        },{passive:true});
      });
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
