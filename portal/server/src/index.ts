import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction, type Express } from 'express';
import { SECTOR_PRESETS, computeSummary, sapForgeConfigSchema } from './schema.js';
import { generateGuideHtml, generateZipReadme } from './guideTemplate.js';
import {
  REPO_ROOT,
  generateSchemaSql,
  getActiveTableList,
  installErpToDirectory,
  isErpBuilt,
  streamErpZip,
} from './generator.js';
import {
  createSandbox,
  destroySandbox,
  getSandbox,
  shutdownAllSandboxes,
  touchSandbox,
} from './sandbox.js';
import { createRateLimiter } from './rateLimit.js';
import { requestLoggerMiddleware } from './logger.js';

const PORT = Number(process.env.PORT) || 3001;
const VERSION = '1.0.0';

const CSP_POLICY =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'";

export interface AppDeps {
  createSandboxFn?: typeof createSandbox;
  sandboxRateLimitMax?: number;
  generateRateLimitMax?: number;
  allowedOrigins?: string[];
  enableLocalInstall?: boolean;
}

export function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

export function isLoopbackHostHeader(host: string | undefined): boolean {
  if (!host) return false;
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return false;
  // Accept only localhost, 127.0.0.1, or [::1] with optional :port
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(trimmed);
}

export function isLoopbackOriginHeader(origin: string | undefined): boolean {
  if (!origin || !origin.trim()) return true;
  try {
    const parsed = new URL(origin.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname.toLowerCase();
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      hostname === '::1'
    );
  } catch {
    return false;
  }
}

function getAllowedOrigins(override?: string[]): Set<string> {
  const source =
    override ??
    (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  return new Set(source);
}

function applySecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  next();
}

function formatZodErrors(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>
): Array<{ path: string; message: string }> {
  return issues.map((issue) => ({
    path: issue.path.map(String).join('.') || 'root',
    message: issue.message,
  }));
}

function sendSandboxNotFound(req: Request, res: Response, id: string): void {
  const isApi = (req.url || '').startsWith('/api/');
  if (isApi) {
    res.status(404).json({
      error: 'SANDBOX_NOT_FOUND',
      message: 'Sandbox oturumu bulunamadı veya süresi doldu.',
    });
    return;
  }
  res.status(404).type('html').send(`<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sandbox Bulunamadı — SAPForge</title>
  <style>
    body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: #f7f8fa; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .box { background: #fff; border: 1px solid #e4e7ec; border-radius: 6px; padding: 32px; max-width: 460px; }
    h1 { margin: 0 0 8px 0; font-size: 18px; }
    p { margin: 0 0 18px 0; font-size: 14px; color: #475569; line-height: 1.5; }
    code { font-family: ui-monospace, Consolas, monospace; background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 12.5px; }
    a { display: inline-block; background: #0066cc; color: #fff; text-decoration: none; padding: 8px 14px; border-radius: 4px; font-size: 13px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Sandbox Oturumu Sona Erdi</h1>
    <p><code>${id.replace(/[^a-zA-Z0-9_-]/g, '')}</code> kimlikli canlı önizleme oturumu bulunamadı veya 20 dakikalık boşta kalma süresi dolduğu için kapatıldı.</p>
    <a href="/">SAPForge Portalına Dön</a>
  </div>
</body>
</html>`);
}

function runProbe(cmd: string, args: string[], timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err) =>
        resolve(!err)
      );
      child.on('error', () => resolve(false));
    } catch {
      resolve(false);
    }
  });
}

function isNodeVersionReady(versionStr: string): boolean {
  const parts = versionStr.replace(/^v/i, '').split('.');
  const major = Number(parts[0] || 0);
  const minor = Number(parts[1] || 0);
  return major > 22 || (major === 22 && minor >= 5);
}

export function createApp(deps: AppDeps = {}): Express {
  const createSandboxImpl = deps.createSandboxFn ?? createSandbox;
  const allowedOrigins = getAllowedOrigins(deps.allowedOrigins);
  const allowRemoteLocalInstall =
    deps.enableLocalInstall ?? process.env.ENABLE_LOCAL_INSTALL === '1';
  const app = express();
  if (process.env.TRUST_PROXY === '1') {
    app.set('trust proxy', 1);
  }

  app.use(requestLoggerMiddleware);

  // Strict CORS allow-list (same-origin by default; never emits wildcard '*')
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    const isAllowed = typeof origin === 'string' && allowedOrigins.has(origin);
    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Request-Id');
    }
    if (req.method === 'OPTIONS') {
      res.status(isAllowed ? 204 : 403).end();
      return;
    }
    next();
  });

  // IMPORTANT: Mount /sandbox/:id BEFORE express.json() so POST/PUT/PATCH bodies stream raw!
  // Proxied responses keep the ERP server's own security headers.
  app.use('/sandbox/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const rawPathname = (req.originalUrl || '').split('?')[0];

    if (rawPathname === `/sandbox/${id}`) {
      const queryIdx = req.originalUrl.indexOf('?');
      const qs = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
      res.redirect(302, `/sandbox/${id}/${qs}`);
      return;
    }

    const session = getSandbox(id);
    if (!session) {
      applySecurityHeaders(req, res, () => sendSandboxNotFound(req, res, id));
      return;
    }

    touchSandbox(id);

    const targetPath = req.url && req.url.startsWith('/') ? req.url : `/${req.url || ''}`;
    const forwardHeaders: http.OutgoingHttpHeaders = { ...req.headers };
    delete forwardHeaders.host;
    delete forwardHeaders.connection;
    delete forwardHeaders['keep-alive'];
    delete forwardHeaders['transfer-encoding'];
    forwardHeaders['accept-encoding'] = 'identity';

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: session.port,
        path: targetPath,
        method: req.method,
        headers: forwardHeaders,
      },
      (proxyRes) => {
        const responseHeaders: http.OutgoingHttpHeaders = { ...proxyRes.headers };
        delete responseHeaders['transfer-encoding'];
        res.writeHead(proxyRes.statusCode || 502, responseHeaders);
        proxyRes.pipe(res);
      }
    );

    proxyReq.setTimeout(30_000, () => {
      proxyReq.destroy(new Error('Proxy request timeout'));
    });

    proxyReq.on('error', (err) => {
      console.error(`[sandbox proxy error] ${id} ${targetPath}:`, err.message);
      if (!res.headersSent) {
        applySecurityHeaders(req, res, () => {
          res.status(502).json({
            error: 'SANDBOX_PROXY_ERROR',
            message: 'Canlı sandbox sunucusuna bağlanılamadı.',
          });
        });
      } else {
        res.end();
      }
    });

    req.pipe(proxyReq);
  });

  // Security headers apply to all non-proxied portal routes & API endpoints
  app.use(applySecurityHeaders);

  // JSON body parser scoped strictly to /api routes (keeps /sandbox proxy raw)
  app.use('/api', express.json({ limit: '5mb' }));

  const sandboxLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: deps.sandboxRateLimitMax ?? 5,
    message: 'Sandbox başlatma limiti aşıldı (10 dakikada en fazla 5 oturum).',
  });

  const generateLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: deps.generateRateLimitMax ?? 30,
    message: 'Paket oluşturma limiti aşıldı (10 dakikada en fazla 30 istek).',
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: VERSION,
      erpBuilt: isErpBuilt(),
    });
  });

  app.get('/api/system-check', async (_req: Request, res: Response) => {
    const nodeVersion = process.version;
    const nodeReady = isNodeVersionReady(nodeVersion);
    const sqliteReady = nodeReady;
    const dockerInstalled = await runProbe('docker', ['--version'], 3000);
    const dockerRunning = dockerInstalled ? await runProbe('docker', ['info'], 3000) : false;

    res.json({
      nodeVersion,
      nodeReady,
      sqliteReady,
      dockerInstalled,
      dockerRunning,
    });
  });

  app.get('/api/presets', (_req: Request, res: Response) => {
    res.json({ presets: SECTOR_PRESETS });
  });

  app.post('/api/validate', async (req: Request, res: Response) => {
    const parsed = sapForgeConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        valid: false,
        errors: formatZodErrors(parsed.error.issues),
      });
      return;
    }

    try {
      const tables = await getActiveTableList(parsed.data);
      res.json({
        valid: true,
        summary: computeSummary(parsed.data, tables.length),
      });
    } catch (err) {
      console.error('[SAPForge validate schema load error]', err);
      res.status(500).json({
        valid: false,
        error: 'SCHEMA_LOAD_FAILED',
        message: 'ERP veritabanı şeması yüklenemedi.',
      });
    }
  });

  app.post('/api/preview-schema', async (req: Request, res: Response) => {
    const parsed = sapForgeConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        valid: false,
        error: 'VALIDATION_ERROR',
        errors: formatZodErrors(parsed.error.issues),
      });
      return;
    }

    try {
      const [sql, tables] = await Promise.all([
        generateSchemaSql(parsed.data),
        getActiveTableList(parsed.data),
      ]);
      res.json({ sql, tables });
    } catch (err) {
      console.error('[SAPForge preview-schema error]', err);
      res.status(500).json({
        error: 'SCHEMA_LOAD_FAILED',
        message: 'ERP SQL şeması oluşturulamadı.',
      });
    }
  });

  app.post('/api/sandbox', sandboxLimiter, async (req: Request, res: Response) => {
    const parsed = sapForgeConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: 'VALIDATION_ERROR',
        message: 'Konfigürasyon doğrulaması başarısız oldu.',
        errors: formatZodErrors(parsed.error.issues),
      });
      return;
    }

    try {
      const session = await createSandboxImpl(parsed.data);
      res.json({
        ok: true,
        ...session,
      });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      console.error('[SAPForge sandbox create error]', e);
      const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
      res.status(status).json({
        ok: false,
        error: e.code || 'SANDBOX_FAILED',
        message: e.message || 'Canlı sandbox başlatılırken hata oluştu.',
      });
    }
  });

  app.delete('/api/sandbox/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    destroySandbox(id);
    res.json({ ok: true });
  });

  app.post('/api/guide-html', async (req: Request, res: Response) => {
    const parsed = sapForgeConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        valid: false,
        error: 'VALIDATION_ERROR',
        errors: formatZodErrors(parsed.error.issues),
      });
      return;
    }

    try {
      const tables = await getActiveTableList(parsed.data);
      res.json({
        html: generateGuideHtml(parsed.data, tables),
        markdown: generateZipReadme(parsed.data, tables),
      });
    } catch (err) {
      console.error('[SAPForge guide-html error]', err);
      res.status(500).json({
        error: 'GUIDE_FAILED',
        message: 'Kurulum rehberi oluşturulurken hata meydana geldi.',
      });
    }
  });

  app.post('/api/generate', generateLimiter, async (req: Request, res: Response) => {
    const parsed = sapForgeConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        valid: false,
        error: 'VALIDATION_ERROR',
        message: 'Konfigürasyon doğrulaması başarısız oldu.',
        errors: formatZodErrors(parsed.error.issues),
      });
      return;
    }

    try {
      await streamErpZip(parsed.data, res);
    } catch (err) {
      console.error('[SAPForge generate error]', err);
      if (!res.headersSent) {
        res.status(500).json({
          error: 'GENERATE_FAILED',
          message: 'ERP paketi oluşturulurken beklenmedik bir hata meydana geldi.',
        });
      } else {
        res.end();
      }
    }
  });

  app.post('/api/install-local', async (req: Request, res: Response) => {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (
      !allowRemoteLocalInstall &&
      (!isLoopbackAddress(req.socket.remoteAddress) ||
        !isLoopbackHostHeader(req.headers.host) ||
        !isLoopbackOriginHeader(originHeader))
    ) {
      res.status(403).json({
        ok: false,
        error: 'LOCAL_ONLY',
        message: 'Yerel klasör kurulumu yalnızca loopback (localhost) isteklerine açıktır.',
      });
      return;
    }

    const { config: rawConfig, targetDir } = (req.body ?? {}) as {
      config?: unknown;
      targetDir?: unknown;
    };

    if (typeof targetDir !== 'string' || !targetDir.trim()) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_TARGET_DIR',
        message: 'Geçerli bir hedef kurulum klasörü (targetDir) belirtilmelidir.',
      });
      return;
    }

    const parsed = sapForgeConfigSchema.safeParse(rawConfig);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: 'VALIDATION_ERROR',
        message: 'Konfigürasyon doğrulaması başarısız oldu.',
        errors: formatZodErrors(parsed.error.issues),
      });
      return;
    }

    try {
      const result = await installErpToDirectory(parsed.data, targetDir);
      res.json({
        ok: true,
        ...result,
      });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      console.error('[SAPForge install-local error]', e);
      const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
      res.status(status).json({
        ok: false,
        error: e.code || 'INSTALL_FAILED',
        message: e.message || 'Yerel kurulum sırasında beklenmedik bir hata meydana geldi.',
      });
    }
  });

  // Serve built portal/client/dist in production if it exists
  const portalClientDist = process.env.PORTAL_CLIENT_DIR?.trim()
    ? path.resolve(process.env.PORTAL_CLIENT_DIR.trim())
    : path.join(REPO_ROOT, 'portal', 'client', 'dist');
  if (fs.existsSync(path.join(portalClientDist, 'index.html'))) {
    app.use(express.static(portalClientDist));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api/') &&
        !req.path.startsWith('/sandbox/')
      ) {
        res.sendFile(path.join(portalClientDist, 'index.html'));
        return;
      }
      next();
    });
  }

  // Global JSON error handler
  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(status).json({
      error: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'REQUEST_ERROR',
      message: err.message || 'İstek işlenirken hata oluştu.',
    });
  });

  return app;
}

const isMainModule = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === fileURLToPath(import.meta.url);
})();

if (isMainModule) {
  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════╗');
    console.log(`║   SAPForge Configurator Portal API v${VERSION}            ║`);
    console.log(`║   URL: http://localhost:${String(PORT).padEnd(28)} ║`);
    console.log(
      `║   ERP Build: ${(isErpBuilt() ? 'HAZIR' : 'EKSİK (npm run build:erp)').padEnd(39)} ║`
    );
    console.log('╚══════════════════════════════════════════════════════╝');
    console.log('');
  });

  const handleShutdown = (signal: string): void => {
    console.log(`\n[SAPForge] ${signal} alındı, aktif sandbox oturumları kapatılıyor...`);
    shutdownAllSandboxes();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('exit', () => shutdownAllSandboxes());
}
