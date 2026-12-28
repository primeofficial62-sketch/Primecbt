(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('chatForm'), input = $('chatInput'), mic = $('voiceInput');
  var plus = $('attachBtn'), autoVoice = $('voiceModeBtn'), send = $('sendBtn');
  if (!form || !input || !mic || !send) return;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = null, active = false, cancelled = false, baseText = '', finalText = '', interimText = '';
  var cancel = document.createElement('button');
  cancel.type = 'button'; cancel.className = 'prime-record-cancel'; cancel.textContent = 'Cancel';
  cancel.setAttribute('aria-label', 'Cancel voice recording');
  var status = document.createElement('div');
  status.className = 'prime-record-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  status.innerHTML = '<span class="prime-record-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><span>Listening…</span>';
  function setRecordingUI(on) {
    active = on;
    form.classList.toggle('is-voice-recording', on);
    if (plus) plus.hidden = on;
    if (autoVoice) autoVoice.hidden = on;
    input.hidden = on;
    status.hidden = !on;
    cancel.hidden = !on;
    mic.classList.toggle('is-recording', on);
    mic.textContent = on ? '■' : '🎙';
    mic.setAttribute('aria-label', on ? 'Stop voice recording' : 'Voice typing');
    mic.title = on ? 'Stop recording' : 'Voice typing';
    mic.setAttribute('aria-pressed', String(on));
  }
  function restoreComposer() {
    setRecordingUI(false);
    if (input) { input.hidden = false; input.value = baseText + (finalText + interimText).trim(); input.focus(); }
    if (input && input.value) input.dispatchEvent(new Event('input', { bubbles: true }));
    var transcript = (finalText + interimText).trim();
    status.querySelector('span:last-child').textContent = transcript ? 'Transcript ready — review before sending.' : 'No speech captured. Try again.';
    status.hidden = true;
    autosizeInput();
  }
  function autosizeInput() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 140) + 'px';
  }
  function stopRecognition() {
    if (!recognition) return;
    try { recognition.stop(); } catch (e) { finish(); }
  }
  function finish() {
    if (!active) return;
    setRecordingUI(false);
    input.hidden = false;
    status.hidden = true;
    cancel.hidden = true;
    mic.textContent = '🎙';
    mic.setAttribute('aria-label', 'Voice typing');
    mic.title = 'Voice typing';
    mic.setAttribute('aria-pressed', 'false');
    input.value = baseText + (finalText + interimText).trim();
    autosizeInput();
    input.focus();
    recognition = null;
  }
  function start() {
    if (!SR) { if (window.PRIMEAI && window.PRIMEAI.note) window.PRIMEAI.note('Voice typing is not supported in this browser.'); else alert('Voice typing is not supported in this browser.'); return; }
    baseText = input.value.trim();
    finalText = ''; interimText = ''; cancelled = false;
    try {
      recognition = new SR();
      recognition.lang = navigator.language || 'en-NG';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onstart = function () { setRecordingUI(true); };
      recognition.onresult = function (event) {
        interimText = '';
        for (var i = event.resultIndex || 0; i < event.results.length; i++) {
          var text = event.results[i][0] && event.results[i][0].transcript || '';
          if (event.results[i].isFinal) finalText += text + ' ';
          else interimText += text;
        }
        status.querySelector('span:last-child').textContent = (finalText + interimText).trim() || 'Listening…';
      };
      recognition.onerror = function (event) {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') status.querySelector('span:last-child').textContent = 'Microphone permission denied.';
        else if (event.error !== 'no-speech' && event.error !== 'aborted') status.querySelector('span:last-child').textContent = 'Recording stopped. Your words are kept.';
      };
      recognition.onend = function () {
        if (cancelled) { input.value = baseText; finalText = ''; interimText = ''; }
        finish();
      };
      recognition.start();
    } catch (e) {
      recognition = null;
      setRecordingUI(false);
    }
  }
  mic.addEventListener('click', function (event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (active) stopRecognition(); else start();
  }, true);
  cancel.addEventListener('click', function () {
    if (!active) return;
    cancelled = true;
    finalText = ''; interimText = '';
    if (recognition) { try { recognition.abort(); } catch (e) {} }
    input.value = baseText;
    finish();
  });
  form.insertBefore(status, send);
  form.insertBefore(cancel, send);
  cancel.hidden = true;
  status.hidden = true;
  // Keep the attachment launcher available again as soon as recording stops.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && active) stopRecognition();
  });
})();