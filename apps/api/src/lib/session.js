import Redis from 'ioredis';
import { prisma } from './prisma.js';

const SV_TTL_MS = 30_000;
const SV_TTL_SEC = 30;
const USE_REDIS = process.env.USE_REDIS_RATE_LIMIT === 'true' && !!process.env.REDIS_URL;

let redis = null;
if (USE_REDIS) {
  redis = new Redis(process.env.REDIS_URL);
  redis.on('error', (err) => console.error('[Redis] session cache error:', err?.message || err));
}

const cache = new Map();

function redisKey(userId) {
  return `session:state:${userId}`;
}

export function getCachedSessionState(userId) {
  const entry = cache.get(userId);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    cache.delete(userId);
    return null;
  }
  return entry.state;
}

export function setCachedSessionState(userId, state) {
  cache.set(userId, { state, expiresAt: Date.now() + SV_TTL_MS });
}

export async function invalidateSessionCache(userId) {
  if (!userId) return;
  cache.delete(userId);
  if (redis) {
    try {
      await redis.del(redisKey(userId));
    } catch {
      // Ignore Redis cache deletion errors
    }
  }
}

export async function resolveSessionState(userId) {
  if (!userId) return null;

  if (redis) {
    try {
      const raw = await redis.get(redisKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.sv === 'number') return parsed;
      }
    } catch {
      // Fall through to memory / DB
    }
  } else {
    const cached = getCachedSessionState(userId);
    if (cached != null) return cached;
  }

  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      tokenVersion: true,
      isBanned: true,
      bannedReason: true,
      emailVerified: true,
      role: true,
      plan: true,
    },
  });
  if (!row) return null;

  const state = {
    sv: row.tokenVersion,
    isBanned: Boolean(row.isBanned),
    bannedReason: row.bannedReason || null,
    emailVerified: Boolean(row.emailVerified),
    role: row.role || 'user',
    plan: row.plan || 'free',
  };

  setCachedSessionState(userId, state);
  if (redis) {
    try {
      await redis.set(redisKey(userId), JSON.stringify(state), 'EX', SV_TTL_SEC);
    } catch {
      // Ignore Redis write error
    }
  }

  return state;
}

// Backwards-compatible aliases
export function getCachedSv(userId) {
  const s = getCachedSessionState(userId);
  return s ? s.sv : null;
}

export function setCachedSv(userId, sv) {
  const existing = getCachedSessionState(userId) || {};
  setCachedSessionState(userId, { ...existing, sv });
}

export function invalidateSvCache(userId) {
  return invalidateSessionCache(userId);
}

export async function resolveSv(userId) {
  const s = await resolveSessionState(userId);
  return s ? s.sv : null;
}