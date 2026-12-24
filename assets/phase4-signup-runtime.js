
  // ========== SUPABASE CLIENT ==========
  const SUPABASE_URL = "https://ibuqvaqlkpcqqreybiec.supabase.co";
const SUPABASE_KEY = "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
  const supabaseClient = (window.supabase && window.supabase.createClient)
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : (function () {
        const fail = () => Promise.resolve({ data: null, error: { message: 'Failed to fetch' } });
        const q = { select: () => q, eq: () => q, then: (ok) => fail().then(ok) };
        return { from: () => q, auth: new Proxy({ onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: () => Promise.resolve({ data: { session: null } }) }, { get: (t, k) => k in t ? t[k] : fail }) };
      })();

  async function authRequest(run) {
    try {
      return await run();
    } catch (error) {
      return { data: null, error: { message: error && error.message ? error.message : 'Network request failed' } };
    }
  }

  // ========== FRIENDLY ERRORS ==========
  function friendlyError(msg) {
    const m = String(msg || '').toLowerCase();
    if (m.includes('535') || m.includes('authentication failed')) return 'Email delivery is temporarily unavailable. Your account may have been created, but verification or recovery email could not be sent. Please try again after the email service is repaired.';
    if (m.includes('invalid login')) return 'Wrong email or password. Check both, or tap "Forgot password?".';
    if (m.includes('already registered') || m.includes('already been registered')) return 'This email already has an account. Please sign in instead.';
    if (m.includes('not confirmed')) return "Your email isn't verified yet. We'll send you a new code.";
    if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) return 'Too many attempts. Please wait a minute and try again.';
    if (m.includes('failed to fetch') || m.includes('network')) return 'No internet connection. Check your network and try again.';
    if (m.includes('same password') || m.includes('different from the old')) return 'Choose a password that is different from your old one.';
    if (m.includes('password') && m.includes('characters')) return 'Your password must be at least 6 characters.';
    if (m.includes('expired') || (m.includes('token') && m.includes('invalid'))) return 'That code is incorrect or expired.';
    return msg || 'Something went wrong. Please try again.';
  }

  // ========== RESEND COUNTDOWN ==========
  function isCooling(link) { return link.getAttribute('aria-disabled') === 'true'; }
  function stopCooldown(link, idleText) {
    clearInterval(link._t);
    link.textContent = idleText;
    link.removeAttribute('aria-disabled');
    link.classList.remove('is-disabled');
  }
  function runCooldown(link, secs, idleText) {
    clearInterval(link._t);
    let left = secs;
    link.setAttribute('aria-disabled', 'true');
    link.classList.add('is-disabled');
    const tick = () => {
      if (left <= 0) { stopCooldown(link, idleText); return; }
      link.textContent = 'Resend in ' + left + 's';
      left--;
    };
    tick();
    link._t = setInterval(tick, 1000);
  }

  // ========== RETURNING USER FLAG ==========
  // Retains a local returning-user marker for compatibility. Sign Up remains
  // the default unless the URL explicitly requests mode=login.
  const RETURNING_KEY = 'prime_returning_user';
  function markReturningUser() {
    try { localStorage.setItem(RETURNING_KEY, '1'); } catch (e) {}
  }
  function isReturningUser() {
    try { return localStorage.getItem(RETURNING_KEY) === '1'; } catch (e) { return false; }
  }

  // ========== READ URL MODE ==========
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode');

  // ========== SAFE "NEXT" DESTINATION ==========
  // Only same-site .html pages are allowed (no other sites, no javascript: links).
  const NEXT_KEY = 'auth_next';
  function safeNext(v) {
    if (!v) return null;
    v = String(v).trim();
    if (!/^\/?[A-Za-z0-9_\-\/]+\.html(\?[A-Za-z0-9_\-=&%.]*)?$/.test(v)) return null;
    if (v.indexOf('//') >= 0 || /^\/?auth\.html/.test(v)) return null;
    return v;
  }
  const nextFromUrl = safeNext(urlParams.get('next'));
  if (nextFromUrl) { try { sessionStorage.setItem(NEXT_KEY, nextFromUrl); } catch (e) {} }
  function nextUrl() {
    let n = nextFromUrl;
    if (!n) { try { n = safeNext(sessionStorage.getItem(NEXT_KEY)); } catch (e) {} }
    return n || 'home.html';
  }
  async function goNext(replace) {
    let dest = nextUrl();
    // This application serves University Learning only.
    // Keep University Learning accounts out of the separate External Examinations route.
    if (/^\/?external\//i.test(dest)) dest = 'home.html';
    try { sessionStorage.removeItem(NEXT_KEY); } catch (e) {}
    if (replace) window.location.replace(dest); else window.location.href = dest;
  }
  // An explicit ?mode= always wins. Otherwise returning users land on Log In.
  // New visitors and returning visitors both see Sign Up first unless the
  // landing page explicitly requests the Sign In view.
  const initialMode = 'register';
  
  // ========== MODE SWITCHING ==========
  let pendingVerifyEmail = null;
  const switcher = document.getElementById('switcher');
  const switchBtns = document.querySelectorAll('.switch-btn');
  const panelRegister = document.getElementById('panel-register');
  const panelLogin = document.getElementById('panel-login');
  const panelVerify = document.getElementById('panel-verify');
  const panelForgot = document.getElementById('panel-forgot');
  const panelReset = document.getElementById('panel-reset');
  const headlineRegister = document.getElementById('headlineRegister');
  const headlineLogin = document.getElementById('headlineLogin');
  
  function setMode(mode) {
    document.body.dataset.authMode = mode;
    // The verify panel has no headline/switcher tab of its own — it just
    // replaces whichever panel is showing, keeping the switcher on
    // whatever it was last set to.
    const special = { verify: panelVerify, forgot: panelForgot, reset: panelReset };
if (special[mode]) {
  panelRegister.classList.remove('active');
  panelLogin.classList.remove('active');
  Object.values(special).forEach(p => p.classList.toggle('active', p === special[mode]));
  return;
}

Object.values(special).forEach(p => p.classList.remove('active'));
switcher.dataset.mode = mode;
    
    switchBtns.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
      btn.setAttribute('aria-selected', String(btn.dataset.mode === mode));
    });
    
    panelRegister.classList.toggle('active', mode === 'register');
    panelLogin.classList.toggle('active', mode === 'login');
    
    headlineRegister.classList.toggle('active', mode === 'register');
    headlineLogin.classList.toggle('active', mode === 'login');
  }
  
  // Set initial mode from URL
  setMode(initialMode);
  
  switchBtns.forEach(btn => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });
  
  document.querySelectorAll('[data-switch]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.href = link.getAttribute('href');
    });
  });
  
  // ========== MULTI-STEP REGISTER ==========
  // ========== SAVE PROGRESS ==========
  // Saves name, email, school etc. (never the password) plus the "enter code"
  // screen, so a refresh or accidental close doesn't lose the user's place.
  const PROGRESS_KEY = 'auth_progress_v1';
  const PROGRESS_TTL = 60 * 60 * 1000; // 1 hour, same as the default code expiry

  function loadProgress() {
    try {
      const p = JSON.parse(localStorage.getItem(PROGRESS_KEY));
      if (p && Date.now() - p.t < PROGRESS_TTL) return p;
    } catch {}
    return null;
  }
  function saveProgress(patch) {
    try {
      const p = Object.assign(loadProgress() || {}, patch, { t: Date.now() });
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
    } catch {}
  }
  function clearProgress() {
    try { localStorage.removeItem(PROGRESS_KEY); } catch {}
  }
  function saveFormFields() {
    const f1 = document.getElementById('regForm1');
    const f2 = document.getElementById('regForm2');
    const f3 = document.getElementById('regForm3');
    saveProgress({ fields: {
      fullname: f1.fullname.value, email: f1.email.value, staffPhone: f1.staff_phone.value,
      requestedRole: document.getElementById('requestedRole').value,
      instType: f2.inst_type.value, school: f2.school.value, schoolOther: f2.school_other.value,
      college: f2.college.value, department: f2.department.value,
      collegeOther: f2.college_other.value, departmentOther: f2.department_other.value,
      whatsapp: f3.whatsapp.value, level: f3.level.value, matric: f3.matric.value
    }});
  }
  ['regForm1', 'regForm2', 'regForm3'].forEach(id => {
    const f = document.getElementById(id);
    f.addEventListener('input', saveFormFields);
    f.addEventListener('change', saveFormFields);
  });

  // ========== COLLEGE & DEPARTMENT DROPDOWNS ==========
  // Read from the public `colleges` and `departments` tables in Supabase, so
  // future changes are just a database edit. If the request fails (offline,
  // slow network) the built-in copy below is used so sign-up never breaks.
  const FUNAAB_SCHOOL = 'Federal University of Agriculture, Abeokuta';
  // Official FUNAAB college acronyms; keep the stored option value as the full name.
  const FUNAAB_COLLEGE_ACRONYMS = {
    'College of Agricultural Management and Rural Development': 'COLAMRUD',
    'College of Animal Science and Livestock Production': 'COLANIM',
    'College of Biosciences': 'COLBIOS',
    'College of Computing Sciences': 'COLCOMPS',
    'College of Engineering': 'COLENG',
    'College of Entrepreneurial and Development Studies': 'COLENDS',
    'College of Environmental Resources Management': 'COLERM',
    'College of Food Science and Human Ecology': 'COLFHEC',
    'College of Physical Sciences': 'COLPHYS',
    'College of Plant Science and Crop Production': 'COLPLANT',
    'College of Veterinary Medicine': 'COLVET'
  };
  const FALLBACK_ACADEMICS = [
    ['College of Agricultural Management and Rural Development', ['Agricultural Administration', 'Agricultural Economics and Farm Management', 'Agricultural Extension and Rural Development']],
    ['College of Animal Science and Livestock Production', ['Animal Breeding and Genetics', 'Animal Nutrition', 'Animal Physiology', 'Animal Production and Health', 'Pasture and Range Management']],
    ['College of Biosciences', ['Biochemistry', 'Microbiology', 'Public Health', 'Pure and Applied Botany', 'Pure and Applied Zoology']],
    ['College of Computing Sciences', ['Computer Science', 'Software Engineering and Information Systems', 'Information Technology and Information Communication Technology', 'Cyber Security and Data Science']],
    ['College of Engineering', ['Agricultural and Bio-Resources Engineering', 'Civil Engineering', 'Electrical Electronics Engineering', 'Mechanical Engineering', 'Mechatronics Engineering']],
    ['College of Entrepreneurial and Development Studies', ['Accounting', 'Banking and finance', 'Entrepreneurial Studies', 'Library and Information Science']],
    ['College of Environmental Resources Management', ['Aquaculture and Fisheries Management', 'Environmental Management and Toxicology', 'Forestry and Wildlife Management', 'Water Resources Management and Agricultural Meteorology', 'Geology']],
    ['College of Food Science and Human Ecology', ['Food Science and Technology', 'Home Science and Management', 'Hospitality and Tourism Management', 'Nutrition and Dietetics']],
    ['College of Physical Sciences', ['Chemistry', 'Mathematics', 'Physics', 'Statistics']],
    ['College of Plant Science and Crop Production', ['Crop Protection', 'Horticulture', 'Plant Breeding and Seed Technology', 'Plant Physiology and Crop Production', 'Soil Science and Land Management']],
    ['College of Veterinary Medicine', ['Veterinary Anatomy', 'Veterinary Medicine', 'Veterinary Microbiology', 'Veterinary Parasitology and Entomology', 'Veterinary Pathology', 'Veterinary Pharmacology and Toxicology', 'Veterinary Physiology and Biochemistry', 'Veterinary Public Health and Preventive Medicine', 'Veterinary Surgery and Theriogenology']]
  ];


  
  // Institution-specific academic lists are defined once in academics.js.
  // Do not redeclare SCHOOL_ACADEMICS here: both scripts share the page's
  // classic-script global scope.
  let lastAcadSchool = null;
  function schoolCfg() { return (typeof SCHOOL_ACADEMICS !== 'undefined' && SCHOOL_ACADEMICS[regSchool.value]) || null; }
  function currentAcademics() {
    const c = schoolCfg();
    // FUNAAB's registration colleges/departments are managed in Supabase Admin.
    // Always prefer the live database list; static data is only a fallback.
    if (regSchool.value === FUNAAB_SCHOOL) return academics || (c && c.list) || FALLBACK_ACADEMICS.map(([name, departments]) => ({ name, departments }));
    return c ? c.list : academics;
  }
  
  const regSchool = document.getElementById('regSchool');
  const regCollege = document.getElementById('regCollege');
  const regDept = document.getElementById('regDept');
  const regCollegeOther = document.getElementById('regCollegeOther');
  const regDeptOther = document.getElementById('regDeptOther');
  const fieldCollege = document.getElementById('fieldCollege');
  const fieldDept = document.getElementById('fieldDept');
  const fieldCollegeOther = document.getElementById('fieldCollegeOther');
  const fieldDeptOther = document.getElementById('fieldDeptOther');

  let academics = null;     // [{ name, departments: [name, ...] }]
  let pendingAcad = null;   // saved college/department waiting for the lists to load

  // ========== INSTITUTION LIST (from institutions.js) ==========
  // Compiled from public NUC / NBTE / NCCE lists. Not an official register.
  const regInstType = document.getElementById('regInstType');
  const regSchoolOther = document.getElementById('regSchoolOther');
  const fieldSchoolOther = document.getElementById('fieldSchoolOther');
  const NOT_LISTED = 'Other institution';
  const INST_DATA = (window.PRIME_INSTITUTIONS && window.PRIME_INSTITUTIONS.data) || {};
  const OWN_LABEL = { F: 'Federal', S: 'State', P: 'Private', X: 'Other' };

  const TYPE_LABEL = { university: 'University', polytechnic: 'Polytechnic', college: 'College' };
  const REAL_TYPES = ['university', 'polytechnic', 'college'];

  // every institution as [name, ownership, state, type]
  function rowsFor(type) {
    const types = type === 'all' ? REAL_TYPES : [type];
    return types.flatMap(t => (INST_DATA[t] || []).map(r => [r[0], r[1], r[2], t]));
  }
  function typeOf(name) {
    const hit = rowsFor('all').find(r => r[0] === name);
    return hit ? hit[3] : '';
  }
  function ownershipOf(type, name) {
    const hit = rowsFor(type).find(r => r[0] === name);
    return hit ? (OWN_LABEL[hit[1]] || '') : '';
  }

  function fillSchools(selected) {
    const t = regInstType.value;
    regSchool.innerHTML = '';
    regSchool.add(new Option('Select your institution', ''));
    const list = rowsFor(t).sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }));   // A to Z
    list.forEach(r => {
      const o = new Option(r[0], r[0]);
      const meta = [t === 'all' ? TYPE_LABEL[r[3]] : '', OWN_LABEL[r[1]], r[2]].filter(Boolean).join(' · ');
      if (meta) o.dataset.meta = meta;
      regSchool.add(o);
    });
    regSchool.add(new Option(t === 'other' ? 'Enter my institution name' : "My institution isn't listed", NOT_LISTED));
    regSchool.value = (selected && [...regSchool.options].some(o => o.value === selected)) ? selected : '';
    applySchoolMode();
  }

    function isFunaab() { return regSchool.value === FUNAAB_SCHOOL || (typeof SCHOOL_ACADEMICS !== 'undefined' && !!SCHOOL_ACADEMICS[regSchool.value]); }

    function applySchoolMode() {
    const none = !regSchool.value;
    const funaab = isFunaab();
    fieldCollege.hidden = none || !funaab;
    fieldDept.hidden = none || !funaab;
    fieldCollegeOther.hidden = none || funaab;
    fieldDeptOther.hidden = none || funaab;
    fieldSchoolOther.hidden = regSchool.value !== NOT_LISTED;
    // rebuild the faculty/college list whenever the school changes
    if (lastAcadSchool !== regSchool.value) {
      lastAcadSchool = regSchool.value;
      regCollege.value = '';
      fillColleges();
    }
    syncDropdowns();
  }

    function fillDepartments(collegeName, selected) {
    regDept.innerHTML = '';
    const col = (currentAcademics() || []).find(c => c.name === collegeName);
    if (!col) {
      const w = ((schoolCfg() && schoolCfg().label) || 'College').toLowerCase();
      regDept.add(new Option('Select your ' + w + ' first', ''));
      regDept.disabled = true;
      return;
    }
    regDept.add(new Option('Select your department', ''));
    col.departments.forEach(n => regDept.add(new Option(n, n)));
    regDept.disabled = false;
    if (selected && col.departments.includes(selected)) regDept.value = selected;
  }

  function applyPendingAcad() {
    const list = currentAcademics();
    if (!pendingAcad || !list) return;
    const { college, department } = pendingAcad;
    pendingAcad = null;
    if (college && list.some(c => c.name === college)) {
      regCollege.value = college;
      fillDepartments(college, department);
    }
    syncDropdowns();
  }

  function fillColleges(selected) {
    const previousCollege = selected || regCollege.value;
    const previousDepartment = regDept.value;
    const word = (schoolCfg() && schoolCfg().label) || 'College';
        const lbl = fieldCollege.querySelector('.field-label');
    if (lbl) lbl.textContent = word;
    const errEl = fieldCollege.querySelector('.field-error');
    if (errEl) errEl.textContent = 'Please select your ' + word.toLowerCase();
    regCollege.innerHTML = '';
    regCollege.add(new Option('Select your ' + word.toLowerCase(), ''));
    (currentAcademics() || []).forEach(c => {
      const acronym = schoolCfg() && schoolCfg().label === 'College' ? FUNAAB_COLLEGE_ACRONYMS[c.name] : '';
      regCollege.add(new Option(acronym ? `${c.name} (${acronym})` : c.name, c.name));
    });
    if (previousCollege && Array.from(regCollege.options).some(o => o.value === previousCollege)) regCollege.value = previousCollege;
    fillDepartments(regCollege.value, previousDepartment);
    applyPendingAcad();
  }

  async function loadAcademics() {
    try {
      const [c, d] = await Promise.all([
        supabaseClient.from('colleges').select('id,name,sort_order').eq('is_active', true),
        supabaseClient.from('departments').select('name,college_id,sort_order').eq('is_active', true)
      ]);
      if (c.error || d.error || !c.data || !c.data.length) throw (c.error || d.error || new Error('empty'));
      const bySort = (a, b) => ((a.sort_order ?? 999) - (b.sort_order ?? 999)) || a.name.localeCompare(b.name);
      academics = c.data.slice().sort(bySort)
        .map(col => ({
          name: col.name,
          departments: d.data.filter(x => x.college_id === col.id).sort(bySort).map(x => x.name)
        }));
      if (!academics.length) throw new Error('no colleges');
    } catch (e) {
      academics = FALLBACK_ACADEMICS.map(([name, departments]) => ({ name, departments }));
    }
    fillColleges();
  }

  // ========== DROPDOWNS THAT ALWAYS OPEN DOWNWARD ==========
  // Phone browsers decide for themselves whether a native <select> list opens
  // up or down. These keep the real <select> (so all the logic below still
  // works) and show our own list, which always opens below the field and scrolls.
  let ddCounter = 0;
  const openDropdowns = new Set();
  document.addEventListener('click', (e) => {
    openDropdowns.forEach(d => { if (!d.wrap.contains(e.target)) d.close(); });
  });
    let lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth !== lastW) {
      lastW = window.innerWidth;
      openDropdowns.forEach(d => d.close());
    } else {
      openDropdowns.forEach(d => d.close());
    }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => openDropdowns.forEach(d => d.close()));
    window.visualViewport.addEventListener('scroll', () => openDropdowns.forEach(d => d.close()));
  }
  document.addEventListener('scroll', (e) => {
    openDropdowns.forEach(d => {
      // don't close while the user is typing in this dropdown's search box
      if (d.wrap.contains(document.activeElement)) return;
      if (Date.now() - d.openedAt > 350 && !d.wrap.contains(e.target)) d.close();
    });
  }, true);

  function makeDropdown(select) {
    // Prevent duplicate custom controls if this initializer is ever run again.
    if (select.dataset.ddEnhanced === 'true') return;
    select.dataset.ddEnhanced = 'true';
    const field = select.closest('.field');
    const label = field && field.querySelector('.field-label');
    const id = 'dd' + (++ddCounter);

    const wrap = document.createElement('div');
    wrap.className = 'dd';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dd-btn';
    btn.id = id + '-btn';
    btn.setAttribute('role', 'combobox');
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', id + '-list');
    const txt = document.createElement('span');
    txt.className = 'dd-text';
    btn.appendChild(txt);
    const list = document.createElement('ul');
    list.className = 'dd-list';
    list.id = id + '-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    wrap.append(btn, list);

    select.classList.add('dd-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.insertAdjacentElement('afterend', wrap);
    if (label) label.htmlFor = btn.id;

    let active = -1;
    const items = () => Array.from(list.querySelectorAll('.dd-opt')).filter(el => !el.hidden);
    const isOpen = () => !list.hidden;

    // Long lists (institutions) get a search box
    const searchable = select.hasAttribute('data-search');
    const searchLi = document.createElement('li');
    searchLi.className = 'dd-search';
    searchLi.setAttribute('role', 'presentation');
    const search = document.createElement('input');
    search.type = 'text';
    search.placeholder = 'Search…';
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.setAttribute('autocapitalize', 'off');
    search.setAttribute('aria-label', 'Search');
    searchLi.appendChild(search);

    function filter(q) {
      q = q.trim().toLowerCase();
      let shown = 0;
      list.querySelectorAll('.dd-opt').forEach(el => {
        const hide = !!q && !(el.dataset.search || '').includes(q);
        el.hidden = hide;
        if (!hide) shown++;
      });
      list.classList.toggle('no-results', shown === 0);
    }

    function render() {
      list.innerHTML = '';
      if (searchable) { search.value = ''; list.classList.remove('no-results'); list.appendChild(searchLi); }
      Array.from(select.options).forEach(o => {
        if (o.value === '') return; // the placeholder isn't a choice
        const li = document.createElement('li');
        li.className = 'dd-opt';
        li.id = id + '-o' + list.children.length;
        li.setAttribute('role', 'option');
        li.dataset.value = o.value;
        li.textContent = o.text;
        if (o.dataset.meta) {
          const m = document.createElement('span');
          m.className = 'dd-meta';
          m.textContent = o.dataset.meta;
          li.appendChild(m);
        }
        li.dataset.search = (o.text + ' ' + (o.dataset.meta || '')).toLowerCase();
        li.setAttribute('aria-selected', String(o.value === select.value));
        li.addEventListener('mousedown', e => e.preventDefault()); // keep focus on the button
        li.addEventListener('click', () => choose(o.value));
        list.appendChild(li);
      });
      const cur = select.options[select.selectedIndex];
      txt.textContent = cur ? cur.text : '';
      wrap.classList.toggle('is-placeholder', !cur || cur.value === '');
      btn.disabled = select.disabled;
      if (btn.disabled && isOpen()) close();
    }

    function setActive(i) {
      const els = items();
      if (!els.length) return;
      active = Math.max(0, Math.min(els.length - 1, i));
      els.forEach((el, k) => el.classList.toggle('is-active', k === active));
      btn.setAttribute('aria-activedescendant', els[active].id);
      const el = els[active];
      const top = el.offsetTop, bottom = top + el.offsetHeight;
      const sh = searchable ? searchLi.offsetHeight : 0;
      if (top - sh < list.scrollTop) list.scrollTop = top - sh;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }

    function open() {
      if (btn.disabled) return;
      openDropdowns.forEach(d => { if (d !== api) d.close(); });
      list.hidden = false;
      wrap.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
      openDropdowns.add(api);
      api.openedAt = Date.now();

      // Constrain the menu to the visible interior of the form card.
      // Long institution/college/department lists scroll inside this boundary.
      const card = wrap.closest('.auth-card');
      const cardRect = card ? card.getBoundingClientRect() : null;
      const btnRect = btn.getBoundingClientRect();
      const inset = 18;
      const gap = 7;
      const below = cardRect ? Math.max(0, cardRect.bottom - btnRect.bottom - inset - gap) : Math.max(0, window.innerHeight - btnRect.bottom - 16);
      const above = cardRect ? Math.max(0, btnRect.top - cardRect.top - inset - gap) : Math.max(0, btnRect.top - 16);
      // All signup dropdowns open DOWN. Never flip a menu above its field.
      // The list itself scrolls; the surrounding form/page can scroll normally.
      const openBelow = true;
      const available = Math.max(120, Math.min(280, below || (window.innerHeight - btnRect.bottom - 20)));
      list.style.position = 'absolute';
      list.style.top = 'calc(100% + 7px)';
      list.style.bottom = 'auto';
      list.style.left = '0';
      list.style.right = '0';
      list.style.width = '100%';
      list.style.maxHeight = available + 'px';
      list.style.overflowY = 'auto';

      const els = items();
      const sel = els.findIndex(el => el.getAttribute('aria-selected') === 'true');
      setActive(sel >= 0 ? sel : 0);
      if (searchable && window.matchMedia('(pointer: fine)').matches) search.focus({ preventScroll: true });
    }

    function close() {
      if (searchable && search.value) { search.value = ''; filter(''); }
      list.hidden = true;
      wrap.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
      btn.removeAttribute('aria-activedescendant');
      openDropdowns.delete(api);
    }

    function choose(value) {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      render();
      close();
      btn.focus();
    }

    btn.addEventListener('click', () => (isOpen() ? close() : open()));
    btn.addEventListener('keydown', (e) => {
      const k = e.key;
      if (!isOpen()) {
        if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') { e.preventDefault(); open(); }
        return;
      }
      if (k === 'Escape') { e.preventDefault(); close(); }
      else if (k === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
      else if (k === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
      else if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        const el = items()[active];
        if (el) choose(el.dataset.value); else close();
      }
      else if (k === 'Tab') close();
      else if (k.length === 1) {
        const els = items();
        const start = active + 1;
        const hit = els.findIndex((el, n) => n >= start && el.textContent.toLowerCase().startsWith(k.toLowerCase()));
        const any = hit >= 0 ? hit : els.findIndex(el => el.textContent.toLowerCase().startsWith(k.toLowerCase()));
        if (any >= 0) setActive(any);
      }
    });

    if (searchable) {
      search.addEventListener('input', () => { filter(search.value); setActive(0); });
      search.addEventListener('keydown', (e) => {
        const k = e.key;
        if (k === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
        else if (k === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
        else if (k === 'Enter') { e.preventDefault(); const el = items()[active]; if (el) choose(el.dataset.value); }
        else if (k === 'Escape') { e.preventDefault(); close(); btn.focus(); }
        else if (k === 'Tab') close();
      });
    }

    const api = { wrap, close, openedAt: 0 };
    select._ddRender = render;
    new MutationObserver(render).observe(select, { childList: true, attributes: true, attributeFilter: ['disabled'] });
    render();
  }
 
  function syncDropdowns() {
    [regInstType, regSchool, regCollege, regDept].forEach(sel => { if (sel._ddRender) sel._ddRender(); });
  }

  fillSchools();
  document.querySelectorAll("select").forEach(makeDropdown);
  regInstType.addEventListener('change', () => { fillSchools(); setFieldError(regSchool, false); });
  regSchool.addEventListener('change', () => { setFieldError(regSchool, false); applySchoolMode(); });
  regCollege.addEventListener('change', () => {
    fillDepartments(regCollege.value);
    setFieldError(regCollege, false);
  });
  regDept.addEventListener('change', () => setFieldError(regDept, false));
  applySchoolMode();
  loadAcademics();

  // Keep the registration dropdowns synchronized with Admin > Sign-up lists.
  // Colleges and departments are public read-only lists; RLS protects all writes.
  if (supabaseClient && typeof supabaseClient.channel === 'function') {
    supabaseClient
      .channel('prime-auth-academic-lists')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'colleges' }, () => loadAcademics())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'departments' }, () => loadAcademics())
      .subscribe();
  }
  // Avoid repeating two Supabase list queries on every app switch. Realtime
  // subscriptions above keep the lists current while this page is open.

  // ========== WHATSAPP NUMBER ==========
  // Saved in international format, e.g. 08012345678 -> +2348012345678.
  // Returns null if it doesn't look like a real number.
  function normalizeWhatsapp(raw) {
    let s = String(raw || '').trim().replace(/[\s\-().]/g, '');
    if (!s) return null;
    if (s.startsWith('00')) s = '+' + s.slice(2);
    if (s.startsWith('+')) {
      s = '+' + s.slice(1).replace(/\D/g, '');
      s = s.replace(/^\+2340/, '+234');
    } else {
      s = s.replace(/\D/g, '');
      if (/^0\d{10}$/.test(s)) s = '+234' + s.slice(1);
      else if (/^234\d{10}$/.test(s)) s = '+' + s;
      else if (/^[789]\d{9}$/.test(s)) s = '+234' + s;
      else return null;
    }
    return /^\+\d{10,15}$/.test(s) ? s : null;
  }
  // ========== UNIVERSITY REGISTRATION STEPS ==========
  const regSteps = document.querySelectorAll('.reg-step');
  const stepsEl = document.getElementById('steps');
  const regActions = document.getElementById('regActions');
  const regSocial = document.getElementById('regSocial');
  const stepNext = document.getElementById('stepNext');
  const stepBack = document.getElementById('stepBack');
  const ctaText = stepNext.querySelector('.cta-text');
  const cardBody = document.querySelector('.card-body');
  const pathList = document.getElementById('pathList');

  // Prevents duplicate submissions and exposes busy state
  function setLoading(btn, on) {
    btn.classList.toggle('loading', on);
    btn.disabled = on;
    btn.setAttribute('aria-busy', String(on));
  }

  // Inline field errors
  function setFieldError(input, on) {
    const f = input.closest('.field');
    if (f) f.classList.toggle('error', on);
    input.setAttribute('aria-invalid', on ? 'true' : 'false');
  }
  document.querySelectorAll('.field input').forEach(i =>
    i.addEventListener('input', () => setFieldError(i, false)));

  // ----- state -----
  let pathway = 'inst';
  let stepName = 'path';
  const requestedRoleInput = document.getElementById('requestedRole');
  const FLOWS = { student: ['inst', 'acad', 'account'], staff: ['account'] };
  const flow = () => requestedRoleInput.value === 'student' ? FLOWS.student : FLOWS.staff;
  const staffPhoneField = document.getElementById('staffPhoneField');
  const staffPhoneInput = document.getElementById('regStaffPhone');
  function syncStaffPhoneField() {
    const isLecturer = requestedRoleInput.value === 'lecturer';
    staffPhoneField.hidden = !isLecturer;
    staffPhoneInput.required = isLecturer;
    if (!isLecturer) staffPhoneInput.value = '';
  }
  requestedRoleInput.addEventListener('change', () => {
    const selectedRole = requestedRoleInput.value;
    try { localStorage.setItem('prime_signup_role', selectedRole); } catch (_) {}
    // Persist the selected role in the same fields object that restoreProgress reads.
    const previous = loadProgress() || {};
    saveProgress({
      requestedRole: selectedRole,
      fields: Object.assign({}, previous.fields || {}, { requestedRole: selectedRole })
    });
    syncStaffPhoneField();
  });
  syncStaffPhoneField();

  // University registration has one available route: PRIME CAMPUS.
  function markPath() {
    pathList.querySelectorAll('.path-card').forEach(button => {
      const selected = button.dataset.path === 'inst';
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  // ----- step navigation -----
  function updateSteps() {
    regSteps.forEach(step => step.classList.toggle('active', step.dataset.step === stepName));

    const fl = flow();
    const idx = fl.indexOf(stepName);
    const onPath = stepName === 'path';

    stepsEl.hidden = onPath;
    if (!onPath) {
      stepsEl.innerHTML = fl.map((_, i) =>
        (i ? '<div class="step-line' + (i <= idx ? ' done' : '') + '"></div>' : '') +
        '<div class="step-dot' + (i === idx ? ' active' : i < idx ? ' done' : '') + '"><span>' + (i + 1) + '</span></div>'
      ).join('');
    }

    regActions.hidden = onPath;
    regSocial.hidden = stepName !== 'account';
    ctaText.textContent = stepName === 'account' ? 'Create Account →' : 'Continue →';
    if (cardBody) cardBody.scrollTop = 0;
  }

  function go(name) {
    const previousStep = stepName;
    stepName = name;
    updateSteps();
    saveProgress({ step: name, pathway });
    try {
      if (previousStep !== name) history.pushState({ primeSignupStep: name, primeSignupPathway: pathway }, '', location.href);
    } catch (_) {}
  }

  // Keep the Create Account flow inside its own browser-history sequence.
  // Refresh starts at the first registration screen, while Back between steps
  // restores the previous registration screen without navigating to Welcome.
  (function bindSignupStepHistory() {
    try {
      history.replaceState({ primeSignupStep: stepName, primeSignupPathway: pathway }, '', location.href);
      window.addEventListener('popstate', function (event) {
        const state = event.state || {};
        if (!state.primeSignupStep) return;
        const allowed = ['path'].concat(flow());
        if (!allowed.includes(state.primeSignupStep)) return;
        pathway = state.primeSignupPathway === 'inst' ? 'inst' : pathway;
        stepName = state.primeSignupStep;
        markPath();
        updateSteps();
        saveProgress({ step: stepName, pathway });
      });
    } catch (_) {}
  })();

  document.getElementById('roleContinue').addEventListener('click', () => {
    const role = requestedRoleInput.value || 'student';
    try { localStorage.setItem('prime_signup_role', role); } catch (_) {}
    saveProgress({ requestedRole: role, pathway: 'inst', step: role === 'student' ? 'inst' : 'account' });
    if (role === 'hoc' || role === 'ahoc') {
      setMode('login');
      showToast('Use your existing PRIME CBT student account to apply. Sign in to continue to your ' + (role === 'hoc' ? 'HOC' : 'AHOC') + ' application.', 'success', 5500);
      const loginEmail = document.getElementById('loginEmail');
      if (loginEmail) loginEmail.focus();
      return;
    }
    pathway = 'inst';
    syncStaffPhoneField();
    const pathHint = document.getElementById('accountPathHint');
    if (pathHint) pathHint.textContent = role === 'student'
      ? 'PRIME CAMPUS student account — complete your university and academic details.'
      : 'Create your lecturer account first. You will add your courses after account verification.';
    go(role === 'student' ? 'inst' : 'account');
  });

  stepBack.addEventListener('click', () => {
    // The browser-history entry already represents the previous registration
    // screen. Use it so the visible Back button and device Back stay in sync.
    if (history.state && history.state.primeSignupStep) {
      history.back();
      return;
    }
    if (stepName === 'account' && requestedRoleInput.value !== 'student') { go('path'); return; }
    if (stepName === 'inst') { go('path'); return; }
    const fl = flow();
    const i = fl.indexOf(stepName);
    go(i > 0 ? fl[i - 1] : fl[0]);
  });

  stepNext.addEventListener('click', async () => {
    if (stepNext.classList.contains('loading')) return;
if (stepName === 'inst') {
      const form2 = document.getElementById('regForm2');
      if (!form2.school.value) {
        setFieldError(regSchool, true);
        showToast('Please select your institution', 'error');
        const b = form2.querySelector('.field.error .dd-btn');
        if (b) b.focus();
        return;
      }
      if (form2.school.value === NOT_LISTED) {
        const nm = form2.school_other.value.trim();
        setFieldError(regSchoolOther, nm.length < 3);
        if (nm.length < 3) { showToast('Please enter your institution name', 'error'); regSchoolOther.focus(); return; }
      }
      const funaab = isFunaab();
      const college = (funaab ? form2.college.value : form2.college_other.value).trim();
      const department = (funaab ? form2.department.value : form2.department_other.value).trim();

      setFieldError(funaab ? regCollege : regCollegeOther, !college);
      setFieldError(funaab ? regDept : regDeptOther, !department);

      if (!college || !department) {
        showToast('Please select your college and department', 'error');
        const firstBad = form2.querySelector('.field.error .dd-btn, .field.error input');
        if (firstBad) firstBad.focus();
        return;
      }
    }

    if (stepName === 'acad') {
      const form3 = document.getElementById('regForm3');
      const whatsapp = normalizeWhatsapp(form3.whatsapp.value);
      setFieldError(form3.whatsapp, !whatsapp);
      if (!whatsapp) {
        showToast('Enter a valid WhatsApp number', 'error');
        form3.whatsapp.focus();
        return;
      }
    }

    if (stepName === 'account') {
      const form1 = document.getElementById('regForm1');
      const form2 = document.getElementById('regForm2');
      const form3 = document.getElementById('regForm3');
      const fullname = form1.fullname.value.trim();
      const email = form1.email.value.trim();
      const password = form1.password.value;
      const confirm = form1.confirm.value;
      const emailOk = /^\S+@\S+\.\S+$/.test(email);
      const requestedRole = document.getElementById('requestedRole')?.value || 'student';
      const staffPhone = form1.staff_phone.value.trim();
      const staffPhoneOk = requestedRole !== 'lecturer' || /^[+0-9()\s-]{7,20}$/.test(staffPhone);

      setFieldError(form1.fullname, fullname.length < 2);
      setFieldError(form1.email, !emailOk);
      setFieldError(form1.staff_phone, !staffPhoneOk);
      setFieldError(form1.password, password.length < 6);
      setFieldError(form1.confirm, confirm !== password || !confirm);

      if (fullname.length < 2 || !emailOk || !staffPhoneOk || password.length < 6 || !confirm || confirm !== password) {
        showToast(confirm && confirm !== password ? 'Passwords do not match' : 'Please fill all fields correctly', 'error');
        const firstBad = form1.querySelector('.field.error input');
        if (firstBad) firstBad.focus();
        return;
      }

      if (!document.getElementById('termsCheck').checked) {
        document.getElementById('termsError').style.display = 'block';
        return;
      }
const meta = {
        full_name: fullname,
        pathway: 'institutional_learning',
        prime_experience: 'university_learning',
        requested_account_role: requestedRole,
        requested_staff_role: ['lecturer','hoc','ahoc'].includes(requestedRole) ? requestedRole : null
      };
      if (requestedRole === 'lecturer') meta.phone = staffPhone;

      if (requestedRole === 'student' && pathway === 'inst') {
        const funaab = isFunaab();
        const schoolValue = form2.school.value;
        const instType = form2.inst_type.value === 'all' ? (typeOf(schoolValue) || 'other') : form2.inst_type.value;
        Object.assign(meta, {
          school: schoolValue === NOT_LISTED ? form2.school_other.value.trim() : schoolValue,
          institution_type: instType,
          institution_ownership: schoolValue === NOT_LISTED ? '' : ownershipOf(instType, schoolValue),
          institution_listed: schoolValue !== NOT_LISTED,
          college: (funaab ? form2.college.value : form2.college_other.value).trim(),
          department: (funaab ? form2.department.value : form2.department_other.value).trim(),
          whatsapp: normalizeWhatsapp(form3.whatsapp.value),
          level: form3.level.value,
          matric: form3.matric.value.trim()
        });
      }

      setLoading(stepNext, true);

      const { data, error } = await authRequest(() => supabaseClient.auth.signUp({
        email: email,
        password: password,
        options: { data: meta, emailRedirectTo: window.location.origin + '/auth.html?mode=login' }
      }));

      setLoading(stepNext, false);

      if (error) {
        if (/already (been )?registered/i.test(error.message)) {
          go('account');
          const em = document.getElementById('regEmail');
          em.closest('.field').querySelector('.field-error').textContent = 'This email already has an account. Sign in instead.';
          setFieldError(em, true);
          em.focus();
        }
        showToast(friendlyError(error.message), 'error');
        return;
      }

      // Email already registered (e.g. via Google): Supabase fakes success
      // and sends NO code. Instead of a dead end, send a reset code and take
      // the user to the "set password" screen, pre-filled with the password
      // they just typed.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        clearProgress();
        setLoading(stepNext, true);
        const { error: rErr } = await supabaseClient.auth.resetPasswordForEmail(email);
        setLoading(stepNext, false);

        if (rErr) {
          document.getElementById('loginEmail').value = email;
          setMode('login');
          showToast('This email already has an account. Use "Continue with Google", or tap "Forgot password".', 'error', 7000);
          return;
        }

        resetEmail = email;
        resetVerified = false;
        resetPwInput.value = password;
        document.getElementById('resetSubtext').textContent =
          `This email already has an account. Enter the ${CODE_LENGTH}-digit code we sent to ${email} to set your password.`;
        setMode('reset');
        buildResetOtp();
        runCooldown(document.getElementById('resendResetLink'), 60, 'Resend code');
        showToast('Account exists. We sent a code to set your password.', 'success', 6000);
        return;
      }

      // Account now exists — next visit should open on Sign In
      markReturningUser();

      if (data.session) {
        clearProgress();
        showToast('Account created successfully!', 'success');
        setTimeout(() => routeAfterAuth(data.session), 900);
      } else {
        // Email confirmation is required — show the "check your email" panel
        pendingVerifyEmail = email;
        saveProgress({ verifyEmail: email });
        document.getElementById('verifySubtext').textContent = `We sent a ${CODE_LENGTH}-digit code to ${email}.`;
        setMode('verify');
        buildOtpInputs();
        runCooldown(document.getElementById('resendCodeLink'), 30, 'Resend code');
        showToast('Check your email for your code!', 'success');
      }
      return;
    }

    const fl = flow();
    go(fl[fl.indexOf(stepName) + 1]);
  });

  
  // ========== PASSWORD STRENGTH ==========
  const regPw = document.getElementById('regPw');
  const pwBars = document.getElementById('pwBars');
  const pwText = document.getElementById('pwText');
  
  if (regPw) {
    regPw.addEventListener('input', () => {
      const val = regPw.value;
      let strength = 0;
      if (val.length >= 6) strength++;
      if (val.length >= 9) strength++;
      if (/[A-Z]/.test(val) && /[0-9]/.test(val)) strength++;
      
      pwBars.className = 'pw-strength-bars';
      if (strength === 1) {
        pwBars.classList.add('weak');
        pwText.textContent = 'Weak';
      } else if (strength === 2) {
        pwBars.classList.add('medium');
        pwText.textContent = 'Medium';
      } else if (strength >= 3) {
        pwBars.classList.add('strong');
        pwText.textContent = 'Strong';
      } else {
        pwText.textContent = val ? 'Too short' : '6+ characters';
      }
    });
  }
  
  // ========== PASSWORD TOGGLE ==========
  document.querySelectorAll('.pw-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.target);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.classList.toggle('showing', show);
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });
  
  // ========== LOGIN ==========
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('loginBtn');
    const form = e.target;
    const email = form.email.value.trim();
    const password = form.password.value;

    if (btn.classList.contains('loading')) return;
    form.password.closest('.field').querySelector('.field-error').textContent = 'Password is required';
    setFieldError(form.email, !email);
    setFieldError(form.password, !password);
    if (!email || !password) {
      form.querySelector('.field.error input').focus();
      return;
    }

    setLoading(btn, true);

    const { data, error } = await authRequest(() => supabaseClient.auth.signInWithPassword({
      email: email,
      password: password
    }));

    setLoading(btn, false);

    if (error) {
      if (/not confirmed/i.test(error.message)) {
        const { error: resendError } = await authRequest(() =>
          supabaseClient.auth.resend({ type: 'signup', email: email })
        );
        if (resendError) {
          showToast(friendlyError(resendError.message), 'error', 6500);
          return;
        }
        pendingVerifyEmail = email;
        saveProgress({ verifyEmail: email });
        document.getElementById('verifySubtext').textContent = `Your email isn't verified yet. We sent a ${CODE_LENGTH}-digit code to ${email}.`;
        setMode('verify');
        buildOtpInputs();
        runCooldown(document.getElementById('resendCodeLink'), 30, 'Resend code');
        showToast('Verification code sent. Check your inbox and spam folder.', 'success');
        return;
      }
      if (/invalid login/i.test(error.message)) {
        form.password.closest('.field').querySelector('.field-error').textContent = 'Wrong email or password';
        setFieldError(form.password, true);
        form.password.focus();
      }
      showToast(friendlyError(error.message), 'error');
      return;
    }

    if (window.PrimeAnalytics) PrimeAnalytics.track('login', { method: 'email' });
    markReturningUser();
    showToast('Logged in successfully!', 'success');
    setTimeout(() => routeAfterAuth(data.session), 700);
  });
  
  // ========== EMAIL VERIFICATION CODE ==========
  // Must match Supabase Dashboard > Authentication > Email > "Email OTP Length"
  // (Supabase's minimum is 6).
  const CODE_LENGTH = 6;
  const otpRow = document.getElementById('otpRow');
  const otpError = document.getElementById('otpError');
  let otpInputs = [];

  function buildOtpInputs() {
    otpRow.innerHTML = '';
    otpRow.classList.remove('error');
    otpError.style.display = 'none';
    otpInputs = [];
    for (let i = 0; i < CODE_LENGTH; i++) {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.inputMode = 'numeric';
      inp.maxLength = 1;
      inp.autocomplete = i === 0 ? 'one-time-code' : 'off';
      inp.setAttribute('aria-label', `Digit ${i + 1}`);
      inp.addEventListener('input', () => {
        inp.value = inp.value.replace(/\D/g, '').slice(0, 1);
        otpRow.classList.remove('error');
        otpError.style.display = 'none';
        if (inp.value && i < CODE_LENGTH - 1) otpInputs[i + 1].focus();
        if (getCode().length === CODE_LENGTH) verifyForm.requestSubmit();
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !inp.value && i > 0) otpInputs[i - 1].focus();
      });
      inp.addEventListener('paste', (e) => {
        e.preventDefault();
        const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, CODE_LENGTH);
        digits.split('').forEach((d, k) => { otpInputs[k].value = d; });
        otpInputs[Math.min(digits.length, CODE_LENGTH - 1)].focus();
        if (digits.length === CODE_LENGTH) verifyForm.requestSubmit();
      });
      otpRow.appendChild(inp);
      otpInputs.push(inp);
    }
    otpInputs[0].focus();
  }

  function getCode() { return otpInputs.map(i => i.value).join(''); }

  const verifyForm = document.getElementById('verifyForm');
  verifyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('verifyBtn');
    if (btn.classList.contains('loading') || !pendingVerifyEmail) return;

    const code = getCode();
    if (code.length !== CODE_LENGTH) {
      otpRow.classList.add('error');
      otpError.textContent = `Enter the ${CODE_LENGTH}-digit code`;
      otpError.style.display = 'block';
      return;
    }

    setLoading(btn, true);
    const { data: verifiedData, error } = await authRequest(() => supabaseClient.auth.verifyOtp({
      email: pendingVerifyEmail,
      token: code,
      type: 'signup'
    }));
    setLoading(btn, false);

    if (error) {
      otpRow.classList.add('error');
      otpError.textContent = 'That code is incorrect or expired';
      otpError.style.display = 'block';
      otpInputs.forEach(i => { i.value = ''; });
      otpInputs[0].focus();
      return;
    }

    // verifyOtp signs the user in, so go straight to the app
    if (window.PrimeAnalytics) PrimeAnalytics.track('sign_up', { method: 'email' });
    markReturningUser();
    clearProgress();
    showToast('Account verified!', 'success');
    setTimeout(() => routeAfterAuth(verifiedData.session), 700);
  });

  // ========== RESEND CODE ==========
  const resendCodeLink = document.getElementById('resendCodeLink');
  resendCodeLink.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!pendingVerifyEmail || isCooling(resendCodeLink)) return;
    runCooldown(resendCodeLink, 30, 'Resend code');
    const { error } = await authRequest(() => supabaseClient.auth.resend({ type: 'signup', email: pendingVerifyEmail }));
    if (error) {
      stopCooldown(resendCodeLink, 'Resend code');
      showToast(friendlyError(error.message), 'error');
    } else {
      showToast('New code sent! Check spam too.', 'success');
      buildOtpInputs();
    }
  });

  // ========== FORGOT PASSWORD ==========
let resetEmail = null;
let resetVerified = false;
let resetCooldown = false;
let resetOtpInputs = [];
const resetOtpRow = document.getElementById('resetOtpRow');
const resetOtpError = document.getElementById('resetOtpError');
const forgotEmailInput = document.getElementById('forgotEmail');
const resetPwInput = document.getElementById('resetPw');

function getResetCode() { return resetOtpInputs.map(i => i.value).join(''); }

function buildResetOtp() {
  resetOtpRow.innerHTML = '';
  resetOtpRow.classList.remove('error');
  resetOtpError.style.display = 'none';
  resetOtpInputs = [];
  for (let i = 0; i < CODE_LENGTH; i++) {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.inputMode = 'numeric';
    inp.maxLength = 1;
    inp.autocomplete = i === 0 ? 'one-time-code' : 'off';
    inp.setAttribute('aria-label', `Digit ${i + 1}`);
    inp.addEventListener('input', () => {
      inp.value = inp.value.replace(/\D/g, '').slice(0, 1);
      resetOtpRow.classList.remove('error');
      resetOtpError.style.display = 'none';
      if (inp.value && i < CODE_LENGTH - 1) resetOtpInputs[i + 1].focus();
      else if (inp.value && getResetCode().length === CODE_LENGTH) resetPwInput.focus();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !inp.value && i > 0) resetOtpInputs[i - 1].focus();
    });
    inp.addEventListener('paste', (e) => {
      e.preventDefault();
      const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, CODE_LENGTH);
      digits.split('').forEach((d, k) => { resetOtpInputs[k].value = d; });
      if (digits.length === CODE_LENGTH) resetPwInput.focus();
      else resetOtpInputs[Math.min(digits.length, CODE_LENGTH - 1)].focus();
    });
    resetOtpRow.appendChild(inp);
    resetOtpInputs.push(inp);
  }
  resetOtpInputs[0].focus();
}

document.getElementById('forgotLink').addEventListener('click', (e) => {
  e.preventDefault();
  const typed = document.getElementById('loginEmail').value.trim();
  if (typed) forgotEmailInput.value = typed;
  setMode('forgot');
  forgotEmailInput.focus();
});

document.getElementById('forgotForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('forgotBtn');
  if (btn.classList.contains('loading')) return;
  const email = forgotEmailInput.value.trim();
  const valid = /^\S+@\S+\.\S+$/.test(email);
  setFieldError(forgotEmailInput, !valid);
  if (!valid) { forgotEmailInput.focus(); return; }

  setLoading(btn, true);
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email);
  setLoading(btn, false);
  if (error) { showToast(friendlyError(error.message), 'error'); return; }

  resetEmail = email;
  resetVerified = false;
  resetPwInput.value = '';
  document.getElementById('resetSubtext').textContent =
    `Enter the ${CODE_LENGTH}-digit code we sent to ${email}, then choose a new password.`;
  setMode('reset');
  buildResetOtp();
  runCooldown(document.getElementById('resendResetLink'), 60, 'Resend code');
  showToast('If that email has an account, a code is on its way.', 'success');
});

document.getElementById('resetForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('resetBtn');
  if (btn.classList.contains('loading') || !resetEmail) return;

  const code = getResetCode();
  const password = resetPwInput.value;
  if (!resetVerified && code.length !== CODE_LENGTH) {
    resetOtpRow.classList.add('error');
    resetOtpError.textContent = `Enter the ${CODE_LENGTH}-digit code`;
    resetOtpError.style.display = 'block';
    resetOtpInputs[Math.max(0, code.length)].focus();
    return;
  }
  setFieldError(resetPwInput, password.length < 6);
  if (password.length < 6) { resetPwInput.focus(); return; }

  setLoading(btn, true);
  if (!resetVerified) {
    const { error: otpErr } = await supabaseClient.auth.verifyOtp({
      email: resetEmail, token: code, type: 'recovery'
    });
    if (otpErr) {
      setLoading(btn, false);
      resetOtpRow.classList.add('error');
      resetOtpError.textContent = 'That code is incorrect or expired';
      resetOtpError.style.display = 'block';
      resetOtpInputs.forEach(i => { i.value = ''; });
      resetOtpInputs[0].focus();
      return;
    }
    resetVerified = true;
  }

  const { error: updErr } = await supabaseClient.auth.updateUser({ password });
  setLoading(btn, false);
  if (updErr) { showToast(friendlyError(updErr.message), 'error'); return; }

  markReturningUser();
  clearProgress();
  showToast('Password updated! Logging you in…', 'success');
  setTimeout(goNext, 1200);
});

const resendResetLink = document.getElementById('resendResetLink');
resendResetLink.addEventListener('click', async (e) => {
  e.preventDefault();
  if (!resetEmail || isCooling(resendResetLink)) return;
  runCooldown(resendResetLink, 60, 'Resend code');
  const { error } = await supabaseClient.auth.resetPasswordForEmail(resetEmail);
  if (error) { stopCooldown(resendResetLink, 'Resend code'); showToast(friendlyError(error.message), 'error'); }
  else { resetVerified = false; showToast('New code sent! Check spam too.', 'success'); buildResetOtp(); }
});
  
  // ========== RESTORE PROGRESS ==========
  (function restoreProgress() {
    const p = loadProgress();
    if (!p) return;

    const v = p.fields || {};
    const f1 = document.getElementById('regForm1');
    const f2 = document.getElementById('regForm2');
    const f3 = document.getElementById('regForm3');
    if (v.fullname)   f1.fullname.value = v.fullname;
    if (v.email)      f1.email.value = v.email;
    if (v.staffPhone) f1.staff_phone.value = v.staffPhone;
    const savedRole = v.requestedRole || p.requestedRole;
    if (savedRole && ['student','lecturer','hoc','ahoc'].includes(savedRole)) {
      requestedRoleInput.value = savedRole;
    }
    syncStaffPhoneField();
    if (v.instType && [...f2.inst_type.options].some(o => o.value === v.instType)) f2.inst_type.value = v.instType;
    fillSchools(v.school);
    if (v.schoolOther) f2.school_other.value = v.schoolOther;
    applySchoolMode();
    pendingAcad = { college: v.college, department: v.department };
    applyPendingAcad();   // no-op until the lists have loaded; fillColleges() applies it then
    if (v.collegeOther)    f2.college_other.value = v.collegeOther;
    if (v.departmentOther) f2.department_other.value = v.departmentOther;
    if (v.whatsapp)        f3.whatsapp.value = v.whatsapp;
    if (v.level)      f3.level.value = v.level;
    if (v.matric)     f3.matric.value = v.matric;

    // A page refresh must always restart registration at the first screen
    // (account-role chooser). Keep non-sensitive typed details, but never
    // restore a later registration step from localStorage.
    pathway = 'inst';
    stepName = 'path';
    markPath();
    updateSteps();

    if (modeParam === 'login') return;

    // The email-verification screen is a separate post-submission state;
    // preserve it so a user who already created an account can enter the code.
    if (p.verifyEmail) {
      // They had already signed up and were on the "enter code" screen
      pendingVerifyEmail = p.verifyEmail;
      document.getElementById('verifySubtext').textContent =
        `We sent a ${CODE_LENGTH}-digit code to ${p.verifyEmail}.`;
      setMode('verify');
      buildOtpInputs();
    } else if (v.fullname || v.email) {
      showToast('Welcome back! Re-enter your password to continue.', 'success');
    }
  })();

  // ========== TOAST ==========
  function showToast(message, type = 'success', ms = 2700) {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-8px)';
      toast.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
      setTimeout(() => toast.remove(), 3000);
    }, ms);
  }
  
  // Init

  updateSteps();

  document.getElementById('termsCheck').addEventListener('change', (e) => {
    if (e.target.checked) document.getElementById('termsError').style.display = 'none';
  });

  // ========== ROUTE AFTER AUTH ==========
  // Runs when the page loads with a session (e.g. just returned from Google).
  let routed = false;
  async function routeAfterAuth(session) {
    if (routed) return;
    routed = true;
    markReturningUser();

    let legacyMeta = session.user?.user_metadata || {};
    let requestedStaffRole = ['lecturer','hoc','ahoc'].includes(legacyMeta.requested_staff_role) ? legacyMeta.requested_staff_role : '';
    if (!requestedStaffRole) {
      try { requestedStaffRole = ['lecturer','hoc','ahoc'].includes(localStorage.getItem('prime_signup_role')) ? localStorage.getItem('prime_signup_role') : ''; } catch (_) {}
      if (requestedStaffRole) {
        const update = await supabaseClient.auth.updateUser({ data: { requested_account_role: requestedStaffRole, requested_staff_role: requestedStaffRole } });
        if (!update.error) legacyMeta = Object.assign({}, legacyMeta, { requested_account_role: requestedStaffRole, requested_staff_role: requestedStaffRole });
      }
    }
    if (legacyMeta.prime_experience === 'external_exams' || legacyMeta.pathway === 'exam_preparation') {
      // Never revoke a student's session automatically. This legacy account is
      // blocked from Campus routing, but remains signed in until the student
      // explicitly chooses Log out.
      routed = false;
      showPage();
      setMode('login');
      showToast('This is an older External Exams account. External Exams is being rebuilt separately. Your session has not been signed out.', 'error', 6500);
      return;
    }

    if (requestedStaffRole) {
      if (legacyMeta.requested_staff_role === requestedStaffRole) {
        try { localStorage.removeItem('prime_signup_role'); } catch (_) {}
      }
      const roleRow = await supabaseClient.from('user_primary_roles').select('primary_role').eq('user_id', session.user.id).maybeSingle();
      if (roleRow.data?.primary_role && roleRow.data.primary_role !== 'student') {
        window.location.replace('staff-dashboard.html');
        return;
      }
      const application = await supabaseClient.from('staff_role_applications').select('status').eq('user_id', session.user.id).maybeSingle();
      if (application.data?.status === 'pending') {
        await supabaseClient.auth.signOut();
        window.location.replace('staff-pending.html?status=pending&role=' + encodeURIComponent(requestedStaffRole));
        return;
      }
      window.location.replace('staff-register.html?role=' + encodeURIComponent(requestedStaffRole));
      return;
    }
    if (needsProfileSetup(session.user)) {
      window.location.replace('profile-setup.html');
      return;
    }
    goNext(true);
  }

  // Auth UI is visible immediately; session restoration runs in the background.
  const showPage = () => {};

  // Detect a return from Google (PKCE "?code=" or implicit "#access_token=" or an error)
  const returnParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const isOAuthReturn =
    urlParams.has('code') ||
    returnParams.has('access_token') ||
    urlParams.has('error') ||
    returnParams.has('error');

  // While Supabase is still exchanging the Google code for a session, keep the
  // page hidden so the user never sees the Sign Up form flash up again.
  if (!nextFromUrl && !isOAuthReturn) { try { sessionStorage.removeItem(NEXT_KEY); } catch (e) {} }
  // The page is revealed by the session check or auth-state listener.
  // This is only a last-resort fallback for a stalled network/auth request.
  setTimeout(showPage, 15000);

  if (isOAuthReturn) {
    const oauthError =
      urlParams.get('error_description') || returnParams.get('error_description');
    if (oauthError) {
      showPage();
      showToast(oauthError.replace(/\+/g, ' '), 'error');
    }

    // Fires as soon as the session is ready after the Google redirect
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
        // Supabase auth listeners run inside the client's internal lock. Defer
        // routing so staff-role/profile lookups can safely make Supabase requests.
        window.setTimeout(function () { routeAfterAuth(session); }, 0);
      }
    });
  }

  supabaseClient.auth.getSession().then(({ data }) => {
    if (data && data.session) {
      routeAfterAuth(data.session);
    } else if (!isOAuthReturn) {
      showPage();
    }
    // If this is an OAuth return with no session yet, stay hidden:
    // onAuthStateChange above will route as soon as the session lands,
    // and the timeout is the fallback.
  }).catch(showPage);

  // ========== GOOGLE OAUTH ==========
  // Requires Google enabled as a provider in your Supabase dashboard
  // (Authentication → Providers → Google) before this will work.
  document.querySelectorAll('.btn-oauth').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (window.PrimeAnalytics) PrimeAnalytics.track('cta_clicked', { cta_id: 'google_auth', cta_location: '/signup.html' });
      const { error } = await supabaseClient.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: 'https://prime-cbt.name.ng/signup.html?oauth=1' }
      });
      if (error) {
        showToast(friendlyError(error.message), 'error');
      }
    });
  });
