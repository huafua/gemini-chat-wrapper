import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { readJson, writeJson } from '../utils/db.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSIONS_FILE = path.resolve(__dirname, '../../data/sessions.json');
const MESSAGES_FILE = path.resolve(__dirname, '../../data/messages.json');

// 所有會話 API 皆需先通過身份驗證
router.use(authenticateToken);

/**
 * 取得當前使用者的所有對話會話: GET /api/sessions
 */
router.get('/', async (req, res) => {
  try {
    const sessions = await readJson(SESSIONS_FILE, []);
    const userSessions = sessions
      .filter(s => s.userId === req.user.id)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    res.json(userSessions);
  } catch (error) {
    console.error('[Sessions] Fetch error:', error);
    res.status(500).json({ error: '無法讀取會話清單' });
  }
});

/**
 * 建立新對話會話: POST /api/sessions
 */
router.post('/', async (req, res) => {
  try {
    const { title } = req.body;
    const now = new Date().toISOString();
    const newSession = {
      id: crypto.randomUUID(),
      userId: req.user.id,
      title: title?.trim() || '新對話',
      cliSessionId: null,
      status: 'ready',
      createdAt: now,
      updatedAt: now
    };

    const sessions = await readJson(SESSIONS_FILE, []);
    sessions.push(newSession);
    await writeJson(SESSIONS_FILE, sessions);

    // 在 messages.json 中初始化該 session 的訊息列表
    const messages = await readJson(MESSAGES_FILE, {});
    messages[newSession.id] = [];
    await writeJson(MESSAGES_FILE, messages);

    res.status(201).json(newSession);
  } catch (error) {
    console.error('[Sessions] Create error:', error);
    res.status(500).json({ error: '無法建立新會話' });
  }
});

/**
 * 取得特定會話的歷史訊息: GET /api/sessions/:sessionId/messages
 */
router.get('/:sessionId/messages', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const sessions = await readJson(SESSIONS_FILE, []);
    const session = sessions.find(s => s.id === sessionId);

    if (!session) {
      return res.status(404).json({ error: '找不到該對話會話' });
    }

    // 權限檢查：只有會話擁有者可以讀取
    if (session.userId !== req.user.id) {
      return res.status(403).json({ error: '無權存取此會話' });
    }

    const messages = await readJson(MESSAGES_FILE, {});
    const sessionMessages = messages[sessionId] || [];

    res.json(sessionMessages);
  } catch (error) {
    console.error('[Messages] Fetch error:', error);
    res.status(500).json({ error: '無法讀取訊息紀錄' });
  }
});

/**
 * 刪除特定會話: DELETE /api/sessions/:sessionId
 */
router.delete('/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const sessions = await readJson(SESSIONS_FILE, []);
    const sessionIndex = sessions.findIndex(s => s.id === sessionId);

    if (sessionIndex === -1) {
      return res.status(404).json({ error: '找不到該對話會話' });
    }

    if (sessions[sessionIndex].userId !== req.user.id) {
      return res.status(403).json({ error: '無權刪除此會話' });
    }

    sessions.splice(sessionIndex, 1);
    await writeJson(SESSIONS_FILE, sessions);

    const messages = await readJson(MESSAGES_FILE, {});
    delete messages[sessionId];
    await writeJson(MESSAGES_FILE, messages);

    res.json({ success: true, message: '會話已刪除' });
  } catch (error) {
    console.error('[Sessions] Delete error:', error);
    res.status(500).json({ error: '無法刪除會話' });
  }
});

export default router;
