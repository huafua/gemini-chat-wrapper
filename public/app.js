// 應用程式狀態
let token = localStorage.getItem('token');
let currentUser = JSON.parse(localStorage.getItem('user') || 'null');
let currentSessionId = null;
let socket = null;
let isRegisterMode = false;

// DOM 元素
const authContainer = document.getElementById('auth-container');
const appContainer = document.getElementById('app-container');
const authForm = document.getElementById('auth-form');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authError = document.getElementById('auth-error');
const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');

const currentUserNameEl = document.getElementById('current-user-name');
const logoutBtn = document.getElementById('logout-btn');
const sessionListEl = document.getElementById('session-list');
const newChatBtn = document.getElementById('new-chat-btn');
const chatTitleEl = document.getElementById('chat-title');
const processStatusEl = document.getElementById('process-status');
const messagesContainer = document.getElementById('messages-container');
const emptyState = document.getElementById('empty-state');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');

// 自訂 Modal 元素
const modalNewChat = document.getElementById('modal-new-chat');
const formNewChat = document.getElementById('form-new-chat');
const newChatTitleInput = document.getElementById('new-chat-title');

const modalConfirm = document.getElementById('modal-confirm');
const confirmTitle = document.getElementById('confirm-title');
const confirmMessage = document.getElementById('confirm-message');
const confirmOkBtn = document.getElementById('confirm-ok-btn');
const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
let confirmCallback = null;

const modalAlert = document.getElementById('modal-alert');
const alertTitle = document.getElementById('alert-title');
const alertMessage = document.getElementById('alert-message');
const alertOkBtn = document.getElementById('alert-ok-btn');

// 大模型選單與修改密碼 DOM
const modelSelect = document.getElementById('model-select');
const changePwdBtn = document.getElementById('change-pwd-btn');
const modalChangePassword = document.getElementById('modal-change-password');
const formChangePassword = document.getElementById('form-change-password');
const oldPasswordInput = document.getElementById('old-password');
const newPasswordInput = document.getElementById('new-password');
const confirmNewPasswordInput = document.getElementById('confirm-new-password');
const changePwdError = document.getElementById('change-pwd-error');

// 初始化
function init() {
  if (token && currentUser) {
    showApp();
  } else {
    showAuth();
  }
}

// 彈窗操作輔助函式
function openModal(modalEl) {
  modalEl.classList.remove('hidden');
}

function closeModal(modalEl) {
  modalEl.classList.add('hidden');
}

function showAlert(message, title = '系統提示') {
  alertTitle.textContent = title;
  alertMessage.textContent = message;
  openModal(modalAlert);
}

alertOkBtn.addEventListener('click', () => closeModal(modalAlert));

function showConfirm(message, onConfirm, title = '確認操作') {
  confirmTitle.textContent = title;
  confirmMessage.textContent = message;
  confirmCallback = onConfirm;
  openModal(modalConfirm);
}

confirmOkBtn.addEventListener('click', () => {
  closeModal(modalConfirm);
  if (confirmCallback) {
    confirmCallback();
    confirmCallback = null;
  }
});

confirmCancelBtn.addEventListener('click', () => {
  closeModal(modalConfirm);
  confirmCallback = null;
});

// 點擊 Modal 外側取消關閉
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && overlay !== authContainer) {
      closeModal(overlay);
    }
  });
});

document.querySelectorAll('.modal-cancel-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const overlay = btn.closest('.modal-overlay');
    if (overlay) closeModal(overlay);
  });
});

// 切換認證分頁
tabLogin.addEventListener('click', () => {
  isRegisterMode = false;
  tabLogin.classList.add('active');
  tabRegister.classList.remove('active');
  authSubmitBtn.textContent = '登入';
  authError.textContent = '';
});

tabRegister.addEventListener('click', () => {
  isRegisterMode = true;
  tabRegister.classList.add('active');
  tabLogin.classList.remove('active');
  authSubmitBtn.textContent = '註冊並登入';
  authError.textContent = '';
});

// 處理登入/註冊表單提交
authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.textContent = '';

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  const endpoint = isRegisterMode ? '/api/auth/register' : '/api/auth/login';

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await res.json();

    if (!res.ok) {
      authError.textContent = data.error || '驗證失敗';
      return;
    }

    token = data.token;
    currentUser = data.user;
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(currentUser));

    usernameInput.value = '';
    passwordInput.value = '';
    showApp();
  } catch (err) {
    authError.textContent = '連線伺服器異常，請稍後再試';
  }
});

// 登出
logoutBtn.addEventListener('click', () => {
  showConfirm('確定要登出當前帳號嗎？', () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    token = null;
    currentUser = null;
    if (socket) socket.disconnect();
    showAuth();
  }, '確認登出');
});

function showAuth() {
  authContainer.classList.remove('hidden');
  appContainer.classList.add('hidden');
}

function showApp() {
  authContainer.classList.add('hidden');
  appContainer.classList.remove('hidden');
  currentUserNameEl.textContent = currentUser.username;

  connectWebSocket();
  loadSessions();
}

// 連線 WebSocket
function connectWebSocket() {
  if (socket) socket.disconnect();

  socket = io({
    auth: { token }
  });

  socket.on('connect', () => {
    console.log('[Socket] 已連線至伺服器');
  });

  socket.on('connect_error', (err) => {
    console.error('[Socket] 連線失敗:', err.message);
    if (err.message.includes('未授權')) {
      logoutBtn.click();
    }
  });

  // 接收 CLI 串流即時文字
  socket.on('cli_output', ({ text }) => {
    appendCliStreamingText(text);
  });

  // 接收進程狀態更新
  socket.on('process_status', ({ status, text }) => {
    processStatusEl.textContent = text;
    processStatusEl.className = `status-badge ${status}`;
    if (status === 'busy') {
      chatInput.disabled = true;
      sendBtn.disabled = true;
    } else {
      chatInput.disabled = false;
      sendBtn.disabled = false;
      chatInput.focus();
    }
  });
}

// 載入會話列表
async function loadSessions() {
  try {
    const res = await fetch('/api/sessions', {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!res.ok) return;

    const sessions = await res.json();
    renderSessionList(sessions);

    if (sessions.length > 0 && !currentSessionId) {
      selectSession(sessions[0].id, sessions[0].title);
    }
  } catch (err) {
    console.error('無法取得會話清單:', err);
  }
}

// 渲染會話清單
function renderSessionList(sessions) {
  sessionListEl.innerHTML = '';

  sessions.forEach(session => {
    const item = document.createElement('div');
    item.className = `session-item ${session.id === currentSessionId ? 'active' : ''}`;
    item.innerHTML = `
      <span class="session-title">${escapeHtml(session.title)}</span>
      <button class="delete-session-btn" title="刪除會話">×</button>
    `;

    item.querySelector('.session-title').addEventListener('click', () => {
      selectSession(session.id, session.title);
    });

    item.querySelector('.delete-session-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      deleteSession(session.id);
    });

    sessionListEl.appendChild(item);
  });
}

// 選擇會話
async function selectSession(sessionId, title) {
  currentSessionId = sessionId;
  chatTitleEl.textContent = title;
  processStatusEl.textContent = '載入中...';
  processStatusEl.className = 'status-badge busy';

  // 刷新側邊欄標示
  document.querySelectorAll('.session-item').forEach(el => el.classList.remove('active'));
  loadSessions();

  // 啟用輸入框
  chatInput.disabled = false;
  sendBtn.disabled = false;
  chatInput.focus();

  // 載入歷史訊息
  await loadMessages(sessionId);

  // 通知後端加入會話
  if (socket && socket.connected) {
    socket.emit('join_session', { sessionId }, (response) => {
      if (response?.error) {
        showAlert(response.error, '進入會話失敗');
      }
    });
  }
}

// 載入歷史訊息
async function loadMessages(sessionId) {
  messagesContainer.innerHTML = '';
  try {
    const res = await fetch(`/api/sessions/${sessionId}/messages`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!res.ok) return;

    const messages = await res.json();
    if (messages.length === 0) {
      messagesContainer.innerHTML = '<div class="empty-state"><div class="empty-illustration">💬</div><p>這個對話目前沒有紀錄，請在下方輸入文字開始與 Gemini CLI 對話。</p></div>';
      return;
    }

    let lastUserPrompt = '';
    messages.forEach(msg => {
      if (msg.role === 'user') {
        lastUserPrompt = msg.content;
        renderMessageBubble(msg.role, msg.content);
      } else {
        const isRaw = isRawMarkdownRequested(lastUserPrompt);
        renderMessageBubble(msg.role, msg.content, { isRaw });
      }
    });

    scrollToBottom();
  } catch (err) {
    console.error('讀取歷史訊息失敗:', err);
  }
}

// 點擊新增對話按鈕 -> 開啟 Modal 彈窗
newChatBtn.addEventListener('click', () => {
  newChatTitleInput.value = '';
  openModal(modalNewChat);
  setTimeout(() => newChatTitleInput.focus(), 100);
});

// 提交新增對話表單
formNewChat.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = newChatTitleInput.value.trim() || '新對話';
  closeModal(modalNewChat);

  try {
    const res = await fetch('/api/sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ title })
    });

    if (!res.ok) return;

    const newSession = await res.json();
    await loadSessions();
    selectSession(newSession.id, newSession.title);
  } catch (err) {
    console.error('建立對話失敗:', err);
    showAlert('建立對話失敗，請稍後再試', '操作失敗');
  }
});

// 刪除對話 (使用 Modal 風格確認視窗)
function deleteSession(sessionId) {
  showConfirm('確定要刪除這個對話及其所有對話紀錄嗎？刪除後無法復原。', async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!res.ok) return;

      if (currentSessionId === sessionId) {
        currentSessionId = null;
        chatTitleEl.textContent = '請選擇對話';
        messagesContainer.innerHTML = '<div class="empty-state"><div class="empty-illustration">💬</div><p>請建立或選擇一個對話</p></div>';
        chatInput.disabled = true;
        sendBtn.disabled = true;
      }

      loadSessions();
    } catch (err) {
      console.error('刪除對話失敗:', err);
      showAlert('刪除對話失敗，請檢查伺服器連線', '錯誤');
    }
  }, '刪除對話確認');
}

// 當前發送的提問是否要求 Markdown 原文本
let currentPromptIsRaw = false;

/**
 * 檢查提問內容是否明確要求提供 Markdown 原本文本
 */
function isRawMarkdownRequested(prompt) {
  if (!prompt) return false;
  const clean = prompt.toLowerCase().replace(/\s+/g, '');
  return clean.includes('markdown源文本') ||
         clean.includes('markdown原始文本') ||
         clean.includes('markdown源码') ||
         clean.includes('markdown源碼') ||
         clean.includes('rawmarkdown') ||
         clean.includes('原始markdown');
}

// 複製文字至剪貼簿
function copyTextToClipboard(text, btnElement) {
  navigator.clipboard.writeText(text).then(() => {
    const originalText = btnElement.textContent;
    btnElement.textContent = '已複製！';
    btnElement.style.opacity = '0.8';
    setTimeout(() => {
      btnElement.textContent = originalText;
      btnElement.style.opacity = '1';
    }, 1500);
  }).catch(err => {
    console.error('複製失敗:', err);
  });
}

// 為渲染後的 pre 區塊加上複製按鈕
function attachCodeCopyButtons(container) {
  const pres = container.querySelectorAll('pre');
  pres.forEach(pre => {
    if (pre.parentElement.classList.contains('pre-wrapper')) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'pre-wrapper';
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);

    const copyBtn = document.createElement('button');
    copyBtn.className = 'btn-copy-code';
    copyBtn.textContent = '複製代碼';
    copyBtn.addEventListener('click', () => {
      const codeText = pre.querySelector('code')?.textContent || pre.textContent;
      copyTextToClipboard(codeText, copyBtn);
    });
    wrapper.appendChild(copyBtn);
  });
}

// 發送訊息
chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = chatInput.value.trim();
  if (!input || !currentSessionId) return;

  // 記錄此輪提問是否要求原始 Markdown
  currentPromptIsRaw = isRawMarkdownRequested(input);

  // 畫面渲染使用者氣泡
  renderMessageBubble('user', input);
  chatInput.value = '';
  scrollToBottom();

  const selectedModel = modelSelect ? modelSelect.value : 'auto';

  // 透過 WebSocket 發送至後端 Gemini CLI (附加使用者選擇的模型)
  socket.emit('send_input', { sessionId: currentSessionId, input, model: selectedModel }, (res) => {
    if (res?.error) {
      showAlert('發送失敗: ' + res.error, '錯誤');
    }
  });
});

// 渲染單個訊息氣泡
function renderMessageBubble(role, content, { isRaw = false } = {}) {
  const row = document.createElement('div');
  row.className = `message-row ${role}`;
  
  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';
  bubble._rawContent = content;
  bubble._isRaw = isRaw;

  if (role === 'user') {
    bubble.textContent = content;
  } else {
    if (isRaw) {
      // 用戶明確要求 Markdown 原文本時，顯示專用代碼盒與複製按鈕
      bubble.innerHTML = `
        <div class="raw-markdown-box">
          <div class="raw-markdown-header">
            <span>Markdown 原始文字</span>
            <button class="btn-copy-raw">複製 Markdown 原始碼</button>
          </div>
          <pre class="raw-markdown-content"><code>${escapeHtml(content)}</code></pre>
        </div>
      `;
      const copyBtn = bubble.querySelector('.btn-copy-raw');
      copyBtn.addEventListener('click', () => copyTextToClipboard(bubble._rawContent, copyBtn));
    } else {
      // 預設情況：將 Markdown 解析並渲染為豐富 HTML
      bubble.classList.add('markdown-body');
      if (window.marked && typeof window.marked.parse === 'function') {
        bubble.innerHTML = window.marked.parse(content);
        attachCodeCopyButtons(bubble);
      } else {
        bubble.textContent = content;
      }
    }
  }

  row.appendChild(bubble);
  messagesContainer.appendChild(row);
  return bubble;
}

// 串流輸出輔助：將文字追加到最後一個 CLI 氣泡，若無則建立新氣泡
function appendCliStreamingText(text) {
  const lastRow = messagesContainer.lastElementChild;
  let bubble;

  if (lastRow && lastRow.classList.contains('cli')) {
    bubble = lastRow.querySelector('.message-bubble');
    bubble._rawContent = (bubble._rawContent || '') + text;
  } else {
    bubble = renderMessageBubble('cli', text, { isRaw: currentPromptIsRaw });
  }

  // 依照模式更新內容
  if (bubble._isRaw) {
    const codeEl = bubble.querySelector('.raw-markdown-content code');
    if (codeEl) {
      codeEl.textContent = bubble._rawContent;
    }
  } else {
    if (window.marked && typeof window.marked.parse === 'function') {
      bubble.innerHTML = window.marked.parse(bubble._rawContent);
      attachCodeCopyButtons(bubble);
    } else {
      bubble.textContent = bubble._rawContent;
    }
  }

  scrollToBottom();
}

function scrollToBottom() {
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

// 大模型選單偏好儲存
if (modelSelect) {
  const savedModel = localStorage.getItem('gemini_model');
  if (savedModel) {
    modelSelect.value = savedModel;
  }
  modelSelect.addEventListener('change', () => {
    localStorage.setItem('gemini_model', modelSelect.value);
  });
}

// 點擊「改密碼」按鈕 -> 開啟修改密碼 Modal
if (changePwdBtn) {
  changePwdBtn.addEventListener('click', () => {
    oldPasswordInput.value = '';
    newPasswordInput.value = '';
    confirmNewPasswordInput.value = '';
    changePwdError.textContent = '';
    openModal(modalChangePassword);
    setTimeout(() => oldPasswordInput.focus(), 100);
  });
}

// 提交修改密碼表單
if (formChangePassword) {
  formChangePassword.addEventListener('submit', async (e) => {
    e.preventDefault();
    changePwdError.textContent = '';

    const oldPassword = oldPasswordInput.value;
    const newPassword = newPasswordInput.value;
    const confirmNewPassword = confirmNewPasswordInput.value;

    if (newPassword !== confirmNewPassword) {
      changePwdError.textContent = '兩次輸入的新密碼不相符';
      return;
    }

    if (newPassword.length < 4) {
      changePwdError.textContent = '新密碼長度至少需 4 個字元';
      return;
    }

    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ oldPassword, newPassword })
      });

      const data = await res.json();

      if (!res.ok) {
        changePwdError.textContent = data.error || '密碼修改失敗';
        return;
      }

      closeModal(modalChangePassword);
      showAlert('密碼已成功修改！請妥善保管新密碼。', '修改成功');
    } catch (err) {
      changePwdError.textContent = '無法連線伺服器，請稍後再試';
    }
  });
}

// 啟動前端
init();
