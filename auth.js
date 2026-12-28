const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// In-memory active tokens store: Map<token, { userId, username, role, expiresAt }>
const activeTokens = new Map();

// Password hashing with scrypt
function hashPassword(password, salt = null) {
  if (!salt) {
    salt = crypto.randomBytes(16).toString('hex');
  }
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, storedHash, salt) {
  try {
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(storedHash, 'hex'));
  } catch (_) {
    return false;
  }
}

// Safe storage write queue
let isWriting = false;
const writeQueue = [];

function loadUsersData() {
  try {
    if (!fs.existsSync(USERS_FILE)) {
      return { users: [] };
    }
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[Auth] Error reading users.json:', err.message);
    return { users: [] };
  }
}

function saveUsersData(data) {
  return new Promise((resolve, reject) => {
    writeQueue.push({ data, resolve, reject });
    processWriteQueue();
  });
}

function processWriteQueue() {
  if (isWriting || writeQueue.length === 0) return;
  isWriting = true;
  const { data, resolve, reject } = writeQueue.shift();
  const tmpFile = `${USERS_FILE}.tmp.${Date.now()}`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, USERS_FILE);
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

// Initialize users.json with default admin if none exists
async function initUsers() {
  const data = loadUsersData();
  if (!Array.isArray(data.users) || data.users.length === 0) {
    console.log('[Auth] 未檢測到用戶資料，自動建立預設管理員帳號 (admin / admin123)...');
    const { hash, salt } = hashPassword('admin123');
    const defaultAdmin = {
      id: crypto.randomUUID(),
      username: 'admin',
      passwordHash: hash,
      salt: salt,
      role: 'admin',
      disabled: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    data.users = [defaultAdmin];
    await saveUsersData(data);
    console.log('[Auth] 預設管理員帳號建立完成！');
  }
}

// Find user helpers
function findUserByUsername(username) {
  const data = loadUsersData();
  return data.users.find(u => u.username.toLowerCase() === username.toLowerCase().trim());
}

function findUserById(id) {
  const data = loadUsersData();
  return data.users.find(u => u.id === id);
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, salt, ...safeUser } = user;
  return safeUser;
}

// Token management
function createSessionToken(user) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 days
  activeTokens.set(token, {
    userId: user.id,
    username: user.username,
    role: user.role,
    expiresAt
  });
  return token;
}

function revokeSessionToken(token) {
  if (token) {
    activeTokens.delete(token);
  }
}

function validateSessionToken(token) {
  if (!token) return null;
  const session = activeTokens.get(token);
  if (!session) return null;

  if (Date.now() > session.expiresAt) {
    activeTokens.delete(token);
    return null;
  }

  // Double check user still exists and not disabled
  const user = findUserById(session.userId);
  if (!user || user.disabled) {
    activeTokens.delete(token);
    return null;
  }

  return sanitizeUser(user);
}

// Extract token from request (Header or Cookie)
function extractTokenFromRequest(req) {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  const cookieHeader = req.headers['cookie'];
  if (cookieHeader) {
    const cookies = cookieHeader.split(';');
    for (const cookie of cookies) {
      const [name, val] = cookie.trim().split('=');
      if (name === 'auth_token' && val) {
        return decodeURIComponent(val);
      }
    }
  }

  return null;
}

function getAuthUser(req) {
  const token = extractTokenFromRequest(req);
  return validateSessionToken(token);
}

// User CRUD Operations
async function getAllUsers() {
  const data = loadUsersData();
  return data.users.map(sanitizeUser);
}

async function createUser({ username, password, role = 'user' }) {
  if (!username || typeof username !== 'string' || !username.trim()) {
    throw new Error('帳號名稱不能為空');
  }
  if (!password || typeof password !== 'string' || password.length < 4) {
    throw new Error('密碼長度至少需 4 個字元');
  }

  const trimmedUsername = username.trim();
  if (findUserByUsername(trimmedUsername)) {
    throw new Error(`帳號名稱 "${trimmedUsername}" 已被使用`);
  }

  const validRoles = ['admin', 'user'];
  const userRole = validRoles.includes(role) ? role : 'user';

  const { hash, salt } = hashPassword(password);
  const newUser = {
    id: crypto.randomUUID(),
    username: trimmedUsername,
    passwordHash: hash,
    salt: salt,
    role: userRole,
    disabled: false,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  const data = loadUsersData();
  data.users.push(newUser);
  await saveUsersData(data);

  return sanitizeUser(newUser);
}

async function setUserDisabled(id, disabled, operatorId) {
  if (id === operatorId) {
    throw new Error('無法禁用自己當前登入的帳號');
  }

  const data = loadUsersData();
  const user = data.users.find(u => u.id === id);
  if (!user) {
    throw new Error('欲操作的使用者不存在');
  }

  user.disabled = Boolean(disabled);
  user.updatedAt = Date.now();

  // If disabled, revoke all their active tokens
  if (user.disabled) {
    for (const [token, session] of activeTokens.entries()) {
      if (session.userId === id) {
        activeTokens.delete(token);
      }
    }
  }

  await saveUsersData(data);
  return sanitizeUser(user);
}

async function resetUserPassword(id, newPassword) {
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 4) {
    throw new Error('新密碼長度至少需 4 個字元');
  }

  const data = loadUsersData();
  const user = data.users.find(u => u.id === id);
  if (!user) {
    throw new Error('欲重置密碼的使用者不存在');
  }

  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.salt = salt;
  user.updatedAt = Date.now();

  // Revoke active sessions
  for (const [token, session] of activeTokens.entries()) {
    if (session.userId === id) {
      activeTokens.delete(token);
    }
  }

  await saveUsersData(data);
  return sanitizeUser(user);
}

async function changeUserPassword(userId, oldPassword, newPassword) {
  if (!oldPassword || !newPassword) {
    throw new Error('舊密碼與新密碼皆不能為空');
  }
  if (newPassword.length < 4) {
    throw new Error('新密碼長度至少需 4 個字元');
  }

  const data = loadUsersData();
  const user = data.users.find(u => u.id === userId);
  if (!user) {
    throw new Error('使用者不存在');
  }

  if (!verifyPassword(oldPassword, user.passwordHash, user.salt)) {
    throw new Error('目前舊密碼輸入錯誤');
  }

  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.salt = salt;
  user.updatedAt = Date.now();

  await saveUsersData(data);
  return sanitizeUser(user);
}

async function deleteUser(id, operatorId) {
  if (id === operatorId) {
    throw new Error('無法刪除自己當前登入的帳號');
  }

  const data = loadUsersData();
  const index = data.users.findIndex(u => u.id === id);
  if (index === -1) {
    throw new Error('欲刪除的使用者不存在');
  }

  data.users.splice(index, 1);

  // Revoke tokens
  for (const [token, session] of activeTokens.entries()) {
    if (session.userId === id) {
      activeTokens.delete(token);
    }
  }

  await saveUsersData(data);
  return true;
}

module.exports = {
  initUsers,
  hashPassword,
  verifyPassword,
  findUserByUsername,
  findUserById,
  sanitizeUser,
  createSessionToken,
  revokeSessionToken,
  validateSessionToken,
  extractTokenFromRequest,
  getAuthUser,
  getAllUsers,
  createUser,
  setUserDisabled,
  resetUserPassword,
  changeUserPassword,
  deleteUser
};
