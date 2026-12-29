const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');
const { getAdapter, listAdapters } = require('./adapters');
const {
  initUsers,
  findUserByUsername,
  verifyPassword,
  createSessionToken,
  revokeSessionToken,
  extractTokenFromRequest,
  getAuthUser,
  getAllUsers,
  createUser,
  setUserDisabled,
  resetUserPassword,
  changeUserPassword,
  deleteUser,
  sanitizeUser
} = require('./auth');
const {
  initSettings,
  getUserSettings,
  saveUserTheme,
  saveUserProxy,
  testProxyConnection
} = require('./settings');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

// Ensure data directory and sessions.json exist
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(SESSIONS_FILE)) {
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify({}, null, 2), 'utf8');
}

// Strip ANSI escape codes
function stripAnsi(str) {
  return str.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '');
}

// Storage operations with safe queue
let isWriting = false;
const writeQueue = [];

function loadSessions() {
  try {
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[Storage] Error reading sessions.json, returning empty object:', err.message);
    return {};
  }
}

function saveSessions(sessions) {
  return new Promise((resolve, reject) => {
    writeQueue.push({ sessions, resolve, reject });
    processWriteQueue();
  });
}

function processWriteQueue() {
  if (isWriting || writeQueue.length === 0) return;
  isWriting = true;
  const { sessions, resolve, reject } = writeQueue.shift();
  const tmpFile = `${SESSIONS_FILE}.tmp.${Date.now()}`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(sessions, null, 2), 'utf8');
    fs.renameSync(tmpFile, SESSIONS_FILE);
    resolve();
  } catch (err) {
    if (fs.existsSync(tmpFile)) {
      try { fs.unlinkSync(tmpFile); } catch (_) {}
    }
    reject(err);
  } finally {
    isWriting = false;
    if (writeQueue.length > 0) {
      setImmediate(processWriteQueue);
    }
  }
}

// HTTP Helpers
function sendJson(res, statusCode, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    ...extraHeaders
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) { // 2MB limit
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body.trim()) {
        return resolve({});
      }
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(new Error('Invalid JSON format'));
      }
    });
    req.on('error', err => reject(err));
  });
}

// MIME Types
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

// Static File Server
function serveStaticFile(req, res, pathname) {
  let relPath = decodeURIComponent(pathname);
  if (relPath === '/' || relPath === '\\' || !relPath) {
    relPath = 'index.html';
  }
  const safePath = path.normalize(relPath).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath);

  // If pointing directly to PUBLIC_DIR (e.g. empty or slash), serve index.html
  if (filePath === PUBLIC_DIR || filePath === `${PUBLIC_DIR}\\` || filePath === `${PUBLIC_DIR}/`) {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('403 Forbidden');
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 Not Found');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache'
    });

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
}

// Request Handler
const server = http.createServer(async (req, res) => {
  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost:3000'}`);
  const pathname = urlObj.pathname;

  try {
    const authUser = getAuthUser(req);

    // ==========================================
    // Auth APIs
    // ==========================================

    // API: POST /api/auth/login -> User login
    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const { username, password } = body;
      if (!username || !password) {
        return sendError(res, 400, '請輸入帳號名稱與密碼');
      }
      const user = findUserByUsername(username);
      if (!user) {
        return sendError(res, 401, '帳號名稱或密碼錯誤');
      }
      if (user.disabled) {
        return sendError(res, 403, '此帳號已被停用，請聯絡系統管理員');
      }
      if (!verifyPassword(password, user.passwordHash, user.salt)) {
        return sendError(res, 401, '帳號名稱或密碼錯誤');
      }

      const token = createSessionToken(user);
      return sendJson(res, 200, {
        token,
        user: sanitizeUser(user)
      }, {
        'Set-Cookie': `auth_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`
      });
    }

    // API: POST /api/auth/logout -> User logout
    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      const token = extractTokenFromRequest(req);
      revokeSessionToken(token);
      return sendJson(res, 200, { success: true }, {
        'Set-Cookie': `auth_token=; Path=/; HttpOnly; Max-Age=0`
      });
    }

    // API: GET /api/auth/me -> Current user info with personal settings
    if (req.method === 'GET' && pathname === '/api/auth/me') {
      if (!authUser) {
        return sendError(res, 401, '尚未登入或認證已過期');
      }
      const settings = getUserSettings(authUser.id);
      return sendJson(res, 200, {
        ...authUser,
        settings
      });
    }

    // API: POST /api/auth/change-password -> User changes own password
    if (req.method === 'POST' && pathname === '/api/auth/change-password') {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再進行密碼修改');
      }
      const body = await readJsonBody(req);
      const { oldPassword, newPassword } = body;
      try {
        await changeUserPassword(authUser.id, oldPassword, newPassword);
        return sendJson(res, 200, { success: true, message: '密碼修改成功' });
      } catch (err) {
        return sendError(res, 400, err.message);
      }
    }

    // ==========================================
    // User-Level Settings APIs (Theme & Proxy)
    // ==========================================

    // API: GET /api/settings/theme -> Get current user's theme ('dark' | 'light')
    if (req.method === 'GET' && pathname === '/api/settings/theme') {
      const userId = authUser ? authUser.id : 'default';
      const settings = getUserSettings(userId);
      return sendJson(res, 200, { theme: settings.theme });
    }

    // API: POST /api/settings/theme -> Set current user's theme ('dark' | 'light')
    if (req.method === 'POST' && pathname === '/api/settings/theme') {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再變更主題設定');
      }
      const body = await readJsonBody(req);
      const savedTheme = await saveUserTheme(authUser.id, body.theme);
      return sendJson(res, 200, { success: true, theme: savedTheme });
    }

    // API: GET /api/settings/proxy -> Get current user's proxy settings
    if (req.method === 'GET' && pathname === '/api/settings/proxy') {
      const userId = authUser ? authUser.id : 'default';
      const settings = getUserSettings(userId);
      return sendJson(res, 200, settings.proxy);
    }

    // API: POST /api/settings/proxy -> Save current user's proxy settings
    if (req.method === 'POST' && pathname === '/api/settings/proxy') {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再變更代理伺服器設定');
      }
      const body = await readJsonBody(req);
      const proxy = await saveUserProxy(authUser.id, body);
      return sendJson(res, 200, { success: true, proxy });
    }

    // API: POST /api/settings/proxy/test -> Test proxy connectivity
    if (req.method === 'POST' && pathname === '/api/settings/proxy/test') {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再測試代理連線');
      }
      const body = await readJsonBody(req);
      try {
        const result = await testProxyConnection(body.proxyUrl);
        return sendJson(res, 200, result);
      } catch (err) {
        return sendError(res, 400, err.message);
      }
    }

    // ==========================================
    // Admin Account Management APIs (admin only)
    // ==========================================

    // API: GET /api/admin/users -> List all users
    if (req.method === 'GET' && pathname === '/api/admin/users') {
      if (!authUser || authUser.role !== 'admin') {
        return sendError(res, 403, '只有系統管理員有權限存取帳號管理列表');
      }
      const users = await getAllUsers();
      return sendJson(res, 200, users);
    }

    // API: POST /api/admin/users -> Create new user
    if (req.method === 'POST' && pathname === '/api/admin/users') {
      if (!authUser || authUser.role !== 'admin') {
        return sendError(res, 403, '只有系統管理員有權限建立新帳號');
      }
      const body = await readJsonBody(req);
      try {
        const newUser = await createUser(body);
        return sendJson(res, 201, newUser);
      } catch (err) {
        return sendError(res, 400, err.message);
      }
    }

    // API: PUT /api/admin/users/:id/status -> Enable/Disable user
    const userStatusMatch = pathname.match(/^\/api\/admin\/users\/([a-zA-Z0-9_-]+)\/status$/);
    if (req.method === 'PUT' && userStatusMatch) {
      if (!authUser || authUser.role !== 'admin') {
        return sendError(res, 403, '只有系統管理員有權限變更帳號啟用狀態');
      }
      const targetUserId = userStatusMatch[1];
      const body = await readJsonBody(req);
      try {
        const updatedUser = await setUserDisabled(targetUserId, body.disabled, authUser.id);
        return sendJson(res, 200, updatedUser);
      } catch (err) {
        return sendError(res, 400, err.message);
      }
    }

    // API: POST /api/admin/users/:id/reset-password -> Reset user password
    const userResetMatch = pathname.match(/^\/api\/admin\/users\/([a-zA-Z0-9_-]+)\/reset-password$/);
    if (req.method === 'POST' && userResetMatch) {
      if (!authUser || authUser.role !== 'admin') {
        return sendError(res, 403, '只有系統管理員有權限重置使用者密碼');
      }
      const targetUserId = userResetMatch[1];
      const body = await readJsonBody(req);
      try {
        const updatedUser = await resetUserPassword(targetUserId, body.newPassword);
        return sendJson(res, 200, { success: true, user: updatedUser });
      } catch (err) {
        return sendError(res, 400, err.message);
      }
    }

    // API: DELETE /api/admin/users/:id -> Delete user
    const userDeleteMatch = pathname.match(/^\/api\/admin\/users\/([a-zA-Z0-9_-]+)$/);
    if (req.method === 'DELETE' && userDeleteMatch) {
      if (!authUser || authUser.role !== 'admin') {
        return sendError(res, 403, '只有系統管理員有權限刪除帳號');
      }
      const targetUserId = userDeleteMatch[1];
      try {
        await deleteUser(targetUserId, authUser.id);
        return sendJson(res, 200, { success: true, id: targetUserId });
      } catch (err) {
        return sendError(res, 400, err.message);
      }
    }

    // API: GET /api/clis -> List available CLI adapters
    if (req.method === 'GET' && pathname === '/api/clis') {
      const clis = await listAdapters();
      return sendJson(res, 200, clis);
    }

    // API: GET /api/sessions -> List sessions belonging to current user
    if (req.method === 'GET' && pathname === '/api/sessions') {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再檢視對話紀錄');
      }
      const sessions = loadSessions();
      const list = Object.values(sessions)
        .filter(s => s.userId === authUser.id || (!s.userId && authUser.role === 'admin'))
        .map(s => ({
          id: s.id,
          title: s.title || '新對話',
          cli: s.cli || 'gemini',
          updatedAt: s.updatedAt || Date.now()
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return sendJson(res, 200, list);
    }

    // API: POST /api/sessions -> Create a new session bound to current user
    if (req.method === 'POST' && pathname === '/api/sessions') {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再建立對話');
      }
      const body = await readJsonBody(req).catch(() => ({}));
      const newId = crypto.randomUUID();
      const customTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 50) : '新對話';
      const newSession = {
        id: newId,
        userId: authUser.id,
        title: customTitle,
        isCustomTitle: customTitle !== '新對話',
        cli: body.cli || 'gemini',
        updatedAt: Date.now(),
        messages: []
      };

      const sessions = loadSessions();
      sessions[newId] = newSession;
      await saveSessions(sessions);

      return sendJson(res, 201, newSession);
    }

    // API: PUT /api/sessions/:id/title -> Rename session title
    const sessionTitleMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)\/title$/);
    if (req.method === 'PUT' && sessionTitleMatch) {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再修改會話名稱');
      }
      const id = sessionTitleMatch[1];
      const body = await readJsonBody(req);
      const { title } = body;
      if (!title || typeof title !== 'string' || !title.trim()) {
        return sendError(res, 400, '對話名稱不能為空');
      }

      const sessions = loadSessions();
      const session = sessions[id];
      if (!session) {
        return sendError(res, 404, '會話不存在');
      }
      if (session.userId && session.userId !== authUser.id) {
        return sendError(res, 403, '您無權修改其他使用者的對話名稱');
      }

      session.title = title.trim().slice(0, 50);
      session.isCustomTitle = true;
      session.updatedAt = Date.now();
      await saveSessions(sessions);

      return sendJson(res, 200, {
        success: true,
        session: {
          id: session.id,
          title: session.title,
          updatedAt: session.updatedAt
        }
      });
    }

    // API: GET /api/sessions/:id -> Get specific session (isolated by user)
    const getSessionMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)$/);
    if (req.method === 'GET' && getSessionMatch) {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再檢視對話紀錄');
      }
      const id = getSessionMatch[1];
      const sessions = loadSessions();
      const session = sessions[id];
      if (!session) {
        return sendError(res, 404, '會話不存在');
      }
      if (session.userId && session.userId !== authUser.id) {
        return sendError(res, 403, '您無權存取其他使用者的對話紀錄');
      }
      return sendJson(res, 200, session);
    }

    // API: DELETE /api/sessions/:id -> Delete specific session (isolated by user)
    if (req.method === 'DELETE' && getSessionMatch) {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再執行刪除');
      }
      const id = getSessionMatch[1];
      const sessions = loadSessions();
      const session = sessions[id];
      if (!session) {
        return sendError(res, 404, '欲刪除的會話不存在');
      }
      if (session.userId && session.userId !== authUser.id) {
        return sendError(res, 403, '您無權刪除其他使用者的對話紀錄');
      }
      delete sessions[id];
      await saveSessions(sessions);
      return sendJson(res, 200, { success: true, id });
    }

    // API: POST /api/chat -> Chat with selected CLI via Adapter
    if (req.method === 'POST' && pathname === '/api/chat') {
      if (!authUser) {
        return sendError(res, 401, '請先登入後再發送對話訊息');
      }
      const body = await readJsonBody(req);
      let { sessionId, message, cli, title } = body;

      if (!message || typeof message !== 'string' || !message.trim()) {
        return sendError(res, 400, '訊息內容不能為空');
      }

      message = message.trim();
      const sessions = loadSessions();

      // Ensure session exists or auto-create with userId
      if (!sessionId || !sessions[sessionId]) {
        sessionId = crypto.randomUUID();
        const initialTitle = (typeof title === 'string' && title.trim())
          ? title.trim().slice(0, 50)
          : (message.slice(0, 18) + (message.length > 18 ? '...' : ''));
        sessions[sessionId] = {
          id: sessionId,
          userId: authUser.id,
          title: initialTitle,
          isCustomTitle: Boolean(title && title.trim()),
          cli: cli || 'gemini',
          updatedAt: Date.now(),
          messages: []
        };
      }

      const session = sessions[sessionId];

      // Check session ownership
      if (session.userId && session.userId !== authUser.id) {
        return sendError(res, 403, '您無權向其他使用者的對話發送訊息');
      }
      if (!session.userId) {
        session.userId = authUser.id;
      }

      // Update session CLI if user changed it in UI
      if (cli) {
        session.cli = cli;
      } else if (!session.cli) {
        session.cli = 'gemini';
      }

      // Update session title if not already custom titled and currently default
      if (!session.isCustomTitle && (!session.title || session.title === '新對話') && session.messages.length === 0) {
        session.title = message.slice(0, 18) + (message.length > 18 ? '...' : '');
      }

      // Get appropriate CLI Adapter
      const adapter = getAdapter(session.cli);

      // Assemble prompt with history
      const prompt = adapter.buildPrompt(session.messages || [], message, 10);

      // Abort controller linked to client connection closing
      const abortController = new AbortController();
      req.on('close', () => {
        if (!res.writableEnded) {
          abortController.abort();
        }
      });

      // Execute through CLI Adapter (with user-isolated proxy environment & abort signal)
      let reply = '';
      try {
        reply = await adapter.execute(prompt, 90000, {
          userId: session.userId || authUser.id,
          signal: abortController.signal
        });
      } catch (cliErr) {
        if (abortController.signal.aborted) {
          console.log(`[${adapter.name}] 用戶中斷了生成請求`);
          return; // Connection already closed by client
        }
        console.error(`[${adapter.name} Error]:`, cliErr.message);
        return sendError(res, 500, `${adapter.name} 呼叫失敗: ${cliErr.message}`);
      }

      const now = Date.now();
      session.messages.push({
        role: 'user',
        content: message,
        timestamp: now
      });
      session.messages.push({
        role: 'model',
        content: reply,
        timestamp: now + 1,
        cli: adapter.id,
        cliName: adapter.name,
        cliIcon: adapter.icon
      });
      session.updatedAt = Date.now();

      sessions[sessionId] = session;
      await saveSessions(sessions);

      return sendJson(res, 200, {
        sessionId,
        reply,
        title: session.title,
        cli: adapter.id,
        cliName: adapter.name,
        cliIcon: adapter.icon
      });
    }

    // Fallback: Static Files
    if (req.method === 'GET') {
      return serveStaticFile(req, res, pathname);
    }

    return sendError(res, 405, '不支援的 HTTP 方法');
  } catch (err) {
    console.error('[Server Unhandled Error]:', err);
    return sendError(res, 500, `伺服器內部錯誤: ${err.message}`);
  }
});

async function bootstrap() {
  await initUsers();
  await initSettings();
  server.listen(PORT, () => {
    console.log(`===========================================`);
    console.log(`🚀 本地多代理網頁聊天室伺服器已啟動！`);
    console.log(`🌐 網址: http://localhost:${PORT}`);
    console.log(`📁 數據儲存目錄: ${DATA_DIR}`);
    console.log(`===========================================`);
  });
}

bootstrap();
