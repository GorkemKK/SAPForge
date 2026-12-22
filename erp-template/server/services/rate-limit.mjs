/**
 * Lightweight in-memory sliding-window rate limiter (zero external deps).
 */
export function createRateLimiter({ maxRequests, windowMs }) {
  const buckets = new Map();

  function prune(now) {
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
  }

  return {
    check(key) {
      const now = Date.now();
      if (buckets.size > 500) {
        prune(now);
      }
      const existing = (buckets.get(key) || []).filter((t) => now - t < windowMs);
      if (existing.length >= maxRequests) {
        const oldest = existing[0];
        const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
        buckets.set(key, existing);
        return { allowed: false, retryAfterSec };
      }
      existing.push(now);
      buckets.set(key, existing);
      return { allowed: true, retryAfterSec: 0 };
    },

    reset() {
      buckets.clear();
    },
  };
}
