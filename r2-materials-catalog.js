(() => {
  'use strict';
  const section = document.getElementById('learnGeneralPdfMaterials');
  const grid = document.getElementById('learnGeneralPdfGrid');
  if (!section || !grid) return;

  const showMessage = message => {
    grid.replaceChildren();
    const note = document.createElement('p');
    note.className = 'learn-status';
    note.textContent = message;
    grid.append(note);
    section.hidden = false;
  };

  async function loadR2Materials() {
    const auth = window.PrimeAuth;
    if (!auth?.client) {
      showMessage('PDF resources could not connect to your secure session. Refresh the page to retry.');
      return;
    }
    const initial = await auth.waitForInitialSession();
    const session = initial?.session;
    if (!session?.access_token) return;
    try {
      const response = await fetch('/api/materials', {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + session.access_token },
        credentials: 'same-origin',
        cache: 'no-store'
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'The PDF catalogue could not be loaded.');
      const materials = Array.isArray(payload.materials) ? payload.materials : [];
      grid.replaceChildren();
      if (!materials.length) {
        showMessage('No unassigned PDF resources are ready to display yet.');
        return;
      }
      materials.forEach(material => {
        const card = document.createElement('article');
        card.className = 'learn-pdf-card';
        const head = document.createElement('div');
        head.className = 'learn-pdf-head';
        const title = document.createElement('b');
        title.className = 'learn-pdf-title';
        title.textContent = material.title || 'PDF learning resource';
        const open = document.createElement('a');
        open.className = 'learn-pdf-open';
        open.href = material.file_url;
        open.target = '_blank';
        open.rel = 'noopener';
        open.textContent = 'Open PDF';
        head.append(title, open);
        card.append(head);

        const status = document.createElement('small');
        status.textContent = 'Course assignment is being verified';
        status.style.cssText = 'display:block;margin-top:8px;color:var(--muted);font-size:11px';
        card.append(status);

        const codes = Array.isArray(material.course_code_candidates) ? material.course_code_candidates : [];
        if (codes.length) {
          const candidates = document.createElement('small');
          candidates.textContent = 'Possible course codes (unverified): ' + codes.join(', ');
          candidates.style.cssText = 'display:block;margin-top:5px;color:var(--muted);font-size:11px';
          card.append(candidates);
        }
        grid.append(card);
      });
      section.hidden = false;
      const count = section.querySelector('.section-header .count');
      if (count) count.textContent = materials.length + ' available';
    } catch (error) {
      console.error('PRIME R2 materials catalogue:', error);
      showMessage('Could not load PDF resources. Check your connection and refresh to retry.');
    }
  }

  loadR2Materials();
})();
