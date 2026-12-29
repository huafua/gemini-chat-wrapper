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
  const btnRenameCurrent = document.getElementById('btn-rename-current');

  const messagesContainer = document.getElementById('messages-container');
  const welcomeScreen = document.getElementById('welcome-screen');
  const messagesListEl = document.getElementById('messages-list');
  const thinkingIndicator = document.getElementById('thinking-indicator');

  const chatForm = document.getElementById('chat-form');
  const messageInput = document.getElementById('message-input');
  const btnSend = document.getElementById('btn-send');
  const toastEl = document.getElementById('toast');

  const cliSelect = document.getElementById('cli-select');
  const cliStatusBadge = document.getElementById('cli-status-badge');
  const thinkingLabel = document.getElementById('thinking-label');
  const thinkingAvatar = document.getElementById('thinking-avatar');

  // Sidebar User Panel Elements
  const sidebarUserPanel = document.getElementById('sidebar-user-panel');
  const userProfileCard = document.getElementById('user-profile-card');
  const sidebarUsername = document.getElementById('sidebar-username');
  const sidebarUserRole = document.getElementById('sidebar-user-role');
  const userDropdownMenu = document.getElementById('user-dropdown-menu');
  const btnOpenSettings = document.getElementById('btn-open-settings');
  const btnOpenChangePwd = document.getElementById('btn-open-change-pwd');
  const btnLogout = document.getElementById('btn-logout');
  const btnOpenLogin = document.getElementById('btn-open-login');

  const tabBtnTheme = document.getElementById('tab-btn-theme');
  const tabBtnProxy = document.getElementById('tab-btn-proxy');
  const tabBtnUsers = document.getElementById('tab-btn-users');

  const formTheme = document.getElementById('form-theme');

  const modalLogin = document.getElementById('modal-login');
  const formLogin = document.getElementById('form-login');
  const loginUsername = document.getElementById('login-username');
  const loginPassword = document.getElementById('login-password');
  const loginError = document.getElementById('login-error');

  const modalChangePwd = document.getElementById('modal-change-pwd');
  const formChangePwd = document.getElementById('form-change-pwd');
  const pwdOld = document.getElementById('pwd-old');
  const pwdNew = document.getElementById('pwd-new');
  const pwdConfirm = document.getElementById('pwd-confirm');
  const changePwdError = document.getElementById('change-pwd-error');

  const modalAdmin = document.getElementById('modal-admin');
  const formProxy = document.getElementById('form-proxy');
  const proxyEnabled = document.getElementById('proxy-enabled');
  const proxyHttp = document.getElementById('proxy-http');
  const proxyHttps = document.getElementById('proxy-https');
  const proxyNo = document.getElementById('proxy-no');
  const btnTestProxy = document.getElementById('btn-test-proxy');
  const proxyTestResult = document.getElementById('proxy-test-result');

  const formCreateUser = document.getElementById('form-create-user');
  const newUsername = document.getElementById('new-username');
  const newPassword = document.getElementById('new-password');
  const newRole = document.getElementById('new-role');
  const usersTableBody = document.getElementById('users-table-body');

  // Modal Confirm Elements
  const modalConfirm = document.getElementById('modal-confirm');
  const confirmTitle = document.getElementById('confirm-title');
  const confirmMessage = document.getElementById('confirm-message');
  const confirmInputWrapper = document.getElementById('confirm-input-wrapper');
  const confirmInput = document.getElementById('confirm-input');
  const btnConfirmOk = document.getElementById('btn-confirm-ok');
  const btnConfirmCancel = document.getElementById('btn-confirm-cancel');
  const btnConfirmClose = document.getElementById('btn-confirm-close');

  // Application State
  let currentSessionId = null;
  let sessions = [];
  let isSending = false;
  let availableClis = [
    { id: 'gemini', name: 'Gemini CLI', icon: '✨', available: true },
    { id: 'claude', name: 'Claude Code', icon: '🎭', available: true },
    { id: 'copilot', name: 'GitHub Copilot CLI', icon: '🐙', available: true },
    { id: 'opencode', name: 'OpenCode CLI', icon: '💻', available: false }
  ];
  let currentCli = 'gemini';
  let currentUser = null;
  let customNewSessionTitle = null;
  let currentAbortController = null;

  // Initialize
  init();

  async function init() {
    setupEventListeners();
    setupAuthAndAdminEvents();
    await checkAuth();
    await fetchClis();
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
    // CLI Selector Change
    cliSelect.addEventListener('change', () => {
      currentCli = cliSelect.value;
      updateCliStatusBadge();
      showToast(`已切換至 ${getSelectedCliName()}`);
    });

    // New Chat
    btnNewChat.addEventListener('click', () => {
      createNewSession();
      closeSidebarOnMobile();
    });

    // Clear Chat view
    btnClearChat.addEventListener('click', async () => {
      const ok = await showModalDialog({
        title: '清空畫面確認',
        message: '確定要清空目前視窗並開啟新對話嗎？',
        okText: '清空'
      });
      if (ok) {
        createNewSession();
      }
    });

    // Rename current session / specify title for new session
    btnRenameCurrent.addEventListener('click', async () => {
      const currentTitle = currentChatTitleEl.textContent;
      const defaultVal = currentTitle === '新對話' ? (customNewSessionTitle || '') : currentTitle;
      const newTitle = await showModalDialog({
        title: currentSessionId ? '修改目前對話名稱' : '設定新對話名稱',
        message: '請輸入對話名稱：',
        isPrompt: true,
        defaultValue: defaultVal,
        placeholder: '例如：Node.js 爬蟲實作',
        okText: '確認儲存'
      });

      if (!newTitle) return;

      if (currentSessionId) {
        try {
          const res = await fetch(`/api/sessions/${currentSessionId}/title`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: newTitle })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || '修改失敗');

          currentChatTitleEl.textContent = data.session.title;
          showToast('對話名稱已更新');
          await fetchSessions();
        } catch (err) {
          showToast(err.message, true);
        }
      } else {
        customNewSessionTitle = newTitle;
        currentChatTitleEl.textContent = newTitle;
        showToast(`新對話名稱已設定為「${newTitle}」`);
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

    // Form Submit (Or stop thinking if sending)
    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (isSending) {
        stopThinking();
      } else {
        handleSend();
      }
    });

    btnSend.addEventListener('click', (e) => {
      if (isSending) {
        e.preventDefault();
        e.stopPropagation();
        stopThinking();
      }
    });

    // Textarea Auto-Resize and Enter-to-Send
    messageInput.addEventListener('input', () => {
      adjustTextareaHeight();
      if (!isSending) {
        btnSend.disabled = !messageInput.value.trim();
      }
    });

    messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!isSending && !btnSend.disabled) {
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

  // Modal helpers
  function openModal(id) {
    const m = document.getElementById(id);
    if (m) m.style.display = 'flex';
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (m) m.style.display = 'none';
  }

  /**
   * Generic 100% Modal-styled Confirm & Prompt Dialog
   * @param {{ title?: string, message?: string, isPrompt?: boolean, placeholder?: string, defaultValue?: string, okText?: string, isDanger?: boolean }} options
   * @returns {Promise<boolean|string|null>}
   */
  function showModalDialog({
    title = '確認操作',
    message = '',
    isPrompt = false,
    placeholder = '',
    defaultValue = '',
    okText = '確定',
    isDanger = false
  } = {}) {
    return new Promise((resolve) => {
      confirmTitle.textContent = title;
      confirmMessage.textContent = message;
      btnConfirmOk.textContent = okText;
      btnConfirmOk.className = `btn-primary ${isDanger ? 'danger' : ''}`;

      if (isPrompt) {
        confirmInputWrapper.style.display = 'block';
        confirmInput.placeholder = placeholder;
        confirmInput.value = defaultValue;
      } else {
        confirmInputWrapper.style.display = 'none';
        confirmInput.value = '';
      }

      openModal('modal-confirm');
      if (isPrompt) {
        setTimeout(() => confirmInput.focus(), 60);
      }

      const cleanup = () => {
        btnConfirmOk.removeEventListener('click', onOk);
        btnConfirmCancel.removeEventListener('click', onCancel);
        btnConfirmClose.removeEventListener('click', onCancel);
        closeModal('modal-confirm');
      };

      const onOk = () => {
        const val = isPrompt ? confirmInput.value.trim() : true;
        cleanup();
        resolve(val);
      };

      const onCancel = () => {
        cleanup();
        resolve(isPrompt ? null : false);
      };

      btnConfirmOk.addEventListener('click', onOk);
      btnConfirmCancel.addEventListener('click', onCancel);
      btnConfirmClose.addEventListener('click', onCancel);
    });
  }

  // Dropdown Menu Helpers
  function toggleUserDropdown() {
    const isOpen = userDropdownMenu.style.display !== 'none';
    if (isOpen) {
      closeUserDropdown();
    } else {
      openUserDropdown();
    }
  }

  function openUserDropdown() {
    userDropdownMenu.style.display = 'flex';
    userProfileCard.classList.add('open');
  }

  function closeUserDropdown() {
    if (userDropdownMenu) {
      userDropdownMenu.style.display = 'none';
    }
    if (userProfileCard) {
      userProfileCard.classList.remove('open');
    }
  }

  // Setup Auth and Admin Events
  function setupAuthAndAdminEvents() {
    // Toggle dropdown when clicking user profile card
    userProfileCard.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleUserDropdown();
    });

    // Auto-close dropdown when clicking outside
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#sidebar-user-panel')) {
        closeUserDropdown();
      }
    });

    // Close dropdown on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeUserDropdown();
      }
    });

    // Open Modals from Dropdown Actions
    btnOpenLogin.addEventListener('click', () => {
      closeUserDropdown();
      loginError.style.display = 'none';
      openModal('modal-login');
      loginUsername.focus();
    });

    btnLogout.addEventListener('click', () => {
      closeUserDropdown();
      handleLogout();
    });

    btnOpenChangePwd.addEventListener('click', () => {
      closeUserDropdown();
      formChangePwd.reset();
      changePwdError.style.display = 'none';
      openModal('modal-change-pwd');
      pwdOld.focus();
    });

    btnOpenSettings.addEventListener('click', () => {
      closeUserDropdown();
      openModal('modal-admin');
      loadThemeSettings();
      loadProxySettings();
      if (currentUser && currentUser.role === 'admin') {
        loadUsersList();
      }
    });

    // Close buttons on Modals
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal(btn.getAttribute('data-close'));
      });
    });

    // Admin Tabs
    document.querySelectorAll('.admin-tab-btn').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        document.querySelectorAll('.admin-tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));

        tabBtn.classList.add('active');
        const targetTab = document.getElementById(tabBtn.getAttribute('data-tab'));
        if (targetTab) targetTab.classList.add('active');
      });
    });

    // Form: Login
    formLogin.addEventListener('submit', async (e) => {
      e.preventDefault();
      loginError.style.display = 'none';
      const username = loginUsername.value.trim();
      const password = loginPassword.value;

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '登入失敗');

        currentUser = data.user;
        updateAuthUI();
        closeModal('modal-login');
        showToast(`歡迎回來，${currentUser.username}！`);
        await fetchSessions();
        if (sessions.length > 0) {
          await loadSession(sessions[0].id);
        } else {
          createNewSession();
        }
      } catch (err) {
        loginError.textContent = err.message;
        loginError.style.display = 'block';
      }
    });

    // Form: Change Password
    formChangePwd.addEventListener('submit', async (e) => {
      e.preventDefault();
      changePwdError.style.display = 'none';
      const oldPassword = pwdOld.value;
      const newPassword = pwdNew.value;
      const confirmPassword = pwdConfirm.value;

      if (newPassword !== confirmPassword) {
        changePwdError.textContent = '兩次輸入的新密碼不一致';
        changePwdError.style.display = 'block';
        return;
      }

      try {
        const res = await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ oldPassword, newPassword })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '修改密碼失敗');

        closeModal('modal-change-pwd');
        showToast('密碼已成功變更！請記住新密碼。');
      } catch (err) {
        changePwdError.textContent = err.message;
        changePwdError.style.display = 'block';
      }
    });

    // Form: Theme Settings
    formTheme.addEventListener('submit', async (e) => {
      e.preventDefault();
      const selectedTheme = document.querySelector('input[name="theme-choice"]:checked').value;
      try {
        const res = await fetch('/api/settings/theme', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ theme: selectedTheme })
        });
        if (!res.ok) throw new Error('儲存主題失敗');
        applyTheme(selectedTheme);
        showToast('主題設定已更新！');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Real-time theme preview on radio change
    document.querySelectorAll('input[name="theme-choice"]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        applyTheme(e.target.value);
      });
    });

    // Form: Proxy Settings
    formProxy.addEventListener('submit', async (e) => {
      e.preventDefault();
      proxyTestResult.style.display = 'none';
      try {
        const res = await fetch('/api/settings/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            enabled: proxyEnabled.checked,
            httpProxy: proxyHttp.value.trim(),
            httpsProxy: proxyHttps.value.trim(),
            noProxy: proxyNo.value.trim()
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '儲存代理失敗');

        showToast('代理設定已更新並立即生效！');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Test Proxy Button
    btnTestProxy.addEventListener('click', async () => {
      const targetUrl = proxyHttp.value.trim() || proxyHttps.value.trim();
      if (!targetUrl) {
        showToast('請先輸入 HTTP 或 HTTPS 代理伺服器網址', true);
        return;
      }

      btnTestProxy.disabled = true;
      btnTestProxy.textContent = '連線測試中...';
      proxyTestResult.style.display = 'none';

      try {
        const res = await fetch('/api/settings/proxy/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proxyUrl: targetUrl })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '連線失敗');

        proxyTestResult.textContent = `✅ ${data.message || '代理伺服器連線成功！'}`;
        proxyTestResult.className = 'test-result-box success';
        proxyTestResult.style.display = 'block';
      } catch (err) {
        proxyTestResult.textContent = `❌ ${err.message}`;
        proxyTestResult.className = 'test-result-box error';
        proxyTestResult.style.display = 'block';
      } finally {
        btnTestProxy.disabled = false;
        btnTestProxy.textContent = '測試代理連線';
      }
    });

    // Form: Create User
    formCreateUser.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await fetch('/api/admin/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: newUsername.value.trim(),
            password: newPassword.value,
            role: newRole.value
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '建立帳號失敗');

        formCreateUser.reset();
        showToast(`帳號 "${data.username}" 已建立！`);
        await loadUsersList();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // Check Auth State
  async function checkAuth() {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        currentUser = await res.json();
      } else {
        currentUser = null;
      }
    } catch (_) {
      currentUser = null;
    }
    updateAuthUI();
  }

  function switchAdminTab(tabId) {
    document.querySelectorAll('.admin-tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));

    const btn = document.querySelector(`.admin-tab-btn[data-tab="${tabId}"]`);
    if (btn) btn.classList.add('active');
    const target = document.getElementById(tabId);
    if (target) target.classList.add('active');
  }

  function updateAuthUI() {
    closeUserDropdown();
    if (currentUser) {
      sidebarUserPanel.style.display = 'block';
      btnOpenLogin.style.display = 'none';
      sidebarUsername.textContent = currentUser.username;
      sidebarUserRole.textContent = currentUser.role === 'admin' ? '系統管理員' : '一般使用者';

      // Apply user's personal theme immediately
      if (currentUser.settings && currentUser.settings.theme) {
        applyTheme(currentUser.settings.theme);
      }

      // System Settings is available to all authenticated users
      btnOpenSettings.style.display = 'flex';

      if (currentUser.role === 'admin') {
        tabBtnUsers.style.display = 'inline-block';
      } else {
        tabBtnUsers.style.display = 'none';
      }
      closeModal('modal-login');
    } else {
      sidebarUserPanel.style.display = 'none';
      btnOpenLogin.style.display = 'flex';
      btnOpenSettings.style.display = 'none';
      openModal('modal-login');
    }
  }

  async function handleLogout() {
    const ok = await showModalDialog({
      title: '登出確認',
      message: '確定要登出當前帳號嗎？',
      okText: '登出',
      isDanger: true
    });
    if (!ok) return;

    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (_) {}
    currentUser = null;
    sessions = [];
    renderSessionsList();
    createNewSession();
    updateAuthUI();
    showToast('已安全登出');
  }

  function applyTheme(themeName) {
    if (themeName === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }

  async function loadThemeSettings() {
    try {
      const res = await fetch('/api/settings/theme');
      if (!res.ok) return;
      const data = await res.json();
      const theme = data.theme || 'dark';
      const radio = document.querySelector(`input[name="theme-choice"][value="${theme}"]`);
      if (radio) radio.checked = true;
      applyTheme(theme);
    } catch (err) {
      console.error('載入主題設定失敗:', err);
    }
  }

  // Load Proxy Settings
  async function loadProxySettings() {
    try {
      const res = await fetch('/api/settings/proxy');
      if (!res.ok) return;
      const proxy = await res.json();
      proxyEnabled.checked = Boolean(proxy.enabled);
      proxyHttp.value = proxy.httpProxy || '';
      proxyHttps.value = proxy.httpsProxy || '';
      proxyNo.value = proxy.noProxy || 'localhost,127.0.0.1';
      proxyTestResult.style.display = 'none';
    } catch (err) {
      console.error('載入代理設定失敗:', err);
    }
  }

  // Load Users Table
  async function loadUsersList() {
    try {
      const res = await fetch('/api/admin/users');
      if (!res.ok) return;
      const users = await res.json();
      renderUsersTable(users);
    } catch (err) {
      console.error('載入使用者名冊失敗:', err);
    }
  }

  function renderUsersTable(users) {
    usersTableBody.innerHTML = '';
    if (!users || users.length === 0) {
      usersTableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 16px;">尚無使用者資料</td></tr>';
      return;
    }

    users.forEach((u) => {
      const tr = document.createElement('tr');
      const isSelf = currentUser && currentUser.id === u.id;
      const roleLabel = u.role === 'admin' ? '管理員' : '一般用戶';
      const statusLabel = u.disabled ? '已停用' : '正常';
      const statusClass = u.disabled ? 'disabled' : 'active';

      tr.innerHTML = `
        <td><strong>${escapeHtml(u.username)}</strong> ${isSelf ? '<small style="color: #60a5fa;">(目前)</small>' : ''}</td>
        <td><span class="badge-role ${u.role}">${roleLabel}</span></td>
        <td><span class="badge-status ${statusClass}">${statusLabel}</span></td>
        <td>${formatDate(u.createdAt)}</td>
        <td>
          <button class="btn-action-sm btn-toggle-status" ${isSelf ? 'disabled title="無法操作自己的帳號"' : ''}>
            ${u.disabled ? '啟用' : '禁用'}
          </button>
          <button class="btn-action-sm btn-reset-pwd">重置密碼</button>
          <button class="btn-action-sm danger btn-delete-user" ${isSelf ? 'disabled title="無法刪除自己的帳號"' : ''}>刪除</button>
        </td>
      `;

      // Status Toggle
      const toggleBtn = tr.querySelector('.btn-toggle-status');
      if (!isSelf) {
        toggleBtn.addEventListener('click', async () => {
          const actionText = u.disabled ? '啟用' : '停用';
          const ok = await showModalDialog({
            title: `${actionText}帳號確認`,
            message: `確定要${actionText}帳號 "${u.username}" 嗎？`,
            okText: actionText,
            isDanger: !u.disabled
          });
          if (!ok) return;

          try {
            const res = await fetch(`/api/admin/users/${u.id}/status`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ disabled: !u.disabled })
            });
            if (!res.ok) throw new Error((await res.json()).error);
            showToast(`帳號已${actionText}`);
            await loadUsersList();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      }

      // Reset Password
      tr.querySelector('.btn-reset-pwd').addEventListener('click', async () => {
        const newPwd = await showModalDialog({
          title: '重置使用者密碼',
          message: `請輸入為帳號 "${u.username}" 重置的新密碼 (至少 4 個字元)：`,
          isPrompt: true,
          placeholder: '請輸入新密碼 (≥4字元)',
          okText: '確認重置'
        });
        if (!newPwd) return;
        if (newPwd.length < 4) {
          showToast('新密碼至少需 4 個字元', true);
          return;
        }

        try {
          const res = await fetch(`/api/admin/users/${u.id}/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ newPassword: newPwd })
          });
          if (!res.ok) throw new Error((await res.json()).error);
          showToast(`帳號 "${u.username}" 的密碼已成功重置！`);
        } catch (err) {
          showToast(err.message, true);
        }
      });

      // Delete User
      const delBtn = tr.querySelector('.btn-delete-user');
      if (!isSelf) {
        delBtn.addEventListener('click', async () => {
          const ok = await showModalDialog({
            title: '刪除帳號確認',
            message: `確定要永久刪除帳號 "${u.username}" 嗎？此動作無法復原。`,
            okText: '永久刪除',
            isDanger: true
          });
          if (!ok) return;

          try {
            const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error((await res.json()).error);
            showToast(`帳號 "${u.username}" 已被刪除`);
            await loadUsersList();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      }

      usersTableBody.appendChild(tr);
    });
  }

  function formatDate(ts) {
    if (!ts) return '-';
    const d = new Date(ts);
    const Y = d.getFullYear();
    const M = String(d.getMonth() + 1).padStart(2, '0');
    const D = String(d.getDate()).padStart(2, '0');
    return `${Y}-${M}-${D}`;
  }

  // Show Toast
  function showToast(message, isError = false) {
    toastEl.textContent = message;
    toastEl.className = `toast show ${isError ? 'error' : ''}`;
    setTimeout(() => {
      toastEl.classList.remove('show');
    }, 2800);
  }

  // API: Fetch Available CLIs from Adapters Registry
  async function fetchClis() {
    try {
      const res = await fetch('/api/clis');
      if (!res.ok) return;
      availableClis = await res.json();
      renderCliOptions();
    } catch (err) {
      console.error('無法載入 CLI 列表:', err);
    }
  }

  function renderCliOptions() {
    cliSelect.innerHTML = '';
    availableClis.forEach((cli) => {
      const opt = document.createElement('option');
      opt.value = cli.id;
      opt.textContent = `${cli.icon} ${cli.name}${cli.available ? '' : ' (未安裝)'}`;
      cliSelect.appendChild(opt);
    });
    cliSelect.value = currentCli;
    updateCliStatusBadge();
  }

  function updateCliStatusBadge() {
    const cli = availableClis.find((c) => c.id === currentCli);
    if (!cli) return;
    if (cli.available) {
      cliStatusBadge.textContent = '已就緒';
      cliStatusBadge.className = 'cli-status-badge available';
      cliStatusBadge.title = `${cli.name} 本地環境已檢測可用`;
    } else {
      cliStatusBadge.textContent = '未安裝';
      cliStatusBadge.className = 'cli-status-badge unavailable';
      cliStatusBadge.title = `${cli.name} 尚未在系統環境變數 PATH 中找到`;
    }
  }

  function getSelectedCliName() {
    const cli = availableClis.find((c) => c.id === currentCli);
    return cli ? cli.name : currentCli;
  }

  function getSelectedCliIcon() {
    const cli = availableClis.find((c) => c.id === currentCli);
    return cli ? cli.icon : '✨';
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
        <div class="session-actions">
          <button class="btn-session-action btn-rename-session" title="修改名稱">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
          </button>
          <button class="btn-session-action btn-delete-session" title="刪除此對話">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
          </button>
        </div>
      `;

      // Click to load session
      item.addEventListener('click', (e) => {
        if (e.target.closest('.session-actions')) return;
        loadSession(s.id);
        closeSidebarOnMobile();
      });

      // Rename button
      const renameBtn = item.querySelector('.btn-rename-session');
      renameBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const newTitle = await showModalDialog({
          title: '修改歷史對話名稱',
          message: `請為此對話輸入新名稱：`,
          isPrompt: true,
          defaultValue: s.title || '',
          placeholder: '請輸入對話名稱 (最多50字元)',
          okText: '儲存名稱'
        });

        if (!newTitle) return;

        try {
          const res = await fetch(`/api/sessions/${s.id}/title`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: newTitle })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || '修改失敗');

          s.title = data.session.title;
          if (currentSessionId === s.id) {
            currentChatTitleEl.textContent = data.session.title;
          }
          renderSessionsList();
          showToast('對話名稱已修改');
        } catch (err) {
          showToast(err.message, true);
        }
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

      // Sync active CLI with session if specified
      if (session.cli) {
        currentCli = session.cli;
        cliSelect.value = session.cli;
        updateCliStatusBadge();
      }

      // Re-render sidebar to update active item
      renderSessionsList();

      // Render messages
      messagesListEl.innerHTML = '';
      if (!session.messages || session.messages.length === 0) {
        welcomeScreen.style.display = 'flex';
      } else {
        welcomeScreen.style.display = 'none';
        session.messages.forEach((msg) => {
          appendMessageRow(
            msg.role,
            msg.content,
            msg.timestamp,
            msg.cli ? { id: msg.cli, name: msg.cliName, icon: msg.cliIcon } : null
          );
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
    customNewSessionTitle = null;
    currentChatTitleEl.textContent = '新對話';
    messagesListEl.innerHTML = '';
    welcomeScreen.style.display = 'flex';
    renderSessionsList();
    currentCli = cliSelect.value || 'gemini';
    updateCliStatusBadge();
    messageInput.value = '';
    adjustTextareaHeight();
    btnSend.disabled = true;
    messageInput.focus();
  }

  // API: Delete Session
  async function deleteSession(id) {
    const ok = await showModalDialog({
      title: '刪除對話確認',
      message: '確定要永久刪除此對話紀錄嗎？此動作無法復原。',
      okText: '永久刪除',
      isDanger: true
    });
    if (!ok) return;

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

  // Dynamic Send/Stop Button State
  function setButtonState(isStop) {
    if (isStop) {
      btnSend.className = 'btn-send btn-stop';
      btnSend.title = '點擊停止思考';
      btnSend.disabled = false;
      btnSend.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
          <rect x="5" y="5" width="14" height="14" rx="2"></rect>
        </svg>
      `;
    } else {
      btnSend.className = 'btn-send';
      btnSend.title = '發送訊息';
      btnSend.disabled = !messageInput.value.trim();
      btnSend.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="22" y1="2" x2="11" y2="13"></line>
          <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
        </svg>
      `;
    }
  }

  // Stop thinking handler
  function stopThinking() {
    if (currentAbortController) {
      currentAbortController.abort();
      currentAbortController = null;
    }
    thinkingIndicator.style.display = 'none';
    isSending = false;
    messageInput.disabled = false;
    setButtonState(false);
    appendMessageRow(
      'model',
      '*(已手動停止思考)*',
      Date.now(),
      { id: currentCli, name: getSelectedCliName(), icon: getSelectedCliIcon() }
    );
    showToast('已中斷思考');
    scrollToBottom();
    messageInput.focus();
  }

  // Handle Send Message
  async function handleSend() {
    const text = messageInput.value.trim();
    if (!text || isSending) return;

    isSending = true;
    messageInput.disabled = true;
    setButtonState(true); // Transform send button into red Stop button

    // Hide welcome screen
    welcomeScreen.style.display = 'none';

    // Immediately display user message
    const userTimestamp = Date.now();
    appendMessageRow('user', text, userTimestamp);
    scrollToBottom();

    // Clear input
    messageInput.value = '';
    adjustTextareaHeight();

    // Show thinking indicator with selected CLI name & avatar
    thinkingLabel.textContent = `${getSelectedCliName()} 思考中...`;
    thinkingAvatar.className = `message-avatar avatar-${currentCli}`;
    thinkingAvatar.textContent = getSelectedCliIcon();
    thinkingIndicator.style.display = 'flex';
    scrollToBottom();

    currentAbortController = new AbortController();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: currentAbortController.signal,
        body: JSON.stringify({
          sessionId: currentSessionId,
          message: text,
          cli: currentCli,
          title: customNewSessionTitle || undefined
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '伺服器發生未預期的錯誤');
      }

      // Update state
      customNewSessionTitle = null;
      currentSessionId = data.sessionId;
      if (data.title) {
        currentChatTitleEl.textContent = data.title;
      }
      if (data.cli) {
        currentCli = data.cli;
        cliSelect.value = data.cli;
        updateCliStatusBadge();
      }

      // Append assistant message with model identity
      appendMessageRow('model', data.reply, Date.now(), {
        id: data.cli,
        name: data.cliName,
        icon: data.cliIcon
      });

      // Refresh session list
      await fetchSessions();
    } catch (err) {
      if (err.name === 'AbortError' || (currentAbortController && currentAbortController.signal.aborted)) {
        return; // Already handled by stopThinking()
      }
      console.error(err);
      appendMessageRow(
        'model',
        `⚠️ **發生錯誤**: ${err.message}\n\n請確認所選 ${getSelectedCliName()} 是否已在系統中安裝並具備執行權限。`,
        Date.now(),
        { id: currentCli, name: getSelectedCliName(), icon: getSelectedCliIcon() }
      );
      showToast(err.message, true);
    } finally {
      currentAbortController = null;
      thinkingIndicator.style.display = 'none';
      isSending = false;
      messageInput.disabled = false;
      setButtonState(false);
      scrollToBottom();
      messageInput.focus();
    }
  }

  // Append Message Row to UI
  function appendMessageRow(role, content, timestamp, cliMeta = null) {
    const row = document.createElement('div');
    row.className = `message-row ${role}`;

    const avatar = document.createElement('div');
    if (role === 'user') {
      avatar.className = 'message-avatar avatar-user';
      avatar.textContent = '你';
    } else {
      const cliId = cliMeta?.id || currentCli || 'gemini';
      const cliIcon = cliMeta?.icon || getSelectedCliIcon();
      avatar.className = `message-avatar avatar-${cliId}`;
      avatar.textContent = cliIcon;
    }

    const body = document.createElement('div');
    body.className = 'message-body';

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';

    if (role === 'user') {
      bubble.textContent = content; // User text is plain
    } else {
      bubble.innerHTML = renderMarkdown(content); // Markdown rendering
      setupCodeCopyButtons(bubble);
    }

    const meta = document.createElement('div');
    meta.className = 'message-meta';
    const cliName = cliMeta?.name || getSelectedCliName();
    meta.innerHTML = `
      <span>${role === 'model' ? `<span class="model-tag-inline">${escapeHtml(cliName)}</span> • ` : ''}${formatTime(timestamp)}</span>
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
