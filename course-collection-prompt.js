/*!
 * PRIME-CBT — Department course collection
 * One-time completion prompt. "Maybe later" returns on a later app visit.
 */
(function () {
  'use strict';
  if (window.__primeCourseCollectionStarted) return;
  window.__primeCourseCollectionStarted = true;

  const SUPABASE_URL = 'https://ibuqvaqlkpcqqreybiec.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
  const SUPABASE_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  const empty = (value) => !value || !String(value).trim();

  function findClient() {
    let client = null;
    try { if (typeof supabaseClient !== 'undefined') client = supabaseClient; } catch (_) {}
    if (!client) { try { if (typeof sb !== 'undefined') client = sb; } catch (_) {} }
    if (!client) client = window.supabaseClient || window.sb || null;
    return client && client.auth && typeof client.from === 'function' ? client : null;
  }

  function getClient() {
    return new Promise((resolve) => {
      const existing = findClient();
      if (existing) return resolve(existing);
      const create = () => {
        try { resolve(window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)); }
        catch (_) { resolve(null); }
      };
      if (window.supabase && window.supabase.createClient) return create();
      const script = document.createElement('script');
      script.src = SUPABASE_LIB;
      script.onload = create;
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }

  function key(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  function levelKey(value) {
    return key(String(value || '').replace(/\s*level\s*$/i, ''));
  }
  function displayLevel(value) {
    const raw = String(value || '').trim();
    const match = raw.match(/\b(100|200|300|400|500|600)\b/);
    return match ? match[1] + ' Level' : raw;
  }

  // Existing course rows were imported with several equivalent FUNAAB and level keys.
  // Search the canonical aliases together so students see the saved catalogue.
  function catalogueKeys(academic) {
    const institution = academic.institutionKey;
    const isFunaab = institution === 'funaab' ||
      institution.includes('federaluniversityofagricultureabeokuta');
    const institutions = isFunaab
      ? ['funaab', 'federaluniversityofagricultureabeokuta', 'federaluniversityofagricultureabeokutafunaab']
      : [institution];
    const department = academic.departmentKey;
    const departments = ['wem', 'forestryandwildlifemanagement'].includes(department)
      ? ['wem', 'forestryandwildlifemanagement']
      : [department];
    const level = academic.levelKey;
    const levels = /^\d+$/.test(level) ? [level, level + 'l']
      : /^\d+l$/.test(level) ? [level, level.slice(0, -1)] : [level];
    return { institutions, departments, levels };
  }

  const CSS = `
.pcc-overlay{position:fixed;inset:0;z-index:10020;display:flex;align-items:flex-end;justify-content:center;padding:0;background:rgba(2,7,17,.78);backdrop-filter:blur(9px);-webkit-backdrop-filter:blur(9px);animation:pccFade .22s ease both}
.pcc-dialog{width:100%;max-width:540px;max-height:92dvh;overflow:auto;padding:25px 20px calc(22px + env(safe-area-inset-bottom,0px));border:1px solid rgba(49,211,162,.25);border-bottom:0;border-radius:28px 28px 0 0;background:radial-gradient(110% 65% at 100% 0%,rgba(49,211,162,.13),transparent 60%),linear-gradient(160deg,#14213A 0%,#0D1628 68%,#0A1222 100%);color:#F1F5FF;box-shadow:0 -12px 55px rgba(0,0,0,.38);font-family:Inter,system-ui,sans-serif;animation:pccRise .3s cubic-bezier(.2,.8,.2,1) both}
@media(min-width:620px){.pcc-overlay{align-items:center;padding:22px}.pcc-dialog{padding:30px 32px 28px;border-bottom:1px solid rgba(49,211,162,.25);border-radius:26px;box-shadow:0 28px 90px rgba(0,0,0,.5)}}
.pcc-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px}
.pcc-mark{width:48px;height:48px;display:grid;place-items:center;border:1px solid rgba(49,211,162,.3);border-radius:16px;background:rgba(49,211,162,.12);color:#31D3A2}
.pcc-mark svg{width:25px;height:25px}
.pcc-kicker{color:#31D3A2;font-size:11px;font-weight:800;letter-spacing:.13em;text-transform:uppercase}
.pcc-title{margin:7px 0 9px;font:700 clamp(24px,6vw,30px)/1.15 Lora,Georgia,serif;letter-spacing:-.035em;color:#F1F5FF}
.pcc-copy{margin:0;color:#A8B6D4;font-size:14px;line-height:1.65}
.pcc-context{display:flex;flex-wrap:wrap;gap:7px;margin:18px 0 20px}
.pcc-chip{display:inline-flex;align-items:center;max-width:100%;padding:7px 10px;border:1px solid rgba(255,255,255,.09);border-radius:999px;background:rgba(255,255,255,.045);color:#C9D5ED;font-size:11px;font-weight:600}
.pcc-actions{display:flex;flex-direction:column;gap:9px}
.pcc-primary,.pcc-secondary,.pcc-add,.pcc-back{min-height:49px;border-radius:14px;font:700 14px Inter,system-ui,sans-serif;cursor:pointer;transition:transform .16s,background .16s,border-color .16s}
.pcc-primary{width:100%;border:0;background:#31D3A2;color:#06131B;box-shadow:0 8px 22px rgba(49,211,162,.18)}
.pcc-primary:active,.pcc-add:active{transform:scale(.985)}
.pcc-secondary,.pcc-back{width:100%;border:1px solid rgba(255,255,255,.11);background:rgba(255,255,255,.035);color:#AAB7D0}
.pcc-secondary:hover,.pcc-back:hover{background:rgba(255,255,255,.07);color:#F1F5FF}
.pcc-section-title{margin:0 0 5px;font-size:19px;font-weight:750;letter-spacing:-.025em}
.pcc-section-copy{margin:0 0 17px;color:#A8B6D4;font-size:13px;line-height:1.55}
.pcc-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 12px}.pcc-tab{min-height:43px;border:1px solid rgba(255,255,255,.12);border-radius:12px;background:rgba(255,255,255,.04);color:#A8B6D4;font:700 12px Inter,system-ui,sans-serif;cursor:pointer}.pcc-tab[aria-selected=true]{border-color:#31D3A2;background:rgba(49,211,162,.13);color:#6DE6C0}.pcc-list{display:flex;flex-direction:column;gap:8px;max-height:210px;overflow:auto;margin:0 0 16px}
.pcc-course{display:flex;align-items:center;gap:11px;padding:12px;border:1px solid rgba(255,255,255,.09);border-radius:14px;background:rgba(255,255,255,.035);cursor:pointer}
.pcc-course input{width:18px;height:18px;flex:0 0 18px;accent-color:#31D3A2}
.pcc-course-copy{display:flex;flex-direction:column;gap:3px;min-width:0}
.pcc-course-copy b{font-size:13px;line-height:1.35;overflow-wrap:anywhere}
.pcc-course-copy small{color:#94A4C5;font-size:11px}
.pcc-empty{padding:15px;border:1px dashed rgba(49,211,162,.25);border-radius:14px;color:#A8B6D4;font-size:12px;line-height:1.5}
.pcc-form-card{padding:14px;border:1px solid rgba(49,211,162,.2);border-radius:17px;background:rgba(4,12,25,.35)}
.pcc-form-label{display:block;margin:0 0 6px;color:#DCE6F8;font-size:12px;font-weight:700}
.pcc-input{width:100%;height:48px;margin:0 0 12px;padding:0 13px;border:1px solid #30415F;border-radius:12px;background:#091426;color:#F1F5FF;font:500 15px Inter,system-ui,sans-serif;outline:none}
.pcc-input::placeholder{color:#7485A7}
.pcc-input:focus{border-color:#31D3A2;box-shadow:0 0 0 3px rgba(49,211,162,.13)}
.pcc-add{width:100%;min-height:44px;border:1px solid rgba(49,211,162,.35);background:rgba(49,211,162,.1);color:#6DE6C0;font-size:13px}
.pcc-added{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;margin-top:7px;border:1px solid rgba(49,211,162,.18);border-radius:11px;background:rgba(49,211,162,.055);font-size:12px}
.pcc-added span{min-width:0;overflow-wrap:anywhere}
.pcc-remove{border:0;background:none;color:#F49A9A;font-size:12px;font-weight:700;cursor:pointer}
.pcc-feedback{min-height:18px;margin:9px 0 0;color:#F3C978;font-size:12px;line-height:1.45}
.pcc-error{color:#FF9292}
.pcc-save{margin-top:16px}
.pcc-saving{opacity:.65;pointer-events:none}
.pcc-success{text-align:center;padding:18px 4px 4px}
.pcc-success-icon{width:64px;height:64px;margin:0 auto 17px;display:grid;place-items:center;border-radius:50%;background:rgba(49,211,162,.13);border:1px solid rgba(49,211,162,.28);color:#31D3A2;font-size:29px}
.pcc-success .pcc-title{font-size:26px}
.pcc-dialog button:focus-visible,.pcc-dialog input:focus-visible{outline:2px solid #31D3A2;outline-offset:3px}
@keyframes pccFade{from{opacity:0}to{opacity:1}}
@keyframes pccRise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.pcc-overlay,.pcc-dialog{animation:none}}
`;

  function addStyles() {
    if (document.getElementById('pcc-style')) return;
    const style = document.createElement('style');
    style.id = 'pcc-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function startDialog(db, user, academic) {
    addStyles();
    const overlay = make('div', 'pcc-overlay');
    const dialog = make('section', 'pcc-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'pccTitle');
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    const oldOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    function close() {
      overlay.remove();
      document.documentElement.style.overflow = oldOverflow;
    }
    const keys = catalogueKeys(academic);
    // The catalogue belongs to the institution + department, not to the
    // student who first added a course or to one academic level. Students in
    // every level of the same department must be able to discover the full
    // departmental offering; their personal selections remain user-scoped.
    const catalogueQuery = () => db.from('department_courses')
      .in('institution_key', keys.institutions)
      .in('department_key', keys.departments);
    function deferForVisit() {
      // Closing is temporary only. Incomplete semesters must prompt again after refresh.
      close();
    }
    overlay.addEventListener('click', (event) => { if (event.target === overlay) deferForVisit(); });
    overlay.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); deferForVisit(); }
      if (event.key === 'Tab') {
        const focusable = [...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled)')];
        if (!focusable.length) return;
        if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable[focusable.length - 1].focus(); }
        else if (!event.shiftKey && document.activeElement === focusable[focusable.length - 1]) { event.preventDefault(); focusable[0].focus(); }
      }
    });

    const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h8M8 10h6"/></svg>';

    function showIntro() {
      dialog.innerHTML =
        '<div class="pcc-top"><div class="pcc-mark">' + icon + '</div><span class="pcc-kicker">A quick academic update</span></div>' +
        '<h2 class="pcc-title" id="pccTitle">Help us build your department’s course list.</h2>' +
        '<p class="pcc-copy">Add the courses you’re offering so PRIME-CBT can organise your academic profile and make the right courses easier for your classmates to find. It only takes a moment.</p>' +
        '<div class="pcc-context"></div><div class="pcc-actions"><button class="pcc-primary" type="button" data-add>Add my courses <span aria-hidden="true">→</span></button><button class="pcc-secondary" type="button" data-later>Maybe later</button></div>';
      const context = dialog.querySelector('.pcc-context');
      [academic.institution, academic.department, academic.level].filter(Boolean).forEach((value) => {
        context.appendChild(make('span', 'pcc-chip', value));
      });
      dialog.querySelector('[data-add]').addEventListener('click', showCourseForm);
      dialog.querySelector('[data-later]').addEventListener('click', close);
      dialog.querySelector('[data-add]').focus();
    }

    async function showCourseForm(initialSemester) {
      let selectedSemester = initialSemester || academic.semester || 'First Semester';
      dialog.innerHTML =
        '<div class="pcc-top"><div class="pcc-mark">' + icon + '</div><span class="pcc-kicker">Your academic profile</span></div>' +
        '<h2 class="pcc-section-title" id="pccTitle">Add the courses you offer</h2>' +
        '<p class="pcc-section-copy">Select courses already listed for your department, or add a missing one using its course title and course code.</p>' +
        '<div class="pcc-tabs" role="tablist"><button class="pcc-tab" type="button" data-sem="First Semester" aria-selected="true">First Semester</button><button class="pcc-tab" type="button" data-sem="Second Semester" aria-selected="false">Second Semester</button></div>' +
        '<div class="pcc-list" data-list><div class="pcc-empty">Loading courses for your department…</div></div>' +
        '<div class="pcc-form-card"><label class="pcc-form-label" for="pccCourseTitle">Course title</label><input class="pcc-input" id="pccCourseTitle" maxlength="160" placeholder="e.g. Wildlife Ecology" autocomplete="off"><label class="pcc-form-label" for="pccCourseCode">Course code</label><input class="pcc-input" id="pccCourseCode" maxlength="40" placeholder="e.g. WEM 201" autocomplete="off" autocapitalize="characters"><button class="pcc-add" type="button" data-add-course>+ Add course to my list</button><div class="pcc-feedback" data-feedback aria-live="polite"></div><div data-added></div></div>' +
        '<button class="pcc-primary pcc-save" type="button" data-save>Save my courses <span aria-hidden="true">→</span></button>' +
        '<button class="pcc-back" type="button" data-back style="margin-top:9px">Back</button>';

      const list = dialog.querySelector('[data-list]');
      const feedback = dialog.querySelector('[data-feedback]');
      const addedWrap = dialog.querySelector('[data-added]');
      const titleInput = dialog.querySelector('#pccCourseTitle');
      const codeInput = dialog.querySelector('#pccCourseCode');
      const addButton = dialog.querySelector('[data-add-course]');
      const saveButton = dialog.querySelector('[data-save]');
      const selectedIds = new Set();
      const drafts = [];
      let catalogue = [];
      function dedupeCatalogue(rows) {
        const picked = new Map();
        (rows || []).forEach((course) => {
          const code = String(course.course_code_key || course.course_code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const key = String(course.semester || '') + ':' + code;
          const score = (selectedIds.has(course.id) ? 8 : 0) +
            (course.institution_key === academic.institutionKey ? 4 : 0) +
            (course.department_key === academic.departmentKey ? 2 : 0) +
            (course.level_key === academic.levelKey ? 1 : 0);
          const old = picked.get(key);
          if (!old || score > old.score) picked.set(key, { course, score });
        });
        return [...picked.values()].map(x => x.course).sort((a,b) => String(a.course_code || '').localeCompare(String(b.course_code || '')));
      }
      const draftStorageKey = 'primecbt_course_draft_v1:' + user.id + ':' + academic.institutionKey + ':' + academic.departmentKey + ':' + academic.levelKey;
      function persistDraft() {
        try { const all = JSON.parse(localStorage.getItem(draftStorageKey) || '{}'); all[selectedSemester] = { selectedIds:[...selectedIds], drafts:drafts.map(x=>({course_title:x.course_title,course_code:x.course_code,course_code_key:x.course_code_key})), titleInput:titleInput.value, codeInput:codeInput.value, updatedAt:Date.now() }; localStorage.setItem(draftStorageKey,JSON.stringify(all)); }
        catch(error){ console.warn('[course collection] draft persistence failed',error); }
      }
      function restoreDraft() {
        try { const saved=JSON.parse(localStorage.getItem(draftStorageKey)||'{}')[selectedSemester]; if(!saved)return; selectedIds.clear(); (saved.selectedIds||[]).forEach(id=>selectedIds.add(id)); drafts.splice(0,drafts.length,...(saved.drafts||[]).filter(x=>x&&x.course_title&&x.course_code)); titleInput.value=saved.titleInput||''; codeInput.value=saved.codeInput||''; }
        catch(error){ console.warn('[course collection] draft restore failed',error); }
      }
      function clearSavedDraft() {
        try { const all=JSON.parse(localStorage.getItem(draftStorageKey)||'{}'); delete all[selectedSemester]; if(Object.keys(all).length)localStorage.setItem(draftStorageKey,JSON.stringify(all)); else localStorage.removeItem(draftStorageKey); } catch(_) {}
      }

      function setFeedback(message, isError) {
        feedback.textContent = message || '';
        feedback.className = 'pcc-feedback' + (isError ? ' pcc-error' : '');
      }
      function renderCatalogue() {
        list.innerHTML = '';
        if (!catalogue.length) {
          list.appendChild(make('div', 'pcc-empty', 'You’re helping create the first course list for your department. Add the courses you’re currently offering below.'));
          return;
        }
        catalogue.filter((course) => course.semester === selectedSemester).forEach((course) => {
          const label = make('label', 'pcc-course');
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.checked = selectedIds.has(course.id);
          checkbox.addEventListener('change', () => {
            if (checkbox.checked) selectedIds.add(course.id);
            else selectedIds.delete(course.id);
            persistDraft();
            updateSaveLabel();
          });
          const copy = make('span', 'pcc-course-copy');
          copy.append(make('b', '', course.course_title), make('small', '', course.course_code));
          label.append(checkbox, copy);
          list.appendChild(label);
        });
      }
      function renderDrafts() {
        addedWrap.innerHTML = '';
        drafts.forEach((course, index) => {
          const row = make('div', 'pcc-added');
          row.appendChild(make('span', '', course.course_title + ' · ' + course.course_code));
          const remove = make('button', 'pcc-remove', 'Remove');
          remove.type = 'button';
          remove.addEventListener('click', () => { drafts.splice(index, 1); persistDraft(); renderDrafts(); updateSaveLabel(); });
          row.appendChild(remove);
          addedWrap.appendChild(row);
        });
      }
      function updateSaveLabel() {
        const count = selectedIds.size + drafts.length;
        saveButton.textContent = count ? 'Save ' + count + ' course' + (count === 1 ? '' : 's') : 'Save my courses';
        saveButton.disabled = count === 0;
      }

      titleInput.addEventListener('input', persistDraft);
      codeInput.addEventListener('input', persistDraft);
      addButton.addEventListener('click', () => {
        const courseTitle = titleInput.value.trim();
        const courseCode = codeInput.value.trim();
        const courseCodeKey = courseCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (courseTitle.length < 2 || courseCode.length < 2 || !courseCodeKey) {
          setFeedback('Enter both the course title and course code.', true);
          return;
        }
        const existing = catalogue.find((course) => course.semester === selectedSemester && String(course.course_code_key) === courseCodeKey);
        if (existing) {
          selectedIds.add(existing.id);
          persistDraft();
          renderCatalogue();
          updateSaveLabel();
          setFeedback('That course already exists in your department list. We’ve selected the existing entry.');
          titleInput.value = '';
          codeInput.value = '';
          persistDraft();
          return;
        }
        const duplicateDraft = drafts.find((course) => course.course_code_key === courseCodeKey);
        if (duplicateDraft) {
          setFeedback('You’ve already added that course to your list.');
          return;
        }
        drafts.push({ course_title: courseTitle, course_code: courseCode, course_code_key: courseCodeKey });
        persistDraft();
        renderDrafts();
        updateSaveLabel();
        setFeedback('Added to your list. You can add another course.');
        titleInput.value = '';
        codeInput.value = '';
        persistDraft();
        titleInput.focus();
      });

      dialog.querySelector('[data-back]').addEventListener('click', showIntro);
      saveButton.addEventListener('click', async () => {
        const courseIds = new Set(selectedIds);
        if (!drafts.length && !courseIds.size) {
          setFeedback('Add or select at least one course before saving.', true);
          return;
        }
        saveButton.disabled = true;
        saveButton.classList.add('pcc-saving');
        saveButton.textContent = 'Saving your courses…';
        addButton.disabled = true;
        try {
          for (const draft of drafts) {
            const lookup = await catalogueQuery()
              .select('id')
              .eq('course_code_key', draft.course_code_key)
              .eq('semester', selectedSemester)
              .maybeSingle();
            if (lookup.error) throw lookup.error;
            if (lookup.data && lookup.data.id) {
              courseIds.add(lookup.data.id);
              continue;
            }
            const inserted = await db.from('department_courses').insert({
              institution: academic.institution,
              institution_key: academic.institutionKey,
              department: academic.department,
              department_key: academic.departmentKey,
              level: academic.level,
              level_key: academic.levelKey,
              semester: selectedSemester,
              course_title: draft.course_title,
              course_code: draft.course_code,
              course_code_key: draft.course_code_key,
              created_by: user.id
            }).select('id').single();
            if (inserted.error) {
              if (inserted.error.code === '23505') {
                const retry = await catalogueQuery().select('id')
                  .eq('course_code_key', draft.course_code_key).eq('semester', selectedSemester).single();
                if (retry.error || !retry.data) throw inserted.error;
                courseIds.add(retry.data.id);
              } else throw inserted.error;
            } else courseIds.add(inserted.data.id);
          }

          const semesterCourseRows = await catalogueQuery().select('id').eq('semester', selectedSemester);
          if (semesterCourseRows.error) throw semesterCourseRows.error;
          const semesterIds = (semesterCourseRows.data || []).map(row => row.id);
          if (semesterIds.length) {
            const cleared = await db.from('student_department_courses').delete().eq('user_id', user.id).in('course_id', semesterIds);
            if (cleared.error) throw cleared.error;
          }
          const selections = [...courseIds].map((course_id) => ({ user_id: user.id, course_id }));
          const linked = selections.length ? await db.from('student_department_courses').insert(selections) : { error: null };
          if (linked.error) throw linked.error;

          const now = new Date().toISOString();
          const completionField = selectedSemester === 'Second Semester' ? 'second_semester_courses_completed_at' : 'first_semester_courses_completed_at';
          const saved = await db.from('profiles')
            .update({ [completionField]: now, updated_at: now })
            .eq('id', user.id).select('id').maybeSingle();
          if (saved.error) throw saved.error;
          if (!saved.data) throw new Error('Your profile could not be updated. Please try again.');
          clearSavedDraft();
          const snapshotCourses = document.getElementById('snapshotCourses');
          if (snapshotCourses) snapshotCourses.textContent = String(courseIds.size);
          window.dispatchEvent(new CustomEvent('pc:courses-updated', { detail: { count: courseIds.size } }));

          dialog.innerHTML =
            '<div class="pcc-success"><div class="pcc-success-icon" aria-hidden="true">✓</div><h2 class="pcc-title" id="pccTitle">' + selectedSemester + ' saved.</h2><p class="pcc-copy">Your selections are saved to your profile. You can edit them later.</p><button class="pcc-primary" type="button" data-next style="margin-top:22px">' + (selectedSemester === 'First Semester' ? 'Add Second Semester courses' : 'Continue to PRIME-CBT') + '</button></div>';
          dialog.querySelector('[data-next]').addEventListener('click', () => { if (selectedSemester === 'First Semester') showCourseForm('Second Semester'); else close(); });
        } catch (error) {
          console.error('[course collection] save failed:', error);
          setFeedback('Save failed: ' + (error && error.message ? error.message : 'Please check your connection and try again.'), true);
          saveButton.disabled = false;
          saveButton.classList.remove('pcc-saving');
          saveButton.textContent = 'Try saving again';
          addButton.disabled = false;
        }
      });

      const [result, existingSelections] = await Promise.all([catalogueQuery()
        .select('id,course_title,course_code,course_code_key,semester,institution_key,department_key,level_key')
        .eq('semester', selectedSemester)
        .order('course_code', { ascending: true }).limit(250),
        db.from('student_department_courses').select('course_id,department_courses!inner(semester)').eq('user_id', user.id).eq('department_courses.semester', selectedSemester)
      ]);
      if (result.error || existingSelections.error) {
        list.innerHTML = '';
        list.appendChild(make('div', 'pcc-empty', 'We couldn’t load existing courses. You can still add yours below; we’ll check for duplicates when you save.'));
      } else {
        (existingSelections.data || []).forEach(row => selectedIds.add(row.course_id));
        catalogue = dedupeCatalogue(result.data || []);
        restoreDraft();
        renderCatalogue();
        renderDrafts();
      }
      updateSaveLabel();
      dialog.querySelectorAll('[data-sem]').forEach((tab) => {
        tab.setAttribute('aria-selected', String(tab.dataset.sem === selectedSemester));
        tab.addEventListener('click', async () => {
          persistDraft();
          selectedSemester = tab.dataset.sem;
          drafts.splice(0); selectedIds.clear();
          dialog.querySelectorAll('[data-sem]').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
          list.innerHTML = '<div class="pcc-empty">Loading this semester’s courses…</div>';
          const [courses, selected] = await Promise.all([
            catalogueQuery().select('id,course_title,course_code,course_code_key,semester').eq('semester', selectedSemester).order('course_code', {ascending:true}).limit(250),
            db.from('student_department_courses').select('course_id,department_courses!inner(semester)').eq('user_id', user.id).eq('department_courses.semester', selectedSemester)
          ]);
          if (courses.error || selected.error) { setFeedback((courses.error || selected.error).message || 'Could not load saved courses.', true); return; }
          (selected.data || []).forEach(x => selectedIds.add(x.course_id));
          catalogue = dedupeCatalogue(courses.data || []);
          restoreDraft();
          renderCatalogue(); renderDrafts(); updateSaveLabel();
        });
      });
      titleInput.focus();
    }

    showIntro();
  }

  async function start() {
    try {
      const db = await getClient();
      if (!db) return;
      const { data: sessionData } = await db.auth.getSession();
      const session = sessionData && sessionData.session;
      if (!session || !session.user) return;
      const { data: profile, error } = await db.from('profiles')
        .select('institution,college,department,level,study_level,semester,first_semester_courses_completed_at,second_semester_courses_completed_at')
        .eq('id', session.user.id).maybeSingle();
      if (error || !profile) return;

      const meta = session.user.user_metadata || {};
      const institution = String(profile.institution || meta.institution || meta.school || '').trim();
      const department = String(profile.department || meta.department || '').trim();
      const rawLevel = profile.level || profile.study_level || meta.level || meta.study_level || '';
      const level = displayLevel(rawLevel);
      if (empty(institution) || empty(department) || empty(level)) return;
      if (document.querySelector('.pcpr-banner')) return;

      const academic = {
        semester: !profile.first_semester_courses_completed_at ? 'First Semester' : (!profile.second_semester_courses_completed_at ? 'Second Semester' : (/second/i.test(String(profile.semester || meta.semester || '')) ? 'Second Semester' : 'First Semester')),
        institution,
        department,
        level,
        institutionKey: key(institution),
        departmentKey: key(department),
        levelKey: levelKey(level)
      };
      if (!academic.institutionKey || !academic.departmentKey || !academic.levelKey) return;
      const params = new URLSearchParams(window.location.search);
      const manageRequested = params.get('manageCourses') === '1';
      if (manageRequested) {
        // The dedicated My Courses page opens this existing, semester-aware selector
        // so students can add or revise saved courses without creating another data model.
        try { window.history.replaceState(null, '', window.location.pathname + window.location.hash); } catch (_) {}
        startDialog(db, session.user, academic);
        return;
      }
      if (!profile.first_semester_courses_completed_at || !profile.second_semester_courses_completed_at) startDialog(db, session.user, academic);
      // Course editing shortcut intentionally omitted from the home page for now.
    } catch (error) {
      console.warn('[course collection] prompt unavailable:', error);
    }
  }

  function run() { start().catch(() => {}); }
  window.addEventListener('pc:profile-updated', () => {
    setTimeout(run, 250);
  });
  if (document.readyState === 'complete') setTimeout(run, 1100);
  else window.addEventListener('load', () => setTimeout(run, 1100), { once: true });
})();