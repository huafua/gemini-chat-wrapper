import jwt from 'jsonwebtoken';

export const JWT_SECRET = process.env.JWT_SECRET || 'cli-web-ui-local-secret-key-9988';

/**
 * 驗證 JWT Token 的中介軟體
 */
export function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: '未提供認證憑據，請重新登入' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: '無效或過期的憑據' });
    }
    req.user = user;
    next();
  });
}
