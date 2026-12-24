
    const SUPABASE_URL = "https://ibuqvaqlkpcqqreybiec.supabase.co";
    const SUPABASE_ANON_KEY = "sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV";
    const SB_SCRIPTS = [
      "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js",
      "https://unpkg.com/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"
    ];
    const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

    if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    let pdfEnginePromise = null;
    async function ensurePdfEngine() {
      if (window.pdfjsLib) { pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; return; }
      if (!pdfEnginePromise) {
        pdfEnginePromise = new Promise((resolve, reject) => {
          const el = document.createElement('script');
          el.src = 'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js';
          let settled = false;
          const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            el.remove();
            reject(new Error('PDF engine could not load. Check your connection and try again.'));
          }, 15000);
          el.onload = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
            resolve();
          };
          el.onerror = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            el.remove();
            reject(new Error('PDF engine could not load. Check your connection and try again.'));
          };
          document.head.appendChild(el);
        }).catch(error => { pdfEnginePromise = null; throw error; });
      }
      await pdfEnginePromise;
    }

    /* ================= Elements & storage keys ================= */
    const $ = id => document.getElementById(id);
    const app = $('app'), viewer = $('viewer'), pagesEl = $('pages');
    const progressKey = id => 'primecbt_progress_' + id;
    const progressTimestampKey = id => progressKey(id) + '_updated_at';
    function storeReadingProgressCheckpoint(id, page, timestamp) {
      const safePage = Math.max(1, Math.floor(Number(page) || 1));
      storeSet(progressKey(id), safePage);
      const parsed = Date.parse(timestamp || '');
      storeSet(progressTimestampKey(id), new Date(Number.isFinite(parsed) ? parsed : Date.now()).toISOString());
      return safePage;
    }
    const readerToolsKey = () => 'primecbt_reader_tools_v1_' + String((material && material.id) || matId || fileParam || 'document');
    const readerToolsUserKey = userId => readerToolsKey() + '_user_' + String(userId);
    let readerTools = { bookmarks: [], notes: {}, highlights: [], updated_at: null, local_owner_id: null };
    let drawerTab = 'pages';
    let readerSearchQuery = '', readerSearchToken = 0;
    let thumbCache = new Map();
    let thumbJobs = new Map();
    let thumbIO = null;

    const params = new URLSearchParams(location.search);
    const matId = params.get('id');
    const fileParam = params.get('file');
    const offlineRequested = params.get('offline') === '1';
    const cacheKey = () => matId ? 'primecbt_mat_' + matId : (fileParam ? 'primecbt_matf_' + fileParam : null);

    /* ================= State ================= */
    let material = null;
    let pdfDoc = null;
    let totalPages = 0;
    let currentPage = 1;
    let zoom = 1;
    const MIN_ZOOM = 0.5, MAX_ZOOM = 3;
    const MAX_ACTIVE = 2;                 // parallel page renders
    const MAX_CANVAS_PIXELS = 6e6;        // keeps phones from running out of memory
    let pageEls = [];
    let pageAspect = [];
    let renderTasks = {};
    let rendered = {};
    let wanted = new Set();
    let active = 0;
    let layoutSig = '';
    let loadToken = 0;
    let nearIO = null, farIO = null;
    let currentLoadTask = null;
    let slowTimer = null;
    let officeMode = false, officeSlides = null, officePromise = null, officeUnit = 'slide';

    /* ---- AI explain state (declared up here so every function can reach it) ---- */
    const explainCache = new Map();
    let explainBusy = false, sheetPage = 0, exReq = 0, exMode = 'explain', activeExplainController = null;

    /* ---- In-page download state ---- */
    const DL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    const DL_DONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="20 6 9 17 4 12"/></svg>';
    let dlBusy = false;

    /* ================= Helpers ================= */
    const storeGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
    const storeSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
    const idle = cb => ('requestIdleCallback' in window) ? requestIdleCallback(cb, { timeout: 2500 }) : setTimeout(cb, 400);

    let toastTimer;
    function toast(msg) {
      const t = $('toast'); t.textContent = msg; t.classList.add('show');
      clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
    }

    function showState(text, opts = {}) {
      clearTimeout(slowTimer);
      $('state').hidden = false;
      $('stateHint').hidden = true;
      const box = $('stateText');
      box.innerHTML = '';
      const span = document.createElement('div'); span.textContent = text; box.appendChild(span);
      $('progressWrap').style.display = opts.progress ? '' : 'none';

      if (opts.retry || opts.back || opts.open) {
        const row = document.createElement('div'); row.className = 'state-actions'; row.style.marginTop = '12px';
        if (opts.retry) {
          const b = document.createElement('button'); b.textContent = 'Try again'; b.onclick = () => loadMaterial(true);
          row.appendChild(b);
        }
        if (opts.open && material && material.file_url) {
          const a = document.createElement('a'); a.className = 'btn ghost'; a.href = material.file_url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open original';
          row.appendChild(a);
        }
        if (opts.back) {
          const a = document.createElement('a'); a.className = 'btn ghost'; a.href = 'materials.html'; a.textContent = 'Back to Materials';
          row.appendChild(a);
        }
        box.appendChild(row);
      }

      if (opts.progress) {
        slowTimer = setTimeout(() => {
          const h = $('stateHint');
          h.hidden = false;
          h.innerHTML = '';
          h.append('Taking longer than usual — your connection may be slow. ');
          if (material && material.file_url) {
            const a = document.createElement('a'); a.href = material.file_url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open original';
            h.appendChild(a);
          }
        }, 12000);
      }
    }
    function hideState() { clearTimeout(slowTimer); $('state').hidden = true; }

    let progressSyncTimer = null, progressSyncBusy = false, progressSyncPending = false;
    async function currentProgressUser(sb) {
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      return data && data.session && data.session.user ? data.session.user : null;
    }
    async function premiumFeatureEnabled(featureKey) {
      const sb = await getSb();
      const { data, error } = await sb.rpc('prime_premium_feature_allowed', { p_feature_key: featureKey });
      if (error) throw error;
      return data === true;
    }
    async function fetchRemoteReadingProgress() {
      if (!material || !material.id) return null;
      if (!(await premiumFeatureEnabled('reading_progress_tracker'))) return null;
      const sb = await getSb();
      const user = await currentProgressUser(sb);
      if (!user) return null;
      const { data, error } = await sb.from('material_reading_progress')
        .select('current_page,total_pages,progress_percent,last_opened_at,updated_at')
        .eq('user_id', user.id).eq('material_id', String(material.id)).maybeSingle();
      if (error) throw error;
      return data || null;
    }
    async function syncReadingProgress() {
      if (!material || !material.id || !totalPages) return;
      if (progressSyncBusy) { progressSyncPending = true; return; }
      progressSyncBusy = true;
      progressSyncPending = false;
      const materialAtStart = material;
      const materialId = String(materialAtStart.id);
      const page = Math.min(Math.max(1, currentPage || 1), totalPages);
      const checkpointAt = new Date().toISOString();
      // Keep a durable, timestamped local checkpoint even when the account/network is unavailable.
      storeReadingProgressCheckpoint(materialId, page, checkpointAt);
      try {
        if (!(await premiumFeatureEnabled('reading_progress_tracker'))) return;
        const sb = await getSb();
        const user = await currentProgressUser(sb);
        if (!user || !material || String(material.id) !== materialId) return;
        const percent = Math.min(100, Math.round((page / totalPages) * 10000) / 100);
        const completed = page >= totalPages;
        const now = checkpointAt;
        const record = {
          user_id: user.id, material_id: materialId,
          material_title: materialAtStart.title || 'Untitled material', course: materialAtStart.course || null,
          current_page: page, total_pages: totalPages, progress_percent: percent,
          last_opened_at: now, completed_at: completed ? now : null, updated_at: now
        };
        const { error } = await sb.from('material_reading_progress').upsert(record, { onConflict: 'user_id,material_id' });
        if (error) throw error;
      } catch (error) {
        console.warn('[reading progress] sync failed; local progress retained', error);
      } finally {
        progressSyncBusy = false;
        if (progressSyncPending) {
          progressSyncPending = false;
          clearTimeout(progressSyncTimer);
          queueProgressSync(true);
        }
      }
    }
    function queueProgressSync(immediate) {
      if (material && material.id && totalPages) storeReadingProgressCheckpoint(material.id, currentPage, new Date().toISOString());
      progressSyncPending = true;
      clearTimeout(progressSyncTimer);
      if (immediate) { syncReadingProgress(); return; }
      progressSyncTimer = setTimeout(syncReadingProgress, 900);
    }

    let readerToolsSyncBusy = false, readerToolsSyncPending = false, readerToolsAuthBound = false;
    function normalizeReaderTools(saved) {
      const value = saved && typeof saved === 'object' ? saved : {};
      const pages = list => [...new Set((Array.isArray(list) ? list : []).map(Number).filter(n => Number.isSafeInteger(n) && n > 0))].sort((a,b)=>a-b);
      return {
        bookmarks: pages(value.bookmarks),
        notes: value.notes && typeof value.notes === 'object' && !Array.isArray(value.notes) ? value.notes : {},
        highlights: pages(value.highlights),
        updated_at: typeof value.updated_at === 'string' ? value.updated_at : null,
        local_owner_id: typeof value.local_owner_id === 'string' ? value.local_owner_id : null
      };
    }
    function hasReaderToolContent(value) {
      return value.bookmarks.length > 0 || Object.keys(value.notes).length > 0 || value.highlights.length > 0;
    }
    function selectReaderToolsOwner(userId) {
      if (!userId) return;
      if (readerTools.local_owner_id && readerTools.local_owner_id !== userId) {
        storeSet(readerToolsUserKey(readerTools.local_owner_id), readerTools);
        readerTools = normalizeReaderTools(storeGet(readerToolsUserKey(userId), { local_owner_id: userId }));
      } else if (!readerTools.local_owner_id) {
        // A sign-out clears the active in-memory snapshot. Restore this account's
        // own saved tools when it signs back in instead of assigning an empty
        // snapshot to the account and hiding its previously saved notes.
        const accountSnapshot = normalizeReaderTools(storeGet(readerToolsUserKey(userId), { local_owner_id: userId }));
        if (hasReaderToolContent(accountSnapshot) || accountSnapshot.updated_at) {
          const activeHasContent = hasReaderToolContent(readerTools);
          const activeTime = Date.parse(readerTools.updated_at || '') || 0;
          const accountTime = Date.parse(accountSnapshot.updated_at || '') || 0;
          readerTools = activeHasContent && activeTime > accountTime
            ? normalizeReaderTools({ ...readerTools, local_owner_id: userId })
            : accountSnapshot;
        } else {
          readerTools.local_owner_id = userId;
        }
      }
      storeSet(readerToolsKey(), readerTools);
      storeSet(readerToolsUserKey(userId), readerTools);
      updateReaderToolButtons(); applyPageMarks();
      if (!$('readerDrawer').hidden) renderDrawer();
    }
    function cachedReaderToolsUserId() {
      try {
        const session = JSON.parse(localStorage.getItem('sb-ibuqvaqlkpcqqreybiec-auth-token') || 'null');
        return session && session.user && typeof session.user.id === 'string' ? session.user.id : null;
      } catch { return null; }
    }
    function clearReaderToolsOwner() {
      if (readerTools.local_owner_id) storeSet(readerToolsUserKey(readerTools.local_owner_id), readerTools);
      readerTools = normalizeReaderTools({});
      storeSet(readerToolsKey(), readerTools);
      updateReaderToolButtons(); applyPageMarks();
      if (!$('readerDrawer').hidden) renderDrawer();
    }
    function loadReaderTools() {
      readerTools = normalizeReaderTools(storeGet(readerToolsKey(), {}));
      // Resolve account ownership from the cached Supabase session without waiting for the network.
      const userId = cachedReaderToolsUserId();
      if (userId) selectReaderToolsOwner(userId);
      else if (readerTools.local_owner_id) clearReaderToolsOwner();
      updateReaderToolButtons(); applyPageMarks();
      syncReaderToolsCloud();
    }
    function saveReaderTools() {
      const last = Date.parse(readerTools.updated_at || '') || 0;
      readerTools.updated_at = new Date(Math.max(Date.now(), last + 1)).toISOString();
      storeSet(readerToolsKey(), readerTools);
      updateReaderToolButtons(); applyPageMarks();
      syncReaderToolsCloud();
    }
    async function syncReaderToolsCloud() {
      if (!material || !material.id) return;
      if (readerToolsSyncBusy) { readerToolsSyncPending = true; return; }
      readerToolsSyncBusy = true;
      readerToolsSyncPending = false;
      const materialId = String(material.id);
      try {
        const sb = await getSb();
        if (!readerToolsAuthBound && sb.auth && typeof sb.auth.onAuthStateChange === 'function') {
          readerToolsAuthBound = true;
          sb.auth.onAuthStateChange((_event, session) => {
            if (session && session.user) {
              selectReaderToolsOwner(session.user.id);
              syncReaderToolsCloud();
            } else {
              // Never leave the previous account's private notes visible after sign-out.
              clearReaderToolsOwner();
            }
          });
        }
        const user = await currentProgressUser(sb);
        if (!user || !material || String(material.id) !== materialId) return;

        // Keep device-local notes separated when multiple accounts use the same phone.
        selectReaderToolsOwner(user.id);

        const localSnapshot = normalizeReaderTools(readerTools);
        const { data: remote, error } = await sb.from('material_reader_tools')
          .select('bookmarks,notes,highlights,updated_at')
          .eq('user_id', user.id).eq('material_id', materialId).maybeSingle();
        if (error) throw error;
        if (!material || String(material.id) !== materialId) return;

        // If the reader changed while the network request was running, keep the newer local edit.
        if (readerTools.updated_at !== localSnapshot.updated_at || readerTools.local_owner_id !== user.id) {
          readerToolsSyncPending = true;
          return;
        }

        const localTime = Date.parse(localSnapshot.updated_at || '') || 0;
        const remoteTime = Date.parse(remote && remote.updated_at || '') || 0;
        if (remote && remoteTime >= localTime) {
          readerTools = normalizeReaderTools({ ...remote, local_owner_id: user.id });
          storeSet(readerToolsKey(), readerTools);
          updateReaderToolButtons(); applyPageMarks();
          if (!$('readerDrawer').hidden) renderDrawer();
        } else if (remote || hasReaderToolContent(localSnapshot)) {
          const updatedAt = localSnapshot.updated_at || new Date().toISOString();
          const record = {
            user_id: user.id,
            material_id: materialId,
            bookmarks: localSnapshot.bookmarks,
            notes: localSnapshot.notes,
            highlights: localSnapshot.highlights,
            updated_at: updatedAt
          };
          const { error: saveError } = await sb.from('material_reader_tools')
            .upsert(record, { onConflict: 'user_id,material_id' });
          if (saveError) throw saveError;
          readerTools.updated_at = updatedAt;
          readerTools.local_owner_id = user.id;
          storeSet(readerToolsKey(), readerTools);
        }
      } catch (error) {
        // Offline or signed-out users keep working locally; sync retries on reconnect or next edit.
        console.warn('[reader tools] cloud sync deferred; local notes retained', error);
      } finally {
        readerToolsSyncBusy = false;
        if (readerToolsSyncPending) {
          readerToolsSyncPending = false;
          setTimeout(syncReaderToolsCloud, 0);
        }
      }
    }
    // Refresh account-scoped study tools when this reader returns to the foreground.
    // This lets a second device's bookmarks, notes and highlights appear without requiring
    // the student to reload the PDF or make a local edit first.
    function refreshReaderToolsOnReturn() {
      if (document.visibilityState === 'hidden') return;
      syncReaderToolsCloud();
    }
    // Preserve the established reconnect retry hook; foreground refresh is additive.
    window.addEventListener('online', () => syncReaderToolsCloud());
    window.addEventListener('focus', refreshReaderToolsOnReturn);
    window.addEventListener('pageshow', refreshReaderToolsOnReturn);
    document.addEventListener('visibilitychange', refreshReaderToolsOnReturn);
    // A light foreground-only poll keeps two open reader sessions reasonably in sync.
    window.setInterval(() => {
      if (document.visibilityState === 'visible') syncReaderToolsCloud();
    }, 30000);
    function updateReaderToolButtons(){
      $('bookmarkBtn').classList.toggle('saved',readerTools.bookmarks.includes(currentPage));
      $('highlightBtn').classList.toggle('saved',readerTools.highlights.includes(currentPage));
    }
    function applyPageMarks(){
      pageEls.forEach((el,i)=>{const n=i+1,marked=readerTools.highlights.includes(n);el.classList.toggle('is-highlighted',marked);const old=el.querySelector('.page-mark');if(marked&&!old){const tag=document.createElement('span');tag.className='page-mark';tag.textContent='HIGHLIGHTED';el.appendChild(tag);}else if(!marked&&old)old.remove();});
    }
    function toggleBookmark(){
      const i=readerTools.bookmarks.indexOf(currentPage);
      if(i>=0){readerTools.bookmarks.splice(i,1);toast('Bookmark removed.');}else{readerTools.bookmarks.push(currentPage);readerTools.bookmarks.sort((a,b)=>a-b);toast('Page bookmarked.');}
      saveReaderTools();if(!$('readerDrawer').hidden)renderDrawer();
    }
    function toggleHighlight(){
      const i=readerTools.highlights.indexOf(currentPage);
      if(i>=0){readerTools.highlights.splice(i,1);toast('Page highlight removed.');}else{readerTools.highlights.push(currentPage);readerTools.highlights.sort((a,b)=>a-b);toast('Page highlighted.');}
      saveReaderTools();if(!$('readerDrawer').hidden)renderDrawer();
    }
    function openNote(){
      $('noteModalTitle').textContent='Note for page '+currentPage;
      $('noteText').value=readerTools.notes[currentPage]||'';
      $('noteModal').hidden=false;setTimeout(()=>$('noteText').focus(),30);
    }
    function saveNote(){
      const value=$('noteText').value.trim();
      if(value)readerTools.notes[currentPage]=value;else delete readerTools.notes[currentPage];
      saveReaderTools();$('noteModal').hidden=true;toast(value?'Note saved.':'Note removed.');
      if(!$('readerDrawer').hidden)renderDrawer();
    }
    function openDrawer(tab){
      drawerTab=tab||drawerTab;$('readerDrawer').hidden=false;
      document.querySelectorAll('[data-drawer-tab]').forEach(b=>b.classList.toggle('active',b.dataset.drawerTab===drawerTab));
      renderDrawer();
    }
    function renderDrawer(){
      const box=$('drawerContent');box.innerHTML='';
      $('drawerTitle').textContent=drawerTab==='search'?'Search in this document':drawerTab==='pages'?'Page thumbnails':drawerTab==='bookmarks'?'Your bookmarks':drawerTab==='notes'?'Your notes':'Highlighted pages';
      if(thumbIO){thumbIO.disconnect();thumbIO=null;}
      if(drawerTab!=='search')readerSearchToken++;
      if(drawerTab==='search'){
        const panel=document.createElement('div');panel.className='reader-search-panel';
        const input=document.createElement('input');input.type='search';input.id='readerSearchInput';input.placeholder='Find a word or phrase…';input.value=readerSearchQuery;input.setAttribute('aria-label','Search inside document');
        const button=document.createElement('button');button.type='button';button.textContent='Find';
        const copyButton=document.createElement('button');copyButton.type='button';copyButton.textContent='Copy page';copyButton.setAttribute('aria-label','Copy text from current page');
        const ocrButton=document.createElement('button');ocrButton.type='button';ocrButton.textContent='OCR page';ocrButton.setAttribute('aria-label','Recognise text on the current scanned page');
        const status=document.createElement('p');status.className='reader-search-status';status.id='readerSearchStatus';status.textContent='Search all pages. For scanned pages, choose OCR page. The selected page image is processed by PRIME AI.';
        const results=document.createElement('div');results.id='readerSearchResults';results.style.cssText='display:contents';
        const run=()=>runReaderSearch(input.value);
        button.addEventListener('click',run);copyButton.addEventListener('click',copyCurrentPageText);ocrButton.addEventListener('click',()=>ocrCurrentPage(ocrButton));input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();run();}});
        panel.append(input,button,copyButton,ocrButton);box.append(panel,status,results);
        if(readerSearchQuery)runReaderSearch(readerSearchQuery);
        else setTimeout(()=>input.focus(),40);
        return;
      }
      if(drawerTab==='pages'){
        if(!pdfDoc){box.innerHTML='<div class="drawer-empty">Page thumbnails are available for PDF documents.</div>';return;}
        for(let n=1;n<=totalPages;n++){
          const b=document.createElement('button');b.type='button';b.className='thumb-item'+(n===currentPage?' active':'');
          const label=document.createElement('span');label.textContent='Page '+n;b.appendChild(label);
          const cached=thumbCache.get(n);
          if(cached)b.insertBefore(cloneThumbnailCanvas(cached),label);
          else{const placeholder=document.createElement('div');placeholder.dataset.thumbPage=String(n);placeholder.style.cssText='height:120px;background:#fff;border-radius:4px;margin-bottom:6px';b.insertBefore(placeholder,label);}
          b.dataset.pageNo=String(n);
          b.addEventListener('click',()=>{goToPage(n);$('readerDrawer').hidden=true;});box.appendChild(b);
        }
        // Render thumbnails only as their cards approach the visible drawer area.
        // This avoids decoding every page of a large PDF just because the drawer was opened.
        const thumbButtons=Array.from(box.querySelectorAll('.thumb-item'));
        if('IntersectionObserver' in window){
          thumbIO=new IntersectionObserver(entries=>{
            entries.forEach(entry=>{
              if(!entry.isIntersecting)return;
              thumbIO.unobserve(entry.target);
              renderThumbnail(Number(entry.target.dataset.pageNo),entry.target)
                .catch(error=>console.warn('[PDF thumbnail] preview rendering stopped',error));
            });
          },{root:box,rootMargin:'220px 0px'});
          thumbButtons.forEach(button=>thumbIO.observe(button));
        }else{
          let thumbCursor=0;
          const renderThumbBatch=async()=>{
            const end=Math.min(thumbCursor+6,thumbButtons.length);
            while(thumbCursor<end){
              const button=thumbButtons[thumbCursor++];
              await renderThumbnail(Number(button.dataset.pageNo),button);
            }
            if(thumbCursor<thumbButtons.length)setTimeout(renderThumbBatch,80);
          };
          renderThumbBatch().catch(error=>console.warn('[PDF thumbnails] preview rendering stopped',error));
        }
      }else{
        const list=drawerTab==='bookmarks'?readerTools.bookmarks:drawerTab==='notes'?Object.keys(readerTools.notes).map(Number).sort((a,b)=>a-b):readerTools.highlights;
        if(!list.length){box.innerHTML='<div class="drawer-empty">'+(drawerTab==='bookmarks'?'No bookmarks yet. Tap the bookmark icon on a page.':drawerTab==='notes'?'No notes yet. Add a note while reading.':'No highlighted pages yet. Tap the highlight icon while reading.')+'</div>';return;}
        list.forEach(n=>{
          const row=document.createElement('button');row.type='button';row.className='saved-row';
          const content=document.createElement('span');content.style.flex='1';
          const strong=document.createElement('strong');strong.textContent='Page '+n;const small=document.createElement('small');small.textContent=drawerTab==='notes'?readerTools.notes[n]:drawerTab==='highlights'?'Highlighted page':(readerTools.highlights.includes(n)?'Bookmarked · Highlighted':'Bookmarked');
          content.append(strong,small);row.appendChild(content);
          const go=document.createElement('span');go.textContent='Open';go.style.color='var(--emerald)';row.appendChild(go);
          row.addEventListener('click',()=>{goToPage(n);$('readerDrawer').hidden=true;});box.appendChild(row);
        });
      }
    }
    async function runReaderSearch(value){
      const query=String(value||'').trim();
      readerSearchQuery=query;
      const token=++readerSearchToken;
      const status=$('readerSearchStatus'),resultsBox=$('readerSearchResults');
      if(!status||!resultsBox)return;
      resultsBox.replaceChildren();
      if(!query){status.textContent='Enter a word or phrase to search.';return;}
      if(!pdfDoc&&!officeMode){status.textContent='Open a document first.';return;}
      status.textContent='Searching all '+totalPages+' pages…';
      let nextPage=1,completed=0;
      const matches=[];
      const worker=async()=>{
        while(token===readerSearchToken){
          const pageNo=nextPage++;
          if(pageNo>totalPages||matches.length>=100)return;
          try{
            const text=await getReadablePageText(pageNo);
            const lower=text.toLowerCase(),needle=query.toLowerCase(),index=lower.indexOf(needle);
            if(index>=0){
              const start=Math.max(0,index-65),end=Math.min(text.length,index+query.length+95);
              matches.push({page:pageNo,snippet:(start?'…':'')+text.slice(start,end)+(end<text.length?'…':'')});
            }
          }catch(error){console.warn('[PDF search] Page '+pageNo+' could not be searched:',error);}
          completed++;
          if(token===readerSearchToken)status.textContent='Searching… '+completed+' of '+totalPages+' pages checked.';
        }
      };
      await Promise.all([worker(),worker()]);
      if(token!==readerSearchToken)return;
      matches.sort((a,b)=>a.page-b.page);
      resultsBox.replaceChildren();
      if(!matches.length){
        status.textContent='No matches found. Scanned pages without selectable text need OCR before they can be searched.';
        return;
      }
      status.textContent='Found '+matches.length+(matches.length===100?' or more':'')+' matching pages.';
      matches.forEach(match=>{
        const button=document.createElement('button');button.type='button';button.className='reader-search-result';
        const title=document.createElement('strong');title.textContent='Page '+match.page;
        const snippet=document.createElement('span');snippet.textContent=match.snippet;
        button.append(title,snippet);
        button.addEventListener('click',()=>{goToPage(match.page);$('readerDrawer').hidden=true;});
        resultsBox.append(button);
      });
    }

    async function copyCurrentPageText(){
      try{
        const text=await getReadablePageText(currentPage);
        if(!text){toast('This page has no selectable text to copy.');return;}
        if(navigator.clipboard&&navigator.clipboard.writeText)await navigator.clipboard.writeText(text);
        else{
          const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');
          area.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';document.body.appendChild(area);area.select();
          const copied=document.execCommand('copy');area.remove();if(!copied)throw new Error('Clipboard unavailable');
        }
        toast('Page text copied.');
      }catch(error){console.warn('[PDF copy]',error);toast('Could not copy page text.');}
    }

    function cloneThumbnailCanvas(source){
      const copy=document.createElement('canvas');
      copy.width=source.width;copy.height=source.height;
      const ctx=copy.getContext('2d',{alpha:false});
      ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,copy.width,copy.height);
      ctx.drawImage(source,0,0);
      return copy;
    }
    async function renderThumbnail(n,button){
      if(!pdfDoc||!button)return;
      const cached=thumbCache.get(n);
      if(cached){const ph=button.querySelector('[data-thumb-page]');if(ph)ph.replaceWith(cloneThumbnailCanvas(cached));return;}
      if(thumbJobs.has(n)){await thumbJobs.get(n);const ph=button.querySelector('[data-thumb-page]'),ready=thumbCache.get(n);if(ph&&ready)ph.replaceWith(cloneThumbnailCanvas(ready));return;}
      const doc=pdfDoc;
      const job=(async()=>{
        try{
          const page=await doc.getPage(n),base=page.getViewport({scale:1});
          const vp=page.getViewport({scale:Math.min(120/base.width,150/base.height)});
          const canvas=document.createElement('canvas');
          canvas.width=Math.max(1,Math.floor(vp.width));canvas.height=Math.max(1,Math.floor(vp.height));
          const ctx=canvas.getContext('2d',{alpha:false});
          if(!ctx)throw new Error('Canvas is unavailable');
          ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,canvas.width,canvas.height);
          await page.render({canvasContext:ctx,viewport:vp,background:'rgb(255,255,255)'}).promise;
          if(doc!==pdfDoc)return;
          thumbCache.set(n,canvas);
          // Keep a small rolling thumbnail cache so long documents cannot retain hundreds of canvases.
          while(thumbCache.size>48){const oldest=thumbCache.keys().next().value;if(oldest===n)break;thumbCache.delete(oldest);}
          document.querySelectorAll('.thumb-item[data-page-no="'+n+'"]').forEach(item=>{
            const ph=item.querySelector('[data-thumb-page]');
            if(ph)ph.replaceWith(cloneThumbnailCanvas(canvas));
          });
        }catch(error){
          console.warn('[PDF thumbnail] Page '+n+' preview failed:',error);
          const ph=button.querySelector('[data-thumb-page]');
          if(ph){ph.textContent='Preview unavailable';ph.style.display='grid';ph.style.placeItems='center';ph.style.color='#64748b';}
        }finally{thumbJobs.delete(n);}
      })();
      thumbJobs.set(n,job);
      await job;
    }

    function titleFromUrl(url) {
      try {
        const last = decodeURIComponent(new URL(url, location.href).pathname.split('/').pop() || '');
        return last.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim() || 'Document';
      } catch { return 'Document'; }
    }

    /* ================= PowerPoint / Word / Excel / image support =================
       Slides, Word files and Excel files are converted to PDF (convert-to-pdf function), then open like any PDF:
       every slide/page is a real page, page tracking works, and the AI explains page by page.
       Pictures open directly and the AI reads the picture itself.
       If the conversion is unavailable, it falls back to the Office viewer, and the AI still reads
       .pptx slides and .docx pages from the file's own text (the student picks the number). */
    const OFFICE_EXT = ['ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx'];
    const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];
    function fileExt(m) {
      try { return new URL(m.file_url, location.href).pathname.split('.').pop().toLowerCase(); } catch { return ''; }
    }
    function isImageFile(m) { return IMAGE_EXT.includes(fileExt(m)); }
    function isOfficeFile(m) {
      const ext = fileExt(m);
      if (ext === 'pdf') return false;
      const t = String(m.file_type || '').toLowerCase();
      return OFFICE_EXT.includes(ext) || OFFICE_EXT.includes(t) ||
        /powerpoint|presentation|msword|wordprocessing|spreadsheet|excel/.test(t);
    }

    function loadJSZip() {
      if (window.JSZip) return Promise.resolve();
      return loadScript('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js');
    }
    const xmlDecode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    async function openZip(url) {
      await loadJSZip();
      const res = await fetch(url);
      if (!res.ok) throw new Error('Could not read the file (' + res.status + ').');
      return JSZip.loadAsync(await res.arrayBuffer());
    }

    /* Text of every slide in a .pptx */
    async function extractPptx(url) {
      const zip = await openZip(url);
      const names = Object.keys(zip.files)
        .map(n => ({ n, m: n.match(/^ppt\/slides\/slide(\d+)\.xml$/) }))
        .filter(x => x.m)
        .sort((a, b) => +a.m[1] - +b.m[1]);
      if (!names.length) throw new Error('No slides found.');
      const slides = [];
      for (const x of names) {
        const xml = await zip.files[x.n].async('string');
        const paras = xml.split('</a:p>').map(p => {
          const parts = [...p.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)].map(m => xmlDecode(m[1]));
          return parts.join('').trim();
        }).filter(Boolean);
        slides.push(paras.join('\n'));
      }
      return slides;
    }

    /* Text of a .docx, split into pages (at page breaks; long stretches are cut into page-sized pieces) */
    async function extractDocx(url) {
      const zip = await openZip(url);
      const f = zip.files['word/document.xml'];
      if (!f) throw new Error('No text found.');
      const xml = await f.async('string');
      const pages = []; let cur = [];
      const flush = () => { if (cur.length) pages.push(cur); cur = []; };
      xml.split('</w:p>').forEach(p => {
        const text = [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => xmlDecode(m[1])).join('').trim();
        if (/<w:lastRenderedPageBreak/.test(p)) flush();
        if (text) cur.push(text);
        if (/<w:br[^>]*w:type="page"/.test(p)) flush();
      });
      flush();
      const out = [];
      pages.forEach(paras => {
        let buf = '';
        paras.forEach(t => {
          if (buf && buf.length + t.length > 2800) { out.push(buf); buf = ''; }
          buf += (buf ? '\n' : '') + t;
        });
        if (buf) out.push(buf);
      });
      if (!out.length) throw new Error('No text found.');
      return out;
    }

    /* A picture: resized and sent to the AI as an image */
    async function imagePayload(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Could not read the image.');
      const bmp = await createImageBitmap(await res.blob());
      const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);   // JPEG has no transparency
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const image = c.toDataURL('image/jpeg', 0.8).split(',')[1];
      c.width = 0; c.height = 0; try { bmp.close(); } catch {}
      return { text: '', image };
    }

    function openImage(row) {
      resetViewer();
      hideState();
      bottomBar.hidden = true;
      officeMode = true; officeUnit = 'image'; officeSlides = null; officePromise = Promise.resolve(null);
      syncExplainFab();
      const box = document.createElement('div');
      box.className = 'office-frame';
      box.style.cssText = 'position:absolute;inset:0;overflow:auto;background:#fff;display:flex;align-items:flex-start;justify-content:center;padding:8px';
      const img = document.createElement('img');
      img.src = row.file_url; img.alt = row.title || 'Image';
      img.style.cssText = 'max-width:100%;height:auto;display:block';
      img.onerror = () => showState('This image could not be loaded.', { retry: true, back: true, open: true });
      box.appendChild(img);
      viewer.appendChild(box);
    }

    /* Fallback viewer (Microsoft's) used only when the PDF conversion is not available */
    async function openOffice(row, token) {
      const url = row.file_url, ext = fileExt(row);
      resetViewer();
      hideState();
      bottomBar.hidden = true;          // page/zoom buttons only work for PDFs
      officeMode = true;
      officeSlides = null;
      officeUnit = /^pptx?$/.test(ext) ? 'slide' : 'page';
      const reader = ext === 'pptx' ? extractPptx : ext === 'docx' ? extractDocx : null;
      officePromise = reader
        ? reader(url).then(s => (officeSlides = s)).catch(e => { console.error('office text:', e && e.message); return null; })
        : Promise.resolve(null);
      syncExplainFab();
      const f = document.createElement('iframe');
      f.className = 'office-frame';
      f.src = 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(url);
      f.allowFullscreen = true;
      f.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff';
      viewer.appendChild(f);
    }

    /* Opens any material:
       PDF -> straight away.  Picture -> straight away.
       PowerPoint / Word / Excel -> converted to PDF first (saved in storage, so only the first open waits).
       If the conversion fails or takes too long, the Office viewer is used instead. */
    async function openAny(row, token) {
      if (isImageFile(row)) return openImage(row);
      if (isOfficeFile(row)) {
        try {
          const ext = fileExt(row);
          showState(/^pptx?$/.test(ext) ? 'Preparing slides…' : 'Preparing document…', { progress: true });
          const sb = await getSb();
          const wait45 = new Promise((_, rej) => setTimeout(() => rej(new Error('Conversion is taking too long')), 45000));
          const { data, error } = await Promise.race([sb.functions.invoke('convert-to-pdf', { body: { file_url: row.file_url } }), wait45]);
          if (token !== loadToken) return;
          if (error || !data || !data.pdf_url) throw new Error((data && data.error) || (error && error.message) || 'Conversion failed');
          return await openPdf(data.pdf_url, token);
        } catch (e) {
          console.error('convert to pdf:', e && e.message);
          if (token !== loadToken) return;
        }
        return openOffice(row, token);
      }
      return openPdf(row.file_url, token);
    }

    function fitWidth() {
      const cs = getComputedStyle(viewer);
      const avail = viewer.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return Math.max(200, Math.min(avail, 900));
    }
    const pageWidth = () => fitWidth() * zoom;
    const computeSig = () => Math.round(pageWidth()) + '@' + (window.devicePixelRatio || 1);

    /* Keeps the AI button sitting just above the bottom bar, even when the bar wraps onto two rows */
    const bottomBar = document.querySelector('.bottom-bar');
    function syncBarHeight() {
      document.documentElement.style.setProperty('--bar-h', bottomBar.offsetHeight + 'px');
    }
    if ('ResizeObserver' in window) new ResizeObserver(syncBarHeight).observe(bottomBar);
    window.addEventListener('resize', syncBarHeight);
    syncBarHeight();

    /* ================= Supabase (loaded only when needed) ================= */
    let sbPromise = null;
    function loadScript(src) {
      return new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = src; s.async = true;
        s.onload = res; s.onerror = () => rej(new Error('script failed: ' + src));
        document.head.appendChild(s);
      });
    }
    function getSb() {
      if (sbPromise) return sbPromise;
      sbPromise = (async () => {
        if (!window.supabase) {
          for (const src of SB_SCRIPTS) {
            try { await loadScript(src); if (window.supabase) break; } catch {}
          }
        }
        if (!window.supabase) throw new Error('Could not reach the server.');
        return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      })();
      sbPromise.catch(() => { sbPromise = null; });
      return sbPromise;
    }

    /* ================= Material lookup (cached for instant opens) ================= */
    const COLS = 'id,title,category,course,file_url,file_type,pages,size_bytes';
    const COLS_SAFE = 'id,title,category,file_url,file_type,pages,size_bytes';   // used if the "course" column is missing

    async function queryMaterial(sb, cols) {
      if (matId) return sb.from('materials').select(cols).eq('id', matId).maybeSingle();
      return sb.from('materials').select(cols).eq('file_url', fileParam).maybeSingle();
    }

    async function fetchMaterial() {
      if (!matId && !fileParam) return undefined;
      const sb = await getSb();
      let res = await queryMaterial(sb, COLS);
      if (res.error) res = await queryMaterial(sb, COLS_SAFE);
      if (res.error) throw res.error;
      return res.data;
    }

    function cacheRow(row) {
      const k = cacheKey();
      if (k && row && row.file_url) storeSet(k, row);
    }
    function readCached() {
      const k = cacheKey();
      const c = k ? storeGet(k, null) : null;
      return c && c.file_url ? c : null;
    }

    /* quiet = true: only refresh the details (title, course...), never reload the PDF */
    async function revalidate(token, quiet) {
      try {
        const row = await fetchMaterial();
        if (token !== loadToken) return;
        if (!row) {
          if (quiet) return;
          const k = cacheKey(); if (k) { try { localStorage.removeItem(k); } catch {} }
          showState('This material no longer exists.', { back: true });
          return;
        }
        cacheRow(row);
        const fileChanged = !quiet && material && row.file_url !== material.file_url;
        material = quiet ? { ...material, ...row, file_url: material.file_url } : { ...material, ...row };
        applyMeta();
        if (fileChanged) { toast('This document was updated — reloading.'); loadMaterial(true); }
      } catch { /* offline or slow: keep showing the cached copy */ }
    }

    async function loadMaterial(forceFresh = false) {
      const token = ++loadToken;
      showState('Loading document…', { progress: true });
      $('progressWrap').classList.add('indeterminate');
      $('progressBar').style.width = '';

      try {
        let row = null, fromCache = false, needsDetails = false;

        if (offlineRequested && matId) {
          const saved = window.PrimeDownloads && PrimeDownloads.get
            ? await PrimeDownloads.get(String(matId)).catch(() => null) : null;
          if (!saved || !saved.blob) {
            showState('This PDF is not saved offline on this device.', { back: true });
            return;
          }
          const cached = readCached() || {};
          row = {
            ...cached,
            id: String(matId),
            title: saved.title || cached.title || 'Downloaded PDF',
            course: saved.course || cached.course || '',
            category: 'Offline download',
            file_type: 'pdf',
            file_url: 'offline.pdf'
          };
        } else if (fileParam && /^https?:\/\//i.test(fileParam)) {
          // The Materials page passes both the id and the file link.
          // Keep the id so Download works, and fill in the real title/course in the background.
          row = (matId && !forceFresh && readCached()) || null;
          if (row) {
            fromCache = true;
          } else {
            row = { id: matId || null, title: titleFromUrl(fileParam), file_url: fileParam };
            needsDetails = !!matId;
          }
        } else if (!matId && !fileParam) {
          showState('No document was selected.', { back: true });
          return;
        } else if (!forceFresh) {
          row = readCached();
          fromCache = !!row;
        }

        if (!row) {
          row = await fetchMaterial();
          if (token !== loadToken) return;
          if (!row) { showState('This material no longer exists.', { back: true }); return; }
          cacheRow(row);
        }

        material = row;
        applyMeta();

        // Start the download right away; check the database in parallel.
        // PowerPoint files are converted to PDF first (see openAny) so every slide is a real page.
        const opening = openAny(row, token);
        if (needsDetails) revalidate(token, true);
        else if (fromCache) revalidate(token, false);
        await opening;
        if (token !== loadToken) return;
        if (!offlineRequested) idle(subscribeRealtime);
      } catch (err) {
        if (token !== loadToken) return;
        console.error(err);
        const name = err && err.name;
        let msg = 'Could not load this document.';
        if (name === 'MissingPDFException') msg = 'This file could not be found.';
        else if (name === 'InvalidPDFException') msg = 'This file is not a valid PDF.';
        else if (name === 'PasswordException') msg = 'This PDF is password protected.';
        else if (err && err.message) msg += ' ' + err.message;
        showState(msg, { retry: true, back: true, open: true });
      }
    }

    function applyMeta() {
      $('documentTitle').textContent = material.title || 'Document';
      document.title = (material.title || 'Document') + ' — PRIME-CBT';
      $('documentSub').textContent = material.category || '';
      $('downloadBtn').hidden = !material.file_url;
      refreshDownloadBtn();
    }

    /* ================= PDF loading ================= */
    function pdfOptions(extra) {
      return Object.assign({
        rangeChunkSize: 262144,       // 256 KB chunks: first page shows without downloading the whole file
        disableAutoFetch: true,       // only fetch pages the user actually views
        disableStream: false,
        isEvalSupported: false,
        useSystemFonts: true,
        enableXfa: false
      }, extra || {});
    }

    async function getDocument(url, token, extra) {
      if (currentLoadTask) { try { currentLoadTask.destroy(); } catch {} }
      let source = { url };
      const options = Object.assign({}, extra || {});
      // A supplied cached byte array must replace the URL, not accompany it.
      if (options.data) {
        source = { data: options.data };
        delete options.data;
      } else if (material && material.id && (!navigator.onLine || (material.file_url === 'offline.pdf')) && window.PrimeDownloads && PrimeDownloads.get) {
        // If this material was explicitly downloaded, use its IndexedDB copy when offline.
        // This avoids any network request for the PDF bytes and makes saved files truly readable offline.
        const saved = await PrimeDownloads.get(String(material.id)).catch(() => null);
        if (saved && saved.blob) source = { data: new Uint8Array(await saved.blob.arrayBuffer()) };
      }
      const task = pdfjsLib.getDocument(Object.assign(source, pdfOptions(options)));
      currentLoadTask = task;
      task.onProgress = p => {
        if (token !== loadToken) return;
        if (p.total) {
          $('progressWrap').classList.remove('indeterminate');
          $('progressBar').style.width = Math.min(100, Math.round(p.loaded / p.total * 100)) + '%';
        }
      };
      return task.promise;
    }

    async function openPdf(url, token) {
      await ensurePdfEngine();
      resetViewer();

      let doc;
      try {
        doc = await getDocument(url, token);
      } catch (err) {
        if (token !== loadToken) return;
        const n = err && err.name;
        if (n === 'MissingPDFException' || n === 'InvalidPDFException' || n === 'PasswordException') throw err;
        // First try a locally saved copy before falling back to a full network download.
        let openedOffline = false;
        if (material && material.id && window.PrimeDownloads && PrimeDownloads.get) {
          const saved = await PrimeDownloads.get(String(material.id)).catch(() => null);
          if (saved && saved.blob) {
            try {
              doc = await getDocument(url, token, { data: new Uint8Array(await saved.blob.arrayBuffer()), disableRange: true, disableStream: true, disableAutoFetch: false });
              openedOffline = true;
            } catch (cachedError) { console.warn('[PDF cache] Saved copy could not be opened:', cachedError); }
          }
        }
        // Server may not allow range requests: fall back to a plain full download.
        if (!openedOffline) doc = await getDocument(url, token, { disableRange: true, disableStream: true, disableAutoFetch: false });
      }
      if (token !== loadToken) { try { doc.destroy(); } catch {} return; }

      pdfDoc = doc;
      totalPages = doc.numPages;

      const first = await doc.getPage(1);
      if (token !== loadToken) return;
      const vp = first.getViewport({ scale: 1 });
      pageAspect = new Array(totalPages).fill(vp.height / vp.width);

      $('totalPages').textContent = totalPages;
      if (material && material.id) storeSet('primecbt_total_pages_' + material.id, totalPages);
      $('pageInput').max = totalPages;
      $('pageInput').disabled = false;

      let saved = material && material.id ? storeGet(progressKey(material.id), 1) : 1;
      if (material && material.id) {
        const materialId = String(material.id);
        const localTimestamp = Date.parse(storeGet(progressTimestampKey(materialId), '')) || 0;
        try {
          const remote = await fetchRemoteReadingProgress();
          const remotePage = Number(remote && remote.current_page);
          const remoteTimestamp = Date.parse(remote && (remote.updated_at || remote.last_opened_at) || '') || 0;
          const remoteIsValid = Number.isSafeInteger(remotePage) && remotePage > 0 && remotePage <= totalPages;
          const localIsValid = Number.isSafeInteger(Number(saved)) && Number(saved) > 0 && Number(saved) <= totalPages;
          if (remoteIsValid && (!localTimestamp || remoteTimestamp >= localTimestamp)) {
            saved = remotePage;
            storeReadingProgressCheckpoint(materialId, saved, remote && (remote.updated_at || remote.last_opened_at));
          } else if (!localIsValid) saved = 1;
        } catch (error) {
          console.warn('[reading progress] remote restore skipped; local checkpoint retained', error);
        }
      }
      currentPage = Math.min(Math.max(1, +saved || 1), totalPages);

      buildPages();
      loadReaderTools();
      hideState();
      goToPage(currentPage, false);
      queueProgressSync(true);
      syncExplainFab();                 // the AI button is ready as soon as the document is open
    }

    function resetViewer() {
      stopVoice('');
      cancelAllRenders();
      officeMode = false; officeSlides = null; officePromise = null; officeUnit = 'slide';
      bottomBar.hidden = false;
      viewer.querySelectorAll('.office-frame').forEach(e => e.remove());
      if (pdfDoc) { try { pdfDoc.destroy(); } catch {} pdfDoc = null; }
      if (nearIO) nearIO.disconnect();
      if (farIO) farIO.disconnect();
      pagesEl.innerHTML = '';
      pageEls = []; rendered = {}; wanted = new Set(); thumbCache.clear();
      // AI explain: start fresh for the new document
      exReq++; explainBusy = false;
      sheetPage = 0;
      $('explainSheet').hidden = true;
      syncExplainFab();
    }

    /* ================= Page layout & observers ================= */
    function buildPages() {
      if (nearIO) nearIO.disconnect();
      if (farIO) farIO.disconnect();
      pagesEl.innerHTML = '';
      pageEls = []; rendered = {}; wanted = new Set();
      layoutSig = computeSig();
      const w = pageWidth();

      const frag = document.createDocumentFragment();
      for (let i = 1; i <= totalPages; i++) {
        const div = document.createElement('div');
        div.className = 'page';
        div.dataset.page = i;
        div.style.width = w + 'px';
        div.style.height = (w * pageAspect[i - 1]) + 'px';
        const label = document.createElement('div');
        label.className = 'page-label';
        label.textContent = i + ' / ' + totalPages;
        div.appendChild(label);
        frag.appendChild(div);
        pageEls.push(div);
      }
      pagesEl.appendChild(frag);
      setupObservers();
    }

    let fallbackRenderRefresh = null;
    function releasePageRender(n) {
      const el = pageEls[n - 1];
      cancelRender(n);
      delete rendered[n];
      if (!el) return;
      const canvas = el.querySelector('canvas');
      if (canvas) { canvas.width = 0; canvas.height = 0; canvas.remove(); }
      const textLayer = el.querySelector('.textLayer');
      if (textLayer) textLayer.remove();
    }

    function setupObservers() {
      if (nearIO) nearIO.disconnect();
      if (farIO) farIO.disconnect();
      fallbackRenderRefresh = null;

      // Older embedded browsers may not implement IntersectionObserver. Keep
      // rendering bounded to the current page and its neighbours in that case.
      if (!('IntersectionObserver' in window)) {
        fallbackRenderRefresh = () => {
          if (!pdfDoc || !pageEls.length) return;
          const first = Math.max(1, currentPage - 3);
          const last = Math.min(totalPages, currentPage + 3);
          wanted = new Set();
          for (let n = first; n <= last; n++) wanted.add(n);
          const allocated = new Set([...Object.keys(rendered), ...Object.keys(renderTasks)]);
          for (const value of allocated) {
            const n = Number(value);
            if (n < currentPage - 5 || n > currentPage + 5) releasePageRender(n);
          }
          pump();
        };
        fallbackRenderRefresh();
        return;
      }

      // Pages close to the screen get rendered (nearest first).
      nearIO = new IntersectionObserver(entries => {
        for (const e of entries) {
          const n = +e.target.dataset.page;
          if (e.isIntersecting) wanted.add(n); else wanted.delete(n);
        }
        pump();
      }, { root: viewer, rootMargin: '1000px 0px' });

      // Pages far away give their memory back.
      farIO = new IntersectionObserver(entries => {
        for (const e of entries) {
          if (e.isIntersecting) continue;
          releasePageRender(+e.target.dataset.page);
        }
      }, { root: viewer, rootMargin: '1400px 0px' });

      pageEls.forEach(el => { nearIO.observe(el); farIO.observe(el); });
    }

    /* ================= Render queue ================= */
    function pump() {
      if (!pdfDoc) return;
      while (active < MAX_ACTIVE) {
        let best = null, bestDist = Infinity;
        for (const n of wanted) {
          if (rendered[n] === layoutSig || renderTasks[n]) continue;
          const d = Math.abs(n - currentPage);
          if (d < bestDist) { bestDist = d; best = n; }
        }
        if (best === null) break;
        renderPage(best);
      }
    }

    function cancelRender(n) {
      const slot = renderTasks[n];
      if (!slot) return;
      slot.cancelled = true;
      if (slot.rt) { try { slot.rt.cancel(); } catch {} }
      if (slot.tt && slot.tt.cancel) { try { slot.tt.cancel(); } catch {} }
    }
    function cancelAllRenders() {
      Object.keys(renderTasks).forEach(n => cancelRender(+n));
    }

    async function renderPage(num) {
      const doc = pdfDoc;
      const mySig = layoutSig;
      const slot = { rt: null, tt: null, cancelled: false };
      let page = null;
      renderTasks[num] = slot;
      active++;
      try {
        page = await doc.getPage(num);
        if (slot.cancelled || doc !== pdfDoc) return;

        const base = page.getViewport({ scale: 1 });
        const cssW = pageWidth();
        const cssH = cssW * (base.height / base.width);
        let dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (cssW * cssH * dpr * dpr > MAX_CANVAS_PIXELS) dpr = Math.sqrt(MAX_CANVAS_PIXELS / (cssW * cssH));
        const viewport = page.getViewport({ scale: (cssW / base.width) * dpr });

        const el = pageEls[num - 1];
        if (!el) return;

        // Fix the placeholder height if this page is a different size from page 1
        const aspect = base.height / base.width;
        if (Math.abs(aspect - pageAspect[num - 1]) > 0.005) {
          pageAspect[num - 1] = aspect;
          el.style.height = (cssW * aspect) + 'px';
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d', { alpha: false });

        slot.rt = page.render({ canvasContext: ctx, viewport });
        await slot.rt.promise;
        if (slot.cancelled || doc !== pdfDoc) return;

        // Add a selectable text layer above the canvas. Use CSS-pixel viewport dimensions
        // so text stays aligned on high-DPI phones where the canvas is rendered at 2x.
        let textLayerDiv = null;
        try {
          const textContent = await page.getTextContent();
          if (textContent && textContent.items && textContent.items.length && pdfjsLib.renderTextLayer) {
            textLayerDiv = document.createElement('div');
            textLayerDiv.className = 'textLayer';
            textLayerDiv.style.width = cssW + 'px';
            textLayerDiv.style.height = cssH + 'px';
            textLayerDiv.style.setProperty('--scale-factor', String(cssW / base.width));
            const oldText = el.querySelector('.textLayer');
            if (oldText) oldText.remove();
            el.insertBefore(textLayerDiv, el.querySelector('.page-label'));
            const textViewport = page.getViewport({ scale: cssW / base.width });
            slot.tt = pdfjsLib.renderTextLayer({ textContentSource: textContent, container: textLayerDiv, viewport: textViewport });
            await slot.tt.promise;
          }
        } catch (textError) {
          if (!slot.cancelled) console.warn('[PDF text layer] Page ' + num + ' remains readable but text selection is unavailable.', textError);
          if (textLayerDiv) textLayerDiv.remove();
          textLayerDiv = null;
        }
        if (slot.cancelled || doc !== pdfDoc) { if (textLayerDiv) textLayerDiv.remove(); return; }

        const old = el.querySelector('canvas');
        if (old) { old.width = 0; old.height = 0; old.remove(); }
        el.insertBefore(canvas, el.firstChild);
        if (textLayerDiv && !textLayerDiv.childElementCount) textLayerDiv.remove();
        rendered[num] = mySig;
      } catch (err) {
        if (!(err && err.name === 'RenderingCancelledException')) console.error('Render error page', num, err);
      } finally {
        try { if (page) page.cleanup(); } catch {}
        if (renderTasks[num] === slot) delete renderTasks[num];
        active--;
        pump();
      }
    }

    /* Resize / zoom: keep pages in place, resize them, re-render sharp copies */
    function relayout() {
      if (!pdfDoc || !pageEls.length) return;
      const anchor = pageEls[currentPage - 1];
      const frac = anchor ? (viewer.scrollTop - anchor.offsetTop) / Math.max(1, anchor.offsetHeight) : 0;

      cancelAllRenders();
      rendered = {}; wanted = new Set();
      layoutSig = computeSig();

      const w = pageWidth();
      pageEls.forEach((el, i) => {
        el.style.width = w + 'px';
        el.style.height = (w * pageAspect[i]) + 'px';   // old canvas stretches meanwhile = instant zoom feedback
        const textLayer = el.querySelector('.textLayer');
        if (textLayer) textLayer.remove();
      });
      if (anchor) viewer.scrollTop = anchor.offsetTop + frac * anchor.offsetHeight;

      // Re-run observers, or refresh the bounded fallback window on older browsers.
      if (nearIO) {
        nearIO.disconnect();
        pageEls.forEach(el => nearIO.observe(el));
      } else if (fallbackRenderRefresh) {
        fallbackRenderRefresh();
      }
    }

    /* ================= Navigation ================= */
    function goToPage(n, smooth = true) {
      n = Math.min(Math.max(1, n), totalPages);
      const el = pageEls[n - 1];
      if (!el) return;
      currentPage = n;
      if (material && material.id && totalPages) {
        storeReadingProgressCheckpoint(material.id, currentPage);
        queueProgressSync(false);
      }
      viewer.scrollTo({ top: Math.max(0, el.offsetTop - 12), behavior: smooth ? 'smooth' : 'auto' });
      updatePageInfo();
    }

    function syncExNextPage() {
      const btn = $('exNextPage');
      if (!btn) return;
      const count = pdfDoc ? pdfDoc.numPages : ((officeSlides && officeSlides.length) || 1);
      const page = Math.max(1, sheetPage || currentPage || 1);
      btn.disabled = !pdfDoc && !officeMode || page >= count || explainBusy;
      btn.textContent = page >= count ? 'Last page' : 'Next page →';
    }

    function updatePageInfo() {
      if (document.activeElement !== $('pageInput')) $('pageInput').value = currentPage;
      $('prevPage').disabled = currentPage <= 1;
      $('nextPage').disabled = currentPage >= totalPages;
      $('zoomLabel').textContent = Math.round(zoom * 100) + '%';
      syncExplainFab();   // AI: the button always names the page the student is on
      syncExNextPage();
      updateReaderToolButtons();
    }

    function pageAtLine() {
      const line = viewer.scrollTop + viewer.clientHeight * 0.35;
      let lo = 0, hi = pageEls.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (pageEls[mid].offsetTop <= line) lo = mid; else hi = mid - 1;
      }
      return lo + 1;
    }

    let scrollTick = false, saveTimer;
    viewer.addEventListener('scroll', () => {
      if (scrollTick || !pageEls.length) return;
      scrollTick = true;
      requestAnimationFrame(() => {
        scrollTick = false;
        const found = pageAtLine();
        if (found !== currentPage) {
          currentPage = found;
          updatePageInfo();
          pump();                                        // re-prioritise around the new page
          clearTimeout(saveTimer);
          saveTimer = setTimeout(() => {
            if (material && material.id) storeReadingProgressCheckpoint(material.id, currentPage);
            queueProgressSync(false);
          }, 400);
        }
        if (fallbackRenderRefresh) fallbackRenderRefresh();
      });
    }, { passive: true });

    /* ================= Voice reading ================= */
    let voiceToken = 0, activeUtterance = null, voiceRunning = false;
    let availableReaderVoices = [];
    function refreshReaderVoices() {
      if (!('speechSynthesis' in window)) return;
      availableReaderVoices = window.speechSynthesis.getVoices() || [];
      const select = $('voiceChoice'), previous = select.value;
      const english = availableReaderVoices.filter(v => /^en(-|_)/i.test(v.lang || ''));
      const preferred = english.slice().sort((x,y) => {
        const score = v => (/google/i.test(v.name) ? 5 : 0) + (/natural|neural|enhanced/i.test(v.name) ? 4 : 0) + (/en-US/i.test(v.lang) ? 2 : 0) + (!v.localService ? 1 : 0);
        return score(y) - score(x);
      });
      select.innerHTML = '';
      const recommended = document.createElement('option');
      recommended.value = ''; recommended.textContent = 'Natural voice (recommended)';
      select.appendChild(recommended);
      availableReaderVoices.forEach((voice, index) => {
        const option = document.createElement('option');
        option.value = String(index); option.textContent = voice.name + ' (' + (voice.lang || 'unknown') + ')';
        select.appendChild(option);
      });
      if (previous && availableReaderVoices[Number(previous)]) select.value = previous;
      else {
        const best = preferred[0], index = best ? availableReaderVoices.indexOf(best) : -1;
        if (index >= 0) select.value = String(index);
      }
    }
    if ('speechSynthesis' in window) {
      refreshReaderVoices();
      if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', refreshReaderVoices);
      window.addEventListener('load', refreshReaderVoices, { once: true });
    }
    function voiceStatus(message){ $('voiceStatus').textContent=message; }
    function voiceControls(running){
      $('voicePlay').disabled=running;
      $('voicePause').disabled=!running;
      $('voiceStop').disabled=!running && !(window.speechSynthesis && window.speechSynthesis.speaking);
      $('voicePause').textContent=window.speechSynthesis && window.speechSynthesis.paused?'▶ Resume':'Ⅱ Pause';
    }
    const ocrTextMemory = new Map();
    function ocrDocumentFingerprint(){
      const source=String(matId||fileParam||'document');
      let hash=2166136261;
      for(let i=0;i<source.length;i++){hash^=source.charCodeAt(i);hash=Math.imul(hash,16777619);}
      return (hash>>>0).toString(36);
    }
    function ocrCacheKey(n){
      return 'primecbt_reader_ocr_v2_'+ocrDocumentFingerprint()+'_'+Number(n);
    }
    function getCachedOcrText(n){
      const key=ocrCacheKey(n);
      if(ocrTextMemory.has(key))return ocrTextMemory.get(key);
      const value=storeGet(key,'');
      if(typeof value==='string'&&value){ocrTextMemory.set(key,value);return value;}
      // Read the previous cache format once so existing students keep their recognised pages.
      const legacyKey='primecbt_reader_ocr_v1_'+encodeURIComponent(matId||((fileParam||'document').slice(-90)))+'_'+Number(n);
      const legacy=storeGet(legacyKey,'');
      if(typeof legacy==='string'&&legacy){ocrTextMemory.set(key,legacy);try{localStorage.setItem(key,JSON.stringify(legacy));}catch{}return legacy;}
      return '';
    }
    async function getReadablePageText(n){
      if(officeMode){
        await officePromise;
        if(officeUnit==='image') return getCachedOcrText(n);
        const item=officeSlides && officeSlides[n-1];
        return String(item||'').replace(/\s+/g,' ').trim()||getCachedOcrText(n);
      }
      if(!pdfDoc) return getCachedOcrText(n);
      const page=await pdfDoc.getPage(n);
      const content=await page.getTextContent();
      const nativeText=content.items.map(item=>item.str||'').join(' ').replace(/\s+/g,' ').trim();
      return nativeText||getCachedOcrText(n);
    }
    async function ocrCurrentPage(button){
      if(!pdfDoc){toast('OCR is currently available for PDF pages only.');return;}
      const pageNo=currentPage;
      if(getCachedOcrText(pageNo)){toast('Text for this page has already been recognised.');return;}
      const original=button.textContent;
      button.disabled=true;button.textContent='OCR…';
      const status=$('readerSearchStatus');
      if(status)status.textContent='Preparing page '+pageNo+' for secure text recognition…';
      let canvas=null;
      try{
        const page=await pdfDoc.getPage(pageNo);
        const base=page.getViewport({scale:1});
        // Keep both the longest edge and total pixel count bounded. Never impose a
        // minimum scale: very large scans must be reduced, not rejected on phones.
        const scale=Math.min(1.8,1800/Math.max(base.width,base.height),Math.sqrt(4190000/(base.width*base.height)));
        if(!Number.isFinite(scale)||scale<=0)throw new Error('This PDF page has invalid dimensions and cannot be processed.');
        const viewport=page.getViewport({scale});
        canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
        if(canvas.width*canvas.height>4200000)throw new Error('This page could not be resized safely for OCR. Try again or use a smaller scan.');
        const context=canvas.getContext('2d',{alpha:false});
        context.fillStyle='#FFFFFF';context.fillRect(0,0,canvas.width,canvas.height);
        await page.render({canvasContext:context,viewport}).promise;
        const dataUrl=canvas.toDataURL('image/jpeg',.78);
        if(dataUrl.length>10800000)throw new Error('This page image is too large. Try a lower zoom or a clearer, smaller scan.');
        if(status)status.textContent='Recognising text on page '+pageNo+'… This may take a little while.';
        const token=await authToken();
        const result=await postJson('/api/ai-intelligence',token,{
          action:'extract_visual',
          data_url:dataUrl,
          prompt:'OCR this single PDF page. Return only the visible text in reading order. Preserve headings, paragraphs, numbered lists, tables, equations, labels and units. Do not summarise or invent missing text. Mark uncertain words as [unclear].'
        },95000);
        if(!result.resp.ok)throw new Error(result.data?.error||'Text recognition failed. Please try again.');
        const recognised=String(result.data?.extracted_text||'').replace(/\s+/g,' ').trim().slice(0,18000);
        if(!recognised)throw new Error('No readable text was detected on this page.');
        const cacheKey=ocrCacheKey(pageNo);
        ocrTextMemory.set(cacheKey,recognised);
        let persisted=true;
        // Keep the shared storage helper as the canonical persistence path; it safely
        // handles storage failures without losing the in-memory OCR result.
        try{storeSet(ocrCacheKey(pageNo),recognised);}catch(error){persisted=false;console.warn('[PDF OCR] local cache is full; keeping recognised text for this session.',error);}
        if(persisted){try{const saved=storeGet(cacheKey,'');persisted=typeof saved==='string'&&saved===recognised;}catch{persisted=false;}}
        if(status)status.textContent='Recognised text from page '+pageNo+'. '+(persisted?'Saved on this device for later visits.':'Available until this reader is closed because device storage is full.');
        toast(persisted?'Scanned page text recognised and saved on this device.':'Text recognised; device storage is full, so it is available for this session.');
        if(readerSearchQuery)runReaderSearch(readerSearchQuery);
      }catch(error){
        console.warn('[PDF OCR]',error);
        if(status)status.textContent=error.message||'OCR could not process this page.';
        toast(error.message||'OCR could not process this page.');
      }finally{
        if(canvas){canvas.width=0;canvas.height=0;}
        button.disabled=false;button.textContent=original;
      }
    }
    function stopVoice(message){
      voiceToken++; voiceRunning=false;
      if('speechSynthesis' in window) window.speechSynthesis.cancel();
      activeUtterance=null; voiceControls(false);
      if(message) voiceStatus(message);
    }
    function voicePageCount(){
      return pdfDoc ? pdfDoc.numPages : (officeSlides && officeSlides.length) || (officeMode && officeUnit === 'image' ? 1 : 0);
    }
    function splitVoiceText(value, maxLength = 3600){
      const text = String(value || '').replace(/\s+/g,' ').trim();
      if(!text) return [];
      const chunks = [];
      let remaining = text;
      while(remaining.length > maxLength){
        let cut = remaining.lastIndexOf(' ', maxLength);
        const sentenceCut = Math.max(
          remaining.lastIndexOf('. ', maxLength),
          remaining.lastIndexOf('? ', maxLength),
          remaining.lastIndexOf('! ', maxLength),
          remaining.lastIndexOf('; ', maxLength)
        );
        if(sentenceCut > Math.floor(maxLength * 0.55)) cut = sentenceCut + 1;
        if(cut < 1) cut = maxLength;
        chunks.push(remaining.slice(0, cut).trim());
        remaining = remaining.slice(cut).trim();
      }
      if(remaining) chunks.push(remaining);
      return chunks;
    }
    async function speakPage(n, token){
      if(token!==voiceToken || !voiceRunning) return;
      try{
        if(officeMode && officePromise) await officePromise;
        if(token!==voiceToken || !voiceRunning) return;
        const pageCount = voicePageCount();
        if(n>pageCount){
          stopVoice('You have reached the end of this material.');
          return;
        }
        const text=await getReadablePageText(n);
        if(token!==voiceToken || !voiceRunning) return;
        if(!text){
          stopVoice('This page has no selectable text for voice reading.');
          toast('Voice reading needs selectable text. Scanned pages are not supported yet.');
          return;
        }
        currentPage=n;
        if(pdfDoc) goToPage(n,false);
        voiceStatus('Preparing page '+n+' of '+pageCount);
        const chunks = splitVoiceText(text);
        if(!chunks.length){
          stopVoice('This page has no readable text.');
          return;
        }
        let chunkIndex = 0;
        const speakNextChunk = () => {
          if(token!==voiceToken || !voiceRunning) return;
          if(chunkIndex >= chunks.length){
            if(n < voicePageCount()) speakPage(n+1,token);
            else stopVoice('Finished reading this material.');
            return;
          }
          const utterance = new SpeechSynthesisUtterance(chunks[chunkIndex]);
          utterance.rate=Number($('voiceRate').value)||1;
          utterance.pitch=Number($('voicePitch').value)||1;
          const voiceIndex = $('voiceChoice').value;
          if (voiceIndex !== '' && availableReaderVoices[Number(voiceIndex)]) utterance.voice = availableReaderVoices[Number(voiceIndex)];
          else {
            const best = availableReaderVoices.find(v => /google/i.test(v.name) && /^en(-|_)/i.test(v.lang || '')) || availableReaderVoices.find(v => /^en(-|_)/i.test(v.lang || ''));
            if (best) utterance.voice = best;
          }
          utterance.onend=()=>{
            if(token!==voiceToken || !voiceRunning) return;
            chunkIndex++;
            speakNextChunk();
          };
          utterance.onerror=(event)=>{
            if(token!==voiceToken || event.error==='canceled' || event.error==='interrupted') return;
            stopVoice('Voice reading could not continue. Try again.');
          };
          activeUtterance=utterance;
          voiceStatus('Reading page '+n+' of '+pageCount+' · Part '+(chunkIndex+1)+' of '+chunks.length);
          window.speechSynthesis.speak(utterance);
          voiceControls(true);
        };
        speakNextChunk();
      }catch(error){
        console.error('[voice reading]',error);
        if(token===voiceToken) stopVoice('Could not read this page. Try again.');
      }
    }
    $('listenBtn').addEventListener('click',()=>{
      $('voicePanel').hidden=!$('voicePanel').hidden;
      if(!$('voicePanel').hidden) voiceStatus('Ready to read from page '+currentPage+'.');
    });
    $('voicePlay').addEventListener('click',()=>{
      if(!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)){
        voiceStatus('Voice reading is not supported by this browser.');
        toast('Please open PRIME-CBT in an updated browser that supports text-to-speech.');
        return;
      }
      if(!pdfDoc && !officeMode){voiceStatus('Open a document first.');return;}
      stopVoice();
      voiceRunning=true;
      const token=voiceToken;
      speakPage(currentPage,token);
    });
    $('voicePause').addEventListener('click',()=>{
      if(!('speechSynthesis' in window)) return;
      if(window.speechSynthesis.paused){window.speechSynthesis.resume();$('voicePause').textContent='Ⅱ Pause';}
      else{window.speechSynthesis.pause();$('voicePause').textContent='▶ Resume';}
    });
    $('voiceStop').addEventListener('click',()=>stopVoice('Reading stopped.'));
    function restartVoiceForSetting(message){
      if(!voiceRunning) return;
      const page=currentPage;
      stopVoice(message);
      voiceRunning=true;
      const token=voiceToken;
      speakPage(page,token);
    }
    $('voiceRate').addEventListener('change',()=>restartVoiceForSetting('Speed updated.'));
    $('voicePitch').addEventListener('change',()=>restartVoiceForSetting('Voice tone updated.'));
    $('voiceChoice').addEventListener('change',()=>restartVoiceForSetting('Voice updated.'));


    $('pagesBtn').addEventListener('click',()=>openDrawer('pages'));

    $('drawerClose').addEventListener('click',()=>{readerSearchToken++;$('readerDrawer').hidden=true;});
    document.querySelectorAll('[data-drawer-tab]').forEach(b=>b.addEventListener('click',()=>openDrawer(b.dataset.drawerTab)));
    $('bookmarkBtn').addEventListener('click',toggleBookmark);
    $('highlightBtn').addEventListener('click',toggleHighlight);
    $('noteBtn').addEventListener('click',openNote);
    $('noteCancel').addEventListener('click',()=>$('noteModal').hidden=true);
    $('noteSave').addEventListener('click',saveNote);
    $('noteModal').addEventListener('click',e=>{if(e.target===$('noteModal'))$('noteModal').hidden=true;});
    $('prevPage').addEventListener('click', () => goToPage(currentPage - 1));
    $('nextPage').addEventListener('click', () => goToPage(currentPage + 1));
    $('pageInput').addEventListener('change', e => goToPage(parseInt(e.target.value, 10) || currentPage));
    $('pageInput').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

    document.addEventListener('keydown', e => {
      const target = e.target;
      const editing = target && (target.isContentEditable || target.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]'));
      if (editing || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); goToPage(currentPage + 1); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goToPage(currentPage - 1); }
      if (e.key === '+' || e.key === '=') setZoom(zoom + 0.1);
      if (e.key === '-') setZoom(zoom - 0.1);
    });

    /* ================= Zoom ================= */
    let zoomTimer;
    function setZoom(z) {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));
      if (next === zoom) return;
      zoom = next;
      updatePageInfo();
      clearTimeout(zoomTimer);
      zoomTimer = setTimeout(relayout, 100);
    }
    $('zoomIn').addEventListener('click', () => setZoom(zoom + 0.15));
    $('zoomOut').addEventListener('click', () => setZoom(zoom - 0.15));
    $('zoomLabel').addEventListener('click', () => setZoom(1));

    let resizeTimer, lastWidth = window.innerWidth;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth !== lastWidth) { lastWidth = window.innerWidth; relayout(); }
      }, 200);
    });

    /* ================= Reader controls ================= */
    $('refreshBtn').addEventListener('click', () => {
      $('refreshBtn').disabled = true;
      window.location.reload();
    });

    $('closeBtn').addEventListener('click', () => {
      stopVoice('');
      if (history.length > 1) history.back(); else location.href = 'materials.html';
    });

    /* ================= Realtime (starts after the document is on screen) ================= */
    let channel = null;
    async function subscribeRealtime() {
      if (channel || !material || !material.id) return;
      try {
        const sb = await getSb();
        if (channel) return;
        channel = sb.channel('material-' + material.id)
          .on('postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'materials', filter: 'id=eq.' + material.id },
            payload => {
              const next = payload.new;
              const fileChanged = next.file_url !== material.file_url;
              material = { ...material, ...next };
              cacheRow(material);
              applyMeta();
              if (fileChanged) { toast('This document was updated — reloading.'); loadMaterial(true); }
            })
          .on('postgres_changes',
            { event: 'DELETE', schema: 'public', table: 'materials', filter: 'id=eq.' + material.id },
            () => showState('This material was removed.', { back: true }))
          .subscribe();
      } catch { /* realtime is optional */ }
    }

    window.addEventListener('pagehide', () => {
      clearTimeout(progressSyncTimer);
      if (material && material.id && totalPages) {
        storeReadingProgressCheckpoint(material.id, currentPage);
        progressSyncPending = true;
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearTimeout(progressSyncTimer);
        if (material && material.id && totalPages) {
          storeReadingProgressCheckpoint(material.id, currentPage);
          progressSyncPending = true;
        }
        return;
      }
      if (progressSyncPending) queueProgressSync(true);
    });
    window.addEventListener('online', () => {
      if (progressSyncPending && material && material.id && totalPages) queueProgressSync(true);
    });
    let lastCheck = 0;
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden || !material || !material.id) return;
      if (Date.now() - lastCheck < 30000) return;
      lastCheck = Date.now();
      try {
        const sb = await getSb();
        const { data } = await sb.from('materials').select('title,category,file_url').eq('id', material.id).maybeSingle();
        if (!data) { showState('This material was removed.', { back: true }); return; }
        const fileChanged = data.file_url !== material.file_url;
        material = { ...material, ...data };
        cacheRow(material);
        applyMeta();
        if (fileChanged) loadMaterial(true);
      } catch {}
    });

    /* Keep the AI explainer outside transformed/overflow-clipped app containers. */
    document.body.append($('explainFab'), $('explainSheet'), $('pdfPracticeFab'), $('pdfPracticeOverlay'));

    /* ================= AI "Explain this page" ================= */
    const exKey = (page, mode) =>
      ((material && (material.id || material.file_url)) || '') + '|' + (material ? material.file_url : '') + '|' + page + '|' + mode;

    // The button is always on screen. It is greyed out only until the document has opened,
    // and it steps aside while the explanation panel is open.
    function syncExplainFab() {
      const fab = $('explainFab');
      const ready = (!!pdfDoc && totalPages > 0) || officeMode;
      const practiceReady = !!pdfDoc && totalPages > 0 && !!material && !!material.id && /\.pdf(\?|#|$)/i.test(material.file_url || '');
      const practiceOpen = !$('pdfPracticeOverlay').hidden;
      fab.disabled = !ready;
      fab.hidden = !$('explainSheet').hidden || practiceOpen;
      $('explainFabLabel').textContent = 'Explain this page';
      const practiceFab = $('pdfPracticeFab');
      practiceFab.disabled = !practiceReady;
      practiceFab.hidden = !practiceReady || !$('explainSheet').hidden || practiceOpen;
      fab.setAttribute('aria-label', ready ? 'Explain PDF page ' + currentPage + ' with PRIME AI' : 'Explain this page (available once the document opens)');
    }

    // Reads the text of one page. If the page has no real text (scanned PDF), sends a small image instead.
    async function getPagePayload(n) {
      if (officeMode) {
        await officePromise;
        if (officeUnit === 'image') return imagePayload(material.file_url);
        const what = officeUnit === 'slide' ? 'presentation' : 'document', unit = officeUnit === 'slide' ? 'slide' : 'page';
        if (!officeSlides) throw new Error('AI explanations are not ready for this ' + what + ' yet. Close it and open it again in a minute, or ask for it to be uploaded as a PDF.');
        if (n > officeSlides.length) throw new Error('This ' + what + ' has only ' + officeSlides.length + ' ' + unit + 's.');
        const t = officeSlides[n - 1];
        if (!t || t.length < 15) throw new Error('This ' + unit + ' (' + n + ') has no readable text (it may be only a picture). Try another ' + unit + '.');
        return { text: t.slice(0, 12000) };
      }
      const page = await pdfDoc.getPage(n);
      const tc = await page.getTextContent();
      const text = tc.items.map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
      if (text.length >= 60) return { text: text.slice(0, 12000) };

      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(1400 / base.width, 2) });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';                 // JPEG has no transparency: without this the scanned page comes out black
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const image = c.toDataURL('image/jpeg', 0.7).split(',')[1];
      c.width = 0; c.height = 0;
      return { text: '', image };
    }

    /* Maths (MTS, PHY, CHM...) is drawn with KaTeX, loaded only the first time an answer contains maths */
    let katexPromise = null;
    function loadKatex() {
      if (window.renderMathInElement) return Promise.resolve();
      if (katexPromise) return katexPromise;
      katexPromise = new Promise((res, rej) => {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
        document.head.appendChild(css);
        loadScript('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js')
          .then(() => loadScript('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js'))
          .then(res, rej);
      });
      katexPromise.catch(() => { katexPromise = null; });
      return katexPromise;
    }
    async function renderMath(el) {
      if (!/\$|\\\(|\\\[/.test(el.textContent)) return;
      try {
        await loadKatex();
        window.renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false }
          ],
          throwOnError: false
        });
      } catch { /* if KaTeX can't load, the plain LaTeX stays readable */ }
    }

    // Turns the AI's markdown (## headings, bullets, 1. lists, tables, **bold**, *italics*, `code`, maths) into safe HTML
    function fmtExplain(t) {
      const maths = [];
      const held = String(t)
        .replace(/^\s*```.*$/gm, '')   // drop code-fence lines, keep the text inside
        .replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, m => { maths.push(m); return '\u0000' + (maths.length - 1) + '\u0000'; });
      const esc = x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const inline = x => esc(x)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, '$1<em>$2</em>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
      const cells = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => inline(c.trim()));
      const isSep = l => l.includes('|') && l.includes('-') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);

      const out = [];
      let list = null, para = [];
      const flushPara = () => { if (para.length) { out.push('<p>' + para.join('<br>') + '</p>'); para = []; } };
      const flushList = () => {
        if (list) { out.push('<' + list.tag + '>' + list.items.map(i => '<li>' + i + '</li>').join('') + '</' + list.tag + '>'); list = null; }
      };

      const lines = held.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trimEnd();
        let m;
        if (!line.trim()) { flushPara(); flushList(); continue; }

        // Table: a header row followed by a |---|---| separator row
        if (line.includes('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
          flushPara(); flushList();
          const head = cells(line);
          i += 2;
          const rows = [];
          while (i < lines.length && lines[i].trim() && lines[i].includes('|')) { rows.push(cells(lines[i])); i++; }
          i--;
          out.push('<div class="ex-table"><table><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') +
            '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') +
            '</tbody></table></div>');
          continue;
        }

        if ((m = line.match(/^\s*#{1,4}\s+(.*)$/))) { flushPara(); flushList(); out.push('<h4 class="ex-h">' + inline(m[1]) + '</h4>'); continue; }
        if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
          flushPara();
          if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; }
          list.items.push(inline(m[1])); continue;
        }
        if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
          flushPara();
          if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; }
          list.items.push(inline(m[1])); continue;
        }
        flushList();
        para.push(inline(line));
      }
      flushPara(); flushList();
      return out.join('').replace(/\u0000(\d+)\u0000/g, (_, i) => esc(maths[+i]));
    }

    function setExBusy(b) {
      explainBusy = b;
      ['exAll', 'exMore', 'exSimpler', 'exExample', 'exRetry'].forEach(id => { if ($(id)) $(id).disabled = b; });
    }
    function abortActiveExplain() {
      if (activeExplainController) {
        try { activeExplainController.abort(); } catch {}
        activeExplainController = null;
      }
    }

    const EX_TITLES = { explain: 'explanation', simpler: 'simpler explanation', example: 'example', more: 'detailed explanation', all: 'full PDF, page by page' };
    function setExMode(mode) {
      exMode = mode;
      $('explainTitle').textContent = mode === 'all'
        ? 'Full PDF — page-by-page explanation'
        : 'Page ' + sheetPage + ' — ' + EX_TITLES[mode];
      [['exMore', 'more'], ['exSimpler', 'simpler'], ['exExample', 'example'], ['exAll', 'all']]
        .forEach(([id, m]) => $(id).classList.toggle('active', m === mode));
    }

    function showAnswer(text, keepScroll) {
      const body = $('explainBody');
      body.innerHTML = fmtExplain(text);
      if (!keepScroll) body.scrollTop = 0;
      renderMath(body);
    }

    function setQuotaLine(q) {
      const el = $('exQuota');
      el.textContent = (q && window.PrimeQuota) ? PrimeQuota.aiText(q) : '';
      el.hidden = !el.textContent;
    }

    function showExError(msg) {
      const p = document.createElement('p');
      p.className = 'ex-error';
      p.textContent = msg || 'Something went wrong.';
      const body = $('explainBody');
      body.innerHTML = '';
      body.appendChild(p);
    }

    async function authToken() {
      const sb = await getSb();
      const { data: sess } = await sb.auth.getSession();
      const tok = sess && sess.session && sess.session.access_token;
      if (!tok) throw new Error('Please log in to use AI explanations.');
      return tok;
    }

    async function postJson(url, tok, payload, ms, extraHeaders, parentSignal) {
      const ctrl = new AbortController();
      const abortFromParent = () => ctrl.abort();
      if (parentSignal) {
        if (parentSignal.aborted) ctrl.abort();
        else parentSignal.addEventListener('abort', abortFromParent, { once: true });
      }
      const timer = setTimeout(() => ctrl.abort(), ms);
      try {
        const resp = await fetch(url, {
          method: 'POST',
          signal: ctrl.signal,
          headers: Object.assign({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok }, extraHeaders || {}),
          body: JSON.stringify(payload)
        });
        let data = null;
        try { data = await resp.json(); } catch {}
        return { resp, data };
      } catch (err) {
        if (err && err.name === 'AbortError') throw new Error('This is taking too long. Check your connection and try again.');
        throw new Error('Network error. Check your connection and try again.');
      } finally {
        clearTimeout(timer);
        if (parentSignal) parentSignal.removeEventListener('abort', abortFromParent);
      }
    }

    /* More details streams: the words appear as the AI writes them, so the first lines show within seconds */
    let paintPending = false, paintLatest = '';
    function paintStream(partial) {
      paintLatest = partial;
      if (paintPending) return;
      paintPending = true;
      requestAnimationFrame(() => {
        paintPending = false;
        const body = $('explainBody');
        body.innerHTML = fmtExplain(paintLatest);
      });
    }

    async function streamDetails(tok, payload, onPartial, parentSignal) {
      const ctrl = new AbortController();
      const abortFromParent = () => ctrl.abort();
      if (parentSignal) {
        if (parentSignal.aborted) ctrl.abort();
        else parentSignal.addEventListener('abort', abortFromParent, { once: true });
      }
      const timer = setTimeout(() => ctrl.abort(), 100000);
      try {
        let resp;
        try {
          resp = await fetch(SUPABASE_URL + '/functions/v1/explain-details', {
            method: 'POST',
            signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok, 'apikey': SUPABASE_ANON_KEY },
            body: JSON.stringify(payload)
          });
        } catch (err) {
          if (err && err.name === 'AbortError') throw new Error('This is taking too long. Check your connection and try again.');
          throw new Error('Network error. Check your connection and try again.');
        }

        const type = resp.headers.get('content-type') || '';
        if (!resp.ok || type.includes('application/json')) {      // errors and already-saved answers come as JSON
          let data = null;
          try { data = await resp.json(); } catch {}
          if (resp.status === 401) throw new Error('Your session expired. Please log in again.');
          if (resp.status === 429 && data && data.code === 'AI_LIMIT') {
            setQuotaLine({ limit: data.limit, remaining: 0 });
            if (window.PrimeQuota) PrimeQuota.showAiLimit(data.limit);
            throw new Error(data.error);
          }
          if (data && data.answer) return data.answer;
          throw new Error((data && (data.error || data.message)) || ('Server error ' + resp.status + '. Please try again.'));
        }

        const qLim = resp.headers.get('x-quota-limit');
        if (qLim) setQuotaLine({ limit: +qLim, remaining: +resp.headers.get('x-quota-remaining') });

        if (!resp.body || !resp.body.getReader) {                  // very old browser: wait for the whole text
          const all = await resp.text();
          if (!all.trim()) throw new Error('No answer came back. Please try again.');
          return all;
        }
        const reader = resp.body.getReader();
        const dec = new TextDecoder();
        let acc = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += dec.decode(value, { stream: true });
          onPartial(acc);
        }
        if (!acc.trim()) throw new Error('No answer came back. Please try again.');
        return acc;
      } finally {
        clearTimeout(timer);
        if (parentSignal) parentSignal.removeEventListener('abort', abortFromParent);
      }
    }

    async function runExplain(mode) {
      if ((!pdfDoc && !officeMode) || !material || !sheetPage) return;
      abortActiveExplain();
      const n = sheetPage;
      const ck = exKey(n, mode);
      setExMode(mode);

      // Already generated for this page: show it instantly
      if (explainCache.has(ck)) { exReq++; setExBusy(false); showAnswer(explainCache.get(ck)); return; }

      const myReq = ++exReq;            // a newer request (or closing the panel) makes this one stale
      const controller = new AbortController();
      activeExplainController = controller;
      setExBusy(true);
      const wait = mode === 'more'
        ? 'Writing the detailed explanation for page ' + n + '…'
        : 'Reading page ' + n + '…';
      $('explainBody').innerHTML = '<div style="margin:8px 0 12px;color:var(--muted)">' + wait + '</div><div class="progress indeterminate"><div></div></div>';

      try {
        const [payload, tok] = await Promise.all([getPagePayload(n), authToken()]);
        const materialKey = String(material.id || material.file_url);
        let text;

        if (mode === 'more') {
          text = await streamDetails(tok, {
            material_key: materialKey,
            page: n,
            course: material.course || material.category || '',
            base_explanation: explainCache.get(exKey(n, 'explain')) || '',
            ...payload
          }, partial => { if (myReq === exReq) paintStream(partial); }, controller.signal);
        } else {
          // Short explanation / Simpler / Example use the Premium on-demand /api/explain route.
          const { resp, data } = await postJson('/api/explain', tok, {
            material_key: materialKey,
            file_url: material.file_url,
            title: material.title,
            category: material.category,
            page: n,
            mode,
            ...payload
          }, 60000, null, controller.signal);
          if (resp.status === 401) throw new Error('Your session expired. Please log in again.');
          if (resp.status === 429 && data && data.code === 'AI_LIMIT') {
            setQuotaLine({ limit: data.limit, remaining: 0 });
            if (myReq === exReq) showExError(data.error);
            if (window.PrimeQuota) PrimeQuota.showAiLimit(data.limit);
            return;
          }
          if (!resp.ok || !data || !data.explanation) {
            throw new Error((data && (data.error || data.message)) || ('Server error ' + resp.status + '. Please try again.'));
          }
          if (data.quota) setQuotaLine(data.quota);
          text = data.explanation;
        }

        explainCache.set(ck, text);       // keep it even if the panel was closed, so reopening is instant
        if (myReq !== exReq) return;
        showAnswer(text, mode === 'more');   // keep the reading position after a streamed answer
      } catch (err) {
        if (myReq === exReq) showExError(err.message);
      } finally {
        if (myReq === exReq) { setExBusy(false); if (activeExplainController === controller) activeExplainController = null; }
      }
    }

    // Explain every PDF page in sequence. Each page is requested and displayed separately,
    // so the model never receives the whole document as one oversized prompt.
    async function runExplainAll() {
      if ((!pdfDoc && !officeMode) || !material || explainBusy) return;
      abortActiveExplain();
      const pageCount = pdfDoc ? pdfDoc.numPages : (officeSlides && officeSlides.length) || 1;
      if (!Number.isFinite(pageCount) || pageCount < 1) {
        showExError('The page count is not available yet. Please wait for the PDF to finish loading and try again.');
        return;
      }
      const controller = new AbortController();
      activeExplainController = controller;

      const myReq = ++exReq;
      const tokPromise = authToken();
      const materialKey = String(material.id || material.file_url);
      setExMode('all');
      setExBusy(true);
      $('explainSheet').hidden = false;
      syncExplainFab();
      const body = $('explainBody');
      body.innerHTML = '<p class="ex-all-intro">PRIME AI will explain all ' + pageCount + ' pages in order. Each page will appear below before the next page is processed. Keep this panel open while the explanation is being generated.</p>';
      setQuotaLine(null);

      try {
        const tok = await tokPromise;
        for (let n = 1; n <= pageCount; n++) {
          if (myReq !== exReq) return;
          sheetPage = n;
          const section = document.createElement('section');
          section.className = 'ex-all-page';
          const heading = document.createElement('h3');
          heading.className = 'ex-all-page-title';
          heading.textContent = 'Page ' + n + ' of ' + pageCount;
          const contentEl = document.createElement('div');
          contentEl.className = 'ex-all-page-content';
          section.append(heading, contentEl);
          body.appendChild(section);

          const ck = exKey(n, 'more');
          if (explainCache.has(ck)) {
            contentEl.innerHTML = fmtExplain(explainCache.get(ck));
            await renderMath(contentEl);
            continue;
          }

          contentEl.innerHTML = '<p class="ex-all-progress">Reading page ' + n + '…</p><div class="progress indeterminate"><div></div></div>';
          body.scrollTop = body.scrollHeight;
          const payload = await getPagePayload(n);
          if (myReq !== exReq) return;
          const answer = await streamDetails(tok, {
            material_key: materialKey,
            page: n,
            course: material.course || material.category || '',
            base_explanation: explainCache.get(exKey(n, 'explain')) || '',
            ...payload
          }, partial => {
            if (myReq !== exReq) return;
            contentEl.innerHTML = fmtExplain(partial);
            body.scrollTop = body.scrollHeight;
          }, controller.signal);
          explainCache.set(ck, answer);
          if (myReq !== exReq) return;
          contentEl.innerHTML = fmtExplain(answer);
          await renderMath(contentEl);
          body.scrollTop = body.scrollHeight;
        }
        if (myReq === exReq) {
          const done = document.createElement('p');
          done.className = 'ex-all-complete';
          done.textContent = 'Completed: all ' + pageCount + ' pages have been explained in order.';
          body.appendChild(done);
          body.scrollTop = body.scrollHeight;
        }
      } catch (err) {
        if (myReq === exReq) {
          const failed = document.createElement('p');
          failed.className = 'ex-error';
          failed.textContent = (err && err.message ? err.message : 'An error occurred.') + ' The explanation stopped here so no page is silently skipped. Tap Explain all pages again to continue; completed pages are cached.';
          body.appendChild(failed);
        }
      } finally {
        if (myReq === exReq) {
          sheetPage = 0;
          setExBusy(false);
          if (activeExplainController === controller) activeExplainController = null;
        }
      }
    }

    function openExplain() {
      if (!pdfDoc && !officeMode) return;
      const slideInput = $('exSlide');
      if (officeMode && officeUnit === 'image') {        // a single picture: nothing to pick
        slideInput.hidden = true;
        sheetPage = 1;
      } else if (officeMode) {                           // fallback viewer: the student picks the slide/page number
        slideInput.hidden = false;
        slideInput.setAttribute('aria-label', officeUnit === 'slide' ? 'Slide number' : 'Page number');
        slideInput.title = officeUnit === 'slide' ? 'Slide number' : 'Page number';
        sheetPage = Math.max(1, parseInt(slideInput.value, 10) || 1);
      } else {
        slideInput.hidden = true;
        sheetPage = currentPage;                         // capture the page the student is on right now
      }
      $('explainSheet').hidden = false;
      syncExplainFab();
      syncExNextPage();
      runExplain('explain');
    }

    function closeExplain() {
      abortActiveExplain();
      exReq++;                                           // ignore any answer still on its way
      setExBusy(false);
      $('explainSheet').hidden = true;
      sheetPage = 0;
      syncExplainFab();
    }

    $('exSlide').addEventListener('change', e => {
      sheetPage = Math.max(1, parseInt(e.target.value, 10) || 1);
      e.target.value = sheetPage;
      runExplain('explain');
    });
    $('explainFab').addEventListener('click', openExplain);
    $('explainClose').addEventListener('click', closeExplain);
    $('exAll').addEventListener('click', runExplainAll);
    $('exMore').addEventListener('click', () => runExplain('more'));
    $('exSimpler').addEventListener('click', () => runExplain('simpler'));
    $('exExample').addEventListener('click', () => runExplain('example'));
    $('exNextPage').addEventListener('click', () => {
      const pageCount = pdfDoc ? pdfDoc.numPages : ((officeSlides && officeSlides.length) || 1);
      const next = Math.min(pageCount, Math.max(1, sheetPage || currentPage || 1) + 1);
      if (next <= 1 || next > pageCount || next === (sheetPage || currentPage)) return;
      if (pdfDoc) goToPage(next);
      if (officeMode && $('exSlide')) $('exSlide').value = next;
      sheetPage = next;
      syncExNextPage();
      runExplain('explain');
    });
    $('exRetry').addEventListener('click', () => exMode === 'all' ? runExplainAll() : runExplain(exMode || 'explain'));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('explainSheet').hidden) closeExplain(); });

    /* PDF-only practice reads the pre-generated 100-question bank for this exact material. */
    const pdfPractice={bankId:null,pool:[],questions:[],answers:{},index:0,seconds:0,timer:null,finished:false,count:10,minutes:15,loading:false};
    const pdfPracticeHistoryKey=()=>'primecbt_pdf_practice_seen_v2_'+String(material&&material.id||'');
    function pdfPracticeShow(view){['Setup','Exam','Results','Loading'].forEach(n=>{$('pdfPractice'+n).hidden=n.toLowerCase()!==view;});}
    function pdfPracticeClose(){if(pdfPractice.timer)clearInterval(pdfPractice.timer);pdfPractice.timer=null;$('pdfPracticeOverlay').hidden=true;syncExplainFab();}
    function pdfPracticeShuffle(list){const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
    function pdfPracticeSeen(){try{const value=JSON.parse(localStorage.getItem(pdfPracticeHistoryKey())||'[]');return Array.isArray(value)?value.map(String):[];}catch{return [];}}
    function pdfPracticeRemember(qs){try{const old=pdfPracticeSeen();localStorage.setItem(pdfPracticeHistoryKey(),JSON.stringify([...old,...qs.map(q=>String(q.id))].slice(-100)));}catch{}}
    async function pdfPracticeLoadBank(){
      if(!material||!material.id||!/\.pdf(\?|#|$)/i.test(material.file_url||''))throw new Error('Open a PDF course material from PRIME CBT Materials to practise its questions.');
      const sb=await getSb();
      const {data:sessionData}=await sb.auth.getSession();
      if(!sessionData?.session?.access_token)throw new Error('Please sign in to practise this PDF.');
      const {data:bank,error:bankError}=await sb.from('pdf_question_banks').select('id,status,generated_count,target_count').eq('material_id',String(material.id)).order('updated_at',{ascending:false}).limit(1).maybeSingle();
      if(bankError)throw new Error('Could not check this PDF’s practice bank. Please try again.');
      if(!bank||bank.status!=='ready'||Number(bank.generated_count)!==100||Number(bank.target_count)!==100)throw new Error('The 100 questions for this PDF are not ready yet. Please try again after the admin finishes preparing them.');
      if(pdfPractice.bankId===bank.id&&pdfPractice.pool.length===100)return;
      const {data:rows,error}=await sb.from('pdf_questions').select('id,question,options,answer_index,explanation').eq('bank_id',bank.id).order('created_at',{ascending:true}).limit(100);
      if(error)throw new Error('Could not load this PDF’s questions. Please try again.');
      const valid=(Array.isArray(rows)?rows:[]).filter(q=>q&&q.id&&String(q.question||'').trim()&&Array.isArray(q.options)&&q.options.length===4&&Number.isInteger(Number(q.answer_index))&&Number(q.answer_index)>=0&&Number(q.answer_index)<=3&&q.options.every(v=>String(v||'').trim()));
      if(valid.length!==100)throw new Error('This PDF’s question bank is incomplete. Please ask the admin to finish its 100 questions.');
      pdfPractice.bankId=bank.id;
      pdfPractice.pool=valid.map(q=>({id:String(q.id),question:String(q.question),options:q.options.map(String),answer_index:Number(q.answer_index),explanation:String(q.explanation||'')}));
    }
    function pdfPracticeRenderQuestion(){
      const q=pdfPractice.questions[pdfPractice.index];if(!q)return;
      $('pdfPracticePosition').textContent='Question '+(pdfPractice.index+1)+' of '+pdfPractice.questions.length;
      $('pdfPracticeProgress').style.width=((pdfPractice.index+1)/pdfPractice.questions.length*100)+'%';
      $('pdfPracticeQuestion').textContent=q.question;
      const wrap=$('pdfPracticeOptions');wrap.innerHTML='';
      q.options.forEach((o,i)=>{const b=document.createElement('button');b.type='button';b.className='pdf-practice-option'+(pdfPractice.answers[pdfPractice.index]===i?' selected':'');const l=document.createElement('span');l.className='letter';l.textContent=String.fromCharCode(65+i);const t=document.createElement('span');t.textContent=o;b.append(l,t);b.addEventListener('click',()=>{pdfPractice.answers[pdfPractice.index]=i;pdfPracticeRenderQuestion();});wrap.appendChild(b);});
      $('pdfPracticePrev').disabled=pdfPractice.index===0;
      $('pdfPracticeNext').textContent=pdfPractice.index===pdfPractice.questions.length-1?'Last question':'Next';
      $('pdfPracticeNext').disabled=pdfPractice.index===pdfPractice.questions.length-1;
    }
    function pdfPracticeStartClock(){
      if(pdfPractice.timer)clearInterval(pdfPractice.timer);pdfPractice.seconds=pdfPractice.minutes*60;
      const paint=()=>{$('pdfPracticeTimer').textContent=String(Math.floor(pdfPractice.seconds/60)).padStart(2,'0')+':'+String(pdfPractice.seconds%60).padStart(2,'0');};
      paint();pdfPractice.timer=setInterval(()=>{pdfPractice.seconds=Math.max(0,pdfPractice.seconds-1);paint();if(!pdfPractice.seconds)pdfPracticeFinish();},1000);
    }
    async function pdfPracticeStart(retake){
      if(pdfPractice.loading)return;pdfPractice.loading=true;pdfPractice.count=Number($('pdfPracticeCount').value)||10;pdfPractice.minutes=Number($('pdfPracticeMinutes').value)||15;
      pdfPracticeShow('Loading');$('pdfPracticeError').hidden=true;$('pdfPracticeLoadingText').textContent='Loading the questions prepared for this PDF…';
      try{
        await pdfPracticeLoadBank();
        let seen=pdfPracticeSeen();
        let candidates=pdfPractice.pool.filter(q=>!seen.includes(q.id));
        if(candidates.length<pdfPractice.count){seen=[];try{localStorage.removeItem(pdfPracticeHistoryKey());}catch{}candidates=pdfPractice.pool.slice();}
        pdfPractice.questions=pdfPracticeShuffle(candidates).slice(0,pdfPractice.count).map(q=>{const order=pdfPracticeShuffle([0,1,2,3]);return{...q,options:order.map(i=>q.options[i]),answer_index:order.indexOf(q.answer_index)};});
        if(pdfPractice.questions.length!==pdfPractice.count)throw new Error('Not enough questions are available for this practice session.');
        pdfPracticeRemember(pdfPractice.questions);pdfPractice.answers={};pdfPractice.index=0;pdfPractice.finished=false;
        pdfPracticeShow('Exam');pdfPracticeRenderQuestion();pdfPracticeStartClock();
      }catch(err){pdfPracticeShow('Setup');$('pdfPracticeError').textContent=err.message||'Could not load this PDF’s questions. Please try again.';$('pdfPracticeError').hidden=false;}
      finally{pdfPractice.loading=false;}
    }
    function pdfPracticeFinish(){
      if(pdfPractice.finished||!pdfPractice.questions.length)return;pdfPractice.finished=true;
      if(pdfPractice.timer)clearInterval(pdfPractice.timer);pdfPractice.timer=null;
      const total=pdfPractice.questions.length,answered=Object.keys(pdfPractice.answers).length,correct=pdfPractice.questions.reduce((n,q,i)=>n+(pdfPractice.answers[i]===q.answer_index?1:0),0),wrong=answered-correct,unanswered=total-answered;
      $('pdfPracticeScore').textContent=Math.round(correct/total*100)+'%';
      $('pdfPracticeSummary').textContent=correct+' correct · '+wrong+' incorrect · '+unanswered+' unanswered · '+Math.floor((pdfPractice.minutes*60-pdfPractice.seconds)/60)+' min used';
      $('pdfPracticeReview').hidden=true;$('pdfPracticeReview').innerHTML='';pdfPracticeShow('Results');
    }
    function pdfPracticeShowCorrections(){
      const wrap=$('pdfPracticeReview');wrap.innerHTML='';
      pdfPractice.questions.forEach((q,i)=>{const card=document.createElement('article');card.className='pdf-practice-review';const h=document.createElement('h4');h.textContent=(i+1)+'. '+q.question;card.appendChild(h);const selected=pdfPractice.answers[i];const y=document.createElement('p');y.className=selected===q.answer_index?'right':'wrong';y.textContent='Your answer: '+(selected===undefined?'Not answered':String.fromCharCode(65+selected)+'. '+q.options[selected]);card.appendChild(y);const c=document.createElement('p');c.className='right';c.textContent='Correct answer: '+String.fromCharCode(65+q.answer_index)+'. '+q.options[q.answer_index];card.appendChild(c);const e=document.createElement('p');e.textContent=q.explanation||'Review this point in the source PDF.';card.appendChild(e);wrap.appendChild(card);});
      wrap.hidden=false;
    }
    $('pdfPracticeFab').addEventListener('click',()=>{$('pdfPracticeOverlay').hidden=false;$('pdfPracticeTitle').textContent='Practise with this PDF';$('pdfPracticeSubtitle').textContent=(material&&material.title||'This PDF')+' · 100 questions from this document only';pdfPracticeShow('Setup');$('pdfPracticeError').hidden=true;syncExplainFab();});
    $('pdfPracticeClose').addEventListener('click',pdfPracticeClose);
    $('pdfPracticeOverlay').addEventListener('click',e=>{if(e.target===$('pdfPracticeOverlay'))pdfPracticeClose();});
    $('pdfPracticeStart').addEventListener('click',()=>pdfPracticeStart(false));
    $('pdfPracticePrev').addEventListener('click',()=>{if(pdfPractice.index>0){pdfPractice.index--;pdfPracticeRenderQuestion();}});
    $('pdfPracticeNext').addEventListener('click',()=>{if(pdfPractice.index<pdfPractice.questions.length-1){pdfPractice.index++;pdfPracticeRenderQuestion();}});
    $('pdfPracticeSubmit').addEventListener('click',()=>{if(confirm('Submit your PDF practice now?'))pdfPracticeFinish();});
    $('pdfPracticeCorrections').addEventListener('click',pdfPracticeShowCorrections);
    $('pdfPracticeRetake').addEventListener('click',()=>pdfPracticeStart(true));
    $('pdfPracticeBack').addEventListener('click',pdfPracticeClose);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('pdfPracticeOverlay').hidden)pdfPracticeClose();});


    /* ================= In-page download (saves to the Downloads section) ================= */
    async function refreshDownloadBtn(pct) {
      const btn = $('downloadBtn');
      if (!material || !material.id) return;
      let done = false;
      try { done = await PrimeDownloads.has(String(material.id)); } catch {}
      btn.innerHTML = done ? DL_DONE : DL_ICON;
      btn.classList.toggle('done', done && !dlBusy);
      btn.classList.toggle('busy', dlBusy);
      btn.title = dlBusy
        ? 'Downloading' + (pct ? ' ' + Math.round(pct * 100) + '%' : '…')
        : (done ? 'Downloaded' : 'Download');
    }

    $('downloadBtn').addEventListener('click', async () => {
      if (dlBusy || !material) return;
      if (!material.id || !material.file_url) { toast('This file is not available to download.'); return; }
      try {
        if (await PrimeDownloads.has(String(material.id))) { toast('Already in your Downloads.'); return; }
      } catch {}

      try {
        if (!(await premiumFeatureEnabled('offline_study_downloads'))) {
          toast('Offline downloads are not included in your current plan or are switched off.');
          return;
        }
      } catch (_) {
        toast('Could not verify offline-download access. Please try again.');
        return;
      }
      dlBusy = true;
      refreshDownloadBtn(0);
      toast('Downloading…');
      try {
        await PrimeDownloads.save(
          { id: material.id, title: material.title, course: material.course || material.category || '', url: material.file_url },
          { onProgress: p => refreshDownloadBtn(p) }
        );
        dlBusy = false;
        toast('Downloaded. Find it in your Downloads.');
      } catch (err) {
        dlBusy = false;
        console.error('download:', err && err.message);
        toast('Download failed. Check your connection and try again.');
      }
      refreshDownloadBtn();
    });
    PrimeDownloads.onChange(() => refreshDownloadBtn());

    /* ================= Go ================= */
    loadMaterial();
  