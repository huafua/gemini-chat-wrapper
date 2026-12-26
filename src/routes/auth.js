import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { readJson, writeJson } from '../utils/db.js';
import { JWT_SECRET, authenticateToken } from '../middleware/auth.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_FILE = path.resolve(__dirname, '../../data/users.json');

/**
 * 註冊 API: POST /api/auth/register
 */
router.post('/register', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password || username.trim().length < 2 || password.length < 4) {
      return res.status(400).json({ error: '帳號至少需 2 字元，密碼至少需 4 字元' });
    }

    const users = await readJson(USERS_FILE, []);
    const existing = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());

    if (existing) {
      return res.status(409).json({ error: '此使用者名稱已被註冊' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const newUser = {
      id: crypto.randomUUID(),
      username: username.trim(),
      passwordHash,
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    await writeJson(USERS_FILE, users);

    const token = jwt.sign(
      { id: newUser.id, username: newUser.username },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      message: '註冊成功',
      token,
      user: { id: newUser.id, username: newUser.username }
    });
  } catch (error) {
    console.error('[Auth] Register error:', error);
    return res.status(500).json({ error: '伺服器內部錯誤' });
  }
});

/**
 * 登入 API: POST /api/auth/login
 */
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: '請提供帳號與密碼' });
    }

    const users = await readJson(USERS_FILE, []);
    const user = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());

    if (!user) {
      return res.status(401).json({ error: '帳號或密碼錯誤' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: '帳號或密碼錯誤' });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      message: '登入成功',
      token,
      user: { id: user.id, username: user.username }
    });
  } catch (error) {
    console.error('[Auth] Login error:', error);
    return res.status(500).json({ error: '伺服器內部錯誤' });
  }
});

/**
 * 取得目前使用者資訊: GET /api/auth/me
 */
router.get('/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

/**
 * 修改密碼 API: POST /api/auth/change-password
 */
router.post('/change-password', authenticateToken, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({ error: '請提供舊密碼與新密碼' });
    }

    if (newPassword.length < 4) {
      return res.status(400).json({ error: '新密碼長度至少需 4 個字元' });
    }

    const users = await readJson(USERS_FILE, []);
    const user = users.find(u => u.id === req.user.id);

    if (!user) {
      return res.status(404).json({ error: '找不到該使用者' });
    }

    const isMatch = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ error: '目前密碼不正確' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.updatedAt = new Date().toISOString();
    await writeJson(USERS_FILE, users);

    return res.json({ success: true, message: '密碼修改成功！' });
  } catch (error) {
    console.error('[Auth] Change password error:', error);
    return res.status(500).json({ error: '無法更新密碼，請稍後再試' });
  }
});

export default router;
