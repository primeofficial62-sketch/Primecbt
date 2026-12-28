// PRIME-CBT AI Study Assistant - browser chat script (loaded by ai-assistant.html)
// Talks to /api/assistant (chat) and /api/study-tools (summaries, flashcards)

(function () {
  // ========== SUPABASE CLIENT (same project as the rest of the app) ==========
  // Reuse the single PRIME Auth client so chat and Tutor setup share one session.
  var sb = window.PrimeAuth && window.PrimeAuth.client || window.supabaseClient;
  if (!sb) throw new Error('PRIME Auth client is unavailable. Ensure prime-auth.js loads before the AI Tutor scripts.');

  var $ = function (id) { return document.getElementById(id); };
  var chatArea = $('chatArea'), chatStream = $('chatStream');
  var welcomeBlock = $('welcomeBlock');
  var chatForm = $('chatForm'), chatInput = $('chatInput'), sendBtn = $('sendBtn');
  var newChatBtn = $('newChatBtn'), offlineBanner = $('offlineBanner');

  var history = [];          // Current conversation messages
  var activeConversationId = null;
  var conversationCache = [];
  var busy = false;
  var loading = true;        // true while the saved chat is loading
  var controller = null;
  var userId = null;
  var persist = true;        // flips to false if the ai_messages table doesn't exist yet
  var pendingImage = null;   // compressed photo waiting to be sent
  var pendingDocument = null;
  var pendingWebSearchMode = null;
  // Active course scope is set by Explain Course and travels with every tutor turn.
  var activeCourseContext = null;

  // ---------- helpers ----------
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function nearBottom() {
    return chatArea.scrollHeight - chatArea.scrollTop - chatArea.clientHeight < 90;
  }
  function scrollToBottom() { chatArea.scrollTop = chatArea.scrollHeight; }
  function autosize() {
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + 'px';
  }
  function setBusy(b) {
    busy = b;
    sendBtn.classList.toggle('is-stop', b);
    sendBtn.setAttribute('aria-label', b ? 'Stop' : 'Send');
    chatStream.setAttribute('aria-busy', b ? 'true' : 'false');
  }
  function showIntro(show) {
    welcomeBlock.hidden = !show;
  }
  async function getToken() {
    var s = await sb.auth.getSession();
    var session = s && s.data && s.data.session;
    return session ? session.access_token : null;
  }

  // ---------- tiny safe markdown renderer (escapes HTML first) + maths (KaTeX) ----------
  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function inline(s) {
    return s
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, function (_, label, url) { return '<a href="' + url.replace(/["'<>]/g, '') + '" target="_blank" rel="noopener noreferrer">' + label + '</a>'; })
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  }
  function renderBlocks(text) {
    var lines = esc(text).split('\n');
    var out = '', list = null, para = [];
    function flushPara() { if (para.length) { out += '<p>' + para.join('<br>') + '</p>'; para = []; } }
    function closeList() { if (list) { out += '</' + list + '>'; list = null; } }
    lines.forEach(function (raw) {
      var line = raw.replace(/\s+$/, ''), m;
      if (!line.trim()) { flushPara(); closeList(); return; }
      if ((m = line.match(/^\s{0,3}#{1,4}\s+(.*)$/))) { flushPara(); closeList(); out += '<h4>' + inline(m[1]) + '</h4>'; return; }
      if ((m = line.match(/^\s*[-*\u2022]\s+(.*)$/))) {
        flushPara();
        if (list !== 'ul') { closeList(); out += '<ul>'; list = 'ul'; }
        out += '<li>' + inline(m[1]) + '</li>'; return;
      }
      if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) {
        flushPara();
        if (list !== 'ol') { closeList(); out += '<ol start="' + m[1] + '">'; list = 'ol'; }
        out += '<li>' + inline(m[2]) + '</li>'; return;
      }
      closeList(); para.push(inline(line));
    });
    flushPara(); closeList();
    return out;
  }
  function katexHtml(tex, display) {
    try {
      if (window.katex) return window.katex.renderToString(tex.trim(), { displayMode: display, throwOnError: false });
    } catch (e) { /* fall through */ }
    return esc(display ? '$$' + tex + '$$' : '$' + tex + '$');
  }
  function renderMarkdown(src) {
    var math = [];
    function stash(tex, display) {
      math.push(katexHtml(tex, display));
      return '\uE000' + (math.length - 1) + '\uE001';
    }
    return src.split('```').map(function (part, i) {
      if (i % 2 === 1) {
        var code = part.replace(/^[^\n]*\n/, '').replace(/\n$/, '');
        return '<pre><code>' + esc(code) + '</code></pre>';
      }
      // pull maths out first so the markdown rules don't damage it
      part = part
        .replace(/\$\$([\s\S]+?)\$\$/g, function (_, t) { return stash(t, true); })
        .replace(/\\\[([\s\S]+?)\\\]/g, function (_, t) { return stash(t, true); })
        .replace(/\\\(([\s\S]+?)\\\)/g, function (_, t) { return stash(t, false); })
        .replace(/\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, function (_, t) { return stash(t, false); });
      return renderBlocks(part).replace(/\uE000(\d+)\uE001/g, function (_, n) { return math[+n]; });
    }).join('');
  }

  // ---------- saved chat (Supabase table ai_messages) ----------
  function persistFailed(err) {
    var msg = (err && err.message) || '';
    if (err && (err.code === '42P01' || err.code === 'PGRST205' || /does not exist|schema cache/i.test(msg))) persist = false;
  }
  function conversationTitle(value) {
    var title = String(value || '').replace(/\s+/g, ' ').replace(/^\[(?:Photo|File):?[^\]]*\]\s*/i, '').trim();
    if (!title) return 'New chat';
    return title.length > 64 ? title.slice(0, 61).trim() + '…' : title;
  }
  async function ensureConversation(firstMessage) {
    if (!persist || !userId) return null;
    if (activeConversationId) return activeConversationId;
    var created = await sb.from('ai_conversations').insert({
      user_id: userId,
      title: conversationTitle(firstMessage),
      metadata: activeCourseContext ? { course_context: activeCourseContext } : {}
    }).select('id').single();
    if (created.error) throw created.error;
    activeConversationId = created.data.id;
    return activeConversationId;
  }
  async function saveMessage(role, content) {
    if (!persist || !userId || !activeConversationId) return null;
    try {
      var r = await sb.from('ai_messages').insert({
        user_id: userId, conversation_id: activeConversationId, role: role, content: content
      }).select('id').single();
      if (r.error) { persistFailed(r.error); return null; }
      await sb.from('ai_conversations').update({
        updated_at: new Date().toISOString(), last_message_at: new Date().toISOString()
      }).eq('id', activeConversationId).eq('user_id', userId);
      return r.data.id;
    } catch (e) { return null; }
  }
  async function persistChatAttachment(messageId, file, data) {
    var token = await getToken();
    if (!token) throw new Error('Your session has expired.');
    var response = await fetch('/api/ai-attachments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({
        conversation_id: activeConversationId, message_id: messageId,
        file_name: file.name, mime_type: file.mime, size_bytes: file.size, data: data
      })
    });
    var result = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(result.error || 'Could not save this attachment.');
    return result;
  }
  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader(); reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('Could not restore the saved attachment.')); };
      reader.readAsDataURL(blob);
    });
  }
  async function cleanupStoredAttachments(filterName, id) {
    if (!id || !userId) return;
    var token = await getToken();
    if (!token) throw new Error('Your session has expired.');
    var response = await fetch('/api/ai-attachments?' + filterName + '=' + encodeURIComponent(id), {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + token }
    });
    if (!response.ok) throw new Error('Could not clean up saved attachments.');
  }
  async function deleteMessage(id) {
    if (!persist || !id) return;
    try {
      await cleanupStoredAttachments('message_id', id);
      await sb.from('ai_messages').delete().eq('id', id).eq('user_id', userId);
    } catch (e) { console.warn('Could not fully remove message attachments:', e); }
  }
  async function getConversations(includeArchived) {
    if (!persist || !userId) return [];
    var query = sb.from('ai_conversations').select('id,title,is_archived,created_at,updated_at,last_message_at,metadata')
      .eq('user_id', userId).order('last_message_at', { ascending: false }).limit(100);
    query = query.eq('is_archived', !!includeArchived);
    var result = await query;
    if (result.error) { persistFailed(result.error); throw result.error; }
    conversationCache = result.data || [];
    return conversationCache;
  }
  async function searchConversations(term, includeArchived) {
    var q = String(term || '').trim();
    var titleRows = await getConversations(includeArchived);
    if (!q) return titleRows;
    var matches = titleRows.filter(function (row) { return String(row.title || '').toLowerCase().includes(q.toLowerCase()); });
    if (persist && userId && q.length >= 2) {
      var messageMatches = await sb.from('ai_messages').select('conversation_id')
        .eq('user_id', userId).ilike('content', '%' + q.replace(/[%,]/g, ' ') + '%').limit(100);
      if (!messageMatches.error) {
        var ids = Array.from(new Set((messageMatches.data || []).map(function (m) { return m.conversation_id; }).filter(Boolean)));
        var known = new Set(matches.map(function (row) { return row.id; }));
        var missing = ids.filter(function (id) { return !known.has(id); });
        if (missing.length) {
          var byMessage = await sb.from('ai_conversations').select('id,title,is_archived,created_at,updated_at,last_message_at,metadata')
            .eq('user_id', userId).eq('is_archived', !!includeArchived).in('id', missing);
          if (!byMessage.error) matches = matches.concat(byMessage.data || []);
        }
      }
    }
    return matches.sort(function (a, b) {
      var ap = a.metadata && a.metadata.pinned ? 1 : 0, bp = b.metadata && b.metadata.pinned ? 1 : 0;
      return bp - ap || new Date(b.last_message_at || b.updated_at) - new Date(a.last_message_at || a.updated_at);
    });
  }
  async function pinConversation(id, pinned) {
    if (!persist || !userId || !id) return false;
    var current = await sb.from('ai_conversations').select('metadata').eq('id', id).eq('user_id', userId).maybeSingle();
    if (current.error || !current.data) throw current.error || new Error('Conversation not found.');
    var metadata = Object.assign({}, current.data.metadata || {}, { pinned: !!pinned });
    var result = await sb.from('ai_conversations').update({ metadata: metadata, updated_at: new Date().toISOString() })
      .eq('id', id).eq('user_id', userId);
    if (result.error) throw result.error;
    return true;
  }
  async function loadConversation(id) {
    if (!persist || !userId || !id) return false;
    var selected = await sb.from('ai_conversations').select('id,title,is_archived,metadata')
      .eq('id', id).eq('user_id', userId).maybeSingle();
    if (selected.error || !selected.data) return false;
    var savedCourseContext = selected.data.metadata && selected.data.metadata.course_context;
    activeCourseContext = savedCourseContext && typeof savedCourseContext === 'object' && typeof savedCourseContext.course_code === 'string'
      ? savedCourseContext : null;

    // Fetch the newest 100 messages first, then restore their chronological display order.
    // Ascending + limit(100) silently returned the oldest messages in long conversations.
    var result = await sb.from('ai_messages').select('id,role,content,created_at')
      .eq('user_id', userId).eq('conversation_id', id)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
    if (result.error) { persistFailed(result.error); return false; }
    var messages = (result.data || []).slice().reverse();
    var messageIds = messages.map(function (message) { return message.id; });
    var attachmentRows = [];
    if (messageIds.length) {
      var attachmentResult = await sb.from('ai_message_attachments')
        .select('id,message_id,file_name,mime_type,size_bytes')
        .eq('user_id', userId).eq('conversation_id', id).in('message_id', messageIds)
        .order('created_at', { ascending: true });
      if (attachmentResult.error) {
        console.warn('Could not load PRIME AI attachment metadata:', attachmentResult.error);
      } else attachmentRows = attachmentResult.data || [];
    }
    var attachmentMap = {};
    attachmentRows.forEach(function (attachment) {
      if (!attachmentMap[attachment.message_id]) attachmentMap[attachment.message_id] = [];
      attachmentMap[attachment.message_id].push(attachment);
    });
    var entries = messages.map(function (message) {
      var attachments = attachmentMap[message.id] || [];
      return { id: message.id, role: message.role, content: message.content, attachments: attachments, hasAttachment: attachments.length > 0 };
    });

    // Restore every attachment in the recent model context, not only the newest
    // student file and newest generated image. Older file text is already kept in
    // the saved user message; restoring its binary keeps images/PDF references usable.
    var restoreWindow = entries.slice(-20);
    var restoreFailures = 0;
    var token = await getToken();
    for (var entryIndex = 0; entryIndex < restoreWindow.length; entryIndex++) {
      var entry = restoreWindow[entryIndex];
      for (var attachmentIndex = 0; attachmentIndex < entry.attachments.length; attachmentIndex++) {
        var file = entry.attachments[attachmentIndex];
        try {
          if (!token) throw new Error('Session unavailable');
          var response = await fetch('/api/ai-attachments/' + encodeURIComponent(file.id), {
            headers: { Authorization: 'Bearer ' + token }
          });
          if (!response.ok) throw new Error('Attachment fetch failed (' + response.status + ')');
          var dataUrl = await blobToDataUrl(await response.blob());
          if (entry.role === 'assistant' && file.mime_type.indexOf('image/') === 0) {
            entry.generatedImage = dataUrl;
          } else if (entry.role === 'user' && file.mime_type.indexOf('image/') === 0) {
            entry.image = dataUrl;
          } else if (entry.role === 'user') {
            entry.documentContext = true;
            if (file.mime_type === 'application/pdf') entry.document = dataUrl;
          }
        } catch (error) {
          restoreFailures++;
          console.warn('Could not restore a saved chat attachment:', error);
        }
      }
    }

    if (controller) controller.abort();
    activeConversationId = id;
    var setupPanel = $('tutorSetup'); if (setupPanel) setupPanel.hidden = true;
    var actionPanel = $('tutorActions'); if (actionPanel) actionPanel.hidden = true;
    history = entries;
    chatStream.innerHTML = '';
    clearPhoto();
    clearDocument();
    showIntro(false);
    entries.forEach(function (entry) {
      if (entry.role === 'user') addUser(entry.content, entry.image || null, entry);
      else {
        var assistantBubble = addAssistantBubble(); finishAssistant(assistantBubble, entry.content);
        if (entry.id) assistantBubble.dataset.messageId = entry.id;
        if (entry.generatedImage) {
          var savedImage = el('img', 'aix-generated-image'); savedImage.src = entry.generatedImage; savedImage.alt = 'Previously generated image';
          var actionBar = assistantBubble.querySelector('.msg-actions'); assistantBubble.insertBefore(savedImage, actionBar || null);
        }
      }
    });
    refreshActions();
    scrollToBottom();
    if (restoreFailures) note(restoreFailures + ' previous attachment' + (restoreFailures === 1 ? ' could' : 's could') + ' not be restored. The saved message text is still available.');
    return true;
  }
  async function renameConversation(id, title) {
    var clean = conversationTitle(title);
    if (!persist || !userId || !id || !clean) return false;
    var result = await sb.from('ai_conversations').update({ title: clean, updated_at: new Date().toISOString() })
      .eq('id', id).eq('user_id', userId);
    if (result.error) throw result.error;
    return true;
  }
  async function archiveConversation(id) {
    var result = await sb.from('ai_conversations').update({ is_archived: true, updated_at: new Date().toISOString() })
      .eq('id', id).eq('user_id', userId);
    if (result.error) throw result.error;
    if (activeConversationId === id) await newChat();
    return true;
  }
  async function deleteConversation(id) {
    await cleanupStoredAttachments('conversation_id', id);
    var result = await sb.from('ai_conversations').delete().eq('id', id).eq('user_id', userId);
    if (result.error) throw result.error;
    if (activeConversationId === id) await newChat();
    return true;
  }
  async function restoreConversation(id) {
    var result = await sb.from('ai_conversations').update({ is_archived: false, updated_at: new Date().toISOString() })
      .eq('id', id).eq('user_id', userId);
    if (result.error) throw result.error;
    return true;
  }
  window.PRIMEAI = {
    getConversations: getConversations,
    searchConversations: searchConversations,
    pinConversation: pinConversation,
    loadConversation: loadConversation,
    renameConversation: renameConversation,
    archiveConversation: archiveConversation,
    restoreConversation: restoreConversation,
    deleteConversation: deleteConversation,
    newChat: newChat
  };
  async function loadHistory() {
    try {
      var rows = await getConversations(false);
      if (!rows.length) return;
      var latest = rows[0];
      await loadConversation(latest.id);
    } catch (e) { console.warn('PRIME AI conversation history:', e); }
  }

  // ---------- chat UI ----------
  function addUser(text, image, entry) {
    var node = el('div', 'message user');
    if (image) {
      var img = el('img', 'aix-thumb');
      img.src = image;
      img.alt = 'Photo you sent';
      node.appendChild(img);
    }
    node.appendChild(document.createTextNode(text));
    if (entry && entry.attachments && entry.attachments.length && !image) {
      entry.attachments.forEach(function (attachment) {
        var label = el('div', 'aix-file-label');
        label.textContent = '📎 ' + attachment.file_name;
        node.appendChild(label);
      });
    }
    node.title = 'Double-tap or long-press your message to edit it';
    async function editUserMessage() {
      if (busy || !history.includes(entry)) return;
      var next = window.prompt('Edit your message', entry.content || text);
      if (next == null || !next.trim() || next.trim() === entry.content) return;
      next = next.trim();
      try {
        if (entry.id) {
          var saved = await sb.from('ai_messages').update({ content: next }).eq('id', entry.id).eq('user_id', userId);
          if (saved.error) throw saved.error;
        }
        entry.content = next;
        Array.from(node.childNodes).forEach(function (child) { if (child.nodeType === 3) child.remove(); });
        node.appendChild(document.createTextNode(next));
        var index = history.indexOf(entry);
        var removed = history.slice(index + 1);
        for (var k = 0; k < removed.length; k++) if (removed[k].id) await deleteMessage(removed[k].id);
        history = history.slice(0, index + 1);
        var sibling = node.nextElementSibling;
        while (sibling) { var following = sibling.nextElementSibling; sibling.remove(); sibling = following; }
        requestReply();
      } catch (error) {
        note('Could not save that edit. Please try again.');
        console.warn('PRIME AI message edit failed:', error);
      }
    }
    node.addEventListener('dblclick', function (event) { if (!event.target.closest('a,button,input,textarea')) editUserMessage(); });
    node.addEventListener('contextmenu', function (event) { event.preventDefault(); editUserMessage(); });
    chatStream.appendChild(node);
    scrollToBottom();
  }
  function addAssistantBubble() {
    var node = el('div', 'message assistant');
    node.innerHTML = '<span class="typing" aria-label="Assistant is typing"><span></span><span></span><span></span></span>';
    chatStream.appendChild(node);
    scrollToBottom();
    return node;
  }
  function addError(msg) {
    var node = el('div', 'message error');
    var span = el('span', null, msg);
    node.appendChild(span);
    var btn = el('button', 'retry-btn', 'Retry');
    btn.type = 'button';
    btn.addEventListener('click', function () {
      if (busy) return;
      node.remove();
      requestReply();
    });
    node.appendChild(btn);
    chatStream.appendChild(node);
    scrollToBottom();
  }


  function notifyTutorReplyReady() {
    try {
      if (window.PRIMEAITutorDock && window.PRIMEAITutorDock.isMinimized()) {
        window.PRIMEAITutorDock.notifyReply();
      }
    } catch (error) { console.warn('PRIME AI notification could not be updated:', error); }
  }

  // Render a clean assistant reply. Tapping the reply copies its text.
  function finishAssistant(bubble, text) {
    bubble.innerHTML = renderMarkdown(text);
    bubble.dataset.raw = text;
    bubble.classList.add('copyable-reply');
    bubble.setAttribute('aria-label', 'Tap to copy this reply');
    bubble.title = 'Tap to copy';
    async function copyReply() {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        note('Reply copied.');
      } catch (error) {
        note('Could not copy this reply on this device.');
      }
    }
    bubble.addEventListener('click', function (event) {
      if (event.target.closest('a, button, input, textarea, select')) return;
      if (window.getSelection && String(window.getSelection()).trim()) return;
      copyReply();
    });

  }

  // Reply controls are intentionally disabled: the conversation stays clean.
  function refreshActions() {
    chatStream.querySelectorAll('.msg-actions, .user-msg-actions, .regen-btn').forEach(function (node) { node.remove(); });
  }

  function regenerate() {
    if (busy) return;
    var last = history[history.length - 1];
    if (!last || last.role !== 'assistant') return;
    var bubbles = chatStream.querySelectorAll('.message.assistant');
    if (bubbles.length) bubbles[bubbles.length - 1].remove();
    deleteMessage(last.id);
    history.pop();
    requestReply();
  }

  function addStoppedControls(bubble) {
    if (!bubble || !bubble.isConnected) return;
    bubble.dataset.generationState = 'stopped';
    var status = el('span', 'generation-stopped-label', 'Response stopped');
    var bar = bubble.querySelector('.msg-actions');
    if (!bar) { bar = el('div', 'msg-actions'); bubble.appendChild(bar); }
    bar.insertBefore(status, bar.firstChild);
    var resume = el('button', 'act-btn continue-btn', 'Continue');
    resume.type = 'button';
    resume.addEventListener('click', function () {
      if (busy) return;
      resume.disabled = true;
      submit('Continue your previous response from exactly where you stopped. Do not repeat the parts you already explained. Finish the explanation clearly.');
    });
    bar.appendChild(resume);
  }

  // ---------- talk to the live model (streamed) ----------
  async function requestReply() {
    // Ignore late responses from a conversation that was cleared or switched.
    var requestHistory = history;
    setBusy(true);
    refreshActions();
    var bubble = addAssistantBubble();
    var full = '';
    var replySucceeded = false;
    var raf = 0;
    var timeoutId = null;
    controller = new AbortController();
    timeoutId = setTimeout(function () { if (controller) { controller.abort('timeout'); } }, 100000);

    function paint() {
      raf = 0;
      var stick = nearBottom();
      bubble.innerHTML = renderMarkdown(full);
      if (stick) scrollToBottom();
    }
    async function keep() {
      if (history !== requestHistory || !bubble.isConnected) return;
      finishAssistant(bubble, full);
      if (voiceModeActive) speakVoiceAnswer(full);
      var entry = { role: 'assistant', content: full };
      history.push(entry);
      entry.id = await saveMessage('assistant', full);
      if (entry.id) bubble.dataset.messageId = entry.id;
      notifyTutorReplyReady();
      // Persist evidence-based learning signals separately from chat history.
      // This runs after the reply is complete and never blocks the student's answer.
      var learnerEntry = history.slice().reverse().find(function (item) { return item.role === 'user'; });
      var learnerCourseCode = activeCourseContext && activeCourseContext.course_code || null;
      if (learnerEntry && full.trim()) {
        getToken().then(function (learningToken) {
          if (!learningToken) return;
          return fetch('/api/learning-intelligence', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + learningToken },
            body: JSON.stringify({
              action: 'record_turn',
              user_message: String(learnerEntry.content || '').slice(0, 5000),
              assistant_message: full.slice(0, 9000),
              course_code: learnerCourseCode,
              recent_context: history.slice(-8).map(function (item) { return { role: item.role, content: item.content }; })
            })
          });
        }).catch(function (error) { console.warn('PRIME learning memory sync skipped:', error && error.message); });
      }
    }

    try {
      var token = await getToken();
      if (!token) { window.location.replace('/auth.html?mode=login'); return; }

      var recent = history.slice(-20);
      var lastEntry = recent[recent.length - 1];
      var payload = {
        messages: recent.map(function (m) { return { role: m.role, content: m.content }; }),
        today: ymd(new Date()),
        tutor_mode: (document.getElementById('tutorModeSelect') || {}).value || 'adaptive'
      };
      if (activeCourseContext) {
        payload.course_id = activeCourseContext.course_id || null;
        payload.course_code = activeCourseContext.course_code || null;
        payload.course_context = activeCourseContext;
      }
      // a photo is sent only with the newest student message
      var attachedContext = history.slice().reverse().find(function (message) { return (message.image || message.document) && !message.courseExplainer; });
      if (lastEntry && lastEntry.role === 'user' && lastEntry.image) payload.image = lastEntry.image;
      else if (attachedContext && attachedContext.image) payload.image = attachedContext.image;
      if (lastEntry && lastEntry.role === 'user' && lastEntry.learningMode) payload.learning_mode = true;
      if (lastEntry && lastEntry.role === 'user' && lastEntry.courseExplainer && lastEntry.usageReservationId) {
        payload.course_explainer = true;
        payload.usage_reservation_id = lastEntry.usageReservationId;
      }
      if (lastEntry && lastEntry.role === 'user' && lastEntry.documentContext) payload.document_context = true;
      else if (attachedContext && attachedContext.documentContext) payload.document_context = true;
      if (lastEntry && lastEntry.role === 'user' && lastEntry.webSearchMode) payload.web_search_mode = lastEntry.webSearchMode;
      var requestId = window.crypto && typeof window.crypto.randomUUID === 'function'
        ? window.crypto.randomUUID()
        : 'prime-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      payload.request_id = requestId;

      var res = await fetch('/api/assistant', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token, 'X-Request-ID': requestId },
        body: JSON.stringify(payload)
      });
      if (lastEntry && lastEntry.courseExplainer) {
        lastEntry.usageReservationTracked = res.headers.get('X-Prime-AI-Usage-Tracked') !== 'false';
      }

      if (!res.ok) {
        var failure = {};
        try { failure = await res.json(); } catch (e) { /* not JSON */ }
        var err = new Error(failure.error || ('Something went wrong (' + res.status + ').'));
        err.requestId = res.headers.get('X-Prime-AI-Request-ID') || failure.request_id || requestId;
        err.status = res.status;
        err.code = failure.code || '';
        throw err;
      }

      if (!res.body || !res.body.getReader) throw new Error('The AI connection did not return a readable response. Please try again.');
      var reader = res.body.getReader();
      var decoder = new TextDecoder();
      var buf = '';
      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buf += decoder.decode(chunk.value, { stream: true });
        var parts = buf.split('\n');
        buf = parts.pop();
        for (var i = 0; i < parts.length; i++) {
          var line = parts[i].trim();
          if (line.indexOf('data:') !== 0) continue;
          var data = line.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          try {
            var j = JSON.parse(data);
            var delta = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
            if (delta) { full += delta; if (!raf) raf = requestAnimationFrame(paint); }
          } catch (e) { /* ignore partial JSON */ }
        }
      }

      buf += decoder.decode();
      if (buf.trim().indexOf('data:') === 0) {
        var finalData = buf.trim().slice(5).trim();
        if (finalData && finalData !== '[DONE]') {
          try { var finalJson = JSON.parse(finalData); var finalDelta = finalJson.choices && finalJson.choices[0] && finalJson.choices[0].delta && finalJson.choices[0].delta.content; if (finalDelta) full += finalDelta; } catch (e) { /* incomplete final event */ }
        }
      }
      if (raf) cancelAnimationFrame(raf);
      if (!full.trim()) throw new Error('The AI connection ended without a reply. Please try again.');
      await keep();
      replySucceeded = true;
    } catch (err) {
      if (raf) cancelAnimationFrame(raf);
      if (history !== requestHistory || !bubble.isConnected) return;
      if (err && err.name === 'AbortError') {
        if (controller && controller.signal.reason === 'timeout') {
          bubble.remove();
          addError('Prime AI took too long to respond. Please try again.');
        } else if (full.trim()) {
          await keep();
          if (controller && controller.signal.reason === 'user-stop') addStoppedControls(bubble);
        } else {
          bubble.remove();
          if (controller && controller.signal.reason === 'user-stop') note('Generation stopped.');
        }
      } else {
        bubble.remove();
        addError(!navigator.onLine ? "You're offline. Reconnect and try again." : (err && err.message) || "Couldn't reach the assistant. Please try again.");
        if (err && err.status === 401) setTimeout(function () { window.location.replace('/auth.html?mode=login'); }, 1800);
      }
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      controller = null;
      setBusy(false);
      refreshActions();
    }
    return replySucceeded;
  }

  async function submit(text, options) {
    options = options || {};
    text = (text || '').trim();
    var image = options.image || pendingImage;
    if ((!text && !image && !pendingDocument) || busy || loading) return;
    if (!text) text = image ? 'Please help me with this photo.' : 'Please review the attached document.';
    var documentForSend = pendingDocument;
    if (documentForSend) {
      text += '\n\n[Attached file: ' + documentForSend.name + ']';
      if(documentForSend.truncated) text += '\n[NOTICE: Only the first 60,000 characters were extracted. Do not assume the rest of the file was read.]';
      if(documentForSend.emptyPages&&documentForSend.emptyPages.length) text += '\n[NOTICE: These PDF pages contain no selectable text and were not included: '+documentForSend.emptyPages.join(', ')+'.]';
      if(documentForSend.text) text += '\n\nEXTRACTED DOCUMENT CONTENT (send this to PRIME AI):\n' + documentForSend.text;
    }
    showIntro(false);
    var entry = { role: 'user', content: text };
    if (documentForSend || options.documentContext) entry.documentContext = true;
    if (options.learningMode) entry.learningMode = true;
    if (options.courseExplainer) entry.courseExplainer = true;
    if (options.usageReservationId) entry.usageReservationId = options.usageReservationId;
    if (image) entry.image = image;
    if (documentForSend && documentForSend.data && documentForSend.mime === 'application/pdf') entry.document = documentForSend.data;
    if (image || documentForSend) {
      entry.hasAttachment = true;
      entry.attachments = [{ file_name: image ? 'Photo.jpg' : documentForSend.name, mime_type: image ? 'image/jpeg' : documentForSend.mime }];
    }
    addUser(text, image, entry);
    if (pendingWebSearchMode) entry.webSearchMode = pendingWebSearchMode;
    pendingWebSearchMode = null;
    try { await ensureConversation(text); }
    catch (error) { addError('Could not save this conversation. Please try again.'); return; }
    history.push(entry);
    clearPhoto();
    clearDocument();
    chatInput.value = '';
    autosize();
    entry.id = await saveMessage('user', (image ? '[Photo] ' : '') + (documentForSend ? '[File: ' + documentForSend.name + '] ' : '') + text);
    if (entry.id && (image || (documentForSend && documentForSend.data))) {
      var attachmentData = image || documentForSend.data;
      var attachmentInfo = image
        ? { name: 'Photo.jpg', mime: 'image/jpeg', size: Math.max(0, Math.floor((image.length * 3) / 4)) }
        : { name: documentForSend.name, mime: documentForSend.mime, size: documentForSend.size };
      note('Saving attachment securely…');
      try {
        var savedAttachment = await persistChatAttachment(entry.id, attachmentInfo, attachmentData);
        entry.attachments = [savedAttachment];
      } catch (attachmentError) {
        note('This file was sent for the current answer, but could not be saved for future chats.');
      }
    }
    return await requestReply();
  }

  async function newChat() {
    if (controller) controller.abort();
    activeConversationId = null;
    activeCourseContext = null;
    history = [];
    chatStream.innerHTML = '';
    clearPhoto();
    clearDocument();
    showIntro(true);
    chatInput.value = '';
    autosize();
    chatInput.focus();
  }

  // Unified composer controls
  var composerNote = $('composerNote'), attachBtn = $('attachBtn'), attachMenu = $('attachMenu');
  $('webSearchBtn').addEventListener('click', function () {
    var q = chatInput.value.trim();
    if (!q) { note('Type a topic or question first.'); chatInput.focus(); return; }
    menuClose(); pendingWebSearchMode = 'search'; submit(q);
  });
  $('deepResearchBtn').addEventListener('click', function () {
    var q = chatInput.value.trim();
    if (!q) { note('Type a research question first.'); chatInput.focus(); return; }
    menuClose(); pendingWebSearchMode = 'deep'; submit(q);
  });
  var preview = $('composerPreview'), previewImg = $('composerPreview').querySelector('img');
  function note(message) { composerNote.textContent = message || ''; }
  function menuClose() { attachMenu.hidden = true; attachBtn.setAttribute('aria-expanded', 'false'); }
  attachBtn.addEventListener('click', function () { attachMenu.hidden = !attachMenu.hidden; attachBtn.setAttribute('aria-expanded', String(!attachMenu.hidden)); });
  document.addEventListener('click', function (event) { if (!attachMenu.hidden && !attachMenu.contains(event.target) && event.target !== attachBtn) menuClose(); });
  $('addPhoto').addEventListener('click', function () { menuClose(); fileInput.click(); });
  var cameraInput = $('cameraUploadInput');
  $('cameraCaptureBtn').addEventListener('click', function () { menuClose(); if (cameraInput) cameraInput.click(); });
  if (cameraInput) cameraInput.addEventListener('change', function () {
    var file = cameraInput.files && cameraInput.files[0]; cameraInput.value = '';
    if (!file) return;
    compressImage(file).then(function (data) {
      pendingImage = data; previewImg.src = data; previewImg.hidden = false; preview.hidden = false;
      note('Photo ready. Add a question and send it.'); chatInput.focus();
    }, function (error) { note(error.message || 'Could not read that photo.'); });
  });
  $('addFile').addEventListener('click', function () { menuClose(); $('fileUploadInput').click(); });
  var imageModal = el('div', 'aix-modal');
  imageModal.hidden = true;
  imageModal.innerHTML = '<div class="aix-panel" role="dialog" aria-modal="true" aria-label="Create an image"><div class="aix-ph"><strong>Create an image</strong><button type="button" class="aix-x" aria-label="Close">&times;</button></div><textarea class="aix-search" rows="4" placeholder="Describe the image you want PRIME AI to create…"></textarea><p class="aix-hint" aria-live="polite">Describe the subject, style and details.</p><button type="button" class="aix-go">Generate image</button></div>';
  document.body.appendChild(imageModal);
  var imagePrompt = imageModal.querySelector('textarea'), imageStatus = imageModal.querySelector('.aix-hint'), imageGenerate = imageModal.querySelector('.aix-go');
  function closeImageModal(){imageModal.hidden=true;}
  imageModal.querySelector('.aix-x').addEventListener('click',closeImageModal);
  imageModal.addEventListener('click',function(event){if(event.target===imageModal)closeImageModal();});
  $('createImageBtn').addEventListener('click',function(){menuClose();imageModal.hidden=false;imagePrompt.focus();});
  imageGenerate.addEventListener('click',async function(){
    var prompt=imagePrompt.value.trim();if(!prompt){imageStatus.textContent='Describe the image first.';imagePrompt.focus();return;}
    imageGenerate.disabled=true;imageStatus.textContent='Creating your image… This may take a little while.';
    try{
      var token=await getToken();if(!token){window.location.replace('/auth.html?mode=login');return;}
      var response=await fetch('/api/lesson-image',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({prompt:prompt,kind:'general'})});
      var result=await response.json().catch(function(){return {};});
      if(!response.ok||!result.image)throw new Error(result.error||'Image generation failed. Please try again.');
      closeImageModal();showIntro(false);
      var message='Created an image based on: '+prompt;
      var entry={role:'assistant',content:message};history.push(entry);
      var bubble=addAssistantBubble();finishAssistant(bubble,message);
      var generated=el('img','aix-generated-image');generated.src=result.image;generated.alt='AI-generated image: '+prompt;generated.loading='eager';
      var actions=bubble.querySelector('.msg-actions');bubble.insertBefore(generated,actions||null);
      entry.id=await saveMessage('assistant',message);
      notifyTutorReplyReady();
      if(entry.id){
        bubble.dataset.messageId=entry.id;
        try{
          var imageAttachment=await persistChatAttachment(entry.id,{name:'Generated image.webp',mime:'image/webp',size:Math.max(0,Math.floor((result.image.length*3)/4))},result.image);
          entry.attachments=[imageAttachment];
        }catch(storageError){note('Image created, but could not be saved to chat history.');}
      }
      scrollToBottom(); imagePrompt.value='';
    }catch(error){imageStatus.textContent=error.message||'Image generation failed.';}
    finally{imageGenerate.disabled=false;}
  });
  $('openStudyTools').addEventListener('click', function () { menuClose(); openTools(); });
  // Document uploads: extract readable text locally before sending it with the prompt.
  var uploadInput = $('fileUploadInput');
  function loadExternalScript(src) {
    return new Promise(function(resolve,reject) {
      var script=document.createElement('script');script.src=src;script.onload=resolve;
      script.onerror=function(){reject(new Error('Could not load the document reader. Check your connection and try again.'));};
      document.head.appendChild(script);
    });
  }
  async function readUploadedDocument(file, options) {
    options = options || {};
    var maxChars = Number(options.maxChars) || 60000, emptyPages = [], pageCount = 0;
    if(file.size>12*1024*1024) throw new Error('Please upload a file smaller than 12 MB.');
    var name=file.name||'Uploaded file', ext=name.toLowerCase().split('.').pop(), text='';
    if(['txt','md','csv'].indexOf(ext)>=0) text=await file.text();
    else if(ext==='pdf') {
      if(!window.pdfjsLib) await loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      if(!window.pdfjsLib) throw new Error('The PDF reader could not be loaded. Check your connection and try again.');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      var pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
      pageCount=pdf.numPages;
      var pageTexts=[];
      for(var pageNo=1;pageNo<=pdf.numPages;pageNo++){
        var page=await pdf.getPage(pageNo);
        var content=await page.getTextContent();
        var pageText=(content.items||[]).map(function(item){return item.str||'';}).join(' ').replace(/\s+/g,' ').trim();
        if(pageText) pageTexts.push('[Page '+pageNo+']\n'+pageText); else emptyPages.push(pageNo);
      }
      text=pageTexts.join('\n\n');
      if(!text.trim()&&!options.allowScanned) throw new Error('This PDF appears to contain scanned pages without selectable text. Save it as a searchable/OCR PDF or upload the relevant pages as images.');
    } else if(ext==='docx') {
      if(!window.mammoth) await loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js');
      var extracted=await window.mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});
      text=extracted.value||'';
    } else if(ext==='pptx') {
      if(!window.JSZip) await loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
      if(!window.JSZip) throw new Error('The PowerPoint reader could not be loaded. Check your connection and try again.');
      var deck=await window.JSZip.loadAsync(await file.arrayBuffer());
      var slideFiles=Object.keys(deck.files).filter(function(path){return /^ppt\/slides\/slide\d+\.xml$/.test(path);}).sort(function(a,b){return Number(a.match(/slide(\d+)/)[1])-Number(b.match(/slide(\d+)/)[1]);});
      var slideTexts=[];
      for(var slideIndex=0;slideIndex<slideFiles.length;slideIndex++){
        var slideXml=await deck.files[slideFiles[slideIndex]].async('text');
        var slideDoc=new DOMParser().parseFromString(slideXml,'application/xml');
        if(slideDoc.getElementsByTagName('parsererror').length) throw new Error('This PowerPoint file is damaged or could not be read.');
        var textNodes=Array.from(slideDoc.getElementsByTagName('a:t'));
        var slideText=textNodes.map(function(node){return node.textContent||'';}).join(' ').replace(/\s+/g,' ').trim();
        if(slideText) slideTexts.push('[Slide '+(slideIndex+1)+']\n'+slideText);
      }
      pageCount=slideFiles.length;
      text=slideTexts.join('\n\n');
      if(!text.trim()) throw new Error('No readable slide text was found in this PowerPoint. If the slides are image-only, upload them as images.');
    } else throw new Error('Supported files: PDF, PPTX, DOCX, TXT, MD and CSV. Legacy DOC files are not supported; save them as DOCX. Upload images using Add an image.');
    text=text.trim();
    if(!text.replace(/\s/g,'').length && ext!=='pdf') throw new Error('I could not recognise readable text in this file. Try a clearer copy or upload the pages as images.');
    var truncated = text.length > maxChars;
    if(truncated) text=text.slice(0,maxChars);
    var mime=file.type||({pdf:'application/pdf',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain',md:'text/markdown',csv:'text/csv'}[ext]||'application/octet-stream');
    var dataUrl='';
    if(!options.skipDataUrl) dataUrl=await new Promise(function(resolve,reject) {
      var reader=new FileReader();reader.onload=function(){resolve(String(reader.result||''));};
      reader.onerror=function(){reject(new Error('Could not prepare this file for secure chat storage. Please try again.'));};
      reader.readAsDataURL(file);
    });
    if(dataUrl.indexOf('data:application/octet-stream;')===0&&mime!=='application/octet-stream') dataUrl=dataUrl.replace('data:application/octet-stream;','data:'+mime+';');
    return {name:name,text:text,data:dataUrl,mime:mime,size:file.size,truncated:truncated,emptyPages:emptyPages,pageCount:pageCount,extractedChars:text.length};
  }
  function clearDocument() {
    pendingDocument=null;
    var label=$('filePreviewLabel');if(label)label.remove();
    if(!pendingImage){preview.hidden=true;previewImg.removeAttribute('src');previewImg.hidden=false;}
  }
  uploadInput.addEventListener('change',async function() {
    var file=uploadInput.files&&uploadInput.files[0];uploadInput.value='';if(!file)return;
    note('Reading '+file.name+'…');
    try {
      if(file.type&&file.type.indexOf('image/')===0) {
        pendingImage=await compressImage(file);previewImg.src=pendingImage;previewImg.hidden=false;preview.hidden=false;
      } else {
        pendingDocument=await readUploadedDocument(file);preview.hidden=false;previewImg.hidden=true;
        var old=$('filePreviewLabel');if(old)old.remove();
        var label=el('div','aix-file-label');label.id='filePreviewLabel';label.textContent='📄 '+pendingDocument.name;
        var small=el('small',null,pendingDocument.text?'Ready to send · '+pendingDocument.extractedChars.toLocaleString()+' characters extracted':'Ready to send');label.appendChild(small);
        if(pendingDocument.truncated){
          var truncation=el('small','aix-file-warning','Only the first 60,000 characters were extracted. The rest of this file will not be included.');
          label.appendChild(truncation);
        }
        if(pendingDocument.emptyPages&&pendingDocument.emptyPages.length){
          var scanWarning=el('small','aix-file-warning',pendingDocument.emptyPages.length+' image-only PDF page(s) were not extracted: '+pendingDocument.emptyPages.slice(0,12).join(', ')+(pendingDocument.emptyPages.length>12?'…':'')+'. Upload those pages as images for PRIME AI to read them.');
          label.appendChild(scanWarning);
        }
        preview.insertBefore(label,preview.querySelector('button'));
        preview.querySelector('button').textContent='Remove file';
      }
      note('');chatInput.focus();
    } catch(error) {note(error.message||'Could not read that file.');}
  });

  // ---------- photo questions ----------
  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.hidden = true;
  document.body.appendChild(fileInput);

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) return reject(new Error('Please choose an image.'));
      if (file.size > 20 * 1024 * 1024) return reject(new Error('That image is too large.'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        function make(max, q) {
          var sc = Math.min(1, max / Math.max(img.width, img.height));
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * sc);
          c.height = Math.round(img.height * sc);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          return c.toDataURL('image/jpeg', q);
        }
        var out = make(1280, 0.8);
        if (out.length > 1800000) out = make(1024, 0.6);
        if (out.length > 2000000) return reject(new Error('That image is still too big. Try a closer crop.'));
        resolve(out);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Couldn't read that image. Try a JPG, PNG or a screenshot."));
      };
      img.src = url;
    });
  }
  function clearPhoto() {
    pendingImage = null;
    preview.hidden = true;
    previewImg.removeAttribute('src');
  }
  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!f) return;
    compressImage(f).then(function (data) {
      pendingImage = data;
      previewImg.src = data;
      preview.hidden = false;
      chatInput.placeholder = 'Add a note about the photo (optional)';
      chatInput.focus();
    }, function (e) { note(e.message); });
  });
  $('removePhoto').addEventListener('click', function(){ clearPhoto(); clearDocument(); previewImg.hidden=false; preview.querySelector('button').textContent='Remove photo'; });

  // ---------- voice input ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, listening = false, voiceBase = '';

  var voiceButton = $('voiceInput');
  var voiceFinalText = '';
  var voiceInterimText = '';
  function updateVoiceComposer() {
    var prefix = voiceBase ? voiceBase + (voiceFinalText || voiceInterimText ? ' ' : '') : '';
    chatInput.value = prefix + voiceFinalText + voiceInterimText;
    autosize();
    chatInput.focus();
  }
  var voiceChip = { click: function () {
    if (!SR) { note('Voice typing is not supported in this browser. Try Chrome and allow microphone access.'); return; }
    if (listening && rec) { rec.stop(); return; }
    try {
      rec = new SR();
      rec.lang = navigator.language || 'en-NG';
      rec.interimResults = true;
      rec.continuous = true;
      voiceBase = chatInput.value.trim();
      voiceFinalText = '';
      voiceInterimText = '';
      rec.onstart = function () {
        listening = true;
        voiceButton.classList.add('is-recording');
        voiceButton.setAttribute('aria-pressed', 'true');
        voiceButton.setAttribute('aria-label', 'Stop voice recording');
        voiceButton.title = 'Tap to stop recording';
        voiceButton.textContent = '■';
        note('Recording… your words will appear here. Tap the record button to stop.');
      };
      rec.onresult = function (event) {
        voiceInterimText = '';
        for (var k = event.resultIndex || 0; k < event.results.length; k++) {
          var spoken = event.results[k][0] && event.results[k][0].transcript || '';
          if (event.results[k].isFinal) voiceFinalText += spoken + ' ';
          else voiceInterimText += spoken;
        }
        updateVoiceComposer();
      };
      rec.onerror = function (event) {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') note('Microphone access is blocked. Allow it in your browser settings.');
        else if (event.error !== 'no-speech' && event.error !== 'aborted') note('Voice recording stopped. Your captured words are still in the message box.');
      };
      rec.onend = function () {
        listening = false;
        voiceInterimText = '';
        voiceButton.classList.remove('is-recording');
        voiceButton.setAttribute('aria-pressed', 'false');
        voiceButton.setAttribute('aria-label', 'Record voice message');
        voiceButton.title = 'Record voice message';
        voiceButton.textContent = '🎙';
        if (voiceFinalText.trim()) {
          chatInput.value = (voiceBase ? voiceBase + ' ' : '') + voiceFinalText.trim();
          autosize();
          note('Recording stopped. Review your text, then tap Send.');
        } else if (!voiceButton.dataset.failed) {
          note('No speech was captured. Tap the microphone and try again.');
        }
        voiceButton.dataset.failed = '';
        chatInput.focus();
      };
      rec.start();
    } catch (error) {
      listening = false;
      note('Could not start recording. Check microphone permission and try again.');
    }
  }};
  if (voiceButton) voiceButton.addEventListener('click', function () { menuClose(); voiceChip.click(); });
  if (!SR && voiceButton) voiceButton.hidden = true;

  // Separate automatic, hands-free conversation mode. Dictation remains a different control.
  var voiceModeBtn = $('voiceModeBtn');
  var voiceModeActive = false, voiceModeRecognition = null;
  var voiceOverlay = document.createElement('div');
  voiceOverlay.className = 'prime-voice-overlay';
  voiceOverlay.hidden = true;
  voiceOverlay.innerHTML = '<div class="prime-voice-panel"><button type="button" class="prime-voice-close" aria-label="Close voice conversation">×</button><div class="prime-voice-orb"><span></span></div><h2>PRIME Voice Conversation</h2><p class="prime-voice-status">Starting microphone…</p><div class="prime-voice-actions"><button type="button" class="prime-voice-interrupt">Speak again</button><button type="button" class="prime-voice-end">End conversation</button></div></div>';
  document.body.appendChild(voiceOverlay);
  var voiceStatus = voiceOverlay.querySelector('.prime-voice-status');
  function endVoiceMode() {
    voiceModeActive = false;
    if (voiceModeRecognition) { try { voiceModeRecognition.abort(); } catch (e) {} voiceModeRecognition = null; }
    if (groqVoiceAudio) { try { groqVoiceAudio.pause(); } catch (e) {} }
    if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    groqVoicePlaybackId++;
    voiceOverlay.hidden = true;
    if (voiceModeBtn) voiceModeBtn.setAttribute('aria-pressed', 'false');
  }
  function listenVoiceTurn() {
    if (!voiceModeActive || busy) return;
    if (!SR) { voiceStatus.textContent = 'Speech recognition is unavailable in this browser.'; return; }
    if (groqVoiceAudio) { try { groqVoiceAudio.pause(); } catch (e) {} groqVoiceAudio = null; }
    if (groqVoiceObjectUrl) { URL.revokeObjectURL(groqVoiceObjectUrl); groqVoiceObjectUrl = null; }
    groqVoicePlaybackId++;
    try {
      var recognition = new SR(); voiceModeRecognition = recognition;
      recognition.lang = navigator.language || 'en-NG';
      recognition.interimResults = false; recognition.continuous = false;
      var voiceTurnSubmitted = false;
      recognition.onstart = function () { voiceStatus.textContent = 'Listening… speak naturally.'; voiceOverlay.classList.add('is-listening'); voiceOverlay.classList.remove('is-speaking'); };
      recognition.onresult = function (event) {
        var transcript = Array.from(event.results || []).map(function (r) { return r[0] && r[0].transcript || ''; }).join(' ').trim();
        if (!transcript) { voiceStatus.textContent = 'I did not catch that. Tap Speak again.'; return; }
        voiceTurnSubmitted = true;
        voiceStatus.textContent = 'Thinking…'; voiceOverlay.classList.remove('is-listening');
        chatInput.value = transcript; autosize(); submit(transcript);
      };
      recognition.onerror = function (event) {
        if (voiceModeActive) voiceStatus.textContent = event.error === 'not-allowed' ? 'Allow microphone access to continue.' : 'Listening stopped. Tap Speak again.';
      };
      recognition.onend = function () {
        var wasCurrentTurn = voiceModeRecognition === recognition;
        if (wasCurrentTurn) voiceModeRecognition = null;
        // Resume after silence, but do not restart a turn that was deliberately replaced.
        if (wasCurrentTurn && voiceModeActive && !voiceTurnSubmitted && !busy) setTimeout(function () {
          if (voiceModeActive && !busy && !voiceModeRecognition && !groqVoiceAudio) listenVoiceTurn();
        }, 500);
      };
      recognition.start();
    } catch (error) { voiceStatus.textContent = 'Could not start microphone. Check browser permissions.'; }
  }
  var groqVoiceAudio = null, groqVoiceObjectUrl = null, groqVoicePlaybackId = 0, lastGroqVoiceAnswer = '';
  function splitSpeechText(value) {
    var clean = String(value || '').replace(/<[^>]*>/g, ' ').replace(/\*\*/g, '').replace(/\*/g, '').replace(/\`/g, '').replace(/\s+/g, ' ').trim();
    var parts = [], remaining = clean;
    while (remaining.length) {
      if (remaining.length <= 195) { parts.push(remaining); break; }
      var cut = remaining.slice(0, 195).lastIndexOf(' ');
      if (cut < 90) cut = 195;
      parts.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    return parts;
  }
  function speakBrowserVoiceFallback(chunks, playbackId) {
    return new Promise(function (resolve, reject) {
      if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
        reject(new Error('Device speech is unavailable in this browser.'));
        return;
      }
      var index = 0;
      function next() {
        if (!voiceModeActive || playbackId !== groqVoicePlaybackId) { resolve(); return; }
        if (index >= chunks.length) { resolve(); return; }
        var utterance = new SpeechSynthesisUtterance(chunks[index++]);
        utterance.lang = navigator.language || 'en-NG';
        utterance.rate = 1;
        utterance.onend = next;
        utterance.onerror = function () { reject(new Error('Device voice playback failed.')); };
        window.speechSynthesis.speak(utterance);
      }
      next();
    });
  }
  async function speakVoiceAnswer(answer) {
    if (!voiceModeActive) return;
    lastGroqVoiceAnswer = String(answer || '');
    if (voiceModeRecognition) { try { voiceModeRecognition.abort(); } catch (e) {} voiceModeRecognition = null; }
    var playbackId = ++groqVoicePlaybackId;
    if (groqVoiceAudio) { try { groqVoiceAudio.pause(); } catch (e) {} }
    if (groqVoiceObjectUrl) { URL.revokeObjectURL(groqVoiceObjectUrl); groqVoiceObjectUrl = null; }
    var chunks = splitSpeechText(answer);
    if (!chunks.length) { if (voiceModeActive) listenVoiceTurn(); return; }
    voiceStatus.textContent = 'PRIME is speaking…';
    voiceOverlay.classList.add('is-speaking'); voiceOverlay.classList.remove('is-listening');
    try {
      var token = await getToken();
      if (!token) throw new Error('Your session has expired. Sign in again.');
      for (var i = 0; i < chunks.length; i++) {
        if (!voiceModeActive || playbackId !== groqVoicePlaybackId) return;
        var response = await fetch('/api/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ action: 'speech', text: chunks[i], voice: 'hannah' })
        });
        if (!response.ok) {
          var detail = await response.json().catch(function () { return {}; });
          throw new Error(detail.error || ('Groq voice request failed (' + response.status + '). Please try again.'));
        }
        var blob = await response.blob();
        if (!voiceModeActive || playbackId !== groqVoicePlaybackId) return;
        groqVoiceObjectUrl = URL.createObjectURL(blob);
        groqVoiceAudio = new Audio(groqVoiceObjectUrl);
        groqVoiceAudio.preload = 'auto';
        await new Promise(function (resolve, reject) {
          groqVoiceAudio.onended = resolve;
          groqVoiceAudio.onerror = function () { reject(new Error('Audio playback failed.')); };
          groqVoiceAudio.play().catch(reject);
        });
        URL.revokeObjectURL(groqVoiceObjectUrl); groqVoiceObjectUrl = null; groqVoiceAudio = null;
      }
      if (voiceModeActive && playbackId === groqVoicePlaybackId) setTimeout(function () {
        if (voiceModeActive && !busy && playbackId === groqVoicePlaybackId) listenVoiceTurn();
      }, 250);
    } catch (error) {
      if (groqVoiceAudio) { try { groqVoiceAudio.pause(); } catch (e) {} groqVoiceAudio = null; }
      if (groqVoiceObjectUrl) { URL.revokeObjectURL(groqVoiceObjectUrl); groqVoiceObjectUrl = null; }
      if (voiceModeActive && playbackId === groqVoicePlaybackId && 'speechSynthesis' in window) {
        try {
          voiceStatus.textContent = 'Groq voice is unavailable. Switching to your device voice…';
          await speakBrowserVoiceFallback(chunks, playbackId);
          if (voiceModeActive && !busy && playbackId === groqVoicePlaybackId) listenVoiceTurn();
          return;
        } catch (fallbackError) { error = fallbackError; }
      }
      if (voiceModeActive && playbackId === groqVoicePlaybackId) {
        voiceStatus.textContent = error.message || 'Voice playback failed. Tap Speak again.';
        voiceOverlay.classList.remove('is-speaking');
      }
    }
  }
  function startVoiceMode() {
    if (!SR) {
      note('Automatic voice conversation needs microphone speech recognition. Open PRIME CBT in Chrome and allow microphone access.'); return;
    }
    voiceModeActive = true; voiceOverlay.hidden = false;
    voiceModeBtn.setAttribute('aria-pressed', 'true');
    listenVoiceTurn();
  }
  if (voiceModeBtn) voiceModeBtn.addEventListener('click', function () {
    menuClose();
    if (voiceModeActive) endVoiceMode(); else startVoiceMode();
  });
  voiceOverlay.querySelector('.prime-voice-close').addEventListener('click', endVoiceMode);
  voiceOverlay.querySelector('.prime-voice-end').addEventListener('click', endVoiceMode);
  voiceOverlay.querySelector('.prime-voice-interrupt').addEventListener('click', function () {
    if (!voiceModeActive) return;
    if (groqVoiceAudio) { try { groqVoiceAudio.pause(); } catch (e) {} groqVoiceAudio = null; }
    if (groqVoiceObjectUrl) { URL.revokeObjectURL(groqVoiceObjectUrl); groqVoiceObjectUrl = null; }
    if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    groqVoicePlaybackId++;
    if (voiceModeRecognition) { try { voiceModeRecognition.abort(); } catch (e) {} voiceModeRecognition = null; }
    if (lastGroqVoiceAnswer) speakVoiceAnswer(lastGroqVoiceAnswer);
    else listenVoiceTurn();
  });

  // ---------- study tools: summaries and flashcards ----------
  var modal = el('div', 'aix-modal');
  modal.hidden = true;
  modal.innerHTML =
    '<div class="aix-panel" role="dialog" aria-label="Summaries and flashcards">' +
    '<div class="aix-ph"><strong>Summaries and flashcards</strong><button type="button" class="aix-x" aria-label="Close">&times;</button></div>' +
    '<input class="aix-search" type="search" placeholder="Search your materials">' +
    '<select class="aix-select" size="6" aria-label="Choose a material"></select>' +
    '<div class="aix-row"><button type="button" class="aix-go" data-a="summary">Summarise</button><button type="button" class="aix-go" data-a="flashcards">Flashcards</button></div>' +
    '<div class="aix-out" aria-live="polite"></div></div>';
  document.body.appendChild(modal);

  var mSearch = modal.querySelector('.aix-search');
  var mSelect = modal.querySelector('.aix-select');
  var mOut = modal.querySelector('.aix-out');
  var mGo = modal.querySelectorAll('.aix-go');
  var materials = [], materialsLoaded = false;

  function closeTools() { modal.hidden = true; }
  modal.querySelector('.aix-x').addEventListener('click', closeTools);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeTools(); });

  function fillOptions() {
    var q = mSearch.value.trim().toLowerCase();
    mSelect.innerHTML = '';
    materials.filter(function (m) {
      return !q || ((m.title || '') + ' ' + (m.course || '') + ' ' + (m.topic || '')).toLowerCase().indexOf(q) > -1;
    }).slice(0, 200).forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.id;
      o.textContent = (m.course ? m.course + ' - ' : '') + (m.title || 'Untitled');
      mSelect.appendChild(o);
    });
  }
  mSearch.addEventListener('input', fillOptions);

  async function openTools() {
    modal.hidden = false;
    if (materialsLoaded) return;
    mOut.textContent = 'Loading your materials...';
    try {
      var r = await sb.from('materials').select('id,title,course,topic,file_url,file_type,material_type').order('created_at', { ascending: false }).limit(300);
      if (r.error) throw r.error;
      materials = (r.data || []).filter(function (m) { return /\.(pdf|pptx|docx|txt)(\?|#|$)/i.test(m.file_url || '') || /^(pdf|pptx|docx|txt)$/i.test(m.file_type || m.material_type || ''); });
      materialsLoaded = true;
      mOut.textContent = materials.length ? 'Pick a material, then choose Summarise or Flashcards.' : 'No materials are available yet.';
    } catch (e) {
      mOut.textContent = "Couldn't load materials. Check your connection and try again.";
    }
    fillOptions();
  }

  function setGo(disabled) { mGo.forEach(function (b) { b.disabled = disabled; }); }

  mGo.forEach(function (b) {
    b.addEventListener('click', async function () {
      var id = mSelect.value;
      var action = b.getAttribute('data-a');
      if (!id) { mOut.textContent = 'Choose a material first.'; return; }
      var title = mSelect.options[mSelect.selectedIndex].textContent;
      mOut.textContent = 'Working on it. This can take up to a minute...';
      setGo(true);
      try {
        var token = await getToken();
        if (!token) { window.location.replace('/auth.html?mode=login'); return; }
        var res = await fetch('/api/study-tools', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
          body: JSON.stringify({ action: action, material_id: id })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || 'Something went wrong (' + res.status + ').');
        if (action === 'summary') showSummary(data, title); else showCards(data.cards, data.clipped);
      } catch (e) {
        mOut.textContent = e.message || 'Something went wrong. Please try again.';
      } finally { setGo(false); }
    });
  });

  function showSummary(d, title) {
    var md = d.summary;
    if (d.key_points && d.key_points.length) md += '\n\n#### Key points\n' + d.key_points.map(function (p) { return '- ' + p; }).join('\n');
    if (d.likely_questions && d.likely_questions.length) md += '\n\n#### Likely exam questions\n' + d.likely_questions.map(function (q, i) { return (i + 1) + '. ' + q; }).join('\n');
    mOut.innerHTML = renderMarkdown(md);
    if (d.clipped) mOut.appendChild(el('p', 'aix-hint', 'This PDF is long, so only the first part was used.'));
    var ask = el('button', 'aix-go', 'Ask the assistant about this');
    ask.type = 'button';
    ask.style.marginTop = '12px';
    ask.addEventListener('click', function () {
      closeTools();
      chatInput.value = 'I just read the summary of "' + title + '". Quiz me on it, one question at a time.';
      autosize();
      chatInput.focus();
    });
    mOut.appendChild(ask);
  }

  function showCards(cards, clipped) {
    var deck = cards.slice(), i = 0, flipped = false;
    mOut.innerHTML = '';
    var card = el('div', 'aix-card');
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    var counter = el('span');
    var prev = el('button', null, 'Back');
    var next = el('button', null, 'Next');
    var shuffle = el('button', null, 'Shuffle');
    [prev, next, shuffle].forEach(function (b) { b.type = 'button'; });
    var ctl = el('div', 'aix-cc');
    ctl.appendChild(prev); ctl.appendChild(counter); ctl.appendChild(shuffle); ctl.appendChild(next);
    mOut.appendChild(card);
    mOut.appendChild(ctl);
    mOut.appendChild(el('p', 'aix-hint', 'Tap the card to flip it.' + (clipped ? ' Only the first part of this long PDF was used.' : '')));
    function draw() {
      card.classList.toggle('back', flipped);
      card.innerHTML = renderMarkdown(flipped ? deck[i].back : deck[i].front);
      counter.textContent = (i + 1) + ' / ' + deck.length;
    }
    function flip() { flipped = !flipped; draw(); }
    card.addEventListener('click', flip);
    card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    prev.addEventListener('click', function () { i = (i - 1 + deck.length) % deck.length; flipped = false; draw(); });
    next.addEventListener('click', function () { i = (i + 1) % deck.length; flipped = false; draw(); });
    shuffle.addEventListener('click', function () {
      for (var k = deck.length - 1; k > 0; k--) {
        var j = Math.floor(Math.random() * (k + 1)), t = deck[k]; deck[k] = deck[j]; deck[j] = t;
      }
      i = 0; flipped = false; draw();
    });
    draw();
  }

  // ---------- events ----------
  chatForm.addEventListener('submit', function (e) { e.preventDefault(); submit(chatInput.value); });

  sendBtn.addEventListener('click', function () {
    if (busy) { if (controller) controller.abort('user-stop'); }
    else chatForm.requestSubmit();
  });

  chatInput.addEventListener('input', autosize);
  chatInput.addEventListener('keydown', function (e) {
    // Desktop: Enter sends, Shift+Enter = new line. Touch keyboards: Enter = new line.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(pointer: fine)').matches) {
      e.preventDefault();
      if (!busy) chatForm.requestSubmit();
    }
  });

  newChatBtn.addEventListener('click', newChat);

  function syncOnline() { offlineBanner.hidden = navigator.onLine; }
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  syncOnline();

  // ---------- start: check login, load the saved chat, then handle deep links ----------
  (async function init() {
    var ask = '';
    var pdfHandoff = null;
    try {
      var s = await sb.auth.getSession();
      if (!s.data.session) { window.location.replace('/auth.html?mode=login'); return; }
      userId = s.data.session.user.id;
      // All implemented AI assistant features are enabled for every signed-in student.
      sb.auth.onAuthStateChange(function (event) {
        if (event === 'SIGNED_OUT') window.location.replace('/auth.html?mode=login');
      });
      await loadHistory();
    } finally {
      loading = false;
    }
    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('from') === 'pdf-reader') {
        var rawHandoff = sessionStorage.getItem('prime_pdf_tutor_handoff_v1');
        if (rawHandoff) pdfHandoff = JSON.parse(rawHandoff);
        sessionStorage.removeItem('prime_pdf_tutor_handoff_v1');
      } else {
        ask = (params.get('ask') || '').slice(0, 1000);
      }
      if (ask || params.has('from')) window.history.replaceState(null, '', window.location.pathname);
    } catch (e) { ask = ''; pdfHandoff = null; }
    if (pdfHandoff && typeof pdfHandoff.question === 'string' && pdfHandoff.question.trim()) {
      var contextPrompt = 'Please solve this academic question step by step using PRIME AI Tutor. Use the supplied PDF page as source context, explain the method and formulas, show all calculations and give the final answer. If the source is unclear, tell me what cannot be read.\n\nMaterial: ' + String(pdfHandoff.material_title || 'Course material').slice(0, 300) +
        (pdfHandoff.course ? '\nCourse: ' + String(pdfHandoff.course).slice(0, 120) : '') +
        '\nPage: ' + (Number(pdfHandoff.page) || 1) + '\n\nSTUDENT QUESTION:\n' + pdfHandoff.question.slice(0, 2000) +
        (pdfHandoff.page_text ? '\n\nSOURCE MATERIAL CONTEXT (from the open PDF page):\n' + String(pdfHandoff.page_text).slice(0, 12000) : '');
      submit(contextPrompt, { documentContext: true, image: typeof pdfHandoff.image === 'string' ? pdfHandoff.image : null });
    } else if (ask) {
      submit(ask);
    }
  })();
  // Sequentially extract every selected PDF and ask Groq for a detailed explanation.
  window.PRIMEAI.explainCourseMaterials = async function(options) {
    options=options||{};var courseName=String(options.course||'Selected course'),levelName=String(options.level||'');
    var files=Array.isArray(options.materials)?options.materials:[],topicNames=Array.isArray(options.topics)?options.topics:[];
    var courseCode=String(options.courseCode||'').trim().toUpperCase();
    var courseId=String(options.courseId||'').trim();
    var courseTitle=String(options.courseTitle||courseName).trim();
    if(!files.length&&!topicNames.length)throw new Error('Select at least one PDF or topic.');
    if(busy||loading)throw new Error('Please wait until the current AI response finishes.');
    await newChat();
    activeCourseContext={course_id:courseId,course_code:courseCode,course_title:courseTitle,academic_level:levelName};
    showIntro(false);var completed=0;
    var usageReservationId=crypto.randomUUID();
    function courseExplainerUsageIsTracked(){
      var latest=history.slice().reverse().find(function(item){return item.courseExplainer;});
      return !latest || latest.usageReservationTracked !== false;
    }
    async function settleUsage(success){
      if(!courseExplainerUsageIsTracked())return;
      var usageToken=await getToken();
      if(!usageToken)throw new Error('Your session expired before the explanation could be completed.');
      var settleResponse=await fetch('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+usageToken},body:JSON.stringify({action:'finish_usage_reservation',usage_reservation_id:usageReservationId,success:success===true}),signal:AbortSignal.timeout(8000)});
      var settleBody=await settleResponse.json().catch(function(){return {};});
      if(!settleResponse.ok||settleBody.ok!==true)throw new Error(settleBody.error||'Could not finalise the AI usage reservation.');
    }
    try{
    for(var fileIndex=0;fileIndex<files.length;fileIndex++){
      var material=files[fileIndex];if(!material.file_url)throw new Error('The PDF "'+(material.title||'Untitled')+'" has no file link.');
      note('Opening PDF '+(fileIndex+1)+' of '+files.length+': '+(material.title||'Untitled')+'…');
      var response;try{response=await fetch(material.file_url,{credentials:'omit',signal:AbortSignal.timeout(45000)});}catch(e){throw new Error('Could not download "'+(material.title||'this PDF')+'". Check its file link or connection.');}
      if(!response.ok)throw new Error('Could not open "'+(material.title||'this PDF')+'" (HTTP '+response.status+').');
      var blob=await response.blob();if(!blob.size||blob.size>12*1024*1024)throw new Error('"' +(material.title||'This PDF')+'" is empty or larger than the 12 MB reading limit.');
      var safeName=(material.title||'Course material').replace(/[^a-z0-9 _.-]/gi,'_')+'.pdf';
      var parsed=await readUploadedDocument(new File([blob],safeName,{type:'application/pdf'}),{maxChars:1000000,skipDataUrl:true,allowScanned:true});
      var pages=parsed.text.split(/(?=\[Page \d+\])/g).filter(function(p){return p.trim();});
      if((!pages.length||parsed.text.length<80)&&!parsed.emptyPages.length)throw new Error('No readable text was found in "'+(material.title||'this PDF')+'".');
      if(parsed.truncated)throw new Error('"'+(material.title||'This PDF')+'" contains more than 1 million characters. Split it into smaller PDFs so every page can be explained without truncation.');
      var chunks=[],current='';pages.forEach(function(page){if(current&&current.length+page.length>13500){chunks.push(current);current='';}if(page.length>13500){var rest=page;while(rest.length>13500){var cut=rest.lastIndexOf(' ',13500);if(cut<8000)cut=13500;chunks.push((current?current+'\n':'')+rest.slice(0,cut));current='';rest=rest.slice(cut);}current+=(current?'\n':'')+rest;}else current+=(current?'\n\n':'')+page;});if(current.trim())chunks.push(current);
      for(var part=0;part<chunks.length;part++){
        note('Explaining PDF '+(fileIndex+1)+' of '+files.length+' · section '+(part+1)+' of '+chunks.length+'…');
        var prompt='Teach me this course material in detail. Course: '+courseName+' ('+levelName+' Level). PDF '+(fileIndex+1)+' of '+files.length+': '+(material.title||'Untitled')+'. Section '+(part+1)+' of '+chunks.length+'. Explain every important idea step by step in clear university-student language. Define technical terms, unpack formulas and calculations, explain examples and diagrams when their text is available, show worked examples where useful, identify common misunderstandings, and cite the page numbers shown in the source. Use only the supplied source; do not invent missing details. If more sections follow, bridge to the next section.\n\nSOURCE TEXT:\n'+chunks[part];
        if(!await submit(prompt,{learningMode:true,documentContext:true,courseExplainer:true,usageReservationId:usageReservationId}))throw new Error('The explanation stopped while processing "'+(material.title||'this PDF')+'". Retry to continue.');
      }
      // Scanned/image-only pages are rendered one at a time and sent through Groq vision.
      if(parsed.emptyPages&&parsed.emptyPages.length){
        if(!window.pdfjsLib)await loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
        window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        var scanPdf=await window.pdfjsLib.getDocument({data:await blob.arrayBuffer()}).promise;
        for(var scanIndex=0;scanIndex<parsed.emptyPages.length;scanIndex++){
          var pageNo=parsed.emptyPages[scanIndex],scanPage=await scanPdf.getPage(pageNo),baseViewport=scanPage.getViewport({scale:1});
          var scale=Math.min(1.25,1350/Math.max(baseViewport.width,baseViewport.height)),viewport=scanPage.getViewport({scale});
          var canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
          var context=canvas.getContext('2d');await scanPage.render({canvasContext:context,viewport:viewport}).promise;
          var pageImage=canvas.toDataURL('image/jpeg',0.64);
          if(pageImage.length>2300000){
            var smaller=scanPage.getViewport({scale:Math.min(0.75,950/Math.max(baseViewport.width,baseViewport.height))});
            canvas.width=Math.ceil(smaller.width);canvas.height=Math.ceil(smaller.height);
            await scanPage.render({canvasContext:canvas.getContext('2d'),viewport:smaller}).promise;
            pageImage=canvas.toDataURL('image/jpeg',0.5);
          }
          canvas.width=0;canvas.height=0;
          if(pageImage.length>2450000)throw new Error('Scanned page '+pageNo+' in "'+(material.title||'this PDF')+'" is too large to send safely. Split the PDF or upload a lower-resolution copy.');
          note('Reading scanned page '+pageNo+' of '+(parsed.pageCount||'?')+' in PDF '+(fileIndex+1)+' of '+files.length+'…');
          var scanPrompt='This is scanned page '+pageNo+' of the course PDF "'+(material.title||'Untitled')+'" for '+courseName+' ('+levelName+' Level). Read all visible text, formulas, tables and diagrams carefully, then teach the page in detail. Explain concepts step by step, define terms, work through visible calculations, and state clearly if any part is unreadable. Do not invent missing content.';
          if(!await submit(scanPrompt,{learningMode:true,documentContext:true,courseExplainer:true,usageReservationId:usageReservationId,image:pageImage}))throw new Error('Groq could not finish explaining scanned page '+pageNo+' of "'+(material.title||'this PDF')+'".');
        }
      }
      completed++;
    }
    if(topicNames.length){note('Explaining '+topicNames.length+' selected topics…');var tp='Teach these selected topics for '+courseName+' ('+levelName+' Level), one at a time, with definitions, step-by-step explanations, relevant formulas, worked examples, applications and a recap. Topics: '+topicNames.join('; ')+'. Connect them to the PDFs explained earlier where relevant.';if(!await submit(tp,{learningMode:true,documentContext:true,courseExplainer:true,usageReservationId:usageReservationId}))throw new Error('The topic explanation did not finish. Please retry.');}
    note('Finished explaining '+completed+' PDF'+(completed===1?'':'s')+(topicNames.length?' and '+topicNames.length+' topic'+(topicNames.length===1?'':'s'):'')+'. Ask follow-up questions below.');
    await settleUsage(true);
    return {completedPdfs:completed,completedTopics:topicNames.length};
    }catch(explainerError){
      try{await settleUsage(false);}catch(settleError){console.warn('PRIME course explanation reservation release skipped:',settleError&&settleError.message);}
      throw explainerError;
    }
  };

})();
