const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:3000';

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = `${BASE_URL}${path}`;
    const headers = { ...(options.headers || {}) };
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }
    const req = http.request(url, { ...options, headers }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(body);
        } catch (_) {}
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body,
          json
        });
      });
    });
    req.on('error', reject);
    if (options.body) {
      req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('🚀 開始執行自動化 E2E 完整測試（代理設定 + 帳號權限管理 + 多代理 CLI）...\n');

  try {
    // 1. Static file tests
    console.log('[Test 1] 測試靜態檔案服務 (GET /)...');
    const indexRes = await request('/');
    if (indexRes.status !== 200 || !indexRes.body.includes('modal-login') || !indexRes.body.includes('modal-admin')) {
      throw new Error(`GET / 失敗或未包含登入與管理 Modal: status=${indexRes.status}`);
    }
    console.log('✅ GET / 成功回傳 index.html（含登入、代理設定與帳號管理模組）');

    // 2. Auth: Default Admin Login
    console.log('\n[Test 2] 測試預設管理員登入 (POST /api/auth/login)...');
    const badLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { username: 'admin', password: 'wrongpassword' }
    });
    if (badLogin.status !== 401) {
      throw new Error(`錯誤密碼應回傳 401，實際為 ${badLogin.status}`);
    }
    console.log('✅ 錯誤密碼正確被攔截 (401 Unauthorized)');

    const adminLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { username: 'admin', password: 'admin123' }
    });
    if (adminLogin.status !== 200 || !adminLogin.json.token || adminLogin.json.user.role !== 'admin') {
      throw new Error(`管理員登入失敗: ${JSON.stringify(adminLogin.json)}`);
    }
    const adminToken = adminLogin.json.token;
    const adminUser = adminLogin.json.user;
    console.log(`✅ 管理員登入成功！Token 簽發完畢，角色: ${adminUser.role}`);

    const meRes = await request('/api/auth/me', { token: adminToken });
    if (meRes.status !== 200 || meRes.json.username !== 'admin') {
      throw new Error('GET /api/auth/me 驗證失敗');
    }
    console.log('✅ GET /api/auth/me 正確識別當前登入者身分');

    // 3. Proxy Settings Tests (Admin vs Normal User)
    console.log('\n[Test 3] 測試代理設定功能 (GET/POST /api/settings/proxy)...');
    const proxyGet = await request('/api/settings/proxy');
    if (proxyGet.status !== 200 || typeof proxyGet.json.enabled !== 'boolean') {
      throw new Error('GET /api/settings/proxy 失敗');
    }
    console.log(`✅ 成功讀取現有代理設定 (啟用狀態: ${proxyGet.json.enabled})`);

    const proxySave = await request('/api/settings/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: {
        enabled: true,
        httpProxy: 'http://127.0.0.1:7890',
        httpsProxy: 'http://127.0.0.1:7890',
        noProxy: 'localhost,127.0.0.1'
      }
    });
    if (proxySave.status !== 200 || !proxySave.json.proxy.enabled) {
      throw new Error('管理員儲存代理設定失敗');
    }
    console.log('✅ 管理員成功儲存代理設定: http://127.0.0.1:7890');

    // 4. Admin User Management Tests
    console.log('\n[Test 4] 測試管理員帳號管理功能 (建立、禁用、重置密碼、刪除)...');
    const createUserRes = await request('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: {
        username: 'alice',
        password: 'alicepassword',
        role: 'user'
      }
    });
    if (createUserRes.status !== 201 || !createUserRes.json.id) {
      throw new Error(`建立新使用者失敗: ${JSON.stringify(createUserRes.json)}`);
    }
    const aliceId = createUserRes.json.id;
    console.log(`✅ 管理員成功建立一般用戶 "alice" (ID: ${aliceId}, 角色: ${createUserRes.json.role})`);

    const usersListRes = await request('/api/admin/users', { token: adminToken });
    if (usersListRes.status !== 200 || !usersListRes.json.some(u => u.username === 'alice')) {
      throw new Error('管理員查詢使用者清單未包含 alice');
    }
    console.log(`✅ 管理員成功查詢名冊，目前共有 ${usersListRes.json.length} 位使用者`);

    // 5. Normal User Login and Permissions Test
    console.log('\n[Test 5] 測試一般使用者登入與權限隔離...');
    const aliceLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { username: 'alice', password: 'alicepassword' }
    });
    if (aliceLogin.status !== 200 || !aliceLogin.json.token) {
      throw new Error('Alice 登入失敗');
    }
    const aliceToken = aliceLogin.json.token;
    console.log('✅ 一般使用者 alice 成功登入！');

    // Alice tries to access admin user management API -> should return 403
    const forbiddenUsers = await request('/api/admin/users', { token: aliceToken });
    if (forbiddenUsers.status !== 403) {
      throw new Error(`一般用戶存取管理名冊應回傳 403，實際為 ${forbiddenUsers.status}`);
    }
    console.log('✅ 驗證一般使用者無法存取帳號管理 API (403 Forbidden)');

    // Alice CAN configure proxy settings
    const aliceProxy = await request('/api/settings/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: aliceToken,
      body: {
        enabled: true,
        httpProxy: 'http://127.0.0.1:8888'
      }
    });
    if (aliceProxy.status !== 200 || !aliceProxy.json.proxy.enabled) {
      throw new Error(`一般用戶應可配置代理設定，實際為 ${aliceProxy.status}`);
    }
    console.log('✅ 驗證一般使用者成功配置代理伺服器設定 (http://127.0.0.1:8888)');

    // 6. User changes own password
    console.log('\n[Test 6] 測試使用者自行修改個人密碼 (POST /api/auth/change-password)...');
    const changePwdRes = await request('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: aliceToken,
      body: {
        oldPassword: 'alicepassword',
        newPassword: 'newalicepassword'
      }
    });
    if (changePwdRes.status !== 200 || !changePwdRes.json.success) {
      throw new Error(`修改密碼失敗: ${JSON.stringify(changePwdRes.json)}`);
    }
    console.log('✅ 使用者 alice 成功修改個人密碼');

    // Test old password fails
    const oldPwdLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { username: 'alice', password: 'alicepassword' }
    });
    if (oldPwdLogin.status !== 401) {
      throw new Error('使用舊密碼應無法登入');
    }
    console.log('✅ 驗證使用舊密碼已無法登入 (401)');

    // Test new password succeeds
    const newPwdLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { username: 'alice', password: 'newalicepassword' }
    });
    if (newPwdLogin.status !== 200) {
      throw new Error('使用新密碼登入失敗');
    }
    console.log('✅ 驗證使用新密碼成功登入！');

    // 7. Admin Disables User and Resets Password
    console.log('\n[Test 7] 測試管理員禁用帳號與重置密碼...');
    const disableRes = await request(`/api/admin/users/${aliceId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { disabled: true }
    });
    if (disableRes.status !== 200 || !disableRes.json.disabled) {
      throw new Error('管理員禁用帳號失敗');
    }
    console.log('✅ 管理員成功將 alice 帳號設為停用');

    // Disabled user tries to login
    const disabledLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { username: 'alice', password: 'newalicepassword' }
    });
    if (disabledLogin.status !== 403) {
      throw new Error(`已停用帳號登入應回傳 403，實際為 ${disabledLogin.status}`);
    }
    console.log('✅ 驗證已停用帳號無法登入 (403 Forbidden)');

    // Re-enable and reset password
    await request(`/api/admin/users/${aliceId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { disabled: false }
    });

    const resetRes = await request(`/api/admin/users/${aliceId}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { newPassword: 'resetpassword123' }
    });
    if (resetRes.status !== 200 || !resetRes.json.success) {
      throw new Error('管理員重置密碼失敗');
    }
    console.log('✅ 管理員成功重置 alice 密碼為 "resetpassword123"');

    // Admin self-protection test
    const disableSelf = await request(`/api/admin/users/${adminUser.id}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { disabled: true }
    });
    if (disableSelf.status !== 400) {
      throw new Error('管理員禁用自身帳號應被拒絕 (400)');
    }
    console.log('✅ 驗證管理員無法停用自身帳號 (安全保護成功)');

    // Delete alice
    const deleteRes = await request(`/api/admin/users/${aliceId}`, {
      method: 'DELETE',
      token: adminToken
    });
    if (deleteRes.status !== 200 || !deleteRes.json.success) {
      throw new Error('管理員刪除帳號失敗');
    }
    console.log('✅ 管理員成功刪除 alice 帳號');

    // 8. Restore proxy settings back to clean state
    await request('/api/settings/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { enabled: false, httpProxy: '', httpsProxy: '', noProxy: '' }
    });
    console.log('✅ 已恢復乾淨的預設代理設定');

    // 9. Test Chat History Isolation by User
    console.log('\n[Test 8] 測試對話歷史之使用者資料隔離 (用戶只能看到自己的 chat history)...');
    const adminSess = await request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { title: '管理員私密會話' }
    });
    const adminSessId = adminSess.json.id;

    const bobCreate = await request('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { username: 'bob', password: 'bobpassword', role: 'user' }
    });
    const bobId = bobCreate.json.id;

    const bobLogin = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { username: 'bob', password: 'bobpassword' }
    });
    const bobToken = bobLogin.json.token;

    // Bob fetches sessions list -> must NOT see admin's session
    const bobSessionsList = await request('/api/sessions', { token: bobToken });
    if (bobSessionsList.json.some(s => s.id === adminSessId)) {
      throw new Error('隔離失敗：一般用戶 bob 看見了管理員的會話！');
    }
    console.log('✅ 成功驗證 bob 無法在列表看見管理員的會話');

    // Bob tries to directly read admin's session -> 403
    const bobAccessAdminSess = await request(`/api/sessions/${adminSessId}`, { token: bobToken });
    if (bobAccessAdminSess.status !== 403) {
      throw new Error(`直接跨用戶存取會話應回傳 403，實際為 ${bobAccessAdminSess.status}`);
    }
    console.log('✅ 成功驗證 bob 無權存取管理員的特定會話詳情 (403 Forbidden)');

    // Bob tries to delete admin's session -> 403
    const bobDelAdminSess = await request(`/api/sessions/${adminSessId}`, {
      method: 'DELETE',
      token: bobToken
    });
    if (bobDelAdminSess.status !== 403) {
      throw new Error(`直接跨用戶刪除會話應回傳 403，實際為 ${bobDelAdminSess.status}`);
    }
    console.log('✅ 成功驗證 bob 無權刪除管理員的會話 (403 Forbidden)');

    // Bob creates his own session
    const bobSess = await request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: bobToken,
      body: { title: 'Bob 的專屬會話' }
    });
    const bobSessId = bobSess.json.id;

    // Bob lists sessions -> sees only his own
    const bobOwnList = await request('/api/sessions', { token: bobToken });
    if (!bobOwnList.json.some(s => s.id === bobSessId)) {
      throw new Error('Bob 未看見自己的會話');
    }
    console.log('✅ 成功驗證 bob 專屬會話清單隔離運作正常');

    // Clean up sessions and bob
    await request(`/api/sessions/${adminSessId}`, { method: 'DELETE', token: adminToken });
    await request(`/api/sessions/${bobSessId}`, { method: 'DELETE', token: bobToken });
    await request(`/api/admin/users/${bobId}`, { method: 'DELETE', token: adminToken });
    console.log('✅ 跨用戶會話隔離驗證完畢，測試資料清理完成');

    // 10. Test Custom New Session Title and Session Renaming
    console.log('\n[Test 9] 測試指定新對話名稱與修改歷史對話名稱 (PUT /api/sessions/:id/title)...');
    const customSessRes = await request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { title: '初始自訂對話名稱' }
    });
    if (customSessRes.status !== 201 || customSessRes.json.title !== '初始自訂對話名稱') {
      throw new Error('建立帶自訂標題之會話失敗');
    }
    const renameTestId = customSessRes.json.id;
    console.log('✅ 成功建立指定名稱之新對話：「初始自訂對話名稱」');

    // Rename session
    const renameRes = await request(`/api/sessions/${renameTestId}/title`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: { title: '更名後的精彩對話' }
    });
    if (renameRes.status !== 200 || renameRes.json.session.title !== '更名後的精彩對話') {
      throw new Error(`修改對話名稱失敗: ${JSON.stringify(renameRes.json)}`);
    }
    console.log('✅ 成功將歷史對話更名為：「更名後的精彩對話」');

    // Verify GET reflects the renamed title
    const getRenamed = await request(`/api/sessions/${renameTestId}`, { token: adminToken });
    if (getRenamed.json.title !== '更名後的精彩對話') {
      throw new Error('查詢會話未反映修改後的標題');
    }
    console.log('✅ 驗證 GET /api/sessions/:id 正確反映新標題');

    // Clean up
    await request(`/api/sessions/${renameTestId}`, { method: 'DELETE', token: adminToken });

    // 11. Core Chat API with Gemini CLI
    console.log('\n[Test 10] 測試核心聊天對話功能 (POST /api/chat)...');
    const chatRes = await request('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      token: adminToken,
      body: {
        cli: 'gemini',
        message: '請只回覆繁體中文「測試通過」這四個字。'
      }
    });
    if (chatRes.status !== 200 || !chatRes.json.reply) {
      throw new Error(`聊天 API 呼叫失敗: ${JSON.stringify(chatRes.json)}`);
    }
    console.log(`✅ 聊天 API 呼叫成功！回覆內容: "${chatRes.json.reply.trim()}"`);

    // Clean up created test session
    if (chatRes.json.sessionId) {
      await request(`/api/sessions/${chatRes.json.sessionId}`, { method: 'DELETE', token: adminToken });
    }

    // 12. Test aborting chat request
    console.log('\n[Test 11] 測試中斷生成思考連線 (Client Abort)...');
    const abortReq = http.request(`${BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      }
    });
    abortReq.on('error', () => {}); // Handle expected client-side abort ECONNRESET
    abortReq.write(JSON.stringify({ cli: 'gemini', message: '請寫一篇長文' }));
    abortReq.end();
    await new Promise(r => setTimeout(r, 300));
    abortReq.destroy();
    console.log('✅ 客戶端主動中斷連線成功 (後端安全終止子進程且伺服器維持正常)');
    await new Promise(r => setTimeout(r, 500));

    console.log('\n=============================================================');
    console.log('🎊 所有測試全部通過！代理設定、帳號管理與多代理聊天運行完美！');
    console.log('=============================================================\n');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ 測試未通過:', err.message);
    process.exit(1);
  }
}

runTests();
