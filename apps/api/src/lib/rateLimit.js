// ============================================================================
// Rate Limiter — optionally Redis-backed for multi-instance deployments
//
// Each rateLimit() call gets an isolated namespace prefix so endpoints never
// share buckets inadvertently, stores per-bucket windowMs for accurate pruning,
// and uses an atomic Redis Lua sliding-window script when enabled.
// ============================================================================

import crypto from 'node:crypto';
import Redis from 'ioredis';

const USE_REDIS = process.env.USE_REDIS_RATE_LIMIT === 'true' && !!process.env.REDIS_URL;

let redis;
if (USE_REDIS) {
  redis = new Redis(process.env.REDIS_URL);
  redis.on('error', (err) => console.error('[Redis] Rate limit error:', err));
}

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retryAfterMs = window
  if #oldest >= 2 then
    retryAfterMs = tonumber(oldest[2]) + window - now
  end
  if retryAfterMs < 1000 then retryAfterMs = 1000 end
  return {0, retryAfterMs}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, 0}
`;

const buckets = new Map();
let nextLimiterId = 0;

export function rateLimit({ windowMs, max, keyFn, message, prefix } = {}) {
  const window = windowMs || 60_000;
  const limit = max || 30;
  const limiterNamespace = prefix || `rl_${++nextLimiterId}`;
  const makeKey =
    keyFn ||
    ((req) =>
      `${req.userId || 'anon'}:${
        req.ip || req.socket?.remoteAddress || 'unknown'
      }`);

  return async function limiter(req, res, next) {
    const key = `${limiterNamespace}:${makeKey(req)}`;
    const now = Date.now();

    if (USE_REDIS && redis) {
      try {
        const redisKey = `ratelimit:${key}`;
        const member = `${now}:${crypto.randomUUID()}`;
        const [allowed, retryAfterMs] = await redis.eval(
          SLIDING_WINDOW_LUA,
          1,
          redisKey,
          now,
          window,
          limit,
          member
        );

        if (Number(allowed) !== 1) {
          const retryAfter = Math.max(1, Math.ceil(Number(retryAfterMs) / 1000));
          res.set('Retry-After', String(retryAfter));
          return res.status(429).json({
            error: message || 'Too many requests. Slow down.',
            retryAfter,
          });
        }
        return next();
      } catch (err) {
        console.warn('[rateLimit] Redis error, falling back to memory:', err?.message || err);
      }
    }

    const entry = buckets.get(key) || { timestamps: [], windowMs: window };
    const recent = entry.timestamps.filter((t) => now - t < window);

    if (recent.length >= limit) {
      const retryAfter = Math.max(1, Math.ceil((window - (now - recent[0])) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: message || 'Too many requests. Slow down.',
        retryAfter,
      });
    }

    recent.push(now);
    buckets.set(key, { timestamps: recent, windowMs: window });
    return next();
  };
}

// Cleanup interval for in-memory buckets respecting each bucket's own windowMs.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets.entries()) {
    const win = entry?.windowMs || 60_000;
    const recent = (entry?.timestamps || []).filter((t) => now - t < win);
    if (recent.length === 0) buckets.delete(key);
    else buckets.set(key, { timestamps: recent, windowMs: win });
  }
}, 60_000).unref?.();