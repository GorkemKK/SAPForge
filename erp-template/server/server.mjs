import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hashPassword,
  LOCKOUT_MINUTES,
  logAudit,
  MAX_FAILED_ATTEMPTS,
  requireAuth,
  signToken,
  toPublicUser,
  validateNewPassword,
  verifyPassword,
} from './auth.mjs';
import { createDbAdapter } from './db/adapter.mjs';
import { ensureSchema } from './db/schema.mjs';
import { seedDatabase } from './db/seed.mjs';
import {
  applySecurityHeaders,
  getClientIp,
  getNetworkInfo,
  parseUrl,
  readJsonBody,
  sendError,
  sendJson,
  setCorsHeaders,
} from './http-utils.mjs';
import { logEvent, logRequest } from './lib/logger.mjs';
import { handleAdminRoutes } from './routes/admin.mjs';
import { handleDashboardRoutes } from './routes/dashboard.mjs';
import { handleFiRoutes } from './routes/fi.mjs';
import { handleHrRoutes } from './routes/hr.mjs';
import { handleMmRoutes } from './routes/mm.mjs';
import { handlePpRoutes } from './routes/pp.mjs';
import { handleSdRoutes } from './routes/sd.mjs';
import { recordChanges } from './services/change-documents.mjs';
import { createRateLimiter } from './services/rate-limit.mjs';
import { getActiveTcodes } from './tcodes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const OPENAPI_PATH = path.join(__dirname, 'openapi.json');
const APP_VERSION = '1.0.0';

const loginLimiter = createRateLimiter({ maxRequests: 20, windowMs: 60 * 1000 });

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export function loadConfig() {
  const customCfg = process.env.ERP_CONFIG_PATH?.trim();
  if (customCfg) {
    const resolved = path.resolve(customCfg);
    if (!fs.existsSync(resolved)) {
      throw new Error(`ERP_CONFIG_PATH file not found: ${resolved}`);
    }
    return JSON.parse(fs.readFileSync(resolved, 'utf8'));
  }
  const primaryPath = path.join(__dirname, 'erp.config.json');
  const fallbackPath = path.join(__dirname, 'erp.config.default.json');
  const targetPath = fs.existsSync(primaryPath) ? primaryPath : fallbackPath;
  if (!fs.existsSync(targetPath)) {
    throw new Error('Neither erp.config.json nor erp.config.default.json was found.');
  }
  return JSON.parse(fs.readFileSync(targetPath, 'utf8'));
}

function sanitizeHexColor(raw, fallback = '#0066cc') {
  const value = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(value) || /^#[0-9a-fA-F]{3}$/.test(value)) {
    return value;
  }
  return fallback;
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildWebManifest(config) {
  const companyName = config?.company?.name || 'SAPForge ERP';
  const appTitle = config?.deployment?.appTitle || companyName;
  const shortRaw = String(config?.company?.logoText || companyName).trim();
  const shortName = (shortRaw || 'ERP').slice(0, 12);
  const themeColor = sanitizeHexColor(config?.company?.primaryColor, '#0066cc');

  return {
    name: appTitle,
    short_name: shortName,
    description: `${companyName} — ERP`,
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: themeColor,
    icons: [
      {
        src: './app-icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any maskable',
      },
    ],
  };
}

function buildAppIconSvg(config) {
  const bg = sanitizeHexColor(config?.company?.primaryColor, '#0066cc');
  const monogramRaw = String(config?.company?.logoText || config?.company?.name || 'ERP')
    .trim()
    .toUpperCase()
    .slice(0, 4);
  const monogram = escapeXml(monogramRaw || 'ERP');
  const fontSize = monogramRaw.length <= 2 ? 52 : monogramRaw.length === 3 ? 42 : 34;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="${monogram}">
  <rect width="128" height="128" rx="24" fill="${bg}"/>
  <text x="64" y="64" fill="#ffffff" font-family="IBM Plex Sans, Segoe UI, system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="700" text-anchor="middle" dominant-baseline="central" letter-spacing="-0.02em">${monogram}</text>
</svg>
`;
}

const SERVICE_WORKER_JS = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET') {
    e.respondWith(fetch(e.request));
  }
});
`;

function buildPublicConfig(config, dbType) {
  return {
    company: {
      name: config?.company?.name || 'SAPForge ERP',
      slug: config?.company?.slug || 'erp',
      companyCode: config?.company?.companyCode || '1000',
      sector: config?.company?.sector || '',
      taxId: config?.company?.taxId || '',
      primaryColor: config?.company?.primaryColor || '#0066cc',
      logoText: config?.company?.logoText || 'SF',
      ...(config?.company?.logoDataUrl ? { logoDataUrl: config.company.logoDataUrl } : {}),
    },
    localization: {
      language: config?.localization?.language === 'en' ? 'en' : 'tr',
      currency: config?.localization?.currency || 'TRY',
      vatRate: Number(config?.localization?.vatRate ?? 20),
    },
    modules: Array.isArray(config?.modules) ? config.modules : [],
    customFields: Array.isArray(config?.customFields) ? config.customFields : [],
    deployment: {
      dbType,
      port: Number(process.env.PORT || config?.deployment?.port || 4000),
      appTitle: config?.deployment?.appTitle || config?.company?.name || 'SAPForge ERP',
    },
    tcodes: getActiveTcodes(config),
  };
}

function serveStaticFile(req, res, pathname) {
  if (!fs.existsSync(PUBLIC_DIR)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><body style="font-family:system-ui;padding:3rem"><h1>SAPForge ERP API Running</h1><p>Frontend build not found in <code>./public</code>. Run <code>npm run build:erp</code> to generate the UI.</p></body></html>'
    );
    return;
  }

  let decoded = '/';
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    sendJson(res, 400, { error: 'BAD_PATH' });
    return;
  }

  const relativePath = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolvedPath = path.resolve(PUBLIC_DIR, relativePath);

  if (!resolvedPath.startsWith(PUBLIC_DIR + path.sep) && resolvedPath !== PUBLIC_DIR) {
    sendJson(res, 403, { error: 'FORBIDDEN' });
    return;
  }

  let fileToServe = resolvedPath;
  if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
    const indexHtml = path.join(PUBLIC_DIR, 'index.html');
    if (fs.existsSync(indexHtml)) {
      fileToServe = indexHtml;
    } else {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return;
    }
  }

  const ext = path.extname(fileToServe).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=3600';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(fileToServe).pipe(res);
}

async function start() {
  const config = loadConfig();
  const db = await createDbAdapter(config);
  await ensureSchema(db, config);
  await seedDatabase(db, config);

  const port = Number(process.env.PORT || config?.deployment?.port || 4000);
  const host = process.env.HOST || '0.0.0.0';

  const server = http.createServer(async (req, res) => {
    const startedAt = Date.now();
    const reqId = req.headers['x-request-id']
      ? String(req.headers['x-request-id']).slice(0, 64)
      : crypto.randomUUID().slice(0, 12);
    res.setHeader('X-Request-Id', reqId);

    applySecurityHeaders(res);
    setCorsHeaders(req, res);

    const url = parseUrl(req);
    const pathname = url.pathname;
    const method = (req.method || 'GET').toUpperCase();
    let authedUserEmail = null;

    res.once('finish', () => {
      logRequest({
        reqId,
        method,
        path: pathname,
        status: res.statusCode,
        ms: Date.now() - startedAt,
        user: authedUserEmail,
      });
    });

    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      // Dynamic PWA endpoints (public, before static SPA fallback)
      if (pathname === '/manifest.webmanifest' && (method === 'GET' || method === 'HEAD')) {
        const body = JSON.stringify(buildWebManifest(config), null, 2);
        res.writeHead(200, {
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        res.end(method === 'HEAD' ? undefined : body);
        return;
      }

      if (pathname === '/app-icon.svg' && (method === 'GET' || method === 'HEAD')) {
        const body = buildAppIconSvg(config);
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        res.end(method === 'HEAD' ? undefined : body);
        return;
      }

      if (pathname === '/sw.js' && (method === 'GET' || method === 'HEAD')) {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        res.end(method === 'HEAD' ? undefined : SERVICE_WORKER_JS);
        return;
      }

      // Public API endpoints
      if (pathname === '/api/health' && method === 'GET') {
        sendJson(res, 200, {
          status: 'ok',
          dbType: db.dbType,
          company: config?.company?.name || 'SAPForge ERP',
          version: APP_VERSION,
        });
        return;
      }

      if (pathname === '/api/openapi.json' && method === 'GET') {
        if (!fs.existsSync(OPENAPI_PATH)) {
          sendJson(res, 404, { error: 'OPENAPI_NOT_FOUND' });
          return;
        }
        const spec = fs.readFileSync(OPENAPI_PATH, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        });
        res.end(spec);
        return;
      }

      if (pathname === '/api/config' && method === 'GET') {
        sendJson(res, 200, buildPublicConfig(config, db.dbType));
        return;
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const ip = getClientIp(req);
        const rate = loginLimiter.check(ip);
        if (!rate.allowed) {
          res.setHeader('Retry-After', String(rate.retryAfterSec));
          sendJson(res, 429, {
            error: 'RATE_LIMITED',
            message: 'Too many login attempts. Please try again later.',
          });
          return;
        }

        const body = await readJsonBody(req);
        const email = String(body.email || '')
          .trim()
          .toLowerCase();
        const password = String(body.password || '');

        if (!email || !password) {
          sendJson(res, 400, {
            error: 'VALIDATION_ERROR',
            message: 'Email and password are required',
          });
          return;
        }

        const userRow = await db.queryOne('SELECT * FROM users WHERE email = ?', [email]);
        if (userRow?.locked_until) {
          const lockedUntilMs = Date.parse(userRow.locked_until);
          if (Number.isFinite(lockedUntilMs) && lockedUntilMs > Date.now()) {
            sendJson(res, 423, {
              error: 'ACCOUNT_LOCKED',
              message: 'Account is temporarily locked due to failed login attempts',
              lockedUntil: userRow.locked_until,
            });
            return;
          }
        }

        if (!userRow || !verifyPassword(password, userRow.password_hash)) {
          if (userRow) {
            const attempts = Number(userRow.failed_attempts || 0) + 1;
            let lockedUntil = null;
            if (attempts >= MAX_FAILED_ATTEMPTS) {
              lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
            }
            await db.execute(
              'UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?',
              [attempts, lockedUntil, userRow.id]
            );
            if (lockedUntil) {
              await logAudit(
                db,
                { id: userRow.id, name: userRow.name, email: userRow.email },
                'LOCKOUT',
                'auth',
                userRow.id,
                `Locked until ${lockedUntil}`
              );
              sendJson(res, 423, {
                error: 'ACCOUNT_LOCKED',
                message: 'Account is temporarily locked due to failed login attempts',
                lockedUntil,
              });
              return;
            }
          }
          sendJson(res, 401, {
            error: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password',
          });
          return;
        }

        if (Number(userRow.failed_attempts || 0) > 0 || userRow.locked_until) {
          await db.execute(
            'UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?',
            [userRow.id]
          );
        }

        const safeUser = toPublicUser(userRow);
        authedUserEmail = safeUser.email;
        const token = signToken(safeUser);
        await logAudit(db, safeUser, 'LOGIN', 'auth', safeUser.id, 'Successful login');
        sendJson(res, 200, { token, user: safeUser });
        return;
      }

      // All other /api/* routes require authentication
      if (pathname.startsWith('/api/')) {
        const user = await requireAuth(req, res, db, pathname);
        if (!user) return;
        authedUserEmail = user.email;

        if (pathname === '/api/auth/me' && method === 'GET') {
          sendJson(res, 200, { user });
          return;
        }

        if (pathname === '/api/auth/change-password' && method === 'POST') {
          const body = await readJsonBody(req);
          const currentPassword = String(body.current_password || '');
          const newPassword = String(body.new_password || '');

          const userRow = await db.queryOne('SELECT * FROM users WHERE id = ?', [user.id]);
          if (!userRow || !verifyPassword(currentPassword, userRow.password_hash)) {
            sendJson(res, 400, {
              error: 'INVALID_CURRENT_PASSWORD',
              message: 'Current password is incorrect',
            });
            return;
          }

          const check = validateNewPassword(newPassword, currentPassword);
          if (!check.valid) {
            sendJson(res, 422, { error: 'WEAK_PASSWORD', message: check.message });
            return;
          }

          const now = new Date().toISOString();
          await db.execute(
            `UPDATE users
             SET password_hash = ?, must_change_password = 0, password_changed_at = ?, failed_attempts = 0, locked_until = NULL
             WHERE id = ?`,
            [hashPassword(newPassword), now, user.id]
          );

          await recordChanges(db, {
            objectClass: 'user',
            objectId: user.id,
            before: {
              password_hash: '[REDACTED]',
              must_change_password: userRow.must_change_password,
            },
            after: { password_hash: '[CHANGED]', must_change_password: 0 },
            fields: ['password_hash', 'must_change_password'],
            changeType: 'U',
            user,
          });
          await logAudit(db, user, 'PASSWORD_CHANGE', 'auth', user.id, 'Password updated');

          const updatedRow = await db.queryOne(
            `SELECT id, name, email, role, department, must_change_password, password_changed_at, created_at
             FROM users WHERE id = ?`,
            [user.id]
          );
          const safeUser = toPublicUser(updatedRow);
          const freshToken = signToken(safeUser);
          sendJson(res, 200, { token: freshToken, user: safeUser });
          return;
        }

        const ctx = { req, res, method, pathname, url, db, config, user, port };

        if (await handleDashboardRoutes(ctx)) return;
        if (await handleMmRoutes(ctx)) return;
        if (await handleSdRoutes(ctx)) return;
        if (await handleFiRoutes(ctx)) return;
        if (await handleHrRoutes(ctx)) return;
        if (await handlePpRoutes(ctx)) return;
        if (await handleAdminRoutes(ctx)) return;

        sendJson(res, 404, { error: 'NOT_FOUND', path: pathname });
        return;
      }

      // Static SPA fallback
      serveStaticFile(req, res, pathname);
    } catch (err) {
      const status = Number(err?.statusCode || 500);
      if (status >= 500) {
        logEvent('error', { reqId, method, path: pathname, message: err?.message || String(err) });
      }
      if (!res.headersSent) {
        sendError(res, err);
      } else {
        res.end();
      }
    }
  });

  server.listen(port, host, () => {
    const lang = config?.localization?.language === 'en' ? 'en' : 'tr';
    const companyName = config?.company?.name || 'SAPForge ERP';
    const companyCode = config?.company?.companyCode || '1000';
    const appTitle = config?.deployment?.appTitle || companyName;
    const netInfo = getNetworkInfo(port);

    logEvent('info', {
      event: 'server_started',
      version: APP_VERSION,
      appTitle,
      company: companyName,
      companyCode,
      modules: config?.modules || [],
      dbType: db.dbType,
      locale: `${lang.toUpperCase()}/${config?.localization?.currency || 'TRY'}`,
      localUrl: netInfo.localUrl,
      lanUrls: netInfo.lanUrls,
    });
  });

  const shutdown = async (signal) => {
    logEvent('info', { event: 'server_shutdown', signal });
    server.close(async () => {
      try {
        await db.close();
      } catch {
        // ignore close errors
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  logEvent('error', { event: 'server_fatal', message: err?.message || String(err) });
  process.exit(1);
});
