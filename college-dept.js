// PRIME-CBT college/department dropdowns backed by the canonical D1 academic directory.
// Supabase is used only for Auth session verification; application profile data is stored in D1.
(function () {
  'use strict';
  async function accessToken() {
    const auth = window.PrimeAuth && window.PrimeAuth.client;
    if (!auth || !auth.auth) throw new Error('Authentication is not ready.');
    const result = await auth.auth.getSession();
    const token = result.data && result.data.session && result.data.session.access_token;
    if (result.error || !token) throw new Error('Please sign in again.');
    return token;
  }
  async function api(path, method, body) {
    const token = await accessToken();
    const response = await fetch(path, {
      method: method || 'GET',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Academic profile service is unavailable.');
    return payload;
  }
  async function directory(list, params) {
    const query = new URLSearchParams({ list, ...(params || {}) });
    const response = await fetch('/api/academic-directory?' + query.toString(), { cache: 'no-store' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Academic directory is unavailable.');
    return payload.items || [];
  }
  async function initCollegeDept(saved) {
    saved = saved || {};
    const collegeEl = document.getElementById('college');
    const deptEl = document.getElementById('department');
    if (!collegeEl || !deptEl) return;
    let profile = {};
    if (!saved.institution_id) {
      try { profile = (await api('/api/student-profile')).profile || {}; } catch (_) {}
    }
    const institutionId = saved.institution_id || profile.institution_id || '';
    if (!institutionId) {
      collegeEl.innerHTML = '<option value="">Select institution first</option>';
      collegeEl.disabled = true;
      deptEl.innerHTML = '<option value="">Select department</option>';
      deptEl.disabled = true;
      return;
    }
    const faculties = await directory('faculties', { institution_id: institutionId });
    collegeEl.innerHTML = '<option value="">Select faculty</option>' +
      faculties.map(item => '<option value="' + String(item.id).replace(/"/g, '&quot;') + '">' +
        String(item.name || '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])) + '</option>').join('');
    collegeEl.disabled = false;

    async function loadDepartments(facultyId, savedDepartmentId) {
      if (!facultyId) {
        deptEl.innerHTML = '<option value="">Select department</option>';
        deptEl.disabled = true;
        return;
      }
      const departments = await directory('departments', { institution_id: institutionId, faculty_id: facultyId });
      deptEl.innerHTML = '<option value="">Select department</option>' +
        departments.map(item => '<option value="' + String(item.id).replace(/"/g, '&quot;') + '">' +
          String(item.name || '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])) + '</option>').join('');
      deptEl.disabled = false;
      if (savedDepartmentId && departments.some(item => String(item.id) === String(savedDepartmentId))) deptEl.value = savedDepartmentId;
    }

    collegeEl.addEventListener('change', () => loadDepartments(collegeEl.value).catch(console.error));
    const savedFacultyId = saved.faculty_id || profile.faculty_id || '';
    const savedDepartmentId = saved.department_id || profile.department_id || '';
    if (savedFacultyId && faculties.some(item => String(item.id) === String(savedFacultyId))) {
      collegeEl.value = savedFacultyId;
      await loadDepartments(savedFacultyId, savedDepartmentId);
    } else if (saved.college) {
      const match = faculties.find(item => String(item.name).toLowerCase() === String(saved.college).toLowerCase());
      if (match) {
        collegeEl.value = String(match.id);
        await loadDepartments(match.id, savedDepartmentId);
      }
    }
  }

  async function saveCollegeDept() {
    const collegeEl = document.getElementById('college');
    const deptEl = document.getElementById('department');
    const facultyId = collegeEl && collegeEl.value;
    const departmentId = deptEl && deptEl.value;
    if (!facultyId || !departmentId) {
      alert('Please select your faculty and department.');
      return false;
    }
    try {
      await api('/api/student-profile', 'PATCH', { faculty_id: facultyId, department_id: departmentId });
      return true;
    } catch (error) {
      alert(error.message || 'Could not update your academic profile.');
      return false;
    }
  }

  async function promptProfileUpdateIfNeeded() {
    try {
      const profile = (await api('/api/student-profile')).profile || {};
      if (profile.faculty_id && profile.department_id) return;
      if (sessionStorage.getItem('hideCollegeBanner')) return;
      const bar = document.createElement('div');
      bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#10182B;color:#F1F5FF;padding:10px 40px 10px 14px;text-align:center;font:14px sans-serif;border-bottom:1px solid #31D3A2';
      bar.textContent = 'Please complete your faculty and department in your academic profile. ';
      const link = document.createElement('a');
      link.href = '/profile.html';
      link.textContent = 'Update now';
      link.style.cssText = 'color:#31D3A2;font-weight:700';
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '×';
      close.setAttribute('aria-label', 'Dismiss');
      close.style.cssText = 'position:absolute;right:14px;top:6px;border:0;background:none;color:inherit;font-size:20px;cursor:pointer';
      close.addEventListener('click', () => { sessionStorage.setItem('hideCollegeBanner', '1'); bar.remove(); });
      bar.append(link, close);
      document.body.prepend(bar);
    } catch (error) {
      console.warn('[PRIME academic profile prompt]', error?.message || String(error));
    }
  }

  window.initCollegeDept = initCollegeDept;
  window.saveCollegeDept = saveCollegeDept;
  window.promptProfileUpdateIfNeeded = promptProfileUpdateIfNeeded;
})();
