
if (location.search.indexOf('payment_ref=') > -1) location.replace('home.html' + location.search);
const SUPABASE_URL = "https://ibuqvaqlkpcqqreybiec.supabase.co";
const SUPABASE_KEY = "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
// Use the shared Supabase client and persistent session store.
const EXPLICIT_LOGOUT_KEY = 'prime_explicit_logout_v1';
const supabaseClient = window.PrimeAuth.client;
// Track the visible mobile viewport, including browser chrome and the on-screen keyboard.
const setAppH = () => {
  const visibleHeight = window.visualViewport && window.visualViewport.height > 0
    ? window.visualViewport.height
    : window.innerHeight;
  document.documentElement.style.setProperty('--app-h', Math.round(visibleHeight) + 'px');
};
setAppH();
window.addEventListener('resize', setAppH, { passive: true });
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', setAppH, { passive: true });
}

document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  // ----- Instant first paint: reuse the last known name + subject while sign-in finishes -----
  const SNAP = 'pcbt_snap';
  const getSnap = () => { try { return JSON.parse(localStorage.getItem(SNAP)); } catch (e) { return null; } };
  const putSnap = (o) => { try { localStorage.setItem(SNAP, JSON.stringify(Object.assign(getSnap() || {}, o))); } catch (e) {} };
  (function () {
    const sn = getSnap();
    if (!sn) return;
    if (sn.name) {
      const hr = new Date().getHours();
      $('greetText').textContent = (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + ',';
      $('greetName').textContent = sn.name;
    }
    if (sn.avatar) {
      const avatar = $('topAvatarPhoto');
      if (avatar) {
        avatar.replaceChildren();
        const image = document.createElement('img');
        image.src = String(sn.avatar);
        image.alt = 'Profile photo';
        image.referrerPolicy = 'no-referrer';
        image.addEventListener('error', () => {
          avatar.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
        }, { once: true });
        avatar.appendChild(image);
      }
    }
    if (sn.last && sn.last.subject) {
      $('learnLab').textContent = 'Continue Learning';
      $('learnTitle').textContent = sn.last.subject;
      $('learnSub').textContent = sn.last.topic || 'Pick up where you left off.';
      $('learnBarWrap').style.visibility = 'hidden';
      $('learnCard').href = 'practice.html?subject=' + encodeURIComponent(sn.last.subject);
    }
    // Keep the app hidden until the authoritative Supabase profile has loaded.
    // Cached snapshot content is only a convenience for text fields, never a reveal trigger.
  })();

  // ----- Bottom nav: highlight current route -----
  const here = (location.pathname.split('/').pop() || 'home.html').toLowerCase();
  document.querySelectorAll('.nav-item').forEach((a) => {
    const href = a.getAttribute('href');
    if (!href) return;
    const on = href.toLowerCase() === here;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  // Student profile dropdown: quick links only; account data remains sourced from Supabase.
  const profileTrigger = $('topAvatar'), profileDropdown = $('profileDropdown');
  function setProfileDropdown(open) {
    profileDropdown.hidden = !open;
    profileTrigger.setAttribute('aria-expanded', String(open));
  }
  profileTrigger.addEventListener('click', () => setProfileDropdown(profileDropdown.hidden));
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.profile-menu-wrap')) setProfileDropdown(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setProfileDropdown(false); });
  $('dropdownSupport').addEventListener('click', () => { setProfileDropdown(false); openSupport(); });
  $('dropdownLogout').addEventListener('click', () => $('logoutBtn').click());
  const copyStudentIdButton = $('copyStudentId');
  if (copyStudentIdButton) copyStudentIdButton.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const studentId = ($('dropdownStudentId') && $('dropdownStudentId').textContent || '').trim();
    if (!/^\\d{6}$/.test(studentId)) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(studentId);
      } else {
        const field = document.createElement('textarea');
        field.value = studentId;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error('Clipboard unavailable');
      }
      copyStudentIdButton.textContent = 'Copied';
      copyStudentIdButton.setAttribute('aria-label', 'Student ID copied');
      setTimeout(() => {
        copyStudentIdButton.textContent = 'Copy';
        copyStudentIdButton.setAttribute('aria-label', 'Copy student ID');
      }, 1400);
    } catch (error) {
      copyStudentIdButton.textContent = 'Retry';
      setTimeout(() => { copyStudentIdButton.textContent = 'Copy'; }, 1400);
    }
  });

  $('logoutBtn').addEventListener('click', async () => {
    const logoutButton = $('logoutBtn');
    if (logoutButton.dataset.loggingOut === '1') return;
    logoutButton.dataset.loggingOut = '1';
    logoutButton.disabled = true;
    try { localStorage.removeItem(SNAP); } catch (e) {}
    try { sessionStorage.setItem(EXPLICIT_LOGOUT_KEY, '1'); } catch (e) {}
    try {
      // Log out on this device without relying on a network-wide sign-out request.
      await supabaseClient.auth.signOut({ scope: 'local' });
    } catch (e) {
      console.warn('[home] Local sign-out request failed; clearing this device session:', e);
    } finally {
      // Always clear both persistence stores. The explicit URL marker prevents
      // Auth from routing back to Home if the SDK reports a stale session.
      window.PrimeAuth.clearLegacySession();
      try { window.__primeHomeUser = null; } catch (_) {}
      window.location.replace('/login.html?mode=login&logged_out=1');
    }
  });

  let toastTimer = null;
  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
  }

  // ----- Sheets -----
  const sheet = $('supportSheet'), moreSheet = $('moreSheet');
  const moreButton = $('moreBtn');
  if (moreButton && moreSheet) moreButton.addEventListener('click', () => moreSheet.classList.add('open'));
  $('moreClose').addEventListener('click', () => moreSheet.classList.remove('open'));
  moreSheet.addEventListener('click', (e) => { if (e.target === moreSheet) moreSheet.classList.remove('open'); });
  $('moreSupport').addEventListener('click', () => { moreSheet.classList.remove('open'); openSupport(); });
  $('moreLogout').addEventListener('click', () => $('logoutBtn').click());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { sheet.classList.remove('open'); moreSheet.classList.remove('open'); $('waSheet').classList.remove('open'); }
  });

  // ----- Support & Review -----
  let rating = 0, category = null;
  const stars = document.querySelectorAll('#stars .star');
  const cats = document.querySelectorAll('#catChips .chip');
  const supportErr = (t) => { $('supportErr').textContent = t; $('supportErr').hidden = !t; };
  function setStars(n) { rating = n; stars.forEach((s) => s.classList.toggle('on', Number(s.dataset.v) <= n)); }
  const closeSupport = () => sheet.classList.remove('open');
  const openSupport = () => { supportErr(''); sheet.classList.add('open'); };
  $('supportBtn').addEventListener('click', openSupport);
  if (location.hash === '#support') openSupport();
  $('supportClose').addEventListener('click', closeSupport);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSupport(); });
  stars.forEach((s) => s.addEventListener('click', () => setStars(Number(s.dataset.v))));
  cats.forEach((c) => c.addEventListener('click', () => {
    cats.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    category = c.dataset.cat;
  }));
  $('supportSend').addEventListener('click', () => {
    const msg = $('supportMsg').value.trim();
    if (!category) { supportErr('Choose Review, Report a bug or Suggestion first.'); return; }
    if (category === 'review' && !rating) { supportErr('Tap a star rating first.'); return; }
    if (msg.length < 5) { supportErr('Please write at least a few words.'); return; }
    supportErr('');
    const name = ($('dropdownName') && $('dropdownName').textContent || 'PRIME CBT user').trim();
    const studentId = ($('dropdownStudentId') && $('dropdownStudentId').textContent || '').trim();
    const categoryLabel = ({ review: 'Review', bug: 'Bug report', suggestion: 'Suggestion' })[category] || 'Support';
    const lines = [
      'Hello PRIME-CBT Support 👋',
      '',
      'Name: ' + name,
      studentId && studentId !== '------' ? 'Student ID: ' + studentId : '',
      'Request type: ' + categoryLabel,
      category === 'review' ? 'Rating: ' + rating + '/5' : '',
      '',
      category === 'review' ? 'Review:' : 'Message:',
      msg
    ].filter(Boolean);
    const waUrl = 'https://wa.me/2349059538257?text=' + encodeURIComponent(lines.join('\n'));
    window.open(waUrl, '_blank', 'noopener');
    $('supportMsg').value = '';
    setStars(0);
    closeSupport();
    showToast('Continue your message in WhatsApp.');
  });

  // ----- Notifications: popup + bell dot (+ desktop updates list) -----
  const notifDot = $('notifDot'), popup = $('notifPopup');
  const popupQueue = [], seen = new Set();
  let popupBusy = false, popupTimer = null, notifs = [];
  const TYPE_EMOJI = { welcome:'🎉', exam:'🎓', exams:'🎓', study:'📘', community:'💬', support:'🙏', announcement:'📢' };

  function timeAgo(iso) {
    const secs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (secs < 60) return 'Just now';
    const m = Math.floor(secs / 60); if (m < 60) return m + (m === 1 ? ' minute ago' : ' minutes ago');
    const h = Math.floor(m / 60); if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    const d = Math.floor(h / 24); if (d === 1) return 'Yesterday'; if (d < 7) return d + ' days ago';
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function timeShort(iso) {
    const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    if (m < 1) return 'now'; if (m < 60) return m + 'm ago';
    const h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
    const d = Math.floor(h / 24); if (d < 7) return d + 'd ago';
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  function showNextPopup() {
    if (popupBusy || !popupQueue.length) return;
    popupBusy = true;
    const n = popupQueue.shift();
    $('notifPopupTitle').textContent = n.title || 'Notification';
    $('notifPopupText').textContent = n.body || '';
    popup.firstElementChild.textContent = TYPE_EMOJI[n.type] || '🔔';
    popup.classList.add('show');
    supabaseClient.from('notifications').update({ popup_shown: true }).eq('id', n.id).then(() => {});
    popupTimer = setTimeout(closePopup, 8000);
  }
  function closePopup() {
    clearTimeout(popupTimer);
    popup.classList.remove('show');
    setTimeout(() => { popupBusy = false; showNextPopup(); }, 350);
  }
  function queuePopup(n) {
    if (!n || seen.has(n.id) || n.popup_shown) return;
    seen.add(n.id); popupQueue.push(n); showNextPopup();
  }
  async function refreshUnread(uid) {
    try {
      const { count, error } = await supabaseClient.from('notifications')
        .select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('is_read', false);
      if (!error) notifDot.hidden = !(count > 0);
    } catch (error) {
      console.warn('[home] unread notification count unavailable:', error);
    }
  }
  function renderUpdates() {
    const latest = notifs.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 3);
    $('updatesSection').classList.toggle('on', latest.length > 0);
    const list = $('updatesList');
    list.innerHTML = '';
    latest.forEach((n) => {
      const row = document.createElement('a');
      row.href = 'notification.html';
      row.className = 'update-row' + (n.is_read ? '' : ' unread');
      const b = document.createElement('div');
      const t = document.createElement('div'); t.className = 'update-title'; t.textContent = n.title || '';
      const s = document.createElement('div'); s.className = 'update-time'; s.textContent = timeAgo(n.created_at);
      b.append(t, s); row.append(b); list.appendChild(row);
    });
  }
  const notificationCacheKey = (uid) => 'pcbt_home_notifications_v1_' + String(uid || '');
  function cacheNotifications(uid) {
    try { localStorage.setItem(notificationCacheKey(uid), JSON.stringify(notifs.slice(0, 20))); } catch (e) {}
  }
  async function startNotifications(user) {
    const uid = user.id;
    // Show the last successful notification snapshot immediately. Fresh server data
    // replaces it in the background, so a slow network never delays Home updates.
    try {
      const cached = JSON.parse(localStorage.getItem(notificationCacheKey(uid)) || '[]');
      if (Array.isArray(cached)) notifs = cached.slice(0, 20);
    } catch (e) {}
    renderUpdates();

    // These independent reads used to run sequentially. Fetch them together.
    const unreadTask = refreshUnread(uid);
    const notificationsTask = supabaseClient.from('notifications')
      .select('id, user_id, type, title, body, is_read, popup_shown, created_at')
      .eq('user_id', uid).order('created_at', { ascending: false }).limit(20);
    const [notificationsResult] = await Promise.allSettled([notificationsTask]);

    if (notificationsResult.status === 'fulfilled' && !notificationsResult.value.error) {
      notifs = notificationsResult.value.data || [];
      cacheNotifications(uid);
      notifs.filter((n) => !n.popup_shown)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
        .slice(0, 5).forEach(queuePopup);
    } else {
      console.warn('[home] Notifications refresh unavailable:', notificationsResult.reason || notificationsResult.value?.error);
    }
    renderUpdates();
    await unreadTask;

    // Keep the existing live updates behaviour; cache each change for fast next launch.
    supabaseClient.channel('notifications-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + uid }, (p) => {
        if (p.eventType === 'INSERT') {
          if (!notifs.some((n) => n.id === p.new.id)) notifs.unshift(p.new);
          queuePopup(p.new);
        } else if (p.eventType === 'UPDATE') {
          const i = notifs.findIndex((n) => n.id === p.new.id);
          if (i > -1) notifs[i] = p.new; else notifs.unshift(p.new);
        } else if (p.eventType === 'DELETE') {
          notifs = notifs.filter((n) => n.id !== p.old.id);
        }
        notifs = notifs.slice(0, 20);
        cacheNotifications(uid);
        renderUpdates();
        refreshUnread(uid);
      }).subscribe();
    // Update relative timestamps only while the Home page is visible.
    setInterval(() => { if (!document.hidden) renderUpdates(); }, 60000);
  }
  $('notifPopupClose').addEventListener('click', (e) => { e.stopPropagation(); closePopup(); });
  popup.addEventListener('click', () => { window.location.href = 'notification.html'; });

  // ----- Students online (desktop only) -----
  function initPresence(user) {
    try {
      // Presence is only shown on wider layouts; avoid opening a realtime channel
      // on phones where the online-students indicator is not displayed.
      if (!window.matchMedia('(min-width: 768px)').matches) return;
      const ch = supabaseClient.channel('online-students', { config: { presence: { key: user.id } } });
      ch.on('presence', { event: 'sync' }, () => {
        const n = Object.keys(ch.presenceState()).length;
        $('onlineText').textContent = n > 1 ? n + ' students online now' : "You're online";
        $('onlinePill').classList.add('on');
      }).subscribe(async (s) => { if (s === 'SUBSCRIBED') await ch.track({ online_at: new Date().toISOString() }); });
    } catch (e) {}
  }

  // ----- Academic Snapshot: exam countdown and student activity ----- 
  function initExam(user) {
    let examDate = (user.user_metadata && user.user_metadata.exam_date) || null;
    let ticker = null;
    const examForm = $('examForm'), examEdit = $('examEdit'), input = $('examDate'), cap = $('examCaption');
    input.min = dateStr(new Date());

    function showForm(message) {
      examForm.hidden = false;
      cap.textContent = message || 'Choose your examination date.';
      input.value = examDate && examDate >= dateStr(new Date()) ? examDate : '';
      examEdit.textContent = examDate ? 'Change date' : 'Set date';
      examEdit.hidden = true;
    }
    function render() {
      clearInterval(ticker);
      examForm.hidden = true;
      examEdit.hidden = false;
      examEdit.textContent = examDate ? 'Change date' : 'Set date';
      if (!examDate) {
        $('cdD').textContent = '—';
        cap.textContent = 'No exam date set';
        return;
      }
      const targetParts = examDate.split('-').map(Number);
      const target = new Date(targetParts[0], targetParts[1] - 1, targetParts[2]).getTime();
      const pretty = new Date(target).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      cap.textContent = pretty;
      const tick = () => {
        const remaining = target - Date.now();
        if (remaining <= 0) {
          $('cdD').textContent = 'Today';
          cap.textContent = examDate === dateStr(new Date()) ? 'Your exam is today' : 'Exam date has passed';
          clearInterval(ticker);
          return;
        }
        $('cdD').textContent = Math.ceil(remaining / 86400000) + 'd';
      };
      tick();
      ticker = setInterval(tick, 60000);
    }

    $('examEdit').addEventListener('click', () => showForm());
    $('examSave').addEventListener('click', async () => {
      const val = input.value;
      if (!val) { showToast('Pick your exam date first'); return; }
      if (val < dateStr(new Date())) { showToast('Choose a date from today onwards'); return; }
      const btn = $('examSave'); btn.disabled = true;
      try {
        const { error } = await supabaseClient.auth.updateUser({ data: { exam_date: val } });
        if (error) { showToast(error.message || 'Could not save your exam date. Please try again.'); return; }
        examDate = val; render(); showToast('Exam date saved ✅');
      } catch (error) {
        console.warn('[home] Exam date update failed:', error);
        showToast('Could not save your exam date. Check your connection and try again.');
      } finally {
        btn.disabled = false;
      }
    });
    $('examCancel').addEventListener('click', render);
    supabaseClient.auth.onAuthStateChange((event, sess) => {
      if (event === 'USER_UPDATED' && sess) {
        const nextDate = (sess.user.user_metadata && sess.user.user_metadata.exam_date) || null;
        if (nextDate !== examDate) { examDate = nextDate; render(); }
      }
    });
    render();
  }

  // Supabase/PostgREST applies a maximum response row count. Read practice
  // totals in stable pages so students with long histories are not silently
  // under-counted after the first response page.
  async function sumAllPracticeQuestions(userId) {
    const pageSize = 1000;
    let offset = 0;
    let total = 0;
    while (true) {
      const { data, error } = await supabaseClient.from('test_results')
        .select('id,total_questions')
        .eq('user_id', userId)
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      const rows = Array.isArray(data) ? data : [];
      rows.forEach((row) => { total += Math.max(0, Number(row.total_questions) || 0); });
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
    return total;
  }

  async function initAcademicSnapshot(user, profilePromise) {
    const coursesEl = $('snapshotCourses');
    const questionsEl = $('snapshotQuestions');
    const completedEl = $('snapshotCompleted');
    const cached = readDashboardCache(user.id);
    if (cached && cached.academic) {
      coursesEl.textContent = cached.academic.courses;
      questionsEl.textContent = cached.academic.questions;
      completedEl.textContent = cached.academic.completed;
    }
    try {
      const [profile, practiceQuestionTotal, courseSelectionsResult] = await Promise.all([
        profilePromise || fetchProfile(user),
        sumAllPracticeQuestions(user.id),
        supabaseClient.from('student_department_courses').select('course_id', { count: 'exact', head: true }).eq('user_id', user.id)
      ]);

      // Profile identity and academic summary share one account-scoped profile read.
      // Course selection is read from the same record; never invent a course count.
      if (courseSelectionsResult && !courseSelectionsResult.error) {
        coursesEl.textContent = String(courseSelectionsResult.count || 0);
      } else {
        const courseList = ['courses', 'course_ids', 'registered_courses', 'selected_courses', 'offered_courses']
          .map((key) => profile[key]).find((value) => Array.isArray(value));
        coursesEl.textContent = courseList ? String(new Set(courseList.map(String)).size) : '—';
      }

      questionsEl.textContent = practiceQuestionTotal.toLocaleString();

      // Completion tracking has not been defined in the current student data model.
      // Keep this blank until a real completion rule/source is introduced.
      const completedList = ['completed_courses', 'completed_course_ids']
        .map((key) => profile[key]).find((value) => Array.isArray(value));
      completedEl.textContent = completedList ? String(new Set(completedList.map(String)).size) : '—';
      writeDashboardCache(user.id, { academic: { courses: coursesEl.textContent, questions: questionsEl.textContent, completed: completedEl.textContent } });
    } catch (error) {
      console.warn('[home] academic snapshot data unavailable:', error);
      questionsEl.textContent = '—';
    }
  }

  // ----- Continue learning + recent activity -----
  // Stored per account on this device. Practice pages write to these keys:
  //   pcbt_last_<uid>     -> { subject, topic, done, total }
  //   pcbt_activity_<uid> -> [{ subject, text, ts }]  (newest first)
  // To read from Supabase instead, replace the two loaders below.
  const readJSON = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) || fallback; } catch (e) { return fallback; } };
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  async function initLearning(user) {
    const card = $('learnCard');
    const lab = $('learnLab'), title = $('learnTitle'), sub = $('learnSub');
    const barWrap = $('learnBarWrap'), bar = $('learnBar'), count = $('learnCount');
    const setProgress = (value) => {
      barWrap.style.visibility = value == null ? 'hidden' : 'visible';
      bar.style.width = value == null ? '0%' : Math.max(0, Math.min(100, value)) + '%';
    };
    lab.textContent = 'Continue Learning';
    title.textContent = 'Explore your materials';
    sub.textContent = 'Your most recently opened course material will appear here.';
    card.href = 'materials.html';
    card.classList.remove('practice-mode');
    count.textContent = '';
    setProgress(null);
    const aiCard = $('aiCard');
    if (aiCard) aiCard.href = 'ai-assistant.html?q=' + encodeURIComponent('Explain this topic simply');

    // Prefer the student's most recently opened learning resource.
    // pdf-reader.html updates this account-scoped pointer after opening a material.
    try {
      const savedMaterial = readJSON('primecbt_last_material_' + user.id, null);
      if (savedMaterial && savedMaterial.id && savedMaterial.title) {
        const page = Math.max(1, Number(localStorage.getItem('primecbt_progress_' + savedMaterial.id)) || 1);
        const totalPages = Math.max(0, Number(localStorage.getItem('primecbt_total_pages_' + savedMaterial.id)) || 0);
        lab.textContent = 'Pick up where you left off';
        title.textContent = savedMaterial.title;
        const details = [savedMaterial.course, savedMaterial.topic].filter(Boolean);
        if (totalPages > 0) details.push('Page ' + page + ' of ' + totalPages);
        else if (page > 1) details.push('Last opened at page ' + page);
        sub.textContent = details.length ? details.join(' · ') : 'Continue reading your last opened material.';
        count.textContent = totalPages > 0 ? page + '/' + totalPages : '';
        if (totalPages > 0) setProgress(page / totalPages * 100);
        const file = savedMaterial.file_url || '';
        card.href = 'pdf-reader.html?id=' + encodeURIComponent(savedMaterial.id) +
          (file ? '&file=' + encodeURIComponent(file) : '');
        putSnap({ last: { subject: savedMaterial.course || savedMaterial.title, topic: savedMaterial.topic || '' } });
        return;
      }
    } catch (e) {
      console.warn('[home] saved learning material unavailable:', e);
    }

    // If no resource has been opened yet, retain the existing CBT continuation as a fallback.
    try {
      const { data, error } = await supabaseClient.from('cbt_sessions')
        .select('course_id,created_at,total_questions,correct_count')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(1);
      if (error || !data || !data.length) {
        putSnap({ last: null });
        return;
      }
      const session = data[0];
      const { data: course } = await supabaseClient.from('courses')
        .select('id,title,code').eq('id', session.course_id).maybeSingle();
      if (!course) return;
      const subject = course.code || course.title || 'Practice';
      const total = Number(session.total_questions) || 0;
      const correct = Number(session.correct_count) || 0;
      putSnap({ last: { subject, topic: '' } });
      card.classList.add('practice-mode');
      lab.textContent = 'Continue Practising';
      title.textContent = course.title || subject;
      sub.textContent = [course.code, 'Last practised ' + timeShort(session.created_at), total + ' questions'].filter(Boolean).join(' · ');
      count.textContent = correct + '/' + total + ' correct';
      setProgress(total ? correct / total * 100 : 0);
      card.href = 'practice-setup.html?courseId=' + encodeURIComponent(course.id) +
        '&course=' + encodeURIComponent(course.title || subject) + '&mode=Quick%20Practice';
      if (aiCard) aiCard.href = 'ai-assistant.html?q=' + encodeURIComponent('Explain ' + subject + ' simply');
    } catch (e) { console.warn('[home] continue learning unavailable', e); }
  }
  // ----- Recent weak topics -----
  // This is intentionally a recent-practice signal, not an all-time ranking:
  // it aggregates the latest 500 persisted results for this student.
  // The former pcbt_scores_<uid> key is no longer written by the current flow.
  async function initWeak(user) {
    const card = $('weakCard');
    const list = $('weakList');
    card.hidden = true;
    list.replaceChildren();
    try {
      const { data, error } = await supabaseClient.from('test_results')
        .select('topic,course_code,course_title,score,total_questions,created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      const results = Array.isArray(data) ? data : [];
      const hasTopics = results.some((row) => String(row.topic || '').trim());
      const groups = new Map();
      results.forEach((row) => {
        const topic = String(row.topic || '').trim();
        const courseCode = String(row.course_code || '').trim();
        const name = hasTopics ? topic : String(row.course_title || courseCode || '').trim();
        if (!name) return;
        const key = hasTopics ? courseCode + '|' + topic : courseCode || name;
        const group = groups.get(key) || { name, courseCode, correct: 0, total: 0 };
        group.correct += Number(row.score) || 0;
        group.total += Number(row.total_questions) || 0;
        groups.set(key, group);
      });
      const rows = Array.from(groups.values()).map((group) => ({
        ...group,
        pct: group.total > 0 ? Math.round(group.correct / group.total * 100) : null
      })).filter((row) => row.pct !== null && row.total >= 5 && row.pct < 70)
        .sort((a, b) => a.pct - b.pct).slice(0, 3);
      if (!rows.length) return;
      rows.forEach((row) => {
        const link = document.createElement('a');
        link.className = 'weak-row';
        link.href = row.courseCode
          ? 'practice-setup.html?course=' + encodeURIComponent(row.courseCode)
          : 'practice.html';
        link.setAttribute('aria-label', row.courseCode
          ? 'Open practice for course ' + row.courseCode
          : 'Open practice');
        const name = document.createElement('b');
        name.textContent = row.courseCode && hasTopics ? row.courseCode + ' · ' + row.name : row.name;
        const bar = document.createElement('span');
        bar.className = 'weak-bar';
        const fill = document.createElement('i');
        fill.style.width = row.pct + '%';
        bar.appendChild(fill);
        const percent = document.createElement('span');
        percent.className = 'weak-pct';
        percent.textContent = row.pct + '%';
        link.append(name, bar, percent);
        list.appendChild(link);
      });
      card.hidden = false;
    } catch (error) {
      console.warn('[home] weak-topic results unavailable:', error);
    }
  }

  // ----- Fast, account-scoped dashboard cache -----
  // Render the last successful values immediately after the local auth session is restored,
  // then replace them with fresh Supabase values in the background. Only public profile
  // display fields and dashboard aggregates are cached; never cache tokens or private data.
  const dashboardCacheKey = (uid) => 'pcbt_home_cache_v1_' + String(uid || '');
  function readDashboardCache(uid) {
    try { return JSON.parse(localStorage.getItem(dashboardCacheKey(uid)) || 'null'); } catch (e) { return null; }
  }
  function writeDashboardCache(uid, patch) {
    if (!uid || !patch) return;
    try {
      const previous = readDashboardCache(uid) || {};
      localStorage.setItem(dashboardCacheKey(uid), JSON.stringify(Object.assign({}, previous, patch, { savedAt: Date.now() })));
    } catch (e) {}
  }
  const cachedProfileFields = ['full_name','name','display_name','avatar_url','avatar','photo_url','image_url','profile_image','picture','institution','institution_name','school','college_acronym','college_code','college','college_name','faculty','department','department_name','level','study_level','academic_level','semester','current_semester'];
  function safeCachedProfile(profile) {
    const safe = {};
    cachedProfileFields.forEach((key) => { if (profile && profile[key] != null) safe[key] = profile[key]; });
    return safe;
  }

  // ----- Identity -----
  function pickAvatar(p, meta) {
    const v = p.avatar_url || p.avatar || p.photo_url || p.image_url || p.profile_image || p.picture || meta.avatar_url || meta.avatar || meta.picture || '';
    if (!v) return '';
    let url = v;
    if (!/^(https?:|data:|blob:)/i.test(v)) {
      try { url = supabaseClient.storage.from('avatars').getPublicUrl(v).data.publicUrl; } catch (e) { return ''; }
    }
    const ver = p.updated_at || '';
    return ver && /^https?:/i.test(url) ? url + (url.indexOf('?') > -1 ? '&' : '?') + 'v=' + encodeURIComponent(ver) : url;
  }
  function paintDailyMotivation() {
    const messages = [
      'Every question you practise today makes the next one less intimidating.',
      'You do not need to know everything today; you only need to keep learning.',
      'Small, consistent study sessions build the confidence that exams demand.',
      'Your future results are shaped by the effort you put in when nobody is watching.',
      'One difficult topic mastered is a victory worth celebrating.',
      'Do not measure your progress against another student. Keep improving your own.',
      'A focused thirty minutes can move you further than hours of distracted reading.',
      'Mistakes are feedback. Learn from them, try again, and keep moving.',
      'The goal is not just to finish a course; it is to understand what you have learned.',
      'You are allowed to learn at your own pace, but do not give up on your goals.',
      'Read with curiosity, practise with purpose, and revise with confidence.',
      'A better score begins with the decision to prepare a little more today.',
      'Turn the topic you keep avoiding into the one you understand next.',
      'Your hard work today is an investment in the opportunities you want tomorrow.',
      'Progress is built one lecture, one note, and one question at a time.',
      'Stay curious. The knowledge you gain today can open doors tomorrow.',
      'Do not wait until you feel ready. Start with one question and build momentum.',
      'A challenging subject is not a reason to stop; it is a chance to grow.',
      'Consistency beats last-minute panic. Give your learning time to take root.',
      'Celebrate what you understand, then take the next step toward what you do not.',
      'Your degree is a journey of skills, discipline, and knowledge. Keep showing up.',
      'When studying feels difficult, remember why you started.',
      'Ask questions, revisit your notes, and give yourself room to improve.',
      'Every revision session is another chance to make knowledge stick.',
      'Be patient with the process. Meaningful academic progress takes practice.',
      'Prepare today so that confidence can meet opportunity tomorrow.',
      'You can make a fresh start with the very next page you read.',
      'Choose understanding over memorising; strong foundations carry you further.',
      'Keep your goals in sight and make today count, one study task at a time.',
      'You have made it this far. Keep learning, keep practising, keep believing.'
    ];
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(new Date());
      const dateParts = Object.fromEntries(parts.map(part => [part.type, part.value]));
      const today = Date.UTC(Number(dateParts.year), Number(dateParts.month) - 1, Number(dateParts.day));
      const dayNumber = Math.floor(today / 86400000);
      const index = ((dayNumber % messages.length) + messages.length) % messages.length;
      const node = $('dailyMotivation');
      if (node) node.textContent = messages[index];
    } catch (e) {
      const node = $('dailyMotivation');
      if (node) node.textContent = messages[new Date().getDay() % messages.length];
    }
  }
  paintDailyMotivation();


  let heroSlideIndex = 0, heroSlideTimer = null;
  function heroSlides(){return Array.from(document.querySelectorAll('[data-hero-slide]'));}
  function setHeroSlide(index){
    const slides=heroSlides();if(!slides.length)return;
    heroSlideIndex=(index+slides.length)%slides.length;
    slides.forEach((el,i)=>{
      const active=i===heroSlideIndex;
      el.classList.toggle('is-active',active);
      el.setAttribute('aria-hidden',active?'false':'true');
      if(active){
        const image=el.querySelector('img[data-src]');
        if(image){image.src=image.dataset.src;delete image.dataset.src;}
      }
    });
  }
  const heroMotionPreference=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
  function stopHeroCarousel(){
    if(heroSlideTimer){clearInterval(heroSlideTimer);heroSlideTimer=null;}
  }
  function startHeroCarousel(){
    stopHeroCarousel();
    const slides=heroSlides();
    if(!slides.length)return;
    heroSlideIndex=((heroSlideIndex%slides.length)+slides.length)%slides.length;
    setHeroSlide(heroSlideIndex);
    if(slides.length<2 || document.hidden)return;
    // Reduced-motion users still get rotating content; CSS removes transitions.
    heroSlideTimer=window.setInterval(()=>{
      if(document.hidden)return;
      const current=heroSlides();
      if(current.length<2){stopHeroCarousel();return;}
      setHeroSlide(heroSlideIndex+1);
    },5500);
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)stopHeroCarousel();
    else startHeroCarousel();
  });
  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',startHeroCarousel,{once:true});
  }else{
    startHeroCarousel();
  }
  window.addEventListener('pageshow',startHeroCarousel);
  if(heroMotionPreference){
    const onHeroMotionChange=()=>startHeroCarousel();
    if(typeof heroMotionPreference.addEventListener==='function')heroMotionPreference.addEventListener('change',onHeroMotionChange);
    else if(typeof heroMotionPreference.addListener==='function')heroMotionPreference.addListener(onHeroMotionChange);
  }
  async function refreshPremiumHero(){
    const hero=$('studentHero');if(!hero)return;
    hero.querySelectorAll('[data-hero-slide="premium"],[data-hero-slide="practice"],[data-hero-slide="revision"],[data-hero-slide="insights"]').forEach(el=>el.remove());
    if(heroSlideTimer){clearInterval(heroSlideTimer);heroSlideTimer=null;}
    try{
      const track=$('heroTrack');
      const add=(kind,title,copy,tags,imageUrl,cls)=>{
        const slide=document.createElement('article');slide.className='hero-slide premium-hero-slide '+(cls||'');slide.dataset.heroSlide=kind;slide.setAttribute('aria-label',title);
        if(imageUrl){const image=document.createElement('img');image.className='premium-hero-image';image.dataset.src=imageUrl;image.alt=kind==='practice'?'Student studying with a laptop':kind==='revision'?'Student reviewing study notes':kind==='insights'?'Student studying in a university library':'Student learning';image.loading='lazy';image.decoding='async';image.addEventListener('error',()=>image.remove(),{once:true});slide.append(image);}
        const body=document.createElement('div');body.className='premium-hero-content';
        const kicker=document.createElement('span');kicker.className='premium-kicker';kicker.textContent='✦ PRACTISE WITH PURPOSE';
        const h=document.createElement('h2');h.textContent=title;const p=document.createElement('p');p.textContent=copy;
        const pills=document.createElement('div');pills.className='premium-hero-pills';
        tags.forEach(label=>{const tag=document.createElement('span');tag.textContent=label;pills.appendChild(tag);});
        body.append(kicker,h,p,pills);slide.append(body);track.appendChild(slide);
      };
      add('practice','Make every practice session count.','Build confidence with focused CBT practice and steady preparation.',['CBT practice','Build consistency'],'https://images.unsplash.com/photo-1778735940467-1335c201966d?auto=format&fit=crop&w=1000&q=72','premium-hero-practice');
      add('revision','Learn a little. Improve every day.','Revisit your course topics, strengthen what you know and keep your learning moving forward.',['Study materials','Keep learning'],'https://images.unsplash.com/photo-1759984782211-3a02ca78e6ac?auto=format&fit=crop&w=1000&q=72','premium-hero-revision');
      add('insights','Your progress starts with one step.','Track your practice, understand your progress and plan your next study session.',['Track progress','Stay consistent'],'https://images.unsplash.com/photo-1741699428220-65f37f3fbbcb?auto=format&fit=crop&w=1000&q=72','premium-hero-insights');
      startHeroCarousel();
    }catch(e){startHeroCarousel();}
  }

  function paintIdentity(user, p) {
    const meta = user.user_metadata || {};
    const fullName = String(p.full_name || p.name || p.display_name || meta.full_name || meta.name || (user.email ? user.email.split('@')[0] : '') || '').trim();
    const firstName = fullName ? fullName.split(/\s+/)[0] : '';
    const hr = new Date().getHours();
    $('greetText').textContent = (hr < 12 ? 'Good morning,' : hr < 17 ? 'Good afternoon,' : 'Good evening,');
    $('greetName').textContent = firstName;
    const photo = pickAvatar(p, meta);
    putSnap({ name: firstName, avatar: photo || '' });
    writeDashboardCache(user.id, { profile: safeCachedProfile(p) });
    $('menuUsername').textContent = fullName || 'Student';
    $('menuUsersub').textContent = user.email || '';
    $('dropdownName').textContent = fullName || 'Student';
    $('dropdownEmail').textContent = user.email || '';
    const studentId = String((user.app_metadata && user.app_metadata.student_id) || p.student_id || '').trim();
    const studentIdNode = $('dropdownStudentId');
    const copyStudentIdButton = $('copyStudentId');
    if (studentIdNode) studentIdNode.textContent = /^\d{6}$/.test(studentId) ? studentId : 'Unavailable';
    if (copyStudentIdButton) copyStudentIdButton.disabled = !/^\d{6}$/.test(studentId);
    ['menuAvatar','dropdownAvatar'].forEach((id) => {
      const av = $(id); if (!av) return;
      if (photo) { av.textContent = ''; av.style.backgroundImage = 'url("' + String(photo).replace(/["\\]/g, '') + '")'; }
      else { av.style.backgroundImage = ''; av.textContent = firstName ? firstName.charAt(0).toUpperCase() : ''; }
    });
    const ta = $('topAvatarPhoto');
    if (ta) {
      ta.replaceChildren();
      if (photo) {
        const image = document.createElement('img');
        image.src = photo;
        image.alt = 'Profile photo';
        image.referrerPolicy = 'no-referrer';
        image.addEventListener('error', () => {
          ta.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
        }, { once: true });
        ta.appendChild(image);
      } else {
        ta.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
      }
    }
    const rawInstitution = String(p.institution || p.institution_name || p.school || meta.institution || meta.institution_name || meta.school || '').trim();
    const institution = /federal university of agriculture(?:,?\s*abeokuta)?|\bfunaab\b/i.test(rawInstitution) ? 'FUNAAB' : rawInstitution;
    const rawCollege = p.college_acronym || p.college_code || p.college || p.college_name || p.faculty || meta.college_acronym || meta.college_code || meta.college || meta.college_name || meta.faculty || '';
    const collegeText = String(rawCollege || '').trim();
    const collegeMatch = collegeText.match(/\(([A-Z][A-Z0-9&-]{1,11})\)/);
    const college = collegeMatch ? collegeMatch[1] : (/^college of environmental resources management$/i.test(collegeText) ? 'COLERM' : (collegeText && !/^college\b/i.test(collegeText) ? collegeText : (collegeText.match(/\b[A-Z0-9]{2,12}\b/) || [])[0] || collegeText.split(/\s+/).filter(w => !/^(of|the|and|for)$/i.test(w)).map(w => w[0]).join('').toUpperCase()));
    const rawDepartment = String(p.department || p.department_name || meta.department || meta.department_name || '').trim();
    const department = /^wildlife and ecotourism management$/i.test(rawDepartment) ? 'WEM' : rawDepartment;
    const rawLevel = p.level || p.study_level || p.academic_level || meta.level || meta.study_level || meta.academic_level || '';
    const levelText = String(rawLevel || '').trim();
    const level = levelText && /\blevel\b/i.test(levelText) ? levelText : (levelText ? levelText.replace(/\s*L$/i, '') + ' Level' : '');
    const isFunaab = /funaab|federal university of agriculture|abeokuta/i.test(String(institution || ''));
    const semester = p.semester || p.current_semester || meta.semester || meta.current_semester || (isFunaab ? 'First Semester' : '');
    const setAcademic = (wrapId, valueId, value) => {
      const wrap = $(wrapId), node = $(valueId);
      if (!wrap || !node) return;
      const clean = String(value || '').trim();
      node.textContent = clean;
      wrap.hidden = !clean;
    };
    setAcademic('welcomeInstitutionWrap','welcomeInstitution',institution);
    setAcademic('welcomeCollegeWrap','welcomeCollege',college);
    setAcademic('welcomeDepartmentWrap','welcomeDepartment',department);
    setAcademic('welcomeLevelWrap','welcomeLevel',level);
    setAcademic('welcomeSemesterWrap','welcomeSemester',semester);
    $('welcomeAcademics').hidden = ![institution,college,department,level,semester].some(v => String(v || '').trim());
    refreshPremiumHero();
  }
  let identityBusy = false;
  async function fetchProfile(user) {
    try {
      const { data, error } = await supabaseClient.from('profiles').select('*').eq('id', user.id).maybeSingle();
      return !error && data ? data : {};
    } catch (e) {
      console.warn('[home] profile data unavailable:', e);
      return {};
    }
  }

  async function refreshIdentity(userOverride, profilePromise) {
    if (identityBusy) return false;
    identityBusy = true;
    try {
      let user = userOverride || null;
      if (!user) {
        const { data: u } = await supabaseClient.auth.getUser();
        user = u && u.user;
      }
      if (!user) return false;
      const p = await (profilePromise || fetchProfile(user));
      paintIdentity(user, p || {});
      return true;
    } catch (e) {
      return false;
    } finally {
      identityBusy = false;
    }
  }

  let sessionRecoveryOverlay = null;
  function showSessionRecovery() {
    if (sessionRecoveryOverlay) return;
    // The recovery state is a completed, visible app state. Mark the shell ready
    // so the outer 15-second boot watchdog cannot overwrite it with a second error.
    document.documentElement.classList.remove('session-checking');
    const appRoot = $('appRoot');
    if (appRoot) appRoot.classList.add('ready');
    const bootRecovery = document.getElementById('primeBootRecovery');
    if (bootRecovery) bootRecovery.remove();
    const overlay = document.createElement('div');
    overlay.id = 'primeSessionRecovery';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'primeSessionRecoveryTitle');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;background:#070D1C;color:#FFFFFF;text-align:center;font-family:Inter,system-ui,sans-serif';
    overlay.innerHTML = '<section style="width:min(100%,390px)"><div style="width:48px;height:48px;margin:0 auto 18px;border:2px solid rgba(49,211,162,.25);border-top-color:#31D3A2;border-radius:50%;animation:primeSessionSpin .8s linear infinite"></div><h1 id="primeSessionRecoveryTitle" style="font-size:22px;margin:0 0 10px">Reconnecting to PRIME CBT</h1><p style="color:#A3A3A3;line-height:1.65;margin:0 0 22px">Your dashboard is taking longer than expected to reconnect. Your account and academic records are safe. Please retry or sign in again.</p><button type="button" id="primeSessionRetry" style="width:100%;background:#31D3A2;color:#070D1C;border:0;border-radius:12px;padding:14px 18px;font-weight:800;margin-bottom:10px">Retry connection</button><button type="button" id="primeSessionLogin" style="width:100%;background:transparent;color:#F5F5F5;border:1px solid #20304E;border-radius:12px;padding:13px 18px;font-weight:700">Go to sign in</button></section><style>@keyframes primeSessionSpin{to{transform:rotate(360deg)}}</style>';
    document.body.appendChild(overlay);
    sessionRecoveryOverlay = overlay;
    const retryButton = overlay.querySelector('#primeSessionRetry');
    async function retryConnection() {
      if (sessionRecoveryOverlay !== overlay || overlay.dataset.retrying === '1') return;
      overlay.dataset.retrying = '1';
      retryButton.disabled = true;
      retryButton.textContent = 'Reconnecting…';
      try { await loadUser(); } catch (error) {
        console.warn('[home] Automatic session recovery attempt failed:', error);
      }
      if (sessionRecoveryOverlay === overlay) {
        overlay.dataset.retrying = '0';
        retryButton.disabled = false;
        retryButton.textContent = 'Retry connection';
        overlay._retryTimer = window.setTimeout(retryConnection, 8000);
      }
    }
    overlay._retryConnection = retryConnection;
    overlay.querySelector('#primeSessionRetry').addEventListener('click', retryConnection);
    overlay.querySelector('#primeSessionLogin').addEventListener('click', function () {
      window.location.replace('login.html?mode=login');
    });
    // Recover automatically when connectivity returns, and periodically while
    // the student remains on this page. Never require repeated manual retries.
    window.addEventListener('online', retryConnection);
    overlay._onlineHandler = retryConnection;
    overlay._retryTimer = window.setTimeout(retryConnection, 5000);
  }

  async function loadUser() {
    let session = null;
    try {
      // Do not make an auth decision until Supabase has emitted INITIAL_SESSION.
      const initial = await window.PrimeAuth.waitForInitialSession();
      session = initial && initial.session;
      // A retry after the initial boot may observe a newly restored session.
      if (!session) {
        const current = await supabaseClient.auth.getSession();
        if (current.error) throw current.error;
        session = current.data && current.data.session;
      }
    } catch (error) {
      console.warn('[home] Supabase session restoration failed; preserving the account and showing recovery.', error);
      showSessionRecovery();
      return;
    }
    if (!session) {
      window.location.replace('/login.html?next=' + encodeURIComponent(location.pathname + location.search));
      return;
    }
    const user = session.user;
    // Share the already-restored account identity with optional home widgets.
    // This avoids making separate getSession() network/auth calls for the plan badge and support sheet.
    window.__primeHomeUser = user;
    window.dispatchEvent(new CustomEvent('prime:home-user-ready', { detail: { user } }));
    // Start the staff-access check in parallel. It must not block the student
    // dashboard's first paint: the access result is used to redirect staff users
    // as soon as it arrives, while students see the complete page immediately.
    let requestedStaffRole = ['lecturer','hoc','ahoc'].includes(user.user_metadata?.requested_staff_role)
      ? user.user_metadata.requested_staff_role : '';
    if (!requestedStaffRole) {
      try {
        const savedRole = localStorage.getItem('prime_signup_role');
        if (['lecturer','hoc','ahoc'].includes(savedRole)) requestedStaffRole = savedRole;
      } catch (_) {}
    }
    const roleAccessPromise = supabaseClient.rpc('role_system_access_status')
      .then(({ data, error }) => {
        if (error) throw error;
        return data || null;
      })
      .catch((roleError) => {
        console.warn('[home] Staff portal access check unavailable:', roleError);
        return null;
      });

    // Paint the last known profile and academic summary immediately for this account.
    // Network refreshes below update the cache without blocking the first render.
    const cachedDashboard = readDashboardCache(user.id);
    if (cachedDashboard && cachedDashboard.profile) paintIdentity(user, cachedDashboard.profile);
    if (cachedDashboard && cachedDashboard.academic) {
      $('snapshotCourses').textContent = cachedDashboard.academic.courses;
      $('snapshotQuestions').textContent = cachedDashboard.academic.questions;
      $('snapshotCompleted').textContent = cachedDashboard.academic.completed;
    }
    // Prepare every dashboard section synchronously with a complete, usable
    // default state, then reveal the whole dashboard in one paint. Network-backed
    // enrichment must never hold the page or make its cards appear in stages.
    const profilePromise = fetchProfile(user);
    const firstPaintTasks = [
      Promise.resolve().then(() => {
        initExam(user);
      })
    ];
    const backgroundTasks = [
      profilePromise,
      initAcademicSnapshot(user, profilePromise),
      initLearning(user),
      startNotifications(user)
    ];

    // Reveal only after every synchronous first-screen section has a complete
    // initial state. Network-backed enrichment continues independently below.
    paintIdentity(user, (cachedDashboard && cachedDashboard.profile) || {});
    await Promise.allSettled(firstPaintTasks);
    document.documentElement.classList.remove('session-checking');
    $('appRoot').classList.add('ready');
    const bootRecovery = document.getElementById('primeBootRecovery');
    if (bootRecovery) bootRecovery.remove();

    // Weak-topic analysis is below the fold and reads up to 500 result rows.
    // Start it only when the browser is idle so it cannot compete with the
    // profile, academic snapshot, learning card, or notification requests.
    const loadWeakTopics = () => initWeak(user).catch((error) => {
      console.warn('[home] Deferred weak-topic analysis failed:', error);
    });
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(loadWeakTopics, { timeout: 2500 });
    } else {
      window.setTimeout(loadWeakTopics, 1200);
    }

    // Apply role routing after the dashboard has painted, without making every
    // student's first screen wait for a remote staff-access RPC.
    roleAccessPromise.then(async (roleAccess) => {
      window.__primeRoleSystemAccess = roleAccess;
      const staffPortalLink = $('staffPortalLink');
      if (staffPortalLink) staffPortalLink.hidden = !(roleAccess && roleAccess.can_access === true);

      if (roleAccess && roleAccess.application_status === 'pending') {
        // Keep the authenticated session while the applicant views their pending status.
        window.location.replace('staff-pending.html?status=pending&role=' + encodeURIComponent(requestedStaffRole || 'staff'));
        return;
      }
      if (requestedStaffRole && (!roleAccess || !roleAccess.primary_role || roleAccess.primary_role === 'student')) {
        window.location.replace('staff-register.html?role=' + encodeURIComponent(requestedStaffRole));
        return;
      }
      if (roleAccess && roleAccess.primary_role && roleAccess.primary_role !== 'student' && roleAccess.primary_role !== 'super_admin') {
        window.location.replace(roleAccess.can_access === true ? 'staff-dashboard.html' : 'staff-pending.html');
        return;
      }
      if (needsProfileSetup(session.user)) {
        window.location.replace('profile-setup.html');
        return;
      }
    });

    Promise.allSettled(backgroundTasks).then((results) => {
      const profileResult = results[0];
      if (profileResult.status === 'fulfilled') {
        paintIdentity(user, profileResult.value || {});
      } else {
        console.warn('[home] Background profile refresh failed:', profileResult.reason);
        paintIdentity(user, (cachedDashboard && cachedDashboard.profile) || {});
      }
    });

    setTimeout(() => initPresence(user), 1500);
  }
  loadUser().catch((e) => {
    console.error('[home] Initial dashboard render failed:', e);
    // Never expose a half-hydrated dashboard after an unexpected boot error.
    // Replace the shell with one consistent recovery screen instead.
    const bootRecovery = document.getElementById('primeBootRecovery');
    if (bootRecovery) bootRecovery.remove();
    const root = $('appRoot');
    root.innerHTML = '<main role="alert" style="min-height:100%;display:grid;place-items:center;padding:28px;background:#070D1C;color:#FFFFFF;text-align:center"><section style="max-width:360px"><h1 style="font-size:22px;margin-bottom:10px">We could not load your dashboard</h1><p style="color:#A3A3A3;line-height:1.6;margin-bottom:20px">Your account is safe. Please check your connection and try loading PRIME CBT again.</p><button type="button" onclick="location.reload()" style="background:#31D3A2;color:#070D1C;border:0;border-radius:12px;padding:13px 22px;font-weight:700">Try again</button></section></main>';
    document.documentElement.classList.remove('session-checking');
    root.classList.add('ready');
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshIdentity(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) refreshIdentity(); });
  supabaseClient.auth.onAuthStateChange((event) => { if (event === 'USER_UPDATED') refreshIdentity(); });
});
