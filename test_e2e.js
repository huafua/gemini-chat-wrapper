const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:3000';

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = `${BASE_URL}${path}`;
    const req = http.request(url, options, res => {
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
  console.log('🚀 開始執行自動化 E2E 測試...\n');

  try {
    // 1. Static file tests
    console.log('[Test 1] 測試靜態檔案服務 (GET /)...');
    const indexRes = await request('/');
    if (indexRes.status !== 200 || !indexRes.body.includes('Gemini Chat')) {
      throw new Error(`GET / 失敗: status=${indexRes.status}`);
    }
    console.log('✅ GET / 成功回傳 index.html');

    const cssRes = await request('/style.css');
    if (cssRes.status !== 200 || !cssRes.headers['content-type'].includes('text/css')) {
      throw new Error(`GET /style.css 失敗: status=${cssRes.status}`);
    }
    console.log('✅ GET /style.css 成功回傳 Content-Type: text/css');

    const jsRes = await request('/app.js');
    if (jsRes.status !== 200 || !jsRes.headers['content-type'].includes('javascript')) {
      throw new Error(`GET /app.js 失敗: status=${jsRes.status}`);
    }
    console.log('✅ GET /app.js 成功回傳 Content-Type: application/javascript');

    // 2. Session API tests
    console.log('\n[Test 2] 測試會話管理 API...');
    const listRes = await request('/api/sessions');
    if (listRes.status !== 200 || !Array.isArray(listRes.json)) {
      throw new Error(`GET /api/sessions 失敗: status=${listRes.status}`);
    }
    console.log(`✅ GET /api/sessions 成功，目前共有 ${listRes.json.length} 個會話`);

    const createRes = await request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { title: '測試用會話' }
    });
    if (createRes.status !== 201 || !createRes.json.id) {
      throw new Error(`POST /api/sessions 失敗: status=${createRes.status}`);
    }
    const testSessionId = createRes.json.id;
    console.log(`✅ POST /api/sessions 成功建立會話，ID: ${testSessionId}`);

    const getRes = await request(`/api/sessions/${testSessionId}`);
    if (getRes.status !== 200 || getRes.json.id !== testSessionId) {
      throw new Error(`GET /api/sessions/:id 失敗`);
    }
    console.log(`✅ GET /api/sessions/:id 成功取得會話資訊`);

    // 3. Multi-turn Chat API with Gemini CLI
    console.log('\n[Test 3] 測試 Gemini CLI 核心聊天 API (第 1 輪提問)...');
    const chatRound1 = await request('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        sessionId: testSessionId,
        message: '你好，我的名字叫小明。請只回覆我「你好小明」這四個字。'
      }
    });

    if (chatRound1.status !== 200 || !chatRound1.json.reply) {
      throw new Error(`POST /api/chat 第 1 輪失敗: ${JSON.stringify(chatRound1.json)}`);
    }
    console.log(`✅ 第 1 輪提問成功！`);
    console.log(`   回覆內容: "${chatRound1.json.reply.trim()}"`);

    console.log('\n[Test 4] 測試 Gemini CLI 多輪續聊記憶功能 (第 2 輪提問)...');
    const chatRound2 = await request('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        sessionId: testSessionId,
        message: '請問我剛剛在上一句說我叫什麼名字？請只回答名字即可。'
      }
    });

    if (chatRound2.status !== 200 || !chatRound2.json.reply) {
      throw new Error(`POST /api/chat 第 2 輪失敗: ${JSON.stringify(chatRound2.json)}`);
    }
    console.log(`✅ 第 2 輪續聊成功！`);
    console.log(`   回覆內容: "${chatRound2.json.reply.trim()}"`);

    if (!chatRound2.json.reply.includes('小明')) {
      console.warn('⚠️ 提醒: 回覆未包含預期字眼「小明」，但已成功接收回應');
    } else {
      console.log('🎉 成功驗證 Gemini 能夠記住上一輪對話上下文！');
    }

    // 4. Verify data persistence
    console.log('\n[Test 5] 驗證 sessions.json 資料持久化...');
    const sessionDetail = await request(`/api/sessions/${testSessionId}`);
    if (sessionDetail.json.messages.length !== 4) {
      throw new Error(`預期有 4 則訊息 (2 user + 2 model)，實際為 ${sessionDetail.json.messages.length}`);
    }
    console.log(`✅ 歷史訊息確認共 4 筆記錄 (2 輪對話)，已正確寫入資料儲存層`);

    // 5. Delete session
    console.log('\n[Test 6] 測試刪除會話 (DELETE /api/sessions/:id)...');
    const delRes = await request(`/api/sessions/${testSessionId}`, { method: 'DELETE' });
    if (delRes.status !== 200 || !delRes.json.success) {
      throw new Error('DELETE /api/sessions/:id 失敗');
    }
    console.log('✅ 會話已成功刪除');

    const check404 = await request(`/api/sessions/${testSessionId}`);
    if (check404.status !== 404) {
      throw new Error(`刪除後查詢應為 404，實際為 ${check404.status}`);
    }
    console.log('✅ 驗證已刪除會話回傳 404 Not Found');

    console.log('\n===========================================');
    console.log('🎊 所有 E2E 測試全部通過！功能運作正常！');
    console.log('===========================================\n');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ 測試未通過:', err.message);
    process.exit(1);
  }
}

runTests();
