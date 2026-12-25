import path from 'node:path';
import { pathToFileURL } from 'node:url';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { SECTOR_PRESETS, sapForgeConfigSchema } from '../src/schema.js';
import {
  buildGeneratedFiles,
  collectTemplateFiles,
  getActiveTableList,
  getErpServerDir,
  shouldSkipRelativePath,
  validateInstallTargetDir,
} from '../src/generator.js';
import { generateGuideHtml } from '../src/guideTemplate.js';
import { buildSandboxEnv } from '../src/sandbox.js';
import { createApp, isLoopbackAddress } from '../src/index.js';

process.env.LOG_LEVEL = 'silent';

describe('sapForgeConfigSchema validation', () => {
  it('accepts all 5 built-in Turkish sector presets', () => {
    expect(SECTOR_PRESETS).toHaveLength(5);
    for (const preset of SECTOR_PRESETS) {
      const result = sapForgeConfigSchema.safeParse(preset.config);
      expect(result.success, `Preset "${preset.id}" should be valid`).toBe(true);
    }
  });

  it('rejects empty modules array', () => {
    const cfg = structuredClone(SECTOR_PRESETS[0].config);
    cfg.modules = [];
    const result = sapForgeConfigSchema.safeParse(cfg);
    expect(result.success).toBe(false);
  });

  it('rejects config without an ADMIN user', () => {
    const cfg = structuredClone(SECTOR_PRESETS[0].config);
    cfg.users = cfg.users.map((u) => ({ ...u, role: 'MM_USER' as const }));
    const result = sapForgeConfigSchema.safeParse(cfg);
    expect(result.success).toBe(false);
  });

  it('rejects duplicate emails and select custom fields without options', () => {
    const cfg = structuredClone(SECTOR_PRESETS[0].config);
    cfg.users.push({
      name: 'Duplicate',
      email: cfg.users[0].email.toUpperCase(),
      password: 'Password123!',
      role: 'VIEWER',
      department: 'IT',
    });
    cfg.customFields.push({
      id: 'cf-empty-select',
      entity: 'material',
      key: 'bos_secim',
      label: 'Boş Seçim',
      type: 'select',
      required: false,
      options: [],
    });
    const result = sapForgeConfigSchema.safeParse(cfg);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths.some((p) => p.includes('email'))).toBe(true);
      expect(paths.some((p) => p.includes('options'))).toBe(true);
    }
  });

  it('rejects invalid slug and hex color', () => {
    const cfg = structuredClone(SECTOR_PRESETS[0].config);
    cfg.company.slug = 'Invalid Slug!';
    cfg.company.primaryColor = 'blue';
    const result = sapForgeConfigSchema.safeParse(cfg);
    expect(result.success).toBe(false);
  });
});

describe('generator & single-source schema', () => {
  it('excludes test/, data/, and node_modules/ while keeping server.mjs and openapi.json', () => {
    expect(shouldSkipRelativePath('test')).toBe(true);
    expect(shouldSkipRelativePath('test/ledger.test.mjs')).toBe(true);
    expect(shouldSkipRelativePath('node_modules/pg/index.js')).toBe(true);
    expect(shouldSkipRelativePath('data/erp.db')).toBe(true);
    expect(shouldSkipRelativePath('data/erp.db-wal')).toBe(true);
    expect(shouldSkipRelativePath('data/.secret')).toBe(true);
    expect(shouldSkipRelativePath('package.json')).toBe(true);
    expect(shouldSkipRelativePath('server.mjs')).toBe(false);
    expect(shouldSkipRelativePath('openapi.json')).toBe(false);

    const erpDir = getErpServerDir();
    const collected = collectTemplateFiles(erpDir, erpDir).map((f) => f.relPosix);
    expect(collected).toContain('server.mjs');
    expect(collected.some((p) => p === 'test' || p.startsWith('test/'))).toBe(false);
    expect(collected.some((p) => p.includes('node_modules'))).toBe(false);
    expect(collected.some((p) => p.startsWith('data/'))).toBe(false);
  });

  it('produces db/schema.sql byte-for-byte identical to erp-template/server/db/schema.mjs', async () => {
    const schemaUrl = pathToFileURL(path.join(getErpServerDir(), 'db', 'schema.mjs')).href;
    const schemaMod = (await import(schemaUrl)) as {
      generateSqlDdl: (cfg: unknown, dialect: 'sqlite' | 'postgres') => string;
    };

    for (const dbType of ['sqlite', 'postgres'] as const) {
      const cfg = structuredClone(SECTOR_PRESETS[0].config);
      cfg.modules = ['MM', 'FI', 'SD'];
      cfg.deployment.dbType = dbType;

      const files = await buildGeneratedFiles(cfg);
      const names = files.map((f) => f.name);
      expect(names).toContain('db/schema.sql');
      expect(names).toContain('SETUP.html');
      expect(names).toContain('README.md');
      expect(names).toContain('start.bat');
      expect(names).toContain('start-desktop.vbs');
      expect(names).toContain('start.sh');
      if (dbType === 'postgres') {
        expect(names).toContain('docker-compose.yml');
        expect(names).toContain('Dockerfile');
      }

      const sqlFile = files.find((f) => f.name === 'db/schema.sql')!;
      const expected = schemaMod.generateSqlDdl(cfg, dbType);
      expect(String(sqlFile.content)).toBe(expected);
      expect(String(sqlFile.content)).toContain('erp_integrations');
      expect(String(sqlFile.content)).toContain('einvoice_transmissions');

      const cfgFile = files.find((f) => f.name === 'erp.config.json')!;
      const rawCfgText = String(cfgFile.content);
      const exportedCfg = JSON.parse(rawCfgText) as {
        users: Array<{ password?: string; passwordHash?: string }>;
      };
      expect(exportedCfg.users[0].password).toBeUndefined();
      expect(exportedCfg.users[0].passwordHash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
      expect(rawCfgText).not.toContain(cfg.users[0].password);

      for (const f of files) {
        const text = String(f.content);
        for (const u of cfg.users) {
          expect(text).not.toContain(u.password);
        }
      }
    }
  });
});

describe('SETUP.html offline guide', () => {
  it('contains zero external CDN script or link tags and documents v1.3 features', async () => {
    const cfg = structuredClone(SECTOR_PRESETS[0].config);
    const tables = await getActiveTableList(cfg);
    const html = generateGuideHtml(cfg, tables);

    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+href=["']https?:\/\//i);
    expect(html).toContain('MB51');
    expect(html).toContain('MMBE');
    expect(html).toContain('FB03');
    expect(html).toContain('F.01');
    expect(html).toContain('UBL-TR 1.2');
    expect(html).toContain('DRY_RUN');
    expect(html).toContain('WEBHOOK');
    expect(html).toContain('VF11');
    expect(html).toContain('erp_integrations');
    expect(html).toContain('102');
    expect(html).toContain('602');
    expect(html).toContain('ilk girişte zorunlu şifre değişimi');
    expect(html).toContain('WinRAR');
  });
});

describe('portal HTTP API, security headers & rate limiting', () => {
  it('sets security headers and X-Request-Id on responses', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('POST /api/preview-schema returns single-source sql and tables', async () => {
    const app = createApp();
    const cfg = structuredClone(SECTOR_PRESETS[0].config);
    cfg.modules = ['MM', 'FI'];
    const res = await request(app).post('/api/preview-schema').send(cfg);
    expect(res.status).toBe(200);
    expect(typeof res.body.sql).toBe('string');
    expect(Array.isArray(res.body.tables)).toBe(true);
    expect(res.body.tables.length).toBeGreaterThan(2);
    expect(res.body.sql.length).toBeGreaterThan(100);
  });

  it('POST /api/sandbox rate limits on 6th request with 429 and Retry-After', async () => {
    const mockCreateSandbox = vi.fn(async () => ({
      id: 'sb_mock1234',
      url: '/sandbox/sb_mock1234/',
      adminEmail: 'admin@anadolumakina.com.tr',
      expiresInMinutes: 20,
    }));

    const app = createApp({ createSandboxFn: mockCreateSandbox });
    const cfg = SECTOR_PRESETS[0].config;

    for (let i = 0; i < 5; i++) {
      const okRes = await request(app).post('/api/sandbox').send(cfg);
      expect(okRes.status).toBe(200);
      expect(okRes.body.id).toBe('sb_mock1234');
    }
    expect(mockCreateSandbox).toHaveBeenCalledTimes(5);

    const limitedRes = await request(app).post('/api/sandbox').send(cfg);
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.body.error).toBe('RATE_LIMITED');
    expect(Number(limitedRes.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('does not emit wildcard CORS and reflects only ALLOWED_ORIGINS', async () => {
    const defaultApp = createApp();
    const evilRes = await request(defaultApp)
      .get('/api/health')
      .set('Origin', 'https://evil.example');
    expect(evilRes.status).toBe(200);
    expect(evilRes.headers['access-control-allow-origin']).toBeUndefined();

    const preflightEvil = await request(defaultApp)
      .options('/api/health')
      .set('Origin', 'https://evil.example');
    expect(preflightEvil.status).toBe(403);

    const allowApp = createApp({ allowedOrigins: ['https://trusted.example'] });
    const okRes = await request(allowApp)
      .get('/api/health')
      .set('Origin', 'https://trusted.example');
    expect(okRes.status).toBe(200);
    expect(okRes.headers['access-control-allow-origin']).toBe('https://trusted.example');
  });

  it('restricts logoDataUrl to base64 raster MIME types and rejects SVG/javascript', () => {
    const base = SECTOR_PRESETS[0].config;

    const svgCfg = structuredClone(base);
    svgCfg.company.logoDataUrl = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
    expect(sapForgeConfigSchema.safeParse(svgCfg).success).toBe(false);

    const jsCfg = structuredClone(base);
    jsCfg.company.logoDataUrl = 'javascript:alert(1)';
    expect(sapForgeConfigSchema.safeParse(jsCfg).success).toBe(false);

    const pngCfg = structuredClone(base);
    pngCfg.company.logoDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    expect(sapForgeConfigSchema.safeParse(pngCfg).success).toBe(true);
  });

  it('guards POST /api/install-local against traversal, system paths, and non-loopback hosts', async () => {
    expect(isLoopbackAddress('127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('::1')).toBe(true);
    expect(isLoopbackAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('203.0.113.10')).toBe(false);
    expect(isLoopbackAddress(undefined)).toBe(false);

    expect(() => validateInstallTargetDir('../escape')).toThrow();
    expect(() => validateInstallTargetDir('C:\\Windows\\Temp')).toThrow();
    expect(() => validateInstallTargetDir('/etc/sapforge')).toThrow();
    expect(() => validateInstallTargetDir('C:\\')).toThrow();
    expect(() => validateInstallTargetDir('foo\0bar')).toThrow();

    const app = createApp();
    const cfg = SECTOR_PRESETS[0].config;

    const dotDotRes = await request(app)
      .post('/api/install-local')
      .send({ config: cfg, targetDir: '../bad-dir' });
    expect(dotDotRes.status).toBe(400);
    expect(dotDotRes.body.error).toBe('INVALID_TARGET_DIR');

    const sysRes = await request(app)
      .post('/api/install-local')
      .send({ config: cfg, targetDir: process.platform === 'win32' ? 'C:\\Windows' : '/etc' });
    expect(sysRes.status).toBe(400);
    expect(sysRes.body.error).toBe('INVALID_TARGET_DIR');

    const spoofHostRes = await request(app)
      .post('/api/install-local')
      .set('Host', 'evil.example:3001')
      .send({ config: cfg, targetDir: 'C:\\Temp\\sapforge-test' });
    expect(spoofHostRes.status).toBe(403);
    expect(spoofHostRes.body.error).toBe('LOCAL_ONLY');

    const spoofOriginRes = await request(app)
      .post('/api/install-local')
      .set('Origin', 'http://evil.example')
      .send({ config: cfg, targetDir: 'C:\\Temp\\sapforge-test' });
    expect(spoofOriginRes.status).toBe(403);
    expect(spoofOriginRes.body.error).toBe('LOCAL_ONLY');
  });

  it('isolates sandbox child env from host secrets', () => {
    const prevSecret = process.env.APP_SECRET;
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.APP_SECRET = 'top-secret-host-key';
    process.env.DATABASE_URL = 'postgres://prod:secret@db/prod';
    try {
      const env = buildSandboxEnv({
        port: 4999,
        configPath: '/tmp/cfg.json',
        dataDir: '/tmp/data',
      });
      expect(env.APP_SECRET).toBeUndefined();
      expect(env.DATABASE_URL).toBeUndefined();
      expect(env.ERP_SANDBOX).toBe('1');
      expect(env.DB_TYPE).toBe('sqlite');
      expect(env.PORT).toBe('4999');
    } finally {
      if (prevSecret === undefined) delete process.env.APP_SECRET;
      else process.env.APP_SECRET = prevSecret;
      if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDbUrl;
    }
  });
});
