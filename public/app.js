/**
 * Gemini Local Web Chat - Frontend Application
 */

(() => {
  // DOM Elements
  const sidebar = document.getElementById('sidebar');
  const sidebarOverlay = document.getElementById('sidebar-overlay');
  const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
  const btnNewChat = document.getElementById('btn-new-chat');
  const btnClearChat = document.getElementById('btn-clear-chat');
  const sessionsListEl = document.getElementById('sessions-list');
  const currentChatTitleEl = document.getElementById('current-chat-title');

  const messagesContainer = document.getElementById('messages-container');
  const welcomeScreen = document.getElementById('welcome-screen');
  const messagesListEl = document.getElementById('messages-list');
  const thinkingIndicator = document.getElementById('thinking-indicator');

  const chatForm = document.getElementById('chat-form');
  const messageInput = document.getElementById('message-input');
  const btnSend = document.getElementById('btn-send');
  const toastEl = document.getElementById('toast');

  // Application State
  let currentSessionId = null;
  let sessions = [];
  let isSending = false;

  // Initialize
  init();

  async function init() {
    setupEventListeners();
    await fetchSessions();

    // Auto-load most recent session if available
    if (sessions.length > 0) {
      await loadSession(sessions[0].id);
    } else {
      createNewSession();
    }
  }

  // Event Listeners Setup
  function setupEventListeners() {
    // New Chat
    btnNewChat.addEventListener('click', () => {
      createNewSession();
      closeSidebarOnMobile();
    });

    // Clear Chat view
    btnClearChat.addEventListener('click', () => {
      if (confirm('確定要清空目前視窗並開啟新對話嗎？')) {
        createNewSession();
      }
    });

    // Mobile Sidebar Toggle
    btnToggleSidebar.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      sidebarOverlay.classList.toggle('show');
    });

    sidebarOverlay.addEventListener('click', () => {
      closeSidebarOnMobile();
    });

    // Form Submit
    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      handleSend();
    });

    // Textarea Auto-Resize and Enter-to-Send
    messageInput.addEventListener('input', () => {
      adjustTextareaHeight();
      btnSend.disabled = !messageInput.value.trim() || isSending;
    });

    messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!btnSend.disabled && !isSending) {
          handleSend();
        }
      }
    });

    // Suggestion Cards
    document.querySelectorAll('.suggestion-card').forEach((card) => {
      card.addEventListener('click', () => {
        const prompt = card.getAttribute('data-prompt');
        if (prompt && !isSending) {
          messageInput.value = prompt;
          adjustTextareaHeight();
          btnSend.disabled = false;
          handleSend();
        }
      });
    });
  }

  function adjustTextareaHeight() {
    messageInput.style.height = 'auto';
    const newHeight = Math.min(messageInput.scrollHeight, 200);
    messageInput.style.height = `${newHeight}px`;
  }

  function closeSidebarOnMobile() {
    sidebar.classList.remove('open');
    sidebarOverlay.classList.remove('show');
  }

  // Show Toast
  function showToast(message, isError = false) {
    toastEl.textContent = message;
    toastEl.className = `toast show ${isError ? 'error' : ''}`;
    setTimeout(() => {
      toastEl.classList.remove('show');
    }, 2800);
  }

  // API: Fetch Sessions
  async function fetchSessions() {
    try {
      const res = await fetch('/api/sessions');
      if (!res.ok) throw new Error('無法載入會話清單');
      sessions = await res.json();
      renderSessionsList();
    } catch (err) {
      console.error(err);
      showToast(err.message, true);
    }
  }

  // Render Sessions in Sidebar
  function renderSessionsList() {
    sessionsListEl.innerHTML = '';
    if (sessions.length === 0) {
      sessionsListEl.innerHTML = '<div style="padding: 12px 10px; font-size: 12px; color: var(--text-muted); text-align: center;">尚無對話紀錄</div>';
      return;
    }

    sessions.forEach((s) => {
      const item = document.createElement('div');
      item.className = `session-item ${s.id === currentSessionId ? 'active' : ''}`;
      item.dataset.id = s.id;

      item.innerHTML = `
        <div class="session-info" title="${escapeHtml(s.title)}">
          <span class="session-icon">💬</span>
          <span class="session-title">${escapeHtml(s.title || '新對話')}</span>
        </div>
        <button class="btn-delete-session" title="刪除此對話">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
        </button>
      `;

      // Click to load session
      item.addEventListener('click', (e) => {
        if (e.target.closest('.btn-delete-session')) return;
        loadSession(s.id);
        closeSidebarOnMobile();
      });

      // Delete button
      const deleteBtn = item.querySelector('.btn-delete-session');
      deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteSession(s.id);
      });

      sessionsListEl.appendChild(item);
    });
  }

  // API: Load Session Messages
  async function loadSession(id) {
    if (isSending) return;
    try {
      const res = await fetch(`/api/sessions/${id}`);
      if (!res.ok) throw new Error('會話不存在或已被刪除');
      const session = await res.json();

      currentSessionId = session.id;
      currentChatTitleEl.textContent = session.title || '對話詳情';

      // Re-render sidebar to update active item
      renderSessionsList();

      // Render messages
      messagesListEl.innerHTML = '';
      if (!session.messages || session.messages.length === 0) {
        welcomeScreen.style.display = 'flex';
      } else {
        welcomeScreen.style.display = 'none';
        session.messages.forEach((msg) => {
          appendMessageRow(msg.role, msg.content, msg.timestamp);
        });
      }

      scrollToBottom();
      messageInput.focus();
    } catch (err) {
      console.error(err);
      showToast(err.message, true);
    }
  }

  // Create New Blank Session
  function createNewSession() {
    if (isSending) return;
    currentSessionId = null;
    currentChatTitleEl.textContent = '新對話';
    messagesListEl.innerHTML = '';
    welcomeScreen.style.display = 'flex';
    renderSessionsList();
    messageInput.value = '';
    adjustTextareaHeight();
    btnSend.disabled = true;
    messageInput.focus();
  }

  // API: Delete Session
  async function deleteSession(id) {
    if (!confirm('確定要永久刪除此對話紀錄嗎？')) return;

    try {
      const res = await fetch(`/api/sessions/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('刪除失敗');

      sessions = sessions.filter((s) => s.id !== id);

      if (currentSessionId === id) {
        if (sessions.length > 0) {
          loadSession(sessions[0].id);
        } else {
          createNewSession();
        }
      } else {
        renderSessionsList();
      }

      showToast('對話已刪除');
    } catch (err) {
      console.error(err);
      showToast(err.message, true);
    }
  }

  // Handle Send Message
  async function handleSend() {
    const text = messageInput.value.trim();
    if (!text || isSending) return;

    isSending = true;
    btnSend.disabled = true;
    messageInput.disabled = true;

    // Hide welcome screen
    welcomeScreen.style.display = 'none';

    // Immediately display user message
    const userTimestamp = Date.now();
    appendMessageRow('user', text, userTimestamp);
    scrollToBottom();

    // Clear input
    messageInput.value = '';
    adjustTextareaHeight();

    // Show thinking indicator
    thinkingIndicator.style.display = 'flex';
    scrollToBottom();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: currentSessionId,
          message: text
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '伺服器發生未預期的錯誤');
      }

      // Update state
      currentSessionId = data.sessionId;
      if (data.title) {
        currentChatTitleEl.textContent = data.title;
      }

      // Append assistant message
      appendMessageRow('model', data.reply, Date.now());

      // Refresh session list
      await fetchSessions();
    } catch (err) {
      console.error(err);
      appendMessageRow('model', `⚠️ **發生錯誤**: ${err.message}\n\n請確認本地 Gemini CLI 已正確安裝並登入。`, Date.now());
      showToast(err.message, true);
    } finally {
      thinkingIndicator.style.display = 'none';
      isSending = false;
      messageInput.disabled = false;
      btnSend.disabled = !messageInput.value.trim();
      scrollToBottom();
      messageInput.focus();
    }
  }

  // Append Message Row to UI
  function appendMessageRow(role, content, timestamp) {
    const row = document.createElement('div');
    row.className = `message-row ${role}`;

    const avatar = document.createElement('div');
    avatar.className = `message-avatar ${role === 'user' ? 'avatar-user' : 'avatar-gemini'}`;
    avatar.textContent = role === 'user' ? '你' : '✨';

    const body = document.createElement('div');
    body.className = 'message-body';

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';

    if (role === 'user') {
      bubble.textContent = content; // User text is plain
    } else {
      bubble.innerHTML = renderMarkdown(content); // Gemini text is Markdown
      setupCodeCopyButtons(bubble);
    }

    const meta = document.createElement('div');
    meta.className = 'message-meta';
    meta.innerHTML = `
      <span>${formatTime(timestamp)}</span>
      <button class="btn-copy-message" title="複製完整訊息">複製</button>
    `;

    meta.querySelector('.btn-copy-message').addEventListener('click', () => {
      copyToClipboard(content);
    });

    body.appendChild(bubble);
    body.appendChild(meta);

    row.appendChild(avatar);
    row.appendChild(body);

    messagesListEl.appendChild(row);
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
  }

  function formatTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }

  function copyToClipboard(text, btnElement = null) {
    navigator.clipboard.writeText(text).then(() => {
      if (btnElement) {
        const originalText = btnElement.innerHTML;
        btnElement.textContent = '已複製!';
        setTimeout(() => {
          btnElement.innerHTML = originalText;
        }, 1800);
      } else {
        showToast('已複製到剪貼簿');
      }
    }).catch(() => {
      showToast('複製失敗', true);
    });
  }

  function setupCodeCopyButtons(container) {
    container.querySelectorAll('.btn-copy-code').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pre = btn.closest('.code-block-wrapper').querySelector('pre code');
        if (pre) {
          copyToClipboard(pre.textContent, btn);
        }
      });
    });
  }

  // Lightweight Vanilla Markdown Renderer
  function renderMarkdown(rawText) {
    if (!rawText) return '';

    // Step 1: Extract code blocks to prevent inner parsing
    const codeBlocks = [];
    let text = rawText.replace(/```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g, (match, lang, code) => {
      const id = `__CODE_BLOCK_${codeBlocks.length}__`;
      codeBlocks.push({ lang: lang || 'text', code: code.trimEnd() });
      return id;
    });

    // Step 2: Escape HTML in remaining text
    text = escapeHtml(text);

    // Step 3: Inline code (`code`)
    text = text.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');

    // Step 4: Headers (# to ####)
    text = text.replace(/^#### (.*?)$/gm, '<h4>$1</h4>');
    text = text.replace(/^### (.*?)$/gm, '<h3>$1</h3>');
    text = text.replace(/^## (.*?)$/gm, '<h2>$1</h2>');
    text = text.replace(/^# (.*?)$/gm, '<h1>$1</h1>');

    // Step 5: Bold and Italic
    text = text.replace(/\*\*\*(.*?)\*\*\*/g, '<strong><em>$1</em></strong>');
    text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');

    // Step 6: Blockquotes
    text = text.replace(/^> (.*?)$/gm, '<blockquote>$1</blockquote>');

    // Step 7: Unordered list items (- or *)
    text = text.replace(/^(?:-|\*) (.*?)$/gm, '<li>$1</li>');
    text = text.replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>');
    // Consolidate adjacent <ul> tags
    text = text.replace(/<\/ul>\s*<ul>/g, '');

    // Step 8: Tables
    text = text.replace(/^\|(.+)\|$/gm, (match) => {
      const cells = match.split('|').filter((c, i, a) => i > 0 && i < a.length - 1);
      if (cells.every((c) => /^[\s:-]+$/.test(c))) {
        return '__TABLE_DIVIDER__';
      }
      const rowHtml = cells.map((c) => `<td>${c.trim()}</td>`).join('');
      return `<tr>${rowHtml}</tr>`;
    });
    text = text.replace(/__TABLE_DIVIDER__\r?\n?/g, '');
    text = text.replace(/((?:<tr>[\s\S]*?<\/tr>\s*)+)/g, '<table>$1</table>');

    // Step 9: Paragraphs & Line Breaks
    const paragraphs = text.split(/\n\s*\n/);
    text = paragraphs
      .map((p) => {
        p = p.trim();
        if (!p) return '';
        if (/^<(h[1-4]|ul|ol|table|blockquote)/.test(p)) {
          return p;
        }
        return `<p>${p.replace(/\n/g, '<br>')}</p>`;
      })
      .join('');

    // Step 10: Restore code blocks
    codeBlocks.forEach((item, index) => {
      const placeholder = `__CODE_BLOCK_${index}__`;
      const escapedCode = escapeHtml(item.code);
      const codeHtml = `
        <div class="code-block-wrapper">
          <div class="code-header">
            <span class="code-lang">${escapeHtml(item.lang)}</span>
            <button class="btn-copy-code" type="button">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
              複製
            </button>
          </div>
          <pre><code>${escapedCode}</code></pre>
        </div>
      `;
      text = text.replace(placeholder, codeHtml);
    });

    return text;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
})();
