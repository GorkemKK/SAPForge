import type { Request, Response, NextFunction } from 'express';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
}

export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    message = 'Çok fazla istek gönderildi. Lütfen bir süre sonra tekrar deneyin.',
  } = options;
  const buckets = new Map<string, number[]>();

  // Periodic cleanup of expired IP entries
  const cleanup = setInterval(
    () => {
      const cutoff = Date.now() - windowMs;
      for (const [key, timestamps] of buckets.entries()) {
        const fresh = timestamps.filter((t) => t > cutoff);
        if (fresh.length === 0) buckets.delete(key);
        else buckets.set(key, fresh);
      }
    },
    Math.max(windowMs, 60_000)
  );
  cleanup.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;

    const existing = buckets.get(ip) ?? [];
    const active = existing.filter((t) => t > cutoff);

    if (active.length >= max) {
      const oldest = active[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message,
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    active.push(now);
    buckets.set(ip, active);
    next();
  };
}
