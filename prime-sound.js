/* PRIME CBT subtle interface sound effects. Uses short synthesized tones; no audio assets or autoplay. */
(function () {
  'use strict';
  var KEY = 'prime_sound_effects_v1';
  var enabled = true;
  var context = null;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (_) {}

  function setEnabled(value) {
    enabled = value === true;
    try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (_) {}
  }

  function tone(frequency, start, duration, volume) {
    var oscillator = context.createOscillator();
    var gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, context.currentTime + start);
    gain.gain.setValueAtTime(0.0001, context.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(volume, context.currentTime + start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + start + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(context.currentTime + start);
    oscillator.stop(context.currentTime + start + duration + 0.015);
  }

  function play(kind) {
    if (!enabled) return;
    var AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      if (!context) context = new AudioContext();
      if (context.state === 'suspended') context.resume().catch(function () {});
      if (kind === 'success') {
        tone(740, 0, 0.10, 0.035);
        tone(988, 0.11, 0.14, 0.03);
      } else if (kind === 'complete') {
        tone(659, 0, 0.11, 0.03);
        tone(784, 0.12, 0.11, 0.03);
        tone(988, 0.24, 0.18, 0.035);
      } else {
        tone(560, 0, 0.035, 0.012);
      }
    } catch (_) {}
  }

  document.addEventListener('click', function (event) {
    var control = event.target && event.target.closest
      ? event.target.closest('button, a.pn-item, a.pn-link, [role="button"], .btn')
      : null;
    if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true' ||
        control.dataset.sound === 'off' || control.closest('[data-sound="off"]')) return;
    play('click');
  }, true);

  window.PrimeSound = { play: play, setEnabled: setEnabled, isEnabled: function () { return enabled; } };
})();