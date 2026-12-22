import os from 'node:os';

export function getNetworkInfo(port) {
  const numericPort = Number(port) || 4000;
  const interfaces = os.networkInterfaces();
  const seen = new Set();

  for (const entries of Object.values(interfaces)) {
    if (!Array.isArray(entries)) continue;
    for (const info of entries) {
      if (!info || info.internal) continue;
      const isIpv4 = info.family === 'IPv4' || info.family === 4;
      if (!isIpv4 || !info.address) continue;
      if (info.address.startsWith('127.') || info.address.startsWith('169.254.')) continue;
      seen.add(info.address);
    }
  }

  const ips = Array.from(seen);
  return {
    port: numericPort,
    localUrl: `http://localhost:${numericPort}`,
    lanUrls: ips.map((ip) => `http://${ip}:${numericPort}`),
  };
}

export function httpError(statusCode, error, message = error, extra = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.errorCode = error;
  err.extra = extra;
  return err;
}

export function sendError(res, err) {
  const status = Number(err?.statusCode || 500);
  const code = err?.errorCode || (status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR');
  const body = {
    error: code,
    message: status >= 500 ? 'An unexpected server error occurred' : err?.message || code,
    ...(err?.extra && typeof err.extra === 'object' ? err.extra : {}),
  };
  sendJson(res, status, body);
}

export function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export const CSP_POLICY =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'";

export function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
}

export function setCorsHeaders(req, res) {
  const allowListRaw = process.env.ALLOWED_ORIGINS || '';
  if (!allowListRaw.trim()) return;

  const origin = req.headers?.origin;
  if (!origin || typeof origin !== 'string') return;

  const allowed = allowListRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
}

export async function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        req.resume();
        return;
      }
      if (!tooLarge) {
        chunks.push(chunk);
      }
    });

    req.on('end', () => {
      if (tooLarge) {
        reject(httpError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds 1 MB limit'));
        return;
      }
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(httpError(400, 'INVALID_JSON', 'Request body is not valid JSON'));
      }
    });

    req.on('error', reject);
  });
}

export function parseUrl(req) {
  const host = req.headers.host || 'localhost';
  return new URL(req.url || '/', `http://${host}`);
}

export function matchPath(pathname, pattern) {
  const pParts = pathname.split('/').filter(Boolean);
  const tParts = pattern.split('/').filter(Boolean);
  if (pParts.length !== tParts.length) return null;

  const params = {};
  for (let i = 0; i < tParts.length; i++) {
    if (tParts[i].startsWith(':')) {
      params[tParts[i].slice(1)] = decodeURIComponent(pParts[i]);
    } else if (tParts[i] !== pParts[i]) {
      return null;
    }
  }
  return params;
}

export function parsePositiveInt(val) {
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

export function toNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function safeJsonParse(raw, fallback) {
  if (raw == null) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

export function isModuleEnabled(config, mod) {
  return Array.isArray(config?.modules) && config.modules.includes(mod);
}

export function requireModule(config, mod, res) {
  if (!isModuleEnabled(config, mod)) {
    sendJson(res, 403, { error: 'MODULE_DISABLED', module: mod });
    return false;
  }
  return true;
}

export function sanitizeText(val, maxLen = 500) {
  if (val == null) return '';
  return String(val).trim().slice(0, maxLen);
}

export function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function getClientIp(req) {
  if (process.env.TRUST_PROXY === '1') {
    const xff = req.headers?.['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function isUniqueError(err) {
  const msg = String(err?.message || '');
  return err?.code === '23505' || /unique constraint|duplicate key/i.test(msg);
}
