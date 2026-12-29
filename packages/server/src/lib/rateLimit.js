/**
 * Zero-dependency in-memory fixed-window rate limiter with bounded memory.
 * Intended for single-instance auth/brute-force protection.
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 10,
  maxEntries = 10_000,
} = {}) {
  const buckets = new Map();

  function sweep(now) {
    for (const [key, entry] of buckets) {
      if (now >= entry.resetAt) buckets.delete(key);
    }
  }

  function evictIfFull(now) {
    if (buckets.size < maxEntries) return;
    sweep(now);
    while (buckets.size >= maxEntries) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }

  function resultFor(entry, now) {
    const remaining = Math.max(0, max - entry.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return {
      allowed: entry.count <= max,
      remaining,
      retryAfterSeconds,
      limit: max,
    };
  }

  function getActive(key, now) {
    const entry = buckets.get(key);
    if (!entry) return null;
    if (now >= entry.resetAt) {
      buckets.delete(key);
      return null;
    }
    return entry;
  }

  // Periodically remove expired entries without keeping the Node event loop alive.
  const timer = setInterval(() => sweep(Date.now()), Math.max(60_000, windowMs));
  timer.unref?.();

  return {
    /** Check whether another request is allowed without incrementing the counter. */
    check(key, now = Date.now()) {
      const entry = getActive(key, now);
      if (!entry) {
        return {
          allowed: true,
          remaining: max,
          retryAfterSeconds: Math.ceil(windowMs / 1000),
          limit: max,
        };
      }
      if (entry.count >= max) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
          limit: max,
        };
      }
      return {
        allowed: true,
        remaining: max - entry.count,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
        limit: max,
      };
    },

    /** Increment the counter for `key` and return the updated allowance info. */
    consume(key, now = Date.now()) {
      let entry = getActive(key, now);
      if (!entry) {
        evictIfFull(now);
        entry = { count: 0, resetAt: now + windowMs };
        buckets.set(key, entry);
      }
      entry.count += 1;
      return resultFor(entry, now);
    },

    /** Clear the counter for `key` (for example after a successful sign-in). */
    reset(key) {
      buckets.delete(key);
    },

    size() {
      return buckets.size;
    },

    dispose() {
      clearInterval(timer);
      buckets.clear();
    },
  };
}

export function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

export function sendRateLimited(res, info, message = "Too many attempts. Please try again later.") {
  res.setHeader("Retry-After", String(info.retryAfterSeconds));
  res.setHeader("X-RateLimit-Limit", String(info.limit));
  res.setHeader("X-RateLimit-Remaining", "0");
  return res.status(429).json({
    error: `${message} (retry in ${info.retryAfterSeconds}s)`,
  });
}

export function rateLimitMiddleware({ limiter, keyFn = getClientIp, message }) {
  return (req, res, next) => {
    const info = limiter.consume(keyFn(req));
    res.setHeader("X-RateLimit-Limit", String(info.limit));
    res.setHeader("X-RateLimit-Remaining", String(info.remaining));
    if (!info.allowed) {
      return sendRateLimited(res, info, message);
    }
    return next();
  };
}
