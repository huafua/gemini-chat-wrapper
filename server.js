const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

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

// Bridge to Gemini CLI
function callGeminiCLI(promptText, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const isWin = process.platform === 'win32';
    const cmd = isWin ? 'cmd.exe' : 'gemini';
    const args = isWin
      ? ['/c', 'gemini', '-p', '請閱讀以下對話上下文並接續回答使用者的最新提問：', '-o', 'text']
      : ['-p', '請閱讀以下對話上下文並接續回答使用者的最新提問：', '-o', 'text'];

    let stdoutData = '';
    let stderrData = '';
    let timedOut = false;

    const child = spawn(cmd, args, {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', LANG: 'C.UTF-8' }
    });

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', chunk => {
      stdoutData += chunk;
    });

    child.stderr.on('data', chunk => {
      stderrData += chunk;
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      reject(new Error(`Gemini CLI 執行逾時（超過 ${Math.round(timeoutMs / 1000)} 秒）`));
    }, timeoutMs);

    child.on('error', err => {
      clearTimeout(timer);
      reject(new Error(`無法啟動 Gemini CLI: ${err.message}`));
    });

    child.on('close', code => {
      clearTimeout(timer);
      if (timedOut) return;

      const cleanStdout = stripAnsi(stdoutData).trim();
      const cleanStderr = stripAnsi(stderrData).trim();

      if (code !== 0 && !cleanStdout) {
        return reject(new Error(cleanStderr || `Gemini CLI 異常退出 (代碼 ${code})`));
      }

      resolve(cleanStdout || '(Gemini 沒有回傳任何文字)');
    });

    // Write prompt into stdin
    try {
      child.stdin.write(promptText, 'utf8');
      child.stdin.end();
    } catch (writeErr) {
      clearTimeout(timer);
      reject(new Error(`寫入 Gemini CLI 輸入流失敗: ${writeErr.message}`));
    }
  });
}

// Build prompt with conversation history (N rounds)
function buildPrompt(historyMessages, currentMessage, maxRounds = 10) {
  const recentMessages = historyMessages.slice(-maxRounds * 2);
  if (recentMessages.length === 0) {
    return currentMessage;
  }

  let prompt = '以下是我們先前的對話紀錄，請根據上下文繼續回答最後一個問題：\n\n';
  for (const msg of recentMessages) {
    const roleLabel = msg.role === 'user' ? 'User' : 'Assistant';
    prompt += `${roleLabel}: ${msg.content}\n\n`;
  }
  prompt += `User: ${currentMessage}\n\nAssistant:\n`;
  return prompt;
}

// HTTP Helpers
function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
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
    // API: GET /api/sessions -> List all sessions
    if (req.method === 'GET' && pathname === '/api/sessions') {
      const sessions = loadSessions();
      const list = Object.values(sessions)
        .map(s => ({
          id: s.id,
          title: s.title || '新對話',
          updatedAt: s.updatedAt || Date.now()
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return sendJson(res, 200, list);
    }

    // API: POST /api/sessions -> Create a new session
    if (req.method === 'POST' && pathname === '/api/sessions') {
      const body = await readJsonBody(req).catch(() => ({}));
      const newId = crypto.randomUUID();
      const newSession = {
        id: newId,
        title: body.title || '新對話',
        updatedAt: Date.now(),
        messages: []
      };

      const sessions = loadSessions();
      sessions[newId] = newSession;
      await saveSessions(sessions);

      return sendJson(res, 201, newSession);
    }

    // API: GET /api/sessions/:id -> Get specific session
    const getSessionMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)$/);
    if (req.method === 'GET' && getSessionMatch) {
      const id = getSessionMatch[1];
      const sessions = loadSessions();
      const session = sessions[id];
      if (!session) {
        return sendError(res, 404, '會話不存在');
      }
      return sendJson(res, 200, session);
    }

    // API: DELETE /api/sessions/:id -> Delete specific session
    if (req.method === 'DELETE' && getSessionMatch) {
      const id = getSessionMatch[1];
      const sessions = loadSessions();
      if (!sessions[id]) {
        return sendError(res, 404, '欲刪除的會話不存在');
      }
      delete sessions[id];
      await saveSessions(sessions);
      return sendJson(res, 200, { success: true, id });
    }

    // API: POST /api/chat -> Chat with Gemini
    if (req.method === 'POST' && pathname === '/api/chat') {
      const body = await readJsonBody(req);
      let { sessionId, message } = body;

      if (!message || typeof message !== 'string' || !message.trim()) {
        return sendError(res, 400, '訊息內容不能為空');
      }

      message = message.trim();
      const sessions = loadSessions();

      // Ensure session exists or auto-create
      if (!sessionId || !sessions[sessionId]) {
        sessionId = crypto.randomUUID();
        sessions[sessionId] = {
          id: sessionId,
          title: message.slice(0, 18) + (message.length > 18 ? '...' : ''),
          updatedAt: Date.now(),
          messages: []
        };
      }

      const session = sessions[sessionId];

      // Update session title if it's the first message or currently default
      if ((!session.title || session.title === '新對話') && session.messages.length === 0) {
        session.title = message.slice(0, 18) + (message.length > 18 ? '...' : '');
      }

      // Assemble prompt with history
      const prompt = buildPrompt(session.messages || [], message, 10);

      // Call Gemini CLI
      let reply = '';
      try {
        reply = await callGeminiCLI(prompt);
      } catch (cliErr) {
        console.error('[Gemini CLI Error]:', cliErr.message);
        return sendError(res, 500, `Gemini CLI 呼叫失敗: ${cliErr.message}`);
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
        timestamp: now + 1
      });
      session.updatedAt = Date.now();

      sessions[sessionId] = session;
      await saveSessions(sessions);

      return sendJson(res, 200, {
        sessionId,
        reply,
        title: session.title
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

server.listen(PORT, () => {
  console.log(`===========================================`);
  console.log(`🚀 本地 Gemini Web Chat 伺服器已啟動！`);
  console.log(`🌐 網址: http://localhost:${PORT}`);
  console.log(`📁 數據儲存目錄: ${DATA_DIR}`);
  console.log(`===========================================`);
});
