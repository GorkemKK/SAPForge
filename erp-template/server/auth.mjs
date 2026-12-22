import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendJson } from './http-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.join(__dirname, 'data');

export const TOKEN_TTL_SECONDS = 60 * 60 * 8; // 8 hours
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;

let cachedSecret = null;
let cachedSecretPath = null;

function resolveDataDir() {
  const custom = process.env.ERP_DATA_DIR?.trim();
  return custom ? path.resolve(custom) : DEFAULT_DATA_DIR;
}

export function getAppSecret() {
  if (process.env.APP_SECRET && process.env.APP_SECRET.trim().length >= 16) {
    return process.env.APP_SECRET.trim();
  }
  const dataDir = resolveDataDir();
  const secretFile = path.join(dataDir, '.secret');
  if (cachedSecret && cachedSecretPath === secretFile) return cachedSecret;

  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        cachedSecretPath = secretFile;
        return cachedSecret;
      }
    }
  } catch {
    // Regenerate below if unreadable
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretFile, generated, { encoding: 'utf8', mode: 0o600 });
  cachedSecret = generated;
  cachedSecretPath = secretFile;
  return cachedSecret;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function validateNewPassword(newPassword, currentPassword) {
  const pwd = String(newPassword || '');
  if (pwd.length < 10) {
    return { valid: false, message: 'Password must be at least 10 characters long' };
  }
  if (!/[A-Za-z]/.test(pwd)) {
    return { valid: false, message: 'Password must contain at least one letter' };
  }
  if (!/[0-9]/.test(pwd)) {
    return { valid: false, message: 'Password must contain at least one digit' };
  }
  if (currentPassword != null && pwd === String(currentPassword)) {
    return { valid: false, message: 'New password must be different from current password' };
  }
  return { valid: true };
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buf.toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

export function signToken(userPayload, ttlSeconds = TOKEN_TTL_SECONDS) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userPayload.id,
      email: userPayload.email,
      role: userPayload.role,
      name: userPayload.name,
      department: userPayload.department || '',
      iat: now,
      exp: now + ttlSeconds,
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', getAppSecret()).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const signingInput = `${header}.${payload}`;
  const expectedSig = crypto
    .createHmac('sha256', getAppSecret())
    .update(signingInput)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsedHeader = JSON.parse(base64UrlDecode(header));
    if (parsedHeader?.alg !== 'HS256') return null;
    const parsed = JSON.parse(base64UrlDecode(payload));
    const now = Math.floor(Date.now() / 1000);
    if (typeof parsed.exp !== 'number' || parsed.exp < now) return null;
    if (!parsed.sub) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    department: row.department || '',
    must_change_password: Boolean(Number(row.must_change_password || 0)),
    password_changed_at: row.password_changed_at || null,
    created_at: row.created_at,
  };
}

export async function requireAuth(req, res, db, pathname = '') {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Missing bearer token' });
    return null;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    sendJson(res, 401, { error: 'INVALID_TOKEN', message: 'Token expired or invalid' });
    return null;
  }

  const userRow = await db.queryOne(
    `SELECT id, name, email, role, department, must_change_password, password_changed_at, created_at
     FROM users WHERE id = ?`,
    [payload.sub]
  );
  if (!userRow) {
    sendJson(res, 401, { error: 'USER_NOT_FOUND', message: 'User account no longer exists' });
    return null;
  }

  const user = toPublicUser(userRow);
  const exemptPaths = new Set(['/api/auth/me', '/api/auth/change-password']);
  if (user.must_change_password && pathname && !exemptPaths.has(pathname)) {
    sendJson(res, 403, {
      error: 'PASSWORD_CHANGE_REQUIRED',
      message: 'You must change your password before accessing the system',
    });
    return null;
  }

  return user;
}

export function requireRole(user, allowedRoles, res) {
  if (!user) {
    sendJson(res, 401, { error: 'UNAUTHORIZED' });
    return false;
  }
  if (user.role === 'ADMIN' || allowedRoles.includes(user.role)) {
    return true;
  }
  sendJson(res, 403, { error: 'FORBIDDEN', message: 'Insufficient role permissions' });
  return false;
}

export async function logAudit(db, user, action, entity, entityId = null, details = '') {
  try {
    const detailStr = typeof details === 'string' ? details : JSON.stringify(details ?? {});
    await db.execute(
      `INSERT INTO audit_logs (user_id, user_name, user_email, action, entity, entity_id, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user?.id ?? null,
        user?.name || 'System',
        user?.email || 'system@local',
        action,
        entity,
        entityId != null ? String(entityId) : null,
        detailStr.slice(0, 2000),
        new Date().toISOString(),
      ]
    );
  } catch {
    // Non-fatal so audit never breaks main transaction
  }
}
