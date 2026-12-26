import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

import authRouter from './routes/auth.js';
import sessionsRouter from './routes/sessions.js';
import { JWT_SECRET } from './middleware/auth.js';
import { readJson, writeJson } from './utils/db.js';
import { runGeminiPrompt } from './utils/cliManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSIONS_FILE = path.resolve(__dirname, '../data/sessions.json');
const MESSAGES_FILE = path.resolve(__dirname, '../data/messages.json');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;

// 中介軟體
app.use(express.json());
app.use(express.static(path.resolve(__dirname, '../public')));
app.use('/vendor/marked', express.static(path.resolve(__dirname, '../node_modules/marked/lib')));

// REST API 路由
app.use('/api/auth', authRouter);
app.use('/api/sessions', sessionsRouter);

// Socket.io 身份驗證中介軟體
io.use((socket, next) => {
  const token = socket.handshake.auth.token || socket.handshake.query.token;
  if (!token) {
    return next(new Error('未授權：缺少連線憑據'));
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return next(new Error('未授權：無效的憑據'));
    }
    socket.user = user;
    next();
  });
});

// 處理 WebSocket 連線
io.on('connection', (socket) => {
  console.log(`[Socket] 使用者已連線: ${socket.user.username} (${socket.id})`);

  // 1. 加入特定會話
  socket.on('join_session', async ({ sessionId }, callback) => {
    try {
      const sessions = await readJson(SESSIONS_FILE, []);
      const session = sessions.find(s => s.id === sessionId && s.userId === socket.user.id);

      if (!session) {
        return callback?.({ error: '會話不存在或無權存取' });
      }

      socket.join(sessionId);
      socket.emit('process_status', { status: 'ready', text: 'Gemini CLI 已就緒' });
      callback?.({ success: true, message: '成功進入會話' });
    } catch (error) {
      console.error('[Socket] 加入會話失敗:', error);
      callback?.({ error: error.message });
    }
  });

  // 2. 發送訊息至 Gemini CLI
  socket.on('send_input', async ({ sessionId, input, model }, callback) => {
    if (!sessionId || !input || !input.trim()) {
      return callback?.({ error: '參數無效' });
    }

    try {
      const sessions = await readJson(SESSIONS_FILE, []);
      const sessionIndex = sessions.findIndex(s => s.id === sessionId && s.userId === socket.user.id);

      if (sessionIndex === -1) {
        return callback?.({ error: '找不到該對話會話' });
      }

      const session = sessions[sessionIndex];

      // 確保具備 cliSessionId (若舊資料沒有則補上)
      if (!session.cliSessionId) {
        session.cliSessionId = crypto.randomUUID();
      }

      // 只有在已經成功使用此 ID 建立過 Gemini 會話後，才使用 --resume 續聊
      const isResume = Boolean(session.hasGeminiSession);

      // 儲存使用者的提問
      const messages = await readJson(MESSAGES_FILE, {});
      if (!messages[sessionId]) messages[sessionId] = [];

      const userMsg = {
        id: crypto.randomUUID(),
        role: 'user',
        content: input.trim(),
        status: 'completed',
        timestamp: new Date().toISOString()
      };
      messages[sessionId].push(userMsg);
      await writeJson(MESSAGES_FILE, messages);

      callback?.({ success: true, message: userMsg });

      // 更新前端狀態為思考/回答中
      socket.emit('process_status', { status: 'busy', text: 'Gemini 正在思考並產生回答...' });

      // 啟動 Gemini CLI 串流查詢
      runGeminiPrompt(session.cliSessionId, input.trim(), isResume, {
        model,
        onData: (chunk) => {
          socket.emit('cli_output', { text: chunk });
        },
        onDone: async (fullText) => {
          if (fullText) {
            const botMsg = {
              id: crypto.randomUUID(),
              role: 'cli',
              content: fullText,
              status: 'completed',
              timestamp: new Date().toISOString()
            };

            const latestMessages = await readJson(MESSAGES_FILE, {});
            if (!latestMessages[sessionId]) latestMessages[sessionId] = [];
            latestMessages[sessionId].push(botMsg);
            await writeJson(MESSAGES_FILE, latestMessages);

            // 標記該會話已成功初始化 Gemini CLI
            session.hasGeminiSession = true;
            session.updatedAt = new Date().toISOString();
            await writeJson(SESSIONS_FILE, sessions);

            socket.emit('message_saved', botMsg);
          }
          socket.emit('process_status', { status: 'ready', text: '已就緒' });
        },
        onError: (err) => {
          console.error('[Socket] Gemini CLI 執行失敗:', err);
          socket.emit('cli_output', { text: `\n[系統錯誤] ${err.message}` });
          socket.emit('process_status', { status: 'error', text: '執行錯誤' });
        }
      });

    } catch (error) {
      console.error('[Socket] 發送指令失敗:', error);
      callback?.({ error: error.message });
      socket.emit('process_status', { status: 'error', text: '錯誤' });
    }
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] 使用者斷線: ${socket.user.username}`);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n==================================================`);
  console.log(`  🚀 CLI Web UI 服務已啟動於: http://127.0.0.1:${PORT}`);
  console.log(`==================================================\n`);
});
