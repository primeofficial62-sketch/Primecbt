/* PRIME-CBT Pro UI  ->  save as  pro-ui.js  in the project root (next to nav.js and quota.js)
   Intro sheet, subscribe screen, Paystack checkout, congratulations splash, payment receipt, home card and profile banner.
   Everything is decided by the database function pro_status(), so a student who is not allowed to see Pro sees NOTHING.
   When you switch Pro to "live" in the admin panel, pro_status() starts returning can_subscribe = true and the intro sheet appears.

   Add to a page (after its Supabase client exists):
     <script src="pro-ui.js"></script>
     <script> PrimePro.init(supabaseClient).then(function () { PrimePro.mount(document.getElementById('proCard')); }); </script>
   Profile page:  PrimePro.init(sb).then(function () { PrimePro.mount(document.getElementById('proBanner'), { compact: true }); });
   To skip the automatic intro sheet on a page:  PrimePro.init(sb, { intro: false })

   Flow:  Enter site -> intro sheet (Cancel or "Try Prime CBT Pro Now") -> subscribe screen (pick a plan) -> edge function paystack-init
          -> Paystack page -> back to the site with ?payment_ref=... -> edge function paystack-verify -> splash + receipt.
   The page that Paystack returns to must load this file.
*/
(function () {
  'use strict';
  var VERSION = 'v12-confirmation-history', db = null, st = null, loading = null, popupAllowed = false, popupAccessLoading = null, resumed = false, receiptPending = false, mounts = [], introOn = true;
  var REF_KEY = 'prime_pay_ref', INTRO_KEY = 'prime_pro_intro', REF_RE = /^PCBT_[A-Za-z0-9]{10,40}$/;

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var naira = function (n) { return '\u20a6' + Number(n || 0).toLocaleString('en-NG'); };
  var nairaK = function (k) { return naira(Number(k || 0) / 100); };
  var dateTxt = function (d) { return d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' }) : ''; };
  var timeTxt = function (d) { return d ? new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }) : ''; };
  var monthsTxt = function (n) { return n + (Number(n) === 1 ? ' month' : ' months'); };
  var durationTxt = function (p) { return (p && p.duration) || monthsTxt(p && p.months); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  var GEM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M9 3l3 6 3-6M12 21L9 9M12 21l3-12"/></svg>';
  var BICONS = [
    '<path d="M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 9h6M9 13h4"/>',
    '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
    '<path d="M3 8c5-4 13-4 18 0M6 12c3-2.5 9-2.5 12 0M12 17h.01M4 4l16 16"/>',
    '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 13h.01M12 13h.01M15 13h.01M9 17h.01M12 17h.01M15 17h.01"/>',
    '<path d="M5 13l4 4L19 7"/>'
  ];
  var BCOLORS = ['#a78bfa', '#2dd4bf', '#fb923c', '#38bdf8', '#f472b6', '#34d399'];

  /* ---------- styles ---------- */
  function css() {
    if (document.getElementById('pp-css')) return;
    var s = document.createElement('style'); s.id = 'pp-css';
    s.textContent =
      '.pp-card{display:flex;align-items:center;gap:14px;width:100%;text-align:left;background:linear-gradient(135deg,rgba(16,32,62,.78),rgba(11,21,48,.66));border:1px solid rgba(210,228,255,.18);border-radius:20px;padding:16px;color:#f1f5f9;font-family:inherit;backdrop-filter:blur(22px) saturate(155%);-webkit-backdrop-filter:blur(22px) saturate(155%);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 -1px 0 rgba(255,255,255,.035),0 14px 34px rgba(0,0,0,.22),0 0 24px rgba(0,229,176,.055)}' +
      '.pp-card .pp-ico{flex:none;width:44px;height:44px;border-radius:15px;background:linear-gradient(145deg,rgba(255,255,255,.13),rgba(255,255,255,.045));border:1px solid rgba(255,255,255,.16);display:grid;place-items:center;color:#00E5B0;box-shadow:inset 0 1px 0 rgba(255,255,255,.16),0 5px 14px rgba(0,0,0,.12)}' +
      '.pp-card .pp-ico svg{width:24px;height:24px}' +
      '.pp-card .pp-body{flex:1;min-width:0}.pp-card b{display:block;font-size:.98rem}.pp-card span.pp-sub{display:block;font-size:.8rem;color:#94a3b8;margin-top:2px}' +
      '.pp-card.pp-compact{padding:12px 14px;border-radius:16px}' +
      '.pp-btn{flex:none;border:1px solid rgba(0,229,176,.48);border-radius:13px;min-height:40px;padding:0 16px;background:linear-gradient(135deg,rgba(0,229,176,.22),rgba(0,201,155,.12));color:#72F5D2;font-weight:700;font-size:.85rem;cursor:pointer;font-family:inherit;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:inset 0 1px 0 rgba(255,255,255,.16),0 6px 16px rgba(0,0,0,.14)}' +
      '.pp-btn.pp-ghost{background:transparent;color:#34d399;border:1px solid #10b981}' +
      '.pp-btn[disabled]{opacity:.6;cursor:default}' +
      '.pp-ov{position:fixed;inset:0;z-index:3000;background:rgba(2,6,23,.82);display:flex;align-items:flex-end;justify-content:center;font-family:Inter,system-ui,sans-serif;color:#f1f5f9;overflow-y:auto;-webkit-overflow-scrolling:touch}' +
      '.pp-sheet{width:100%;max-width:440px;margin:auto;background:#0f172a;border:1px solid #334155;border-radius:24px 24px 0 0;padding:20px 18px calc(env(safe-area-inset-bottom,0px) + 22px)}' +
      '@media(min-width:600px){.pp-ov{align-items:center}.pp-sheet{border-radius:24px}}' +
      '.pp-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.pp-h h2{font-size:1.1rem;margin:0}' +
      '.pp-x{background:#1e293b;border:0;color:#cbd5e1;border-radius:50%;min-width:38px;min-height:38px;cursor:pointer;font-size:1rem;display:grid;place-items:center}' +
      '.pp-full{width:100%;min-height:52px;font-size:1rem}' +
      '.pp-note{font-size:.78rem;color:#94a3b8;text-align:center;margin-top:10px;line-height:1.5}' +
      '.pp-test{background:#1e293b;color:#fbbf24;font-size:.75rem;border-radius:8px;padding:8px 10px;margin-bottom:12px;text-align:center}' +
      '.pp-spin{width:34px;height:34px;margin:6px auto 14px;border-radius:50%;border:3px solid #1e293b;border-top-color:#34d399;animation:ppSpin .8s linear infinite}' +
      '@keyframes ppSpin{to{transform:rotate(360deg)}}' +
      /* intro sheet */
      '.pp-intro{background:rgba(2,6,23,.72)}' +
      '.pp-isheet{position:relative;width:100%;max-width:480px;margin:auto 0 0;max-height:94vh;overflow-y:auto;background:#10192B;border-radius:28px 28px 0 0;padding:22px 20px calc(env(safe-area-inset-bottom,0px) + 22px);animation:ppSlide .35s ease both}' +
      '@media(min-width:600px){.pp-intro{align-items:center}.pp-isheet{margin:auto;border-radius:28px}}' +
      '@keyframes ppSlide{0%{transform:translateY(60px);opacity:0}100%{transform:none;opacity:1}}' +
      '.pp-isheet .pp-x{position:absolute;top:16px;right:16px}' +
      '.pp-gem{width:64px;height:64px;margin:14px auto 16px;border-radius:50%;background:linear-gradient(135deg,#10b981,#6366f1);display:grid;place-items:center;color:#fff}.pp-gem svg{width:32px;height:32px}' +
      '.pp-ititle{text-align:center;font-size:1.3rem;line-height:1.3;font-weight:800;letter-spacing:.3px;color:#31D3A2;margin:0 8px 22px;text-transform:uppercase}' +
      '.pp-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px 14px}' +
      '.pp-bi{display:flex;gap:10px;align-items:flex-start;min-width:0}' +
      '.pp-bi svg{flex:none;width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}' +
      '.pp-bi b{display:block;font-size:.95rem;color:#F4F6FC;line-height:1.25;overflow-wrap:anywhere}.pp-bi span{display:block;font-size:.8rem;color:#9BA8BE;margin-top:3px;line-height:1.4}' +
      '.pp-isheet .pp-btn{margin-top:26px}' +
      /* subscribe screen */
      '.pp-sc{position:fixed;inset:0;z-index:3050;display:flex;flex-direction:column;background:linear-gradient(180deg,#0B1437 0%,#143a4a 100%);font-family:Inter,system-ui,sans-serif;color:#f1f5f9;animation:ppFade .25s ease both}' +
      '@keyframes ppFade{0%{opacity:0}100%{opacity:1}}' +
      '.pp-sc-top{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:calc(env(safe-area-inset-top,0px) + 16px) 16px 18px}' +
      '.pp-sc-top .pp-x{position:absolute;top:calc(env(safe-area-inset-top,0px) + 14px);right:14px;background:#e2e8f0;color:#2563eb;z-index:2}' +
      '.pp-sc-gem{width:64px;height:64px;margin:0 auto 10px;border-radius:50%;background:linear-gradient(135deg,#10b981,#6366f1);display:grid;place-items:center;color:#fff}.pp-sc-gem svg{width:32px;height:32px}' +
      '.pp-sc-h{text-align:center;margin:0 0 16px;font-size:1.05rem;font-weight:800;letter-spacing:.6px;text-transform:uppercase}.pp-sc-h span{display:block;font-size:1.4rem;color:#31D3A2;letter-spacing:0;text-transform:none;margin-top:2px}' +
      '.pp-bcard{max-width:520px;margin:0 auto;background:#fff;color:#0f172a;border-radius:20px;padding:20px 16px;display:grid;grid-template-columns:1fr 1fr;gap:20px 12px}' +
      '.pp-bcard .pp-bc{text-align:center;min-width:0}.pp-bcard svg{width:34px;height:34px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}' +
      '.pp-bcard b{display:block;font-size:.92rem;margin-top:6px;line-height:1.25;overflow-wrap:anywhere}.pp-bcard span{display:block;font-size:.76rem;color:#64748b;margin-top:3px;line-height:1.4}' +
      '.pp-buy{flex:none;background:#fff;color:#0f172a;border-radius:26px 26px 0 0;padding:16px 16px calc(env(safe-area-inset-bottom,0px) + 14px);box-shadow:0 -8px 30px rgba(2,6,23,.35)}' +
      '.pp-buy-in{max-width:520px;margin:0 auto}' +
      '.pp-plans{display:flex;gap:10px;overflow-x:auto;padding:12px 2px 6px;margin:-2px -2px 0}' +
      '.pp-opt{position:relative;flex:1 0 0;min-width:112px;border:2px solid #e2e8f0;border-radius:16px;padding:14px 10px 12px;background:#fff;cursor:pointer;text-align:left;font-family:inherit;color:#0f172a}' +
      '.pp-opt.pp-sel{border-color:#2563eb;box-shadow:0 0 0 1px #2563eb}' +
      '.pp-radio{display:block;width:22px;height:22px;border-radius:50%;border:2px solid #94a3b8;margin-bottom:8px;position:relative}' +
      '.pp-opt.pp-sel .pp-radio{border-color:#2563eb}.pp-opt.pp-sel .pp-radio:after{content:"";position:absolute;inset:3px;border-radius:50%;background:#2563eb}' +
      '.pp-oname{display:block;font-size:.95rem;font-weight:600;color:#64748b}.pp-oprice{display:block;font-size:1.1rem;font-weight:800;margin-top:3px}' +
      '.pp-odur{display:block;font-size:.74rem;color:#64748b;margin-top:2px}.pp-owas{display:block;font-size:.74rem;color:#94a3b8;text-decoration:line-through}' +
      '.pp-obadge{position:absolute;left:8px;right:8px;bottom:-10px;background:#ea7a45;color:#fff;font-weight:700;font-size:.74rem;border-radius:999px;padding:5px 0;text-align:center}' +
      '.pp-opt.pp-hasbadge{padding-bottom:20px;margin-bottom:10px}' +
      '.pp-subbtn{width:100%;margin-top:14px;min-height:54px;border:0;border-radius:14px;background:#2563eb;color:#fff;font-weight:700;font-size:1rem;cursor:pointer;font-family:inherit}.pp-subbtn[disabled]{opacity:.6;cursor:default}' +
      '.pp-buy .pp-note{color:#64748b}.pp-buy .pp-test{background:#fef3c7;color:#92400e}' +
      /* splash */
      '.pp-splash{align-items:center;background:radial-gradient(circle at 50% 30%,#064e3b,#020617 70%);text-align:center;overflow:hidden}' +
      '.pp-splash .pp-in{max-width:360px;margin:auto;padding:28px 22px;position:relative;z-index:2}' +
      '.pp-check{width:96px;height:96px;margin:0 auto 18px;border-radius:50%;background:linear-gradient(135deg,#10b981,#2dd4bf);display:grid;place-items:center;animation:ppPop .6s cubic-bezier(.2,1.4,.4,1) both}' +
      '.pp-check svg{width:50px;height:50px;stroke:#022c22;stroke-width:3.5;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:40;stroke-dashoffset:40;animation:ppDraw .5s .35s ease forwards}' +
      '.pp-splash h1{font-size:1.7rem;margin:0 0 8px;animation:ppUp .5s .3s both}.pp-splash p{color:#cbd5e1;line-height:1.6;margin:0 0 8px;animation:ppUp .5s .45s both}' +
      '.pp-splash .pp-acts{display:flex;flex-direction:column;gap:10px;margin-top:22px;animation:ppUp .5s .6s both}' +
      '.pp-conf{position:absolute;top:-12px;width:9px;height:14px;opacity:.9;animation:ppFall linear infinite;z-index:1}' +
      '@keyframes ppPop{0%{transform:scale(0)}100%{transform:scale(1)}}@keyframes ppDraw{to{stroke-dashoffset:0}}' +
      '@keyframes ppUp{0%{opacity:0;transform:translateY(14px)}100%{opacity:1;transform:none}}' +
      '@keyframes ppFall{0%{transform:translateY(-20px) rotate(0)}100%{transform:translateY(110vh) rotate(540deg)}}' +
      '@media(prefers-reduced-motion:reduce){.pp-check,.pp-check svg,.pp-splash h1,.pp-splash p,.pp-splash .pp-acts,.pp-isheet,.pp-sc{animation:none;opacity:1;stroke-dashoffset:0}.pp-conf{display:none}.pp-spin{animation:none}}' +
      /* receipt */
      '.pp-rc{background:#0f172a;border:1px solid #334155;border-radius:18px;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
      '.pp-ov#pp-receipt-ov{background:rgba(7,13,28,.18)!important;-webkit-backdrop-filter:blur(10px) saturate(118%)!important;backdrop-filter:blur(10px) saturate(118%)!important}' +
      '#pp-receipt-ov .pp-sheet{background:linear-gradient(135deg,#142B3A 0%,#10192B 58%,#142B3A 100%)!important;background-color:#10192B!important;background-image:linear-gradient(135deg,#142B3A 0%,#10192B 58%,#142B3A 100%)!important;opacity:1!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border:1px solid rgba(49,211,162,.38)!important;box-shadow:0 26px 90px rgba(0,0,0,.48),inset 0 1px 0 rgba(255,255,255,.07)!important}' +
      '#ppReceiptCard{position:relative;background:linear-gradient(135deg,#142B3A 0%,#10192B 58%,#142B3A 100%)!important;background-color:#10192B!important;background-image:linear-gradient(135deg,#142B3A 0%,#10192B 58%,#142B3A 100%)!important;opacity:1!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border:1px solid rgba(49,211,162,.38)!important;border-radius:22px!important;box-shadow:0 18px 48px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.07)!important;color:#F5F8FF!important}' +
      '#ppReceiptCard .pp-rc-b{background:transparent!important;color:#F5F8FF!important}' +
      '.pp-rc-top{background:linear-gradient(135deg,#10b981,#2dd4bf);padding:18px 18px;color:#022c22}' +
      '.pp-rc-top small{letter-spacing:2px;font-weight:800;font-size:.7rem}.pp-rc-top b{display:block;font-size:1.25rem;margin-top:4px}.pp-rc-top span{font-size:.78rem;color:#064e3b}' +
      '.pp-rc-b{padding:6px 18px 18px}.pp-row{display:flex;justify-content:space-between;gap:12px;padding:11px 0;border-bottom:1px solid #1e293b;font-size:.85rem}' +
      '.pp-row span:first-child{color:#94a3b8}.pp-row span:last-child{text-align:right;word-break:break-all}' +
      '.pp-total{display:flex;justify-content:space-between;align-items:center;padding-top:14px;font-weight:800}.pp-total span:last-child{color:#34d399;font-size:1.3rem}' +
      '.pp-toast{position:fixed;left:16px;right:16px;bottom:90px;z-index:3100;background:#10182B;color:#f1f5f9;border:1px solid #10b981;border-radius:14px;padding:13px 15px;font:600 .85rem Inter,system-ui,sans-serif;text-align:center}' +
      '@media print{body>*:not(#pp-receipt-ov){display:none!important}#pp-receipt-ov{position:static;background:#fff;display:block}#pp-receipt-ov .pp-sheet{max-width:none;border:0;background:#fff;padding:0}.pp-noprint{display:none!important}}' +
      '.pp-sc{background:#050B1A!important;background-color:#050B1A!important;background-image:none!important;color:#f1f5f9}' +
      '.pp-sc-top{padding:calc(env(safe-area-inset-top,0px) + 24px) 18px 22px}' +
      '.pp-sc-top .pp-x{background:#142238;color:#d8e6f3;border:1px solid #263c52}' +
      '.pp-sc-gem{background:linear-gradient(135deg,#10b981,#047857);box-shadow:0 12px 36px rgba(16,185,129,.2)}' +
      '.pp-sc-h{font-size:1.05rem;letter-spacing:.08em;color:#a9b8cb}.pp-sc-h span{font-size:1.65rem;color:#f4f8fc;font-weight:800}' +
      '.pp-bcard{max-width:540px;background:#0B1530!important;background-color:#0B1530!important;background-image:none!important;color:#e8f0f7;border:1px solid #20304E;box-shadow:0 18px 45px rgba(0,0,0,.18)}' +
      '.pp-bcard .pp-bc b{color:#f3f7fb}.pp-bcard .pp-bc span{color:#9aadc0}' +
      '.pp-buy{background:#0b1424;color:#f1f5f9;border-top:1px solid #22364b;border-radius:26px 26px 0 0;box-shadow:0 -12px 40px rgba(0,0,0,.28)}' +
      '.pp-plans{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;overflow:visible;padding:14px 2px 8px;margin:0}' +
      '.pp-opt{min-width:0;width:100%;min-height:154px;border:1px solid #20304E;border-radius:18px;padding:15px 13px 16px;background:#0B1530!important;background-color:#0B1530!important;background-image:none!important;color:#FFFFFF;transition:border-color .18s,transform .18s;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start}' +
      '.pp-opt:active{transform:scale(.985)}.pp-opt.pp-sel{border:2px solid #00E5B0;padding:14px 12px 15px;background:#142038!important;background-color:#142038!important;background-image:none!important;box-shadow:0 0 0 2px rgba(0,229,176,.12)}' +
      '.pp-radio{width:18px;height:18px;border-color:#60758a;margin:0 0 13px}.pp-opt.pp-sel .pp-radio{border-color:#10b981}.pp-opt.pp-sel .pp-radio:after{background:#10b981}' +
      '.pp-oname{font-size:.9rem;color:#FFFFFF;font-weight:700}.pp-oprice{font-size:1.55rem;letter-spacing:-.04em;color:#FFFFFF;margin-top:5px}.pp-odur{font-size:.78rem;color:#CBD5E1;margin-top:4px}' +
      '.pp-owas{font-size:.76rem;color:#94A3B8;margin-top:8px;text-decoration:line-through}.pp-obadge{position:static;display:inline-block;background:#142038!important;background-color:#142038!important;background-image:none!important;border:1px solid #20304E;color:#00E5B0;font-size:.7rem;padding:5px 9px;margin-top:9px;width:auto}' +
      '.pp-opt.pp-hasbadge{padding-bottom:16px;margin-bottom:0}.pp-subbtn{background:linear-gradient(135deg,#10b981,#059669);color:#03251b;box-shadow:0 8px 24px rgba(16,185,129,.2);font-weight:800}.pp-subbtn:focus-visible,.pp-opt:focus-visible{outline:3px solid rgba(52,211,153,.6);outline-offset:3px}' +
      '.pp-buy .pp-note{color:#91a5b9}.pp-preview-note{max-width:540px;margin:0 auto 4px;padding:9px 12px;border:1px solid rgba(16,185,129,.25);border-radius:11px;background:rgba(16,185,129,.08);color:#9ee6cb;text-align:center;font-size:.74rem}' +
      '.pp-sc-top,.pp-buy{background:#050B1A!important;background-color:#050B1A!important;background-image:none!important;color:#FFFFFF!important}' +
      '.pp-sc-top .pp-sc-h,.pp-sc-top .pp-sc-h span{color:#FFFFFF!important}' +
      '.pp-bcard,.pp-bcard .pp-bc,.pp-bcard .pp-bc b{background:#0B1530!important;background-color:#0B1530!important;background-image:none!important;color:#FFFFFF!important}' +
      '.pp-bcard .pp-bc span{color:#CBD5E1!important}' +
      '.pp-plans .pp-opt,.pp-plans .pp-opt *{background-color:transparent!important;color:#FFFFFF!important}' +
      '.pp-plans .pp-opt{background:#0B1530!important;background-color:#0B1530!important;background-image:none!important;border-color:#20304E!important}' +
      '.pp-plans .pp-opt.pp-sel{background:#142038!important;background-color:#142038!important;background-image:none!important;border:2px solid #00E5B0!important}' +
      '.pp-plans .pp-opt .pp-oname,.pp-plans .pp-opt .pp-oprice{color:#FFFFFF!important}' +
      '.pp-plans .pp-opt .pp-odur,.pp-plans .pp-opt .pp-owas{color:#CBD5E1!important}' +
      '.pp-plans .pp-opt .pp-radio{background:transparent!important;border-color:#94A3B8!important}' +
      '.pp-plans .pp-opt.pp-sel .pp-radio{border-color:#00E5B0!important}' +
      '.pp-plans .pp-opt.pp-sel .pp-radio:after{background:#00E5B0!important}' +
      '.pp-plans .pp-opt .pp-obadge{background:#142038!important;background-color:#142038!important;border-color:#20304E!important;color:#00E5B0!important}' +
      '.pp-subbtn{background:#00E5B0!important;background-color:#00E5B0!important;background-image:none!important;color:#04121A!important}' +
      '.pp-sc,.pp-sc *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}' +
      '@media(max-width:360px){.pp-plans{grid-template-columns:1fr}.pp-opt{min-height:130px}}' +
      /* Single compact plan picker: all details, packages and checkout in one panel. */
      '.pp-sc{position:fixed!important;inset:0!important;z-index:3050!important;display:flex!important;align-items:center!important;justify-content:center!important;flex-direction:row!important;padding:12px!important;background:rgba(2,6,23,.76)!important;overflow:hidden!important;animation:none!important}' +
      '.pp-plan-sheet{box-sizing:border-box;width:min(100%,540px);max-height:min(76vh,680px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;margin:auto;padding:16px 16px calc(env(safe-area-inset-bottom,0px) + 16px);border:1px solid #20304E;border-radius:22px;background:#050B1A;color:#FFFFFF;box-shadow:0 20px 60px rgba(0,0,0,.42)}' +
      '.pp-plan-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}.pp-plan-head .pp-sc-h{margin:0;text-align:left;font-size:1.12rem;letter-spacing:0;color:#FFFFFF!important;text-transform:none}.pp-plan-head p{margin:3px 0 0;color:#CBD5E1;font-size:.82rem}.pp-plan-head .pp-x{position:static;flex:none;background:#0B1530;color:#FFFFFF;border:1px solid #20304E}' +
      '.pp-plan-label{margin:14px 0 0;color:#CBD5E1;font-size:.78rem;font-weight:700;letter-spacing:.02em}' +
      '.pp-plan-sheet .pp-bcard{padding:11px 10px;gap:11px 9px;border-radius:14px;box-shadow:none}.pp-plan-sheet .pp-bcard .pp-bc svg{width:23px;height:23px;color:#00E5B0}.pp-plan-sheet .pp-bcard .pp-bc b{font-size:.78rem;margin-top:3px}.pp-plan-sheet .pp-bcard .pp-bc span{font-size:.68rem;line-height:1.3}' +
      '.pp-plan-sheet .pp-plans{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;padding:10px 0 4px}.pp-plan-sheet .pp-opt{min-height:0;padding:11px 10px 12px;border-radius:13px}.pp-plan-sheet .pp-opt.pp-sel{padding:10px 9px 11px}.pp-plan-sheet .pp-radio{width:15px;height:15px;margin:0 0 7px}.pp-plan-sheet .pp-oname{font-size:.78rem}.pp-plan-sheet .pp-oprice{font-size:1.18rem;margin-top:3px}.pp-plan-sheet .pp-odur{font-size:.68rem}.pp-plan-sheet .pp-owas{font-size:.67rem;margin-top:5px}.pp-plan-sheet .pp-obadge{font-size:.63rem;padding:3px 7px;margin-top:6px}' +
      '.pp-plan-sheet .pp-subbtn{min-height:46px;margin-top:10px;border-radius:12px;font-size:.9rem;box-shadow:none}.pp-plan-sheet .pp-note{margin-top:7px;font-size:.68rem;line-height:1.35;color:#94A3B8}' +
      '.pp-preview-note{margin-bottom:9px;padding:7px 9px;font-size:.68rem}' +
      '@media(max-width:360px){.pp-plan-sheet{padding:13px 12px;max-height:78vh}.pp-plan-sheet .pp-plans{grid-template-columns:repeat(2,minmax(0,1fr))}.pp-plan-sheet .pp-opt{padding:9px 8px}}' +
      '@media(min-width:600px){.pp-plan-sheet{max-height:76vh;border-radius:22px}}';
    /* PRIME CBT Pro: one complete, static plans page (no split bottom sheet or motion). */
    s.textContent +=
      '.pp-sc{position:fixed!important;inset:0!important;z-index:3050!important;display:block!important;overflow-y:auto!important;overflow-x:hidden!important;padding:0!important;background:#050B1A!important;animation:none!important}' +
      '.pp-plan-sheet{box-sizing:border-box;width:100%!important;max-width:900px!important;min-height:100%!important;max-height:none!important;overflow:visible!important;overscroll-behavior:auto!important;margin:0 auto!important;padding:calc(env(safe-area-inset-top,0px) + 22px) 18px calc(env(safe-area-inset-bottom,0px) + 28px)!important;border:0!important;border-radius:0!important;background:#050B1A!important;box-shadow:none!important}' +
      '.pp-plan-head{max-width:860px;margin:0 auto 20px!important;padding-bottom:14px;border-bottom:1px solid #20304E}' +
      '.pp-plan-head .pp-sc-h{font-size:clamp(1.3rem,4vw,1.8rem)!important;font-weight:850!important;letter-spacing:0!important;text-transform:none!important;color:#FFFFFF!important}' +
      '.pp-plan-head p{font-size:.92rem!important;color:#CBD5E1!important}' +
      '.pp-plan-head .pp-x{width:40px;height:40px;border-radius:12px;background:#0B1530!important;color:#FFFFFF!important;border:1px solid #315486!important}' +
      '.pp-preview-note{max-width:860px;margin:0 auto 14px!important}' +
      '.pp-plan-sheet .pp-bcard{box-sizing:border-box;width:100%;max-width:860px!important;margin:0 auto!important;padding:18px!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:18px 14px!important;border-radius:18px!important;background:#0B1530!important;border:1px solid #20304E!important;box-shadow:none!important}' +
      '.pp-plan-sheet .pp-bcard .pp-bc{display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:4px;padding:8px;min-width:0}' +
      '.pp-plan-sheet .pp-bcard .pp-bc svg{width:30px!important;height:30px!important;color:#00E5B0!important;margin-bottom:3px}' +
      '.pp-plan-sheet .pp-bcard .pp-bc b{font-size:.88rem!important;color:#FFFFFF!important;margin:0!important}' +
      '.pp-plan-sheet .pp-bcard .pp-bc span{font-size:.76rem!important;color:#CBD5E1!important;line-height:1.45!important}' +
      '.pp-plan-label{max-width:860px;margin:24px auto 0!important;font-size:1rem!important;color:#FFFFFF!important}' +
      '.pp-plan-sheet .pp-plans{max-width:860px;margin:0 auto!important;padding:14px 0 6px!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:12px!important}' +
      '.pp-plan-sheet .pp-opt{min-height:138px!important;padding:16px!important;border-radius:16px!important;background:#0B1530!important;border:1px solid #315486!important}' +
      '.pp-plan-sheet .pp-opt.pp-sel{padding:15px!important;border:2px solid #00E5B0!important;background:#142038!important}' +
      '.pp-plan-sheet .pp-opt .pp-radio{width:19px!important;height:19px!important;margin:0 0 10px!important}' +
      '.pp-plan-sheet .pp-opt .pp-oname{font-size:.9rem!important}' +
      '.pp-plan-sheet .pp-opt .pp-oprice{font-size:1.45rem!important}' +
      '.pp-plan-sheet .pp-opt .pp-odur{font-size:.78rem!important}' +
      '.pp-plan-sheet .pp-opt .pp-obadge{margin-top:8px!important}' +
      '.pp-plan-sheet .pp-subbtn{display:block;width:100%;max-width:860px;min-height:54px!important;margin:18px auto 0!important;border-radius:14px!important;background:#00E5B0!important;color:#04121A!important;font-size:1rem!important;font-weight:850!important;box-shadow:none!important}' +
      '.pp-plan-sheet .pp-note{max-width:860px;margin:10px auto 0!important;text-align:center;font-size:.76rem!important;line-height:1.5!important;color:#9AADC0!important}' +
      '@media(min-width:700px){.pp-plan-sheet{padding-left:28px!important;padding-right:28px!important}.pp-plan-sheet .pp-bcard{grid-template-columns:repeat(3,minmax(0,1fr))!important}.pp-plan-sheet .pp-plans{grid-template-columns:repeat(3,minmax(0,1fr))!important}}' +
      '@media(max-width:360px){.pp-plan-sheet{padding-left:12px!important;padding-right:12px!important}.pp-plan-sheet .pp-bcard{gap:12px 8px!important;padding:12px!important}.pp-plan-sheet .pp-opt{min-height:120px!important;padding:11px!important}}' +
      '@media(prefers-reduced-motion:reduce){.pp-sc,.pp-plan-sheet,.pp-plan-sheet *{animation:none!important;transition:none!important}}' +
      '.pp-plan-sheet,.pp-plan-sheet *{animation:none!important;transition:none!important}.pp-plan-sheet .pp-opt:active{transform:none!important}';
    document.head.appendChild(s);
  }

  /* ---------- data ---------- */
  function load(force) {
    if (!db) return Promise.resolve(null);
    if (loading && !force) return loading;
    loading = db.rpc('pro_status').then(function (r) { st = (r && r.data) || null; return st; }).catch(function () { st = null; return null; });
    return loading;
  }
  function loadPopupAccess(force) {
    if (!db) { popupAllowed = false; return Promise.resolve(false); }
    if (popupAccessLoading && !force) return popupAccessLoading;
    popupAccessLoading = load(!!force).then(function (status) {
      var access = status || st;
      // LIVE enables plans for eligible students. TEST enables the plan catalog only
      // for accounts explicitly approved in Premium Access Control.
      var liveAccess = access && access.premium_mode === 'live';
      var testAccess = access && access.premium_mode === 'test' &&
        (access.is_tester === true || access.is_preview === true);
      popupAllowed = !!(access && access.can_manage === true && (liveAccess || testAccess) && access.popup_enabled === true);
      return popupAllowed;
    }).catch(function (err) {
      popupAllowed = false;
      console.warn('[prime-pro] plan access check failed; keeping Manage Your Plan hidden', err);
      return false;
    });
    return popupAccessLoading;
  }
  function init(client, opts) {
    db = client; css();
    introOn = !(opts && opts.intro === false);
    return Promise.all([load(true), loadPopupAccess(false)]).then(async function (results) {
      await resume();
      autoIntro();
      return results[0];
    });
  }
  function status() { return st; }
  function hasPendingReceipt() { return receiptPending; }

  /* reload the status and redraw every card/banner that was mounted on this page */
  function refresh() {
    return load(true).then(function () {
      mounts.forEach(function (m) { mount(m.el, m.opts); });
      document.dispatchEvent(new CustomEvent('prime:pro-changed', { detail: st }));
      return st;
    });
  }

  function toast(msg) {
    var t = document.createElement('div'); t.className = 'pp-toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3600);
  }
  function overlay(id, cls) {
    var old = document.getElementById(id); if (old) old.remove();
    var o = document.createElement('div'); o.id = id; o.className = 'pp-ov' + (cls ? ' ' + cls : '');
    document.body.appendChild(o);
    return o;
  }

  /* ---------- pending payment reference (survives the trip to Paystack) ---------- */
  function keepRef(r) { try { localStorage.setItem(REF_KEY, r); } catch (e) { /* storage blocked */ } }
  function dropRef() { try { localStorage.removeItem(REF_KEY); } catch (e) { /* ignore */ } }
  function pendingRef() {
    var q = '';
    try { q = new URLSearchParams(location.search).get('payment_ref') || ''; } catch (e) { /* ignore */ }
    if (!REF_RE.test(q)) { try { q = localStorage.getItem(REF_KEY) || ''; } catch (e) { q = ''; } }
    return REF_RE.test(q) ? q : '';
  }
  function cleanUrl() {
    try {
      var u = new URL(location.href), had = false;
      ['payment_ref', 'trxref', 'reference'].forEach(function (k) { if (u.searchParams.has(k)) { u.searchParams.delete(k); had = true; } });
      if (had) history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch (e) { /* ignore */ }
  }

  async function fnError(err, fallback) {
    var code = '';
    try { var b = await err.context.json(); code = b && b.error; } catch (e) { /* not JSON */ }
    var map = {
      rate_limited: 'Too many attempts. Wait a few minutes and try again.',
      not_available: 'Prime CBT Pro is not available for your account right now.',
      payments_not_configured: 'Payments are not set up yet.',
      invalid_package: 'That plan is not available.',
      gateway_error: 'Paystack could not start the payment. Try again.',
      unauthorized: 'Please log in again.',
      could_not_create_payment: 'Could not start the payment. Try again.'
    };
    return map[code] || fallback;
  }

  /* ---------- benefits (taken from the plans in the database, de-duplicated) ---------- */
  function benefitList() {
    var seen = {}, out = [];
    ((st && st.plans) || []).forEach(function (p) {
      (p.benefits || []).forEach(function (b) {
        var t = String(b == null ? '' : b).trim(), k = t.toLowerCase();
        if (t && !seen[k]) { seen[k] = 1; out.push(t); }
      });
    });
    return out;
  }
  /* "AI Tutor: Ask questions and get summaries"  ->  title + small description */
  function splitBenefit(b) {
    var m = b.match(/^(.{2,40}?)\s*(?::|\u2013|\u2014|\s-\s)\s*(.+)$/);
    return m ? { t: m[1], d: m[2] } : { t: b, d: '' };
  }
  function benefitIcon(i) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" style="color:' + BCOLORS[i % BCOLORS.length] + '">' + BICONS[i % BICONS.length] + '</svg>';
  }
  function closeAll() {
    ['pp-intro', 'pp-plans'].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); });
  }

  /* ---------- 1) one-time Premium introduction ---------- */
  // The Home introduction stays lightweight; every exploration action opens
  // the dedicated Premium page where the live catalogue and checkout remain.
  async function openIntro() {
    if (!await loadPopupAccess(true)) { closeAll(); return false; }
    closeAll();
    var o = overlay('pp-intro', 'pp-intro');
    o.setAttribute('role', 'presentation');
    o.innerHTML =
      '<style>' +
      '#pp-intro{position:fixed;inset:0;z-index:3060;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(2,7,18,.78);}' +
      '#pp-intro .prime-intro-card{position:relative;width:min(100%,420px);min-height:46vh;display:flex;flex-direction:column;justify-content:center;padding:30px 24px 22px;border:1px solid #20304E;border-radius:24px;background:#10192B!important;color:#FFFFFF;opacity:1!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;box-shadow:0 24px 70px rgba(0,0,0,.48);text-align:center;}' +
      '#pp-intro .prime-intro-mark{width:62px;height:62px;margin:0 auto 17px;border:1px solid rgba(49,211,162,.48);border-radius:19px;background:#070D1C;color:#31D3A2;display:grid;place-items:center;font-size:30px;}' +
      '#pp-intro h2{margin:0;color:#FFFFFF;font-size:1.35rem;line-height:1.25;font-weight:800;}' +
      '#pp-intro p{margin:10px 0 0;color:#B8B8B8;font-size:.88rem;line-height:1.6;}' +
      '#pp-intro .prime-intro-features{display:flex;flex-wrap:wrap;justify-content:center;gap:7px;margin:18px 0 20px;}' +
      '#pp-intro .prime-intro-features span{padding:7px 10px;border:1px solid #20304E;border-radius:999px;background:#070D1C;color:#DCE6F4;font-size:.72rem;font-weight:650;}' +
      '#pp-intro .prime-intro-actions{display:grid;gap:9px;}' +
      '#pp-intro .prime-intro-primary{width:100%;min-height:48px;border:0;border-radius:13px;background:#31D3A2;color:#071629;font-weight:800;font-size:.9rem;}' +
      '#pp-intro .prime-intro-dismiss{width:100%;min-height:42px;border:1px solid #20304E;border-radius:13px;background:transparent;color:#B8B8B8;font-weight:650;font-size:.84rem;}' +
      '</style>' +
      '<section class="prime-intro-card" role="dialog" aria-modal="true" aria-labelledby="primePremiumIntroTitle" aria-describedby="primePremiumIntroCopy">' +
      '<div class="prime-intro-mark" aria-hidden="true">✦</div>' +
      '<h2 id="primePremiumIntroTitle">Meet PRIME CBT Premium</h2>' +
      '<p id="primePremiumIntroCopy">Unlock more ways to study with AI-powered learning tools and enhanced study support.</p>' +
      '<div class="prime-intro-features"><span>AI PDF explanations</span><span>AI summaries</span><span>Flashcards</span><span>Image understanding</span></div>' +
      '<div class="prime-intro-actions"><button type="button" class="prime-intro-primary" id="primeIntroExplore">Explore Premium</button><button type="button" class="prime-intro-dismiss" id="primeIntroDismiss">Maybe later</button></div>' +
      '</section>';
    o.querySelector('#primeIntroExplore').addEventListener('click', function () {
      window.location.assign('/premium.html');
    });
    o.querySelector('#primeIntroDismiss').addEventListener('click', function () { o.remove(); });
    o.addEventListener('click', function (event) { if (event.target === o) o.remove(); });
    var explore = o.querySelector('#primeIntroExplore');
    if (explore) explore.focus();
    return true;
  }

  /* Show Manage Your Plan only once for this signed-in user, on their first eligible site entry. */
  var introScheduled = false;
  function autoIntro() {
    if (introScheduled || !popupAllowed || !introOn || !st || st.premium_mode !== 'live' || st.plan !== 'basic' || !st.can_subscribe || st.is_pro || st.is_unlimited) return;
    if (!db || !db.auth || !db.auth.getUser) return;
    introScheduled = true;
    db.auth.getUser().then(function (result) {
      var user = result && result.data && result.data.user;
      if (!user || !user.id) return;
      var day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      var key = 'prime_pro_intro_seen:' + String(user.id) + ':' + day;
      try { if (localStorage.getItem(key) === '1') return; } catch (e) { /* continue if storage is unavailable */ }
      setTimeout(function () {
        if (document.querySelector('.pp-ov, .pp-sc')) return;
        /* Persist before opening so dismissal or navigation can never trigger it again. */
        try { localStorage.setItem(key, '1'); } catch (e) { /* best effort */ }
        openIntro();
      }, 900);
    }).catch(function () { /* Do not show an account-scoped popup without a verified user. */ });
  }

  /* ---------- 2) subscribe screen: benefits card + plan cards + subscribe button ---------- */
  async function openPlans() {
    if (!await loadPopupAccess(true)) {
      closeAll();
      return false;
    }
    if (!st) { toast('Your plan information is not ready. Please try again.'); return false; }
    closeAll();

    var pageMode = document.body.hasAttribute('data-prime-premium-page');
    var plans = Array.isArray(st.plans) ? st.plans.slice() : [];
    if (!plans.length) {
      toast('Plan details are temporarily unavailable. Please try again later.');
      return;
    }

    var proPlan = plans.filter(function (p) { return p.code === 'pro_1m' || String(p.name).toLowerCase() === 'pro'; })[0];
    var elitePlan = plans.filter(function (p) { return p.code === 'premium_3m' || String(p.name).toLowerCase() === 'elite'; })[0];
    if (!proPlan || !elitePlan) {
      toast('Plan details are temporarily unavailable. Please try again later.');
      return;
    }

    // Load the same global switches and per-plan entitlements that the admin controls.
    var planConfigResult = await db.rpc('premium_plan_catalog');
    var planConfig = planConfigResult && !planConfigResult.error && planConfigResult.data || {};
    var planFeatureMatrix = planConfig.plan_features || {};
    var globalFeatureFlags = planConfig.feature_flags || {};
    var alwaysFreeFeatures = [];
    var featureLabels = {
      detailed_answer_explanations: 'Detailed answer explanations',
      advanced_performance_insights: 'Advanced performance insights',
      ai_tutor: 'AI Tutor', ai_summaries: 'AI Summaries', ai_flashcards: 'AI Flashcards',
      ai_quiz_me: 'AI Quiz Me', ai_mind_maps: 'AI Mind Maps', audio_explainer: 'Audio Explainer',
      ai_video_recommendations: 'AI Video Recommendations', ai_image_understanding: 'AI Image Understanding',
      ai_pdf_explanations: 'AI PDF page explanations', offline_study_downloads: 'Offline Study Downloads',
      reading_progress_tracker: 'Reading Progress Tracker', gpa_cgpa_planner: 'GPA and CGPA Planner',
      smart_revision_planner: 'Smart Revision Planner', learn_full_lessons: 'Full PRIME Learn lessons',
      learn_study_resources: 'Learn study notes and resources', learn_ai_tutor: 'Learn AI Tutor',
      learn_ai_summaries: 'Learn AI summaries', learn_mastery_tests: 'Topic mastery tests',
      learn_ai_flashcards: 'Learn AI flashcards', learn_audio_learning: 'Learn audio lessons',
      learn_exam_insights: 'Learn examination insights',
      learn_personalised_learning: 'Personalised learning and weak-topic analysis'
    };
    function entitlementBenefits(planKey, fallback) {
      var features = planFeatureMatrix[planKey];
      if (!features || typeof features !== 'object') return Array.isArray(fallback) ? fallback.slice() : [];
      return Object.keys(features).filter(function (key) {
        return features[key] === true && globalFeatureFlags[key] === true && alwaysFreeFeatures.indexOf(key) < 0;
      }).map(function (key) { return featureLabels[key] || key.replace(/_/g, ' '); });
    }

    // Basic feature labels are derived from the live free-plan limits in plan_limits.
    // No one-week trial is shown: the current backend has no trial entitlement or trial RPC.
    var basicModeNames = {
      general: 'General practice', quick: 'Quick practice', topic: 'Topic practice',
      timed: 'Timed practice', past: 'Past questions'
    };
    var basicBenefits = (Array.isArray(st.basic_benefits) ? st.basic_benefits : [])
      .map(function (item) {
        var label = basicModeNames[item.feature];
        if (!label) return '';
        return label + (item.max_questions ? ' · up to ' + Number(item.max_questions) + ' questions' : '');
      }).filter(Boolean).concat(entitlementBenefits('basic', []));
    var basicPlan = {
      code: 'basic', name: 'Basic', price: 0, duration: 'Free',
      description: 'Your foundation for effective exam preparation.', benefits: basicBenefits
    };
    var catalog = [
      basicPlan,
      Object.assign({}, proPlan, { id: 'pro', name: 'Pro', description: 'More practice, deeper insights and better preparation · ' + durationTxt(proPlan), benefits: entitlementBenefits('pro', proPlan.benefits) }),
      Object.assign({}, elitePlan, { id: 'elite', name: 'Elite', description: 'The complete premium learning experience · ' + durationTxt(elitePlan), benefits: entitlementBenefits('elite', elitePlan.benefits) })
    ];
    catalog[0].id = 'basic';
    catalog[1].id = 'pro';
    catalog[2].id = 'elite';

    var currentId = st.is_unlimited ? 'unlimited' :
      (st.plan_code === 'pro_1m' ? 'pro' : st.plan_code === 'premium_3m' ? 'elite' : 'basic');
    var currentName = st.is_unlimited ? (st.plan_name || 'Unlimited Access') :
      (currentId === 'basic' ? 'Basic' : currentId === 'pro' ? 'Pro' : 'Elite');
    var selectedIndex = Math.max(0, catalog.findIndex(function (p) { return p.id === currentId; }));
    var canStartCheckout = !!st.can_subscribe || (!!st.is_pro && !st.is_unlimited && !st.is_preview);
    var o = document.createElement('div');
    o.id = 'pp-plans';
    o.className = 'pp-sc pp-manage-screen';
    o.setAttribute('role', pageMode ? 'main' : 'dialog');
    if (!pageMode) o.setAttribute('aria-modal', 'true');
    o.setAttribute('aria-label', pageMode ? 'PRIME CBT Premium' : 'Manage Your Plan');
    o.innerHTML =
      '<style>' +
      '#pp-plans.pp-manage-screen{position:fixed!important;inset:0!important;z-index:3050!important;display:flex!important;align-items:center!important;justify-content:center!important;overflow-y:auto!important;overflow-x:hidden!important;padding:0!important;background:#070D1C!important;background-color:#070D1C!important;background-image:none!important;color:#F4F8FC!important;font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;}' +
      '#pp-plans .mp-shell{position:relative;box-sizing:border-box;width:100%;max-width:552px;min-height:100%;margin:0 auto;padding:calc(env(safe-area-inset-top,0px) + 22px) 28px calc(env(safe-area-inset-bottom,0px) + 24px);display:flex;flex-direction:column;justify-content:flex-start;background:transparent!important;background-color:transparent!important;border:0!important;border-radius:0;box-shadow:none!important;}' +
      '#pp-plans .mp-head{height:44px;display:flex;align-items:center;justify-content:center;position:relative;flex:none;width:100%;margin:0 0 20px;padding:0;background:transparent!important;background-color:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;}' +
      '#pp-plans .mp-head h2{margin:0;color:#F4F8FC;font-size:1.12rem;font-weight:750;letter-spacing:-.02em;text-align:center;text-transform:none;}' +
      '#pp-plans .mp-close{position:absolute;left:0;top:50%;z-index:5;transform:translateY(-50%);width:42px;height:42px;border-radius:50%;border:1px solid #153A58;background:#10243B;color:#F4F8FC;display:grid;place-items:center;font-size:1.25rem;cursor:pointer;touch-action:manipulation;pointer-events:auto;}' +
      '#pp-plans .mp-orb-wrap{height:132px;width:100%;display:flex;align-items:center;justify-content:center;position:relative;flex:none;margin:0 auto 10px;}' +
      '#pp-plans .mp-orb-wrap:before{content:"";position:absolute;width:176px;height:116px;border-radius:50%;background:radial-gradient(ellipse,rgba(49,211,162,.23) 0%,rgba(49,211,162,.09) 42%,rgba(7,13,28,0) 74%);filter:blur(10px);}' +
      '#pp-plans .mp-orb{position:relative;width:86px;height:86px;border-radius:50%;border:3px solid #31D3A2;background:#10192B;display:grid;place-items:center;overflow:hidden;box-shadow:0 0 8px rgba(49,211,162,.5),0 0 22px rgba(49,211,162,.24);}' +
      '#pp-plans .mp-orb{display:grid!important;place-items:center!important;margin-inline:auto!important;}' +
      '#pp-plans .mp-orb img{display:block;width:82%!important;height:82%!important;max-width:100%;max-height:100%;margin:auto;object-fit:contain;border-radius:0;background:transparent;}' +
      '#pp-plans .mp-tagline{margin:-4px 0 4px;text-align:center;color:#F4F8FC;font-size:1.08rem;font-weight:800;letter-spacing:-.02em;line-height:1.3;}#pp-plans .mp-tagline span{display:block;margin-top:6px;color:#AFC3D5;font-size:.8rem;font-weight:450;letter-spacing:0;}'+
      '#pp-plans .mp-tabs{position:relative;isolation:isolate;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;width:100%;height:66px;padding:5px;border-radius:18px;background:transparent;border:0;overflow:hidden;flex:none;margin:0 0 22px;}' +
      '#pp-plans .mp-tab-indicator{display:none!important;}' +
      '#pp-plans .mp-tab{position:relative;z-index:1;min-width:0;border:1px solid #1C3550!important;border-radius:14px;background:#10192B!important;color:#C7D7E7!important;font:650 .96rem Inter,system-ui,sans-serif;cursor:pointer;transition:background .2s,color .2s,border-color .2s,transform .18s;box-shadow:none!important;}' +
      '#pp-plans .mp-tab.is-active,#pp-plans .mp-tab[aria-pressed="true"]{background:#31D3A2!important;color:#06251E!important;border-color:#31D3A2!important;font-weight:850!important;box-shadow:0 5px 18px rgba(49,211,162,.16)!important;}' +
      '#pp-plans .mp-tab:active{transform:scale(.98);}' +
      '#pp-plans .mp-card{box-sizing:border-box;width:100%;min-height:390px;padding:26px 28px 25px;border-radius:22px;background:#101F35;border:1px solid #183A57;color:#F4F8FC;box-shadow:0 12px 30px rgba(0,0,0,.18);transition:background .24s,color .24s,border-color .24s;flex:none;}' +
      
      '#pp-plans .mp-price-row{display:flex;align-items:center;justify-content:space-between;gap:10px;}' +
      '#pp-plans .mp-price{font-size:2.55rem;line-height:1.05;font-weight:850;letter-spacing:-.055em;overflow-wrap:anywhere;}' +
      '#pp-plans .mp-price small{font-size:.95rem;letter-spacing:0;font-weight:600;}' +
      '#pp-plans .mp-period{font-size:.88rem!important;color:#AFC3D5!important;letter-spacing:0!important;font-weight:600!important;white-space:nowrap;}#pp-plans .mp-plan-name{margin-top:5px;color:#F4F8FC;font-size:1.04rem;font-weight:800;letter-spacing:-.02em;}' +
      '#pp-plans .mp-description{font-size:.98rem;margin-top:9px;opacity:.88;}' +
      '#pp-plans .mp-current{display:inline-flex;align-items:center;white-space:nowrap;padding:6px 10px;border-radius:999px;background:#071D2D;color:#8DF2D5;font-size:.68rem;font-weight:800;letter-spacing:.02em;}' +
      
      '#pp-plans .mp-divider{height:1px;background:currentColor;opacity:.28;margin:22px 0 20px;}' +
      '#pp-plans .mp-features-title{font-size:1.12rem;font-weight:800;margin:0 0 14px;}' +
      '#pp-plans .mp-features{list-style:none;margin:0;padding:0;display:grid;gap:12px;}' +
      '#pp-plans .mp-features li{display:flex;align-items:flex-start;gap:12px;font-size:.91rem;line-height:1.35;}' +
      '#pp-plans .mp-check{flex:none;width:21px;height:21px;border-radius:50%;display:grid;place-items:center;background:#062B36;color:#31D3A2;font-size:.78rem;font-weight:900;}' +
      
      '#pp-plans .mp-foot{margin-top:auto;padding-top:16px;}' +
      '#pp-plans .mp-unsure{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:16px;padding:15px 16px;border:1px solid #1B3550;border-radius:16px;background:#10192B;}' +
      '#pp-plans .mp-unsure-copy{display:grid;gap:4px;min-width:0;}' +
      '#pp-plans .mp-unsure-copy strong{font-size:.92rem;color:#F4F8FC;}' +
      '#pp-plans .mp-unsure-copy span{font-size:.76rem;line-height:1.4;color:#AFC3D5;}' +
      '#pp-plans .mp-switch{position:relative;flex:none;width:62px;height:32px;padding:3px;border:1px solid #456078!important;border-radius:999px;background:#26384D!important;color:#FFFFFF!important;cursor:pointer;display:flex;align-items:center;justify-content:flex-start;transition:background .2s,border-color .2s;}' +
      '#pp-plans .mp-switch .mp-switch-thumb{position:absolute;left:4px;top:4px;display:block;width:22px;height:22px;border-radius:50%;background:#FFFFFF!important;box-shadow:0 1px 4px rgba(0,0,0,.3);transition:transform .2s,background .2s;}' +
      '#pp-plans .mp-switch .mp-switch-state{position:absolute;right:7px;top:50%;transform:translateY(-50%);font-size:8px;font-weight:900;letter-spacing:.04em;color:#FFFFFF!important;line-height:1;}' +
      '#pp-plans .mp-switch[aria-checked="true"]{background:#31D3A2!important;border-color:#31D3A2!important;justify-content:flex-end;}' +
      '#pp-plans .mp-switch[aria-checked="true"] .mp-switch-thumb{transform:translateX(30px);background:#06251E!important;}' +
      '#pp-plans .mp-switch[aria-checked="true"] .mp-switch-state{left:8px;right:auto;color:#06251E!important;}' +
      '#pp-plans .mp-status{min-height:20px;text-align:center;color:#AFC3D5;font-size:.78rem;line-height:1.4;margin:0 0 12px;}' +
      '#pp-plans .mp-continue{width:100%;min-height:72px;border:0;border-radius:999px;background:#31D3A2;color:#06251E;font:800 1.08rem Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 26px rgba(49,211,162,.14);transition:transform .18s,opacity .18s;}' +
      '#pp-plans .mp-continue:active:not(:disabled){transform:scale(.985);}' +
      '@media(max-width:390px){#pp-plans .mp-tabs{height:60px;gap:5px;}#pp-plans .mp-tab{font-size:.86rem;}#pp-plans .mp-unsure{padding:13px 14px;}}' +
      '#pp-plans .mp-continue:disabled{opacity:.72;cursor:not-allowed;box-shadow:none;background:#31D3A2;color:#06251E;}' +
      '#pp-plans button:focus-visible{outline:3px solid #8DF2D5;outline-offset:3px;}' +
      '@media(min-width:600px){#pp-plans.pp-manage-screen{padding:0!important;}#pp-plans .mp-shell{min-height:0;max-height:100vh;overflow-y:auto;border:0;border-radius:0;padding:26px 28px 28px;box-shadow:none;}}' +
      '@media(max-width:390px){#pp-plans .mp-shell{padding-left:20px;padding-right:20px;}#pp-plans .mp-card{padding:22px 20px;min-height:360px;}#pp-plans .mp-price{font-size:2.25rem;}#pp-plans .mp-tabs{height:60px;}#pp-plans .mp-continue{min-height:64px;}}' +
      '@media(max-height:760px){#pp-plans .mp-shell{padding-top:calc(env(safe-area-inset-top,0px) + 12px);padding-bottom:calc(env(safe-area-inset-bottom,0px) + 14px);}#pp-plans .mp-head{margin-bottom:8px;}#pp-plans .mp-orb-wrap{height:102px;}#pp-plans .mp-orb{width:72px;height:72px;}#pp-plans .mp-tabs{margin-bottom:14px;height:58px;}#pp-plans .mp-card{min-height:0;padding-top:20px;padding-bottom:20px;}#pp-plans .mp-divider{margin:16px 0;}#pp-plans .mp-features{gap:9px;}#pp-plans .mp-foot{padding-top:14px;}#pp-plans .mp-continue{min-height:58px;}}' +
      '@media(prefers-reduced-motion:reduce){#pp-plans .mp-tab-indicator,#pp-plans .mp-card,#pp-plans .mp-continue{transition:none!important;}}' +
      /* Responsive plan screen: fit the usable viewport, including browser zoom and short landscape screens. */
      '#pp-plans.pp-manage-screen{box-sizing:border-box!important;min-height:0!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain!important;padding:clamp(8px,2.2vh,22px) clamp(8px,2vw,20px)!important;align-items:center!important;}' +
      '#pp-plans .mp-shell{box-sizing:border-box!important;width:min(100%,560px)!important;min-width:0!important;min-height:0!important;height:auto!important;max-height:94vh!important;max-height:94dvh!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain!important;margin:auto!important;padding:clamp(12px,2.4vh,24px) clamp(14px,3vw,28px)!important;border:1px solid #183A57!important;border-radius:clamp(16px,2.4vw,24px)!important;}' +
      '#pp-plans .mp-head{height:clamp(36px,5.5vh,44px)!important;min-height:0!important;margin-bottom:clamp(6px,1.5vh,16px)!important;}' +
      '#pp-plans .mp-close{width:clamp(34px,5vh,42px)!important;height:clamp(34px,5vh,42px)!important;}' +
      '#pp-plans .mp-orb-wrap{height:clamp(54px,12vh,112px)!important;margin-bottom:clamp(4px,1vh,10px)!important;}' +
      '#pp-plans .mp-orb{width:clamp(48px,9vh,78px)!important;height:clamp(48px,9vh,78px)!important;}' +
      '#pp-plans .mp-tabs{height:clamp(46px,7.5vh,60px)!important;gap:clamp(4px,1vw,7px)!important;margin-bottom:clamp(8px,1.8vh,18px)!important;padding:3px!important;}' +
      '#pp-plans .mp-tab{font-size:clamp(.72rem,1.7vw,.92rem)!important;border-radius:11px!important;}' +
      '#pp-plans .mp-card{min-height:0!important;padding:clamp(12px,2.5vh,22px) clamp(12px,2.5vw,24px)!important;border-radius:18px!important;}' +
      '#pp-plans .mp-price{font-size:clamp(1.55rem,4.2vw,2.35rem)!important;}' +
      '#pp-plans .mp-description{font-size:clamp(.78rem,1.7vw,.94rem)!important;}' +
      '#pp-plans .mp-divider{margin:clamp(10px,1.8vh,18px) 0!important;}' +
      '#pp-plans .mp-features-title{font-size:clamp(.9rem,2vw,1.08rem)!important;margin-bottom:clamp(7px,1.2vh,12px)!important;}' +
      '#pp-plans .mp-features{gap:clamp(6px,1.2vh,10px)!important;}' +
      '#pp-plans .mp-features li{font-size:clamp(.74rem,1.6vw,.88rem)!important;line-height:1.32!important;gap:9px!important;}' +
      '#pp-plans .mp-check{width:18px!important;height:18px!important;}' +
      '#pp-plans .mp-unsure{gap:10px!important;margin-top:clamp(8px,1.5vh,14px)!important;padding:clamp(9px,1.6vh,13px) clamp(10px,2vw,14px)!important;}' +
      '#pp-plans .mp-unsure-copy strong{font-size:clamp(.78rem,1.7vw,.9rem)!important;}' +
      '#pp-plans .mp-unsure-copy span{font-size:clamp(.68rem,1.5vw,.76rem)!important;}' +
      '#pp-plans .mp-switch{width:54px!important;height:29px!important;}' +
      '#pp-plans .mp-foot{padding-top:clamp(8px,1.5vh,14px)!important;}' +
      '#pp-plans .mp-status{font-size:clamp(.68rem,1.5vw,.76rem)!important;margin-bottom:8px!important;}' +
      '#pp-plans .mp-continue{min-height:clamp(46px,7vh,58px)!important;font-size:clamp(.88rem,1.8vw,1rem)!important;}' +
      '@media(max-width:480px){#pp-plans.pp-manage-screen{padding:6px!important}#pp-plans .mp-shell{width:100%!important;border-radius:18px!important;padding:12px 13px!important}#pp-plans .mp-card{padding:13px!important}}' +
      '@media(max-height:700px){#pp-plans .mp-shell{max-height:96vh!important;max-height:96dvh!important;padding-top:10px!important;padding-bottom:10px!important}#pp-plans .mp-orb-wrap{height:54px!important;margin-bottom:4px!important}#pp-plans .mp-orb{width:44px!important;height:44px!important;border-width:2px!important}#pp-plans .mp-tabs{height:44px!important;margin-bottom:8px!important}#pp-plans .mp-card{padding-top:11px!important;padding-bottom:11px!important}#pp-plans .mp-divider{margin:9px 0!important}#pp-plans .mp-features{gap:5px!important}#pp-plans .mp-unsure{margin-top:7px!important;padding:8px 10px!important}#pp-plans .mp-foot{padding-top:7px!important}#pp-plans .mp-continue{min-height:44px!important}}' +
      '@media(max-height:540px){#pp-plans .mp-head{height:30px!important;margin-bottom:4px!important}#pp-plans .mp-orb-wrap{height:34px!important}#pp-plans .mp-orb{width:30px!important;height:30px!important}#pp-plans .mp-tabs{height:38px!important;margin-bottom:6px!important}#pp-plans .mp-features li{font-size:.72rem!important}#pp-plans .mp-unsure-copy span{display:none!important}}' +
       /* Exact compact Manage Your Plan sizing. Only the feature/card middle area may scroll. */
       '#pp-plans.pp-manage-screen{position:fixed!important;inset:0!important;width:100vw!important;height:100dvh!important;display:flex!important;align-items:center!important;justify-content:center!important;overflow:hidden!important;padding:12px 12px calc(88px + env(safe-area-inset-bottom,0px))!important;box-sizing:border-box!important;background:rgba(3,8,18,.78)!important;z-index:3050!important;}'+
       '#pp-plans .mp-shell{display:flex!important;flex-direction:column!important;justify-content:flex-start!important;align-items:stretch!important;box-sizing:border-box!important;width:min(100%,430px)!important;max-width:430px!important;height:auto!important;max-height:calc(100dvh - 112px - env(safe-area-inset-bottom,0px))!important;min-height:0!important;margin:auto!important;padding:16px!important;overflow:hidden!important;overscroll-behavior:contain!important;border:1px solid #183A57!important;border-radius:20px!important;box-shadow:0 18px 55px rgba(0,0,0,.48)!important;gap:12px!important;}'+
       '#pp-plans .mp-head{height:28px!important;min-height:28px!important;flex:none!important;margin:0!important;}'+
       '#pp-plans .mp-head h2{font-size:15px!important;line-height:20px!important;}'+
       '#pp-plans .mp-close{width:28px!important;height:28px!important;font-size:13px!important;}'+
       '#pp-plans .mp-orb-wrap{height:64px!important;min-height:64px!important;flex:none!important;margin:0!important;display:flex!important;align-items:center!important;justify-content:center!important;}'+
       '#pp-plans .mp-orb-wrap:before{width:76px!important;height:68px!important;}'+
       '#pp-plans .mp-orb{width:64px!important;height:64px!important;min-width:64px!important;min-height:64px!important;border-width:2px!important;}'+
       '#pp-plans .mp-orb img{width:100%!important;height:100%!important;object-fit:contain!important;}'+
       '#pp-plans .mp-tabs{height:40px!important;min-height:40px!important;flex:none!important;margin:0!important;padding:2px!important;gap:4px!important;}'+
       '#pp-plans .mp-tab{height:36px!important;min-height:36px!important;font-size:14px!important;line-height:1!important;border-radius:9px!important;}'+
       '#pp-plans .mp-card{display:block!important;box-sizing:border-box!important;width:100%!important;height:auto!important;min-height:0!important;max-height:none!important;flex:1 1 auto!important;overflow-y:auto!important;overflow-x:hidden!important;padding:16px!important;border-radius:14px!important;}'+
       '#pp-plans .mp-price{font-size:30px!important;line-height:1.1!important;}'+
       '#pp-plans .mp-current{font-size:12px!important;line-height:1.2!important;}'+
       '#pp-plans .mp-description{font-size:12px!important;line-height:1.35!important;margin-top:5px!important;}'+
       '#pp-plans .mp-divider{margin:10px 0!important;}'+
       '#pp-plans .mp-features-title{font-size:15px!important;line-height:1.2!important;margin:0 0 7px!important;}'+
       '#pp-plans .mp-features{display:flex!important;flex-direction:column!important;gap:6px!important;margin:0!important;padding:0!important;}'+
       '#pp-plans .mp-features li{font-size:13px!important;line-height:1.3!important;gap:6px!important;margin:0!important;}'+
       '#pp-plans .mp-check{width:15px!important;height:15px!important;min-width:15px!important;font-size:11px!important;}'+
       '#pp-plans .mp-unsure{box-sizing:border-box!important;flex:none!important;margin:0!important;padding:12px!important;gap:8px!important;}'+
       '#pp-plans .mp-unsure-copy strong{font-size:14px!important;line-height:1.2!important;}'+
       '#pp-plans .mp-unsure-copy span{display:block!important;font-size:12px!important;line-height:1.3!important;margin-top:3px!important;}'+
       '#pp-plans .mp-switch{width:42px!important;height:24px!important;flex:none!important;}'+
       '#pp-plans .mp-foot{box-sizing:border-box!important;display:flex!important;flex-direction:column!important;flex:none!important;margin:0!important;padding:0!important;gap:6px!important;}'+
       '#pp-plans .mp-status{min-height:0!important;font-size:12px!important;line-height:1.25!important;margin:0!important;}'+
       '#pp-plans .mp-continue{width:100%!important;height:44px!important;min-height:44px!important;max-height:44px!important;font-size:14px!important;line-height:1!important;}'+
       '@media(max-height:620px){#pp-plans.pp-manage-screen{padding-bottom:82px!important;}#pp-plans .mp-shell{gap:8px!important;padding:12px!important;max-height:calc(100dvh - 96px - env(safe-area-inset-bottom,0px))!important;}#pp-plans .mp-orb-wrap,#pp-plans .mp-orb{height:48px!important;min-height:48px!important;width:48px!important;min-width:48px!important;}#pp-plans .mp-tabs{height:36px!important;min-height:36px!important;}#pp-plans .mp-tab{height:32px!important;min-height:32px!important;}#pp-plans .mp-card{padding:12px!important;}#pp-plans .mp-unsure{padding:9px!important;}}'+
       '@media(min-width:600px) and (max-width:899px){#pp-plans.pp-manage-screen{padding:20px 20px 30px!important;}#pp-plans .mp-shell{width:min(72vw,560px)!important;max-width:560px!important;max-height:82dvh!important;padding:22px!important;gap:16px!important;border-radius:24px!important;}#pp-plans .mp-orb-wrap,#pp-plans .mp-orb{width:72px!important;height:72px!important;min-height:72px!important;}#pp-plans .mp-tabs{height:46px!important;min-height:46px!important;}#pp-plans .mp-tab{height:42px!important;min-height:42px!important;font-size:15px!important;}#pp-plans .mp-price{font-size:34px!important;}#pp-plans .mp-features li{font-size:14px!important;}#pp-plans .mp-continue{height:48px!important;min-height:48px!important;}}'+
       '@media(min-width:900px){#pp-plans.pp-manage-screen{padding:24px!important;}#pp-plans .mp-shell{width:min(54vw,620px)!important;max-width:620px!important;max-height:84dvh!important;padding:26px!important;gap:18px!important;border-radius:26px!important;}#pp-plans .mp-orb-wrap,#pp-plans .mp-orb{width:76px!important;height:76px!important;min-height:76px!important;}#pp-plans .mp-tabs{height:48px!important;min-height:48px!important;}#pp-plans .mp-tab{height:44px!important;min-height:44px!important;font-size:16px!important;}#pp-plans .mp-price{font-size:36px!important;}#pp-plans .mp-features li{font-size:14px!important;}#pp-plans .mp-continue{height:50px!important;min-height:50px!important;}}'+
'</style>' +
      (pageMode ? '<style id="prime-premium-page-mode">\n#pp-plans.pp-manage-screen{position:relative!important;inset:auto!important;z-index:auto!important;display:block!important;width:100%!important;min-height:100dvh!important;height:auto!important;overflow:visible!important;padding:0!important;background:#070D1C!important;background-image:radial-gradient(ellipse at 50% 0%,rgba(49,211,162,.12),transparent 42%)!important;color:#F4F8FC!important;}\n#pp-plans .mp-shell{width:min(100%,680px)!important;max-width:680px!important;min-height:100dvh!important;height:auto!important;max-height:none!important;margin:0 auto!important;padding:calc(env(safe-area-inset-top,0px) + 14px) 20px calc(96px + env(safe-area-inset-bottom,0px))!important;display:flex!important;flex-direction:column!important;gap:0!important;overflow:visible!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;}\n#pp-plans .mp-head{height:58px!important;min-height:58px!important;margin:0 0 22px!important;padding:0 0 14px!important;justify-content:center!important;border-bottom:1px solid #1E3046!important;}\n#pp-plans .mp-head h2{font-size:1rem!important;font-weight:800!important;letter-spacing:.08em!important;}\n#pp-plans .mp-close{left:0!important;width:40px!important;height:40px!important;border-radius:13px!important;background:#10192B!important;border:1px solid #263B50!important;color:#EAF2FA!important;}\n#pp-plans .mp-orb-wrap{height:78px!important;min-height:78px!important;margin:0 auto 12px!important;}\n#pp-plans .mp-orb-wrap:before{width:190px!important;height:92px!important;background:radial-gradient(ellipse,rgba(49,211,162,.18),transparent 72%)!important;filter:blur(8px)!important;}\n#pp-plans .mp-orb{width:70px!important;height:70px!important;min-width:70px!important;min-height:70px!important;border:2px solid #31D3A2!important;background:#10192B!important;box-shadow:0 0 0 7px rgba(49,211,162,.07),0 0 24px rgba(49,211,162,.18)!important;}\n#pp-plans .mp-orb img{width:78%!important;height:78%!important;object-fit:contain!important;}\n#pp-plans .mp-tagline{margin:0 auto 22px!important;max-width:440px!important;text-align:center!important;color:#F5F8FC!important;font-size:clamp(1.2rem,4vw,1.55rem)!important;font-weight:850!important;letter-spacing:-.045em!important;line-height:1.2!important;}\n#pp-plans .mp-tagline span{margin-top:8px!important;color:#9EB0C4!important;font-size:.84rem!important;font-weight:450!important;letter-spacing:0!important;line-height:1.5!important;}\n#pp-plans .mp-tabs{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important;width:100%!important;height:58px!important;min-height:58px!important;margin:0 0 16px!important;padding:5px!important;border:1px solid #243A52!important;border-radius:17px!important;background:#10192B!important;overflow:visible!important;}\n#pp-plans .mp-tab-indicator{display:none!important;}\n#pp-plans .mp-tab{height:46px!important;min-height:46px!important;border:1px solid transparent!important;border-radius:12px!important;background:transparent!important;color:#9EADC0!important;font-size:.9rem!important;font-weight:750!important;box-shadow:none!important;}\n#pp-plans .mp-tab.is-active,#pp-plans .mp-tab[aria-pressed=true]{background:#31D3A2!important;color:#061A19!important;border-color:#31D3A2!important;box-shadow:0 5px 18px rgba(49,211,162,.18)!important;}\n#pp-plans .mp-card{width:100%!important;min-height:0!important;height:auto!important;flex:none!important;box-sizing:border-box!important;padding:22px 20px!important;border:1px solid #263B50!important;border-top:3px solid #31D3A2!important;border-radius:22px!important;background:#10192B!important;color:#F4F8FC!important;box-shadow:0 18px 40px rgba(0,0,0,.22)!important;}\n#pp-plans .mp-price-row{align-items:flex-start!important;gap:12px!important;}\n#pp-plans .mp-price{font-size:clamp(2.3rem,9vw,3.1rem)!important;line-height:1!important;font-weight:850!important;letter-spacing:-.06em!important;color:#31D3A2!important;}\n#pp-plans .mp-current{margin-top:5px!important;background:#123B37!important;color:#65E8C2!important;font-size:.65rem!important;}\n#pp-plans .mp-description{margin-top:10px!important;color:#AFC0D2!important;font-size:.9rem!important;line-height:1.5!important;opacity:1!important;}\n#pp-plans .mp-divider{height:1px!important;margin:20px 0!important;background:#2A3D53!important;opacity:1!important;}\n#pp-plans .mp-features-title{margin:0 0 14px!important;color:#F4F8FC!important;font-size:1.04rem!important;font-weight:800!important;}\n#pp-plans .mp-benefit-groups{display:flex!important;flex-direction:column!important;gap:13px!important;}\n#pp-plans .mp-benefit-group{display:flex!important;align-items:flex-start!important;gap:12px!important;padding:5px 0!important;border:0!important;border-radius:0!important;background:transparent!important;}\n#pp-plans .mp-benefit-icon{display:grid!important;place-items:center!important;flex:0 0 25px!important;width:25px!important;height:25px!important;background:transparent!important;color:#31D3A2!important;}\n#pp-plans .mp-benefit-icon svg{width:23px!important;height:23px!important;}\n#pp-plans .mp-benefit-copy{display:flex!important;flex-direction:column!important;gap:3px!important;min-width:0!important;}\n#pp-plans .mp-benefit-copy strong{color:#F4F8FC!important;font-size:.88rem!important;font-weight:750!important;line-height:1.25!important;}\n#pp-plans .mp-benefit-copy small{color:#AFC3D5!important;font-size:.76rem!important;line-height:1.45!important;}\n#pp-plans .mp-empty-benefits{color:#AFC3D5!important;font-size:.84rem!important;}\n#pp-plans .mp-features{display:grid!important;grid-template-columns:1fr!important;gap:0!important;margin:0!important;padding:0!important;list-style:none!important;}\n#pp-plans .mp-features li{display:flex!important;align-items:flex-start!important;gap:11px!important;padding:11px 0!important;border-bottom:1px solid #1E3046!important;color:#DCE6F0!important;font-size:.88rem!important;line-height:1.45!important;}\n#pp-plans .mp-features li:last-child{border-bottom:0!important;padding-bottom:0!important;}\n#pp-plans .mp-check{display:grid!important;place-items:center!important;flex:0 0 21px!important;width:21px!important;height:21px!important;margin-top:0!important;border-radius:7px!important;background:#123B37!important;color:#31D3A2!important;font-size:.72rem!important;}\n#pp-plans .mp-unsure{display:none!important;}\n#pp-plans .mp-foot{margin:16px 0 0!important;padding:0!important;}\n#pp-plans .mp-status{min-height:0!important;margin:0 0 12px!important;color:#91A5BA!important;font-size:.78rem!important;line-height:1.45!important;text-align:center!important;}\n#pp-plans .mp-continue{width:100%!important;height:54px!important;min-height:54px!important;border:0!important;border-radius:15px!important;background:#31D3A2!important;color:#061A19!important;font-size:.98rem!important;font-weight:850!important;box-shadow:0 9px 22px rgba(49,211,162,.13)!important;}\n#pp-plans .mp-continue:disabled{background:#203A3B!important;color:#8CA9A3!important;box-shadow:none!important;opacity:1!important;}\n@media(min-width:700px){#pp-plans .mp-shell{padding-left:28px!important;padding-right:28px!important;}#pp-plans .mp-card{padding:30px!important;}#pp-plans .mp-features{grid-template-columns:1fr 1fr!important;column-gap:24px!important;}#pp-plans .mp-features li{font-size:.9rem!important;}}\n@media(max-width:380px){#pp-plans .mp-shell{padding-left:14px!important;padding-right:14px!important;}#pp-plans .mp-card{padding:18px 15px!important;}#pp-plans .mp-tab{font-size:.82rem!important;}}\n@media(prefers-reduced-motion:reduce){#pp-plans *{transition:none!important;}}\n</style>' : '') +
      '<main class="mp-shell">' +
        '<header class="mp-head"><button type="button" class="mp-close" id="mpClose" aria-label="' + (pageMode ? 'Back' : 'Close') + '">' + (pageMode ? '&#8592;' : '&#10005;') + '</button><h2>' + (pageMode ? 'PRIME CBT PREMIUM' : 'Manage Your Plan') + '</h2></header>' +
        '<div class="mp-orb-wrap"><div class="mp-orb"><img src="/prime-cbt-app-icon.svg" alt="PRIME CBT logo"></div></div>' +
        '<p class="mp-tagline">Your learning. Your advantage.<span>Choose the access level that matches your goals.</span></p>' +
        '<nav class="mp-tabs" role="group" aria-label="Select a plan"><span class="mp-tab-indicator" id="mpIndicator"></span>' +
          '<button type="button" class="mp-tab" data-index="0" aria-pressed="true">Basic</button>' +
          '<button type="button" class="mp-tab" data-index="1" aria-pressed="false">Pro</button>' +
          '<button type="button" class="mp-tab" data-index="2" aria-pressed="false">Elite</button>' +
        '</nav>' +
        '<section class="mp-card" id="mpCard" aria-live="polite"></section>' +
        '<section class="mp-unsure" aria-label="Not sure yet"><div class="mp-unsure-copy"><strong>Not sure yet?</strong><span>Still deciding? You can come back to your plan choices anytime.</span></div><button type="button" class="mp-switch" id="mpUnsure" role="switch" aria-checked="false" aria-label="Not sure yet: off"><span class="mp-switch-state" aria-hidden="true">OFF</span><span class="mp-switch-thumb" aria-hidden="true"></span></button></section>' +
        '<footer class="mp-foot"><p class="mp-status" id="mpStatus"></p><button type="button" class="mp-continue" id="mpContinue">Continue</button></footer>' +
      '</main>';
    document.body.appendChild(o);

    var card = o.querySelector('#mpCard');
    var tabs = Array.prototype.slice.call(o.querySelectorAll('.mp-tab'));
    var indicator = o.querySelector('#mpIndicator');
    var continueBtn = o.querySelector('#mpContinue');
    var statusLine = o.querySelector('#mpStatus');
    var unsureToggle = o.querySelector('#mpUnsure');
    if (unsureToggle) unsureToggle.addEventListener('click', function () {
      var on = unsureToggle.getAttribute('aria-checked') !== 'true';
      unsureToggle.setAttribute('aria-checked', on ? 'true' : 'false');
      unsureToggle.setAttribute('aria-label', 'Not sure yet: ' + (on ? 'on' : 'off'));
      var state = unsureToggle.querySelector('.mp-switch-state');
      if (state) state.textContent = on ? 'ON' : 'OFF';
    });

    function planPrice(plan) { return Number(plan.price || 0) <= 0 ? 'FREE' : naira(plan.price); }
    function compactBenefitGroups(plan) {
      var source = Array.isArray(plan.benefits) ? plan.benefits : [];
      var rows = [];
      function add(icon, title, description) {
        rows.push('<li class="mp-benefit-group"><span class="mp-benefit-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + icon + '</svg></span><span class="mp-benefit-copy"><strong>' + esc(title) + '</strong><small>' + esc(description) + '</small></span></li>');
      }
      if (plan.id === 'pro') {
        add('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>', 'AI PDF Assistant', 'Explain pages, summarize PDFs and create flashcards.');
        add('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 15-5-5L5 20"/>', 'AI Image Assistant', 'Get help understanding images.');
      } else if (plan.id === 'elite') {
        add('<path d="M12 3l2.2 5.2L20 10l-5.8 1.8L12 17l-2.2-5.2L4 10l5.8-1.8z"/>', 'Everything in Pro', 'All AI PDF and image tools included.');
        add('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', '3 Months of Access', 'Enjoy PRIME CBT Premium for three months.');
      } else {
        var practice = [], learning = [], other = [];
        source.forEach(function(x){
          if (/practice|mock exam|past question|question/i.test(x)) practice.push(x);
          else if (/material|resource|lesson|study|course|learning/i.test(x)) learning.push(x);
          else other.push(x);
        });
        if (practice.length) add('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>','Practice options',practice.join(' · '));
        if (learning.length) add('<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 4.5V22M8 7h8"/>','Learning features',learning.join(' · '));
        if (other.length) add('<path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7z"/>','Free plan access',other.join(' · '));
      }
      return rows;
    }
    function render() {
      var plan = catalog[selectedIndex];
      var isCurrent = currentId === plan.id;
      var groupedBenefits = compactBenefitGroups(plan);
      card.className = 'mp-card';
      card.innerHTML =
        '<div class="mp-price-row"><div class="mp-price">' + esc(planPrice(plan)) + (plan.id !== 'basic' ? '<small class="mp-period"> / ' + esc(durationTxt(plan)) + '</small>' : '') + '</div>' +
        (isCurrent ? '<span class="mp-current">CURRENT PLAN</span>' : '') + '</div>' +
        '<div class="mp-plan-name">PRIME CBT ' + esc(plan.name) + '</div>' +
        '<div class="mp-description">' + esc(plan.id === 'basic' ? 'Your foundation for effective exam preparation.' : plan.description || durationTxt(plan)) + '</div>' +
        '<div class="mp-divider"></div><h3 class="mp-features-title">Your benefits</h3>' +
        (groupedBenefits.length ? '<ul class="mp-features mp-benefit-groups">' + groupedBenefits.join('') + '</ul>' : '<p class="mp-empty-benefits">Benefits will appear here when enabled for this plan.</p>');
      tabs.forEach(function (tab, index) {
        var active = index === selectedIndex;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-pressed', active ? 'true' : 'false');
        tab.setAttribute('data-active', active ? 'true' : 'false');
      });
      indicator.style.setProperty('--mp-index', String(selectedIndex));
      if (isCurrent) {
        continueBtn.disabled = true;
        continueBtn.textContent = 'Current Plan';
        statusLine.textContent = 'You are currently on the ' + currentName + ' plan.';
      } else if (currentId === 'unlimited') {
        continueBtn.disabled = true;
        continueBtn.textContent = 'Current Plan';
        statusLine.textContent = 'Your current plan is ' + currentName + '. Plan changes are managed by your account administrator.';
      } else if (!canStartCheckout) {
        continueBtn.disabled = true;
        continueBtn.textContent = 'Continue';
        statusLine.textContent = 'Plan changes are not currently enabled for this account.';
      } else if (plan.id === 'basic') {
        continueBtn.disabled = true;
        continueBtn.textContent = 'Basic is free';
        statusLine.textContent = 'Basic is the free plan. Select Pro or Elite to subscribe.';
      } else {
        continueBtn.disabled = false;
        continueBtn.textContent = 'Subscribe Now';
        statusLine.textContent = 'Selected plan: ' + plan.name + '. Your subscription changes only after Paystack confirms successful payment.';
      }
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        selectedIndex = Number(tab.getAttribute('data-index'));
        render();
      });
    });
    var onKey = null, closing = false, closeHandled = false;
    function closeScreen() {
      if (closing || !o.isConnected) return;
      closing = true;
      if (onKey) document.removeEventListener('keydown', onKey);
      if (pageMode) {
        try {
          var referrer = document.referrer ? new URL(document.referrer) : null;
          if (referrer && referrer.origin === location.origin) { history.back(); return; }
        } catch (e) { /* use profile fallback */ }
        window.location.href = 'profile.html';
        return;
      }
      o.remove();
    }
    var closeButton = o.querySelector('#mpClose');
    closeButton.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (closeHandled) return;
      closeHandled = true;
      closeScreen();
    }, { once: true });
    continueBtn.onclick = function () {
      var plan = catalog[selectedIndex];
      if (continueBtn.disabled || !canStartCheckout || !plan || plan.id === 'basic' || plan.id === currentId) return;
      buy(plan.code, continueBtn);
    };
    onKey = function (event) {
      if (event.key === 'Escape' && document.getElementById('pp-plans') === o) closeScreen();
    };
    document.addEventListener('keydown', onKey);
    o.querySelector('#mpClose').focus();
    render();
  }

  /* ---------- start a real Paystack payment ---------- */
  async function buy(code, btn) {
    if (!db) return;
    var plan = (st.plans || []).filter(function (p) { return p.code === code; })[0];
    if (!plan) return;
    var all = document.querySelectorAll('#pp-plans .pp-opt, #pp-plans .pp-subbtn, #pp-plans .mp-continue');
    var label = btn.textContent;
    all.forEach(function (x) { x.disabled = true; });
    btn.textContent = 'Opening payment…';
    try {
      var r = await db.functions.invoke('paystack-init', { body: { package_code: code } });
      if (r.error) throw new Error(await fnError(r.error, 'Could not start payment. Try again.'));
      var d = r.data || {};
      if (!d.authorization_url || !/^https:\/\//.test(d.authorization_url) || !REF_RE.test(d.reference || '')) throw new Error('Could not start payment. Try again.');
      keepRef(d.reference);
      window.location.href = d.authorization_url;   // Paystack payment page
    } catch (e) {
      all.forEach(function (x) { x.disabled = false; });
      btn.textContent = label;
      toast((e && e.message) || 'Could not start payment. Try again.');
      try { console.error('PrimePro buy failed', code, e); } catch (x) { /* ignore */ }
    }
  }

  /* ---------- coming back from Paystack: confirm the payment on the server ---------- */
  async function resume() {
    if (resumed || !db) return;
    var ref = pendingRef();
    if (!ref) return;
    resumed = true;

    var fromUrl = /[?&]payment_ref=/.test(location.search);
    var o = fromUrl ? overlay('pp-wait') : document.createElement('div');
    o.innerHTML = '<div class="pp-sheet" role="dialog" aria-modal="true" aria-label="Confirming payment" style="text-align:center"><div class="pp-spin"></div><div class="pp-h" style="justify-content:center"><h2>Confirming your payment</h2></div><div class="pp-note" id="ppWaitMsg">Please wait while we check with Paystack.</div><button type="button" class="pp-btn pp-ghost pp-full" id="ppWaitCancel" style="margin-top:16px">Cancel</button><div class="pp-note">If you already paid, your plan still switches on automatically.</div></div>';

    var cancelled = false;
    o.querySelector('#ppWaitCancel').onclick = function () { cancelled = true; dropRef(); cleanUrl(); o.remove(); };

    var d = null, gone = false;
    // Verify immediately, then use short retries. A bank-transfer/card callback
    // should not leave students waiting through eight four-second intervals.
    var tries = fromUrl ? 3 : 1;
    for (var i = 0; i < tries; i++) {
      if (cancelled) return;
      var r = await db.functions.invoke('paystack-verify', { body: { reference: ref } });
      if (cancelled) return;
      if (r.error) {
        var status = r.error.context && r.error.context.status;
        if (status === 404 || status === 400) { gone = true; break; }
        d = null;
      } else {
        d = r.data || null;
        if (d && d.status !== 'initiated' && d.status !== 'pending') break;
      }
      if (i < tries - 1) await wait(1500);
    }

    if (cancelled) return;
    if (gone) { dropRef(); cleanUrl(); o.remove(); return; }

    if (d && (d.status === 'success' || d.status === 'refunded')) {
      dropRef(); cleanUrl(); o.remove();
      if (d.status === 'refunded') { toast('This payment was refunded.'); await refresh(); return false; }
      var months = 0;
      try { var q = await db.from('pro_payments').select('months,plan_code').eq('reference', ref).maybeSingle(); months = q && q.data && q.data.months; var planCode = q && q.data && q.data.plan_code; } catch (e) { /* receipt shows a dash */ }
      await refresh();
      if (window.PrimeQuota && window.PrimeQuota.usage) { try { window.PrimeQuota.usage(db, true); } catch (e) { /* ignore */ } }
      dropRef(); receiptPending = true;
      var confirmedReceipt = {
        reference: d.reference, receipt_no: d.receipt_no, package_name: d.package_name, months: d.months || months, plan_code: planCode || d.plan_code,
        amount_kobo: d.amount_kobo, charged_amount_kobo: d.charged_amount_kobo || d.amount_kobo,
        currency: d.currency || 'NGN', channel: d.channel || 'Paystack', gateway_environment: d.gateway_environment,
        paid_at: d.paid_at, expires_at_plan: d.expires_at_plan || d.expires_at || (st && st.expires_at),
        email: d.email, customer_name: d.customer_name, receipt_email_status: d.receipt_email_status || 'pending'
      };
      // Show the upgrade confirmation first, then the official receipt. The plan
      // page remains underneath; dismissing the receipt returns to the refreshed plan view.
      splash(confirmedReceipt);
      setTimeout(function () {
        var success = document.getElementById('pp-splash');
        if (success) success.remove();
        receipt(confirmedReceipt);
      }, 2200);
      return true;
    }

    if (d && d.status && d.status !== 'initiated' && d.status !== 'pending') {   // failed, abandoned, expired
      dropRef(); cleanUrl(); o.remove();
      toast('Payment was not completed. You can try again from the plans.');
      return false;
    }

    // Keep the reference locally while Paystack settles. The webhook is authoritative;
    // the next Premium visit can safely re-check this same transaction.
    cleanUrl();
    if (!fromUrl) return false;
    o.innerHTML = '<div class="pp-sheet" role="dialog" aria-modal="true" aria-label="Payment pending"><div class="pp-h"><h2>Payment still pending</h2></div>' +
      '<div class="pp-note" style="font-size:.88rem;color:#cbd5e1">We have not received confirmation from Paystack yet. If you already paid, your plan switches on automatically within a few minutes. You can close this page.</div>' +
      '<button type="button" class="pp-btn pp-full" id="ppWaitOk" style="margin-top:16px">OK</button></div>';
    o.querySelector('#ppWaitOk').onclick = function () { o.remove(); refresh(); };
    return false;
  }

  /* ---------- congratulations splash ---------- */
  function splash(r) {
    var o = overlay('pp-splash', 'pp-splash');
    var colors = ['#10b981', '#2dd4bf', '#f59e0b', '#a78bfa', '#f472b6', '#38bdf8'], conf = '';
    var plan = (st && st.plans || []).filter(function (p) { return p.code === r.plan_code; })[0];
    var benefits = plan && Array.isArray(plan.benefits) ? plan.benefits : [];
    var benefitsHtml = benefits.length
      ? '<ul style="text-align:left;color:#d1fae5;font-size:.82rem;line-height:1.55;margin:14px auto 0;padding-left:20px">' +
        benefits.map(function (b) { return '<li style="margin:4px 0">' + esc(typeof b === 'string' ? b : (b.label || b.name || 'Premium benefit')) + '</li>'; }).join('') + '</ul>'
      : '<p style="font-size:.82rem;color:#a7f3d0">Your purchased plan benefits are now active.</p>';
    for (var i = 0; i < 34; i++) {
      conf += '<i class="pp-conf" style="left:' + Math.round(Math.random() * 100) + '%;background:' + colors[i % colors.length] + ';animation-duration:' + (2.6 + Math.random() * 2.4).toFixed(2) + 's;animation-delay:' + (Math.random() * 1.8).toFixed(2) + 's;border-radius:' + (i % 3 ? '2px' : '50%') + '"></i>';
    }
    o.innerHTML = conf + '<div class="pp-in" role="dialog" aria-modal="true" aria-label="Upgrade successful">' +
      '<div class="pp-check"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
      '<h1>Congratulations!</h1>' +
      '<p>You are now on <b style="color:#34d399">Prime ' + esc(r.package_name) + '</b>.<br>All your benefits are active right now.</p>' +
      '<p style="font-size:.85rem;color:#94a3b8">' + (r.emailed ? 'Your receipt was sent to ' + esc(r.email || 'your email') + '.' : 'Your official payment receipt is ready next.') + '</p>' +
      benefitsHtml +
      '<div class="pp-acts"><button type="button" class="pp-btn pp-full" id="ppGo">Start using Pro</button><button type="button" class="pp-btn pp-ghost pp-full" id="ppRc">View receipt</button></div></div>';
    o.querySelector('#ppGo').onclick = function () { o.remove(); document.dispatchEvent(new CustomEvent('prime:pro-changed', { detail: st })); };
    o.querySelector('#ppRc').onclick = function () { o.remove(); receipt(r); };
  }

  /* ---------- receipt ---------- */
  function receipt(r) {
    var o = overlay('pp-receipt-ov');
    function finishReceipt() {
      o.remove();
      receiptPending = false;
      document.dispatchEvent(new CustomEvent('prime:receipt-closed'));
      if (document.body.hasAttribute('data-prime-premium-page')) {
        refresh().then(function () { openPlans(); });
      }
    }
    var test = r.gateway_environment === 'test' || String(r.reference || '').indexOf('TEST-') === 0;
    var row = function (k, v) { return '<div class="pp-row"><span>' + esc(k) + '</span><span>' + esc(v || '-') + '</span></div>'; };
    var paidAt = dateTxt(r.paid_at) + (r.paid_at ? ', ' + timeTxt(r.paid_at) + ' WAT' : '');
    var emailStatus = r.receipt_email_status === 'sent'
      ? 'Receipt emailed to ' + (r.email || 'your registered email') + '.'
      : 'Your receipt is ready here. Email delivery is ' + (r.receipt_email_status || 'pending') + '.';
    o.innerHTML = '<div class="pp-sheet" role="dialog" aria-modal="true" aria-label="Payment receipt">' +
      '<div class="pp-h pp-noprint"><h2>Payment confirmed</h2><button type="button" class="pp-x" id="ppRx" aria-label="Close">&#10005;</button></div>' +
      '<div class="pp-rc" id="ppReceiptCard"><div class="pp-rc-top"><small>PRIME CBT · OFFICIAL RECEIPT</small><b>Payment receipt</b><span>PAID · CONFIRMED</span></div>' +
      '<div class="pp-rc-b">' +
      row('Customer', r.customer_name || (r.email ? r.email.split('@')[0] : 'PRIME CBT student')) +
      row('Email', r.email) +
      row('Premium plan', 'PRIME CBT ' + (r.package_name || 'Premium')) +
      row('Duration', r.months ? monthsTxt(r.months) : (r.plan_code === 'premium_3m' ? '3 months' : '-')) +
      row('Payment date', paidAt) +
      (r.expires_at_plan || r.expires_at ? row('Valid until', dateTxt(r.expires_at_plan || r.expires_at)) : '') +
      row('Payment method', r.channel || 'Paystack') +
      row('Payment provider', 'Paystack') +
      row('Currency', r.currency || 'NGN') +
      (Number(r.charged_amount_kobo || r.amount_kobo) > Number(r.amount_kobo || 0) ? row('Gateway fee', nairaK(Number(r.charged_amount_kobo) - Number(r.amount_kobo))) : '') +
      row('Transaction reference', r.reference) +
      row('Receipt number', r.receipt_no || '-') +
      '<div class="pp-total"><span>Total paid</span><span>' + nairaK(r.charged_amount_kobo || r.amount_kobo) + '</span></div>' +
      (test ? '<div class="pp-test" style="margin-top:14px;margin-bottom:0">TEST payment. No money was charged.</div>' : '') +
      '<div style="margin-top:18px;padding-top:14px;border-top:1px solid #26364c;color:#94a3b8;font-size:.72rem;line-height:1.55">PRIME CBT · prime-cbt.name.ng<br>Keep this receipt as proof of payment. For assistance, use Support &amp; Review in your account.</div>' +
      '</div></div>' +
      '<div class="pp-note pp-noprint" id="ppReceiptEmailStatus" style="margin-top:12px">' + esc(emailStatus) + '</div>' +
      '<div class="pp-noprint" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">' +
      '<button type="button" class="pp-btn pp-full" id="ppPrint" style="flex:1">Save as PDF</button>' +
      '<button type="button" class="pp-btn pp-ghost pp-full" id="ppImage" style="flex:1">Download image</button>' +
      '<button type="button" class="pp-btn pp-ghost pp-full" id="ppContinue" style="margin-top:10px">Continue to my plan</button>' +
      '</div></div>';
    o.addEventListener('click', function (e) { if (e.target === o) finishReceipt(); });
    o.querySelector('#ppRx').onclick = finishReceipt;
    o.querySelector('#ppContinue').onclick = finishReceipt;
    o.querySelector('#ppPrint').onclick = function () {
      var after = function () { window.removeEventListener('afterprint', after); finishReceipt(); };
      window.addEventListener('afterprint', after);
      window.print();
    };
    o.querySelector('#ppImage').onclick = function () { downloadReceiptImage(r, finishReceipt); };
  }

  function downloadReceiptImage(r, onDownloaded) {
    var rows = [
      ['CUSTOMER', r.customer_name || (r.email ? r.email.split('@')[0] : 'PRIME CBT student')],
      ['EMAIL', r.email || '-'],
      ['PLAN', 'PRIME CBT ' + (r.package_name || 'Premium')],
      ['DURATION', r.months ? monthsTxt(r.months) : (r.plan_code === 'premium_3m' ? '3 months' : '-')],
      ['PAID ON', dateTxt(r.paid_at) + (r.paid_at ? ', ' + timeTxt(r.paid_at) + ' WAT' : '-')],
      ['VALID UNTIL', dateTxt(r.expires_at_plan || r.expires_at) || 'As applicable'],
      ['PAYMENT METHOD', r.channel || 'Paystack'],
      ['PROVIDER / CURRENCY', 'Paystack · ' + (r.currency || 'NGN')],
      ['TRANSACTION REFERENCE', r.reference || '-'],
      ['RECEIPT NUMBER', r.receipt_no || '-']
    ];
    var escXml = function (v) { return String(v == null ? '-' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;'); };
    var y = 270, textRows = '';
    rows.forEach(function (item) {
      textRows += '<text x="64" y="' + y + '" fill="#9fb0c5" font-size="18">' + escXml(item[0]) + '</text>' +
        '<text x="936" y="' + y + '" fill="#f4f8fc" font-size="18" text-anchor="end">' + escXml(item[1]) + '</text>';
      y += 58;
      textRows += '<path d="M64 ' + (y - 25) + 'H936" stroke="#26364c" stroke-width="1"/>';
    });
    var totalY = y + 8;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="' + (totalY + 190) + '" viewBox="0 0 1000 ' + (totalY + 190) + '">' +
      '<rect width="100%" height="100%" fill="#070d1c"/><rect x="24" y="24" width="952" height="' + (totalY + 130) + '" rx="28" fill="#10192b" stroke="#263851" stroke-width="2"/>' +
      '<path d="M24 52Q24 24 52 24H948Q976 24 976 52V210H24Z" fill="#31d3a2"/>' +
      '<text x="64" y="88" fill="#061b18" font-size="20" font-weight="800" letter-spacing="5">PRIME CBT</text>' +
      '<text x="64" y="145" fill="#061b18" font-size="38" font-weight="800">PAYMENT RECEIPT</text>' +
      '<text x="64" y="184" fill="#064e3b" font-size="18" font-weight="700">PAID · CONFIRMED</text>' +
      textRows +
      '<text x="64" y="' + (totalY + 65) + '" fill="#b7c5d5" font-size="20" font-weight="700">TOTAL PAID</text>' +
      '<text x="936" y="' + (totalY + 72) + '" fill="#31d3a2" font-size="36" font-weight="800" text-anchor="end">' + escXml(nairaK(r.amount_kobo)) + '</text>' +
      '<text x="64" y="' + (totalY + 130) + '" fill="#8494aa" font-size="14">prime-cbt.name.ng · Keep this receipt as proof of payment.</text></svg>';
    var img = new Image();
    img.onload = function () {
      var canvas = document.createElement('canvas');
      canvas.width = 2000; canvas.height = Math.ceil(img.height * 2);
      var ctx = canvas.getContext('2d');
      if (!ctx) { toast('Could not create receipt image.'); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(function (blob) {
        if (!blob) { toast('Could not create receipt image.'); return; }
        var url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = 'PRIME-CBT-Receipt-' + String(r.receipt_no || r.reference || 'payment').replace(/[^A-Za-z0-9-]/g, '') + '.png';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
        if (typeof onDownloaded === 'function') onDownloaded();
      }, 'image/png');
    };
    img.onerror = function () { toast('Could not create receipt image.'); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  async function viewLatestReceipt() {
    if (!db) return;
    try {
      var q = await db.from('pro_payments').select('reference,receipt_no,package_name,months,plan_code,amount_kobo,charged_amount_kobo,currency,channel,paid_at,receipt_email_status').eq('status', 'success').order('paid_at', { ascending: false }).limit(1);
      var p = q && q.data && q.data[0];
      if (!p) { toast('No payment found yet.'); return; }
      // The payment row's expires_at is the checkout-session expiry, not the Premium plan expiry.
      // Ask the verified endpoint for the actual plan expiry and retry a failed receipt email.
      var verified = await db.functions.invoke('paystack-verify', { body: { reference: p.reference } });
      if (!verified.error && verified.data) {
        var d = verified.data;
        p.receipt_no = d.receipt_no || p.receipt_no;
        p.package_name = d.package_name || p.package_name;
        p.amount_kobo = d.amount_kobo || p.amount_kobo;
        p.charged_amount_kobo = d.charged_amount_kobo || p.charged_amount_kobo || p.amount_kobo;
        p.gateway_environment = d.gateway_environment || p.gateway_environment;
        p.currency = d.currency || p.currency;
        p.channel = d.channel || p.channel;
        p.paid_at = d.paid_at || p.paid_at;
        p.email = d.email;
        p.customer_name = d.customer_name;
        p.expires_at_plan = d.expires_at_plan || (st && st.expires_at);
        p.receipt_email_status = d.receipt_email_status || p.receipt_email_status || 'pending';
      } else {
        var auth = await db.auth.getUser();
        var u = auth && auth.data && auth.data.user;
        p.email = u && u.email;
        var prof = u && await db.from('profiles').select('full_name,plan_expires_at').eq('id', u.id).maybeSingle();
        p.customer_name = prof && prof.data && prof.data.full_name || (u && (u.user_metadata.full_name || u.user_metadata.name));
        p.expires_at_plan = prof && prof.data && prof.data.plan_expires_at || (st && st.expires_at);
      }
      receipt(p);
    } catch (e) { toast('Could not load your receipt.'); }
  }

  /* ---------- home card / profile banner ---------- */
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';

  function mount(el, opts) {
    if (!el) return;
    opts = opts || {};
    if (!mounts.some(function (m) { return m.el === el; })) mounts.push({ el: el, opts: opts });
    var s = st;
    el.hidden = true; el.innerHTML = '';
    if (!s || !popupAllowed) return;   // show only when plans are available or this account has an active entitlement
    var title, sub, btn = '', act = null;
    if (s.is_pro) {
      title = 'PRIME CBT Premium is active';
      sub = s.expires_at ? 'Valid until ' + dateTxt(s.expires_at) : 'Premium AI study tools are unlocked';
      btn = 'Manage Your Plan'; act = openPlans;
    } else if (s.can_subscribe) {
      title = 'PRIME CBT Premium';
      sub = 'AI PDF explanations, summaries, flashcards and image understanding';
      btn = 'See plans'; act = openPlans;
    } else if (s.show_coming_soon) {
      title = 'PRIME CBT Premium is coming soon';
      sub = s.on_waitlist ? 'You are on the waitlist. We will tell you the moment it opens.' : 'Join the waitlist and be the first to know.';
      btn = s.on_waitlist ? 'On the waitlist' : 'Join waitlist';
      act = s.on_waitlist ? null : async function (b) {
        b.disabled = true;
        try { var r = await db.rpc('join_pro_waitlist'); if (r && r.data && r.data.ok) { toast('You are on the waitlist!'); await load(true); mount(el, opts); } else { b.disabled = false; toast('Could not join. Try again.'); } }
        catch (e) { b.disabled = false; toast('Could not join. Try again.'); }
      };
    } else {
      title = 'Manage your PRIME CBT Premium plan';
      sub = 'View Basic, Pro and Elite plan details';
      btn = 'Manage Your Plan'; act = openPlans;
    }
    el.innerHTML = '<div class="pp-card' + (opts.compact ? ' pp-compact' : '') + '"><span class="pp-ico">' + ICON + '</span><span class="pp-body"><b>' + esc(title) + '</b><span class="pp-sub">' + esc(sub) + '</span></span>' +
      '<button type="button" class="pp-btn' + (act ? '' : ' pp-ghost') + '"' + (act ? '' : ' disabled') + '>' + esc(btn) + '</button>' +
      (s.is_pro ? '<button type="button" class="pp-btn pp-ghost" id="ppReceiptBtn">View receipt</button>' : '') + '</div>';
    var b = el.querySelector('.pp-card > .pp-btn');
    if (act) b.onclick = function () { act(b); };
    var receiptButton = el.querySelector('#ppReceiptBtn');
    if (receiptButton) receiptButton.onclick = function () { viewLatestReceipt(); };
    el.hidden = false;
  }

  /* coming back with the browser Back button from Paystack: do not leave the subscribe screen frozen */
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) { closeAll(); }
  });

  window.PrimePro = { init: init, load: load, refresh: refresh, status: status, hasPendingReceipt: hasPendingReceipt, mount: mount, openIntro: openIntro, openPlans: openPlans, receipt: receipt, viewLatestReceipt: viewLatestReceipt };
})();
