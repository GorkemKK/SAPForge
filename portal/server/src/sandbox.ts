import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import type { SapForgeConfig } from '../../../shared/types.js';
import { getErpServerDir, isErpBuilt, sanitizeConfigForExport } from './generator.js';

function parseClampedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const n = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export const SANDBOX_MAX_CONCURRENT = parseClampedInt(process.env.SANDBOX_MAX_CONCURRENT, 5, 1, 20);
export const SANDBOX_EXPIRES_MINUTES = parseClampedInt(
  process.env.SANDBOX_IDLE_TTL_MINUTES,
  20,
  5,
  60
);
export const SANDBOX_IDLE_TTL_MS = SANDBOX_EXPIRES_MINUTES * 60 * 1000;

export interface SandboxSession {
  id: string;
  port: number;
  dir: string;
  dataDir: string;
  configPath: string;
  proc: ChildProcess;
  adminEmail: string;
  companyName: string;
  createdAt: number;
  lastAccessAt: number;
}

const sessions = new Map<string, SandboxSession>();
let pendingCreations = 0;

function getSandboxBaseDir(): string {
  return path.join(os.tmpdir(), 'sapforge-sandboxes');
}

function allocateFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Boş yerel port tahsis edilemedi.')));
        return;
      }
      const { port } = addr;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

function killProcessTree(proc: ChildProcess): void {
  const pid = proc.pid;
  if (!pid || proc.killed || proc.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    try {
      proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
}

function removeDirSafe(dirPath: string): void {
  try {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
    }
  } catch {
    // On Windows SQLite handles may briefly linger right after taskkill; schedule one retry
    setTimeout(() => {
      try {
        fs.rmSync(dirPath, { recursive: true, force: true });
      } catch {
        // ignore best-effort cleanup
      }
    }, 500).unref();
  }
}

async function waitForHealth(
  port: number,
  proc: ChildProcess,
  getLogs: () => string,
  timeoutMs = 10_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(
        `Sandbox ERP sunucusu erken kapandı (exit ${proc.exitCode}). ${getLogs().slice(0, 400)}`
      );
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 800);
      const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) return;
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(
    `Sandbox ERP sunucusu ${timeoutMs}ms içinde hazır olmadı. ${getLogs().slice(0, 400)}`
  );
}

export function getSandbox(id: string): SandboxSession | undefined {
  return sessions.get(id);
}

export function touchSandbox(id: string): void {
  const s = sessions.get(id);
  if (s) {
    s.lastAccessAt = Date.now();
  }
}

export function destroySandbox(id: string): boolean {
  const session = sessions.get(id);
  if (!session) return false;
  sessions.delete(id);
  killProcessTree(session.proc);
  removeDirSafe(session.dir);
  return true;
}

export function reapIdleSandboxes(): void {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (now - session.lastAccessAt > SANDBOX_IDLE_TTL_MS) {
      console.log(`[sandbox] Reaping idle session ${id} (${session.companyName})`);
      destroySandbox(id);
    }
  }
}

export function shutdownAllSandboxes(): void {
  for (const id of Array.from(sessions.keys())) {
    destroySandbox(id);
  }
}

// Periodic idle reaper (unref so it never blocks process shutdown)
const reaperInterval = setInterval(reapIdleSandboxes, 60_000);
reaperInterval.unref();

const SAFE_SANDBOX_ENV_KEYS = [
  'PATH',
  'Path',
  'SystemRoot',
  'SYSTEMROOT',
  'TEMP',
  'TMP',
  'PATHEXT',
  'COMSPEC',
  'USERPROFILE',
  'HOME',
  'LANG',
  'TZ',
  'NODE_ENV',
] as const;

export function buildSandboxEnv(opts: {
  port: number;
  configPath: string;
  dataDir: string;
}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of SAFE_SANDBOX_ENV_KEYS) {
    const val = process.env[key];
    if (val !== undefined) {
      env[key] = val;
    }
  }
  env.PORT = String(opts.port);
  env.DB_TYPE = 'sqlite';
  env.ERP_SANDBOX = '1';
  env.ERP_CONFIG_PATH = opts.configPath;
  env.ERP_DATA_DIR = opts.dataDir;
  env.LOG_LEVEL = process.env.LOG_LEVEL || 'info';
  return env;
}

export async function createSandbox(config: SapForgeConfig): Promise<{
  id: string;
  url: string;
  adminEmail: string;
  expiresInMinutes: number;
}> {
  if (!isErpBuilt()) {
    const err = new Error(
      'ERP istemci derlemesi bulunamadı (erp-template/server/public/index.html eksik). Lütfen önce "npm run build:erp" komutunu çalıştırın.'
    ) as Error & { status?: number; code?: string };
    err.status = 503;
    err.code = 'ERP_NOT_BUILT';
    throw err;
  }

  reapIdleSandboxes();
  if (sessions.size + pendingCreations >= SANDBOX_MAX_CONCURRENT) {
    const isEn = config.localization.language === 'en';
    const err = new Error(
      isEn
        ? 'Live sandbox is currently at capacity. Please try again in a few minutes.'
        : 'Canlı sandbox şu an dolu. Lütfen birkaç dakika sonra tekrar deneyin.'
    ) as Error & { status?: number; code?: string };
    err.status = 503;
    err.code = 'SANDBOX_CAPACITY_FULL';
    throw err;
  }

  pendingCreations++;
  try {
    const id = `sb_${crypto.randomBytes(4).toString('hex')}`;
    const port = await allocateFreePort();
    const dir = path.join(getSandboxBaseDir(), id);
    const dataDir = path.join(dir, 'data');
    const configPath = path.join(dir, 'erp.config.json');

    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(
      configPath,
      JSON.stringify(sanitizeConfigForExport(config), null, 2) + '\n',
      'utf8'
    );

    const erpServerScript = path.join(getErpServerDir(), 'server.mjs');
    let logs = '';

    const proc = spawn(process.execPath, [erpServerScript], {
      cwd: getErpServerDir(),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: buildSandboxEnv({ port, configPath, dataDir }),
    });

    proc.stdout?.on('data', (chunk) => {
      if (logs.length < 2048) logs += String(chunk);
    });
    proc.stderr?.on('data', (chunk) => {
      if (logs.length < 2048) logs += String(chunk);
    });

    try {
      await waitForHealth(port, proc, () => logs, 10_000);
    } catch (err) {
      killProcessTree(proc);
      removeDirSafe(dir);
      throw err;
    }

    const primaryAdmin = config.users.find((u) => u.role === 'ADMIN') ?? config.users[0];
    const now = Date.now();
    const session: SandboxSession = {
      id,
      port,
      dir,
      dataDir,
      configPath,
      proc,
      adminEmail: primaryAdmin.email,
      companyName: config.company.name,
      createdAt: now,
      lastAccessAt: now,
    };

    sessions.set(id, session);

    proc.on('exit', () => {
      const current = sessions.get(id);
      if (current && current.proc === proc) {
        sessions.delete(id);
        removeDirSafe(dir);
      }
    });

    return {
      id,
      url: `/sandbox/${id}/`,
      adminEmail: primaryAdmin.email,
      expiresInMinutes: SANDBOX_EXPIRES_MINUTES,
    };
  } finally {
    pendingCreations--;
  }
}
