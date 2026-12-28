// PRIME-CBT usage helper. Limits come from the plan_limits table, nothing hardcoded here.
(function () {
  'use strict';
  var MODE = { general: 'General Practice', quick: 'Quick Practice', topic: 'Topic Practice', timed: 'Timed Practice', mock: 'Mock Exam', past: 'Past Questions', weak: 'Weak Topics' };
  var cache = null, at = 0;

  function modeFor(kind) { return { '': 'general', general: 'general', practice: 'general', generic: 'general', quick: 'quick', topic: 'topic', timed: 'timed', mock: 'mock', past: 'past', weak: 'weak' }[String(kind || '').toLowerCase()] || null; }

  async function usage(db, force) {
    if (!force && cache && Date.now() - at < 15000) return cache;
    try {
      var r = await db.rpc('my_quota_usage');
      if (r.error || !r.data) return null;
      cache = r.data; at = Date.now(); return cache;
    } catch (e) { return null; }
  }
  function left(u, m) {
    var l = u && u.limits && u.limits[m];
    if (!l) return null;
    return Math.max(0, l.limit - ((u.sessions && u.sessions[m]) || 0));
  }
  function resetIn() {   // Lagos is UTC+1, no daylight saving
    var now = Date.now(), l = new Date(now + 3600000);
    var ms = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() + 1) - 3600000 - now;
    var h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
    return h + 'h ' + m + 'm';
  }

  function popup(title, lines) {
    var o = document.createElement('div');
    o.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(2,6,23,.78);display:flex;align-items:center;justify-content:center;padding:16px');
    var b = document.createElement('div');
    b.setAttribute('role', 'dialog');
    b.setAttribute('style', 'width:100%;max-width:400px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;border-radius:20px;padding:22px;font-family:Inter,system-ui,sans-serif');
    var h = document.createElement('h2'); h.textContent = title; h.setAttribute('style', 'font-size:1.05rem;margin-bottom:10px');
    b.appendChild(h);
    lines.forEach(function (t) { var p = document.createElement('p'); p.textContent = t; p.setAttribute('style', 'color:#cbd5e1;font-size:.92rem;line-height:1.55;margin-bottom:10px'); b.appendChild(p); });
    var actions = document.createElement('div');
    actions.setAttribute('style', 'display:flex;gap:9px;margin-top:14px');
    var close = document.createElement('button'); close.type = 'button'; close.textContent = 'Got it';
    close.setAttribute('style', 'flex:1;min-height:46px;border:1px solid #334155;border-radius:12px;background:#172238;color:#e2e8f0;font-weight:700;font-size:.92rem;cursor:pointer');
    close.onclick = function () { o.remove(); };
    actions.appendChild(close);
    b.appendChild(actions); o.appendChild(b);
    o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
    document.body.appendChild(o);
  }

  function showLimit(mode, limit) {
    var n = limit || 1, name = MODE[mode] || 'practice';
    popup(mode === 'topic' ? 'Topic practice limit reached' : 'Daily limit reached', [
      'You\u2019ve used your ' + n + ' ' + name + (n === 1 ? ' session' : ' sessions') + ' for today.',
      'Your allowance resets at midnight (Lagos time), in ' + resetIn() + '. Your course materials and other learning resources stay open.'
    ]);
  }
  function showAiLimit(limit, feature) {
    var existing = document.getElementById('primeQuotaUpgrade');
    if (existing) existing.remove();
    var overlay = document.createElement('div');
    overlay.id = 'primeQuotaUpgrade';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'primeQuotaUpgradeTitle');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:18px;background:rgba(3,9,22,.88);font-family:Inter,system-ui,sans-serif;color:#F4F7FB';
    var card = document.createElement('section');
    card.style.cssText = 'width:min(100%,440px);padding:24px 22px;border:1px solid rgba(49,211,162,.38);border-radius:22px;background:linear-gradient(155deg,#14243a 0%,#10192B 48%,#0b1425 100%);box-shadow:0 24px 70px #0009';
    var mark = document.createElement('div'); mark.textContent = 'PRIME CBT  ·  YOUR LEARNING, UNLOCKED';
    mark.style.cssText = 'font-size:10px;letter-spacing:.12em;font-weight:800;color:#31D3A2;margin-bottom:14px';
    var title = document.createElement('h2'); title.id = 'primeQuotaUpgradeTitle';
    title.textContent = 'You’ve made the most of today’s free AI access.';
    title.style.cssText = 'font-size:22px;line-height:1.25;letter-spacing:-.03em;margin:0 0 10px;color:#F4F7FB';
    var copy = document.createElement('p');
    copy.textContent = 'You’ve used all ' + (limit || 3) + ' free AI uses' + (feature ? ' for ' + feature : ' for this feature') + ' today. Upgrade to Pro or Elite for more powerful learning support, deeper explanations and a more flexible study experience.';
    copy.style.cssText = 'font-size:14px;line-height:1.7;color:#B9C7D9;margin:0 0 12px';
    var reset = document.createElement('p');
    reset.textContent = 'Your free allowance refreshes in ' + resetIn() + ' (midnight Lagos time). Your saved materials and progress remain available.';
    reset.style.cssText = 'font-size:12px;line-height:1.6;color:#8FA3BC;margin:0 0 20px';
    var actions = document.createElement('div'); actions.style.cssText = 'display:grid;grid-template-columns:1fr;gap:9px';
    var upgrade = document.createElement('a'); upgrade.href = 'premium.html'; upgrade.textContent = 'Explore Pro & Elite';
    upgrade.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:13px;background:#31D3A2;color:#06251D;text-decoration:none;font-size:14px;font-weight:800';
    var close = document.createElement('button'); close.type = 'button'; close.textContent = 'Continue with my free access';
    close.style.cssText = 'min-height:44px;border:1px solid #30445f;border-radius:13px;background:#142139;color:#D5DFEE;font-size:13px;font-weight:700';
    close.onclick = function(){ overlay.remove(); };
    actions.appendChild(upgrade); actions.appendChild(close);
    card.appendChild(mark); card.appendChild(title); card.appendChild(copy); card.appendChild(reset); card.appendChild(actions);
    overlay.appendChild(card);
    overlay.addEventListener('click',function(e){if(e.target===overlay)overlay.remove();});
    document.body.appendChild(overlay);
  }
  function aiText(q) { return q ? 'AI explanations remaining today: ' + q.remaining + '/' + q.limit : ''; }

  // Surface the same upgrade card when any protected AI endpoint reports an exhausted feature quota.
  if (typeof window.fetch === 'function' && !window.__primeQuotaFetchWrapped) {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function () {
      return nativeFetch.apply(null, arguments).then(function (response) {
        if (response && response.status === 429) {
          response.clone().json().then(function (data) {
            if (!data || data.code !== 'PREMIUM_USAGE_LIMIT_REACHED') return;
            var labels = { ai_tutor:'AI Tutor',learn_ai_tutor:'Materials AI explanations',ai_summaries:'AI Summaries',learn_ai_summaries:'Learning Studio summaries',ai_flashcards:'AI Flashcards',learn_ai_flashcards:'Learning Studio flashcards',ai_quiz_me:'AI Quiz',ai_mind_maps:'Mind Maps',audio_explainer:'Audio Explainer',ai_video_recommendations:'Video Recommendations',ai_image_understanding:'AI Image Understanding',ai_pdf_explanations:'PDF Reader AI',advanced_performance_insights:'Exam Insights',smart_revision_planner:'Study Planner',learn_mastery_tests:'Mastery Test',learn_exam_insights:'Exam Insights',learn_personalised_learning:'Personalised Learning' };
            showAiLimit(data.limit, labels[data.feature] || 'this AI feature');
          }).catch(function () {});
        }
        return response;
      });
    };
    window.__primeQuotaFetchWrapped = true;
  }
  window.PrimeQuota = { modeFor: modeFor, usage: usage, left: left, showLimit: showLimit, showAiLimit: showAiLimit, aiText: aiText };
})();
