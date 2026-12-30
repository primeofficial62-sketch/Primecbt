(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var form=$('chatForm'),input=$('chatInput'),dock=document.querySelector('.composer-wrap');
var attach=$('attachBtn'),menu=$('attachMenu'),files=$('fileUploadInput');
if(!form||!input||!dock||!files)return;
function send(){if(!input.value.trim()&&!$('composerPreview').querySelector('img').src&&!$('filePreviewLabel'))return;form.requestSubmit();}
input.addEventListener('keydown',function(e){
 if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();send();return;}
 if(e.key==='Escape'&&menu&&!menu.hidden){e.preventDefault();menu.hidden=true;attach.setAttribute('aria-expanded','false');return;}
 if(e.key==='ArrowUp'&&!input.value.trim()&&input.selectionStart===0){
  var edits=document.querySelectorAll('#chatStream .message.user .user-msg-actions button');
  if(edits.length){e.preventDefault();edits[edits.length-1].click();}
 }
});
function chooseFile(file){
 if(!file)return;
 try{var transfer=new DataTransfer();transfer.items.add(file);files.files=transfer.files;files.dispatchEvent(new Event('change',{bubbles:true}));}
 catch(err){if(window.PRIMEAI&&window.PRIMEAI.note)window.PRIMEAI.note('Use the + button to attach this file in your browser.');}
}
var dragDepth=0;
dock.addEventListener('dragenter',function(e){if(!e.dataTransfer||!Array.from(e.dataTransfer.types||[]).includes('Files'))return;e.preventDefault();dragDepth++;dock.classList.add('prime-drop-ready');});
dock.addEventListener('dragover',function(e){if(e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
dock.addEventListener('dragleave',function(e){if(!e.dataTransfer||!Array.from(e.dataTransfer.types||[]).includes('Files'))return;dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)dock.classList.remove('prime-drop-ready');});
dock.addEventListener('drop',function(e){
 if(!e.dataTransfer||!e.dataTransfer.files||!e.dataTransfer.files.length)return;
 e.preventDefault();dragDepth=0;dock.classList.remove('prime-drop-ready');chooseFile(e.dataTransfer.files[0]);
});
input.addEventListener('paste',function(e){
 var items=e.clipboardData&&e.clipboardData.items;if(!items)return;
 for(var i=0;i<items.length;i++){var item=items[i];if(item.kind==='file'&&item.type.indexOf('image/')===0){e.preventDefault();chooseFile(item.getAsFile());return;}}
});
var preview=$('composerPreview');
if(preview){
 var img=preview.querySelector('img');
 if(img){img.addEventListener('click',function(){if(img.src){var modal=document.createElement('div');modal.className='prime-image-lightbox';modal.innerHTML='<button type="button" aria-label="Close image preview">×</button><img alt="Attachment preview">';modal.querySelector('img').src=img.src;modal.addEventListener('click',function(ev){if(ev.target===modal||ev.target.tagName==='BUTTON')modal.remove();});document.body.appendChild(modal);}}); }
}
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&menu&&!menu.hidden){menu.hidden=true;attach.setAttribute('aria-expanded','false');}});
})();