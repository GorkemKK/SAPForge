import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99,
};

function getCurrentLogLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL || 'info').toLowerCase() as LogLevel;
  return raw in LEVEL_RANK ? raw : 'info';
}

export function logEvent(level: Exclude<LogLevel, 'silent'>, entry: Record<string, unknown>): void {
  const minLevel = getCurrentLogLevel();
  if (LEVEL_RANK[level] < LEVEL_RANK[minLevel]) return;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    ...entry,
  });
  if (level === 'error') {
    process.stderr.write(line + '\n');
  } else {
    process.stdout.write(line + '\n');
  }
}

export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const startedAt = Date.now();
  const incomingId = req.headers['x-request-id'];
  const reqId =
    typeof incomingId === 'string' && incomingId.trim().length > 0 && incomingId.length <= 64
      ? incomingId.trim()
      : crypto.randomBytes(6).toString('hex');

  res.setHeader('X-Request-Id', reqId);

  res.on('finish', () => {
    const status = res.statusCode;
    const level: Exclude<LogLevel, 'silent'> =
      status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
    logEvent(level, {
      reqId,
      method: req.method,
      path: (req.originalUrl || req.url).split('?')[0],
      status,
      ms: Date.now() - startedAt,
    });
  });

  next();
}
