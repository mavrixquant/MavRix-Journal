import crypto from 'node:crypto';
import Redis from 'ioredis';

const TICKET_TTL_MS = 30_000;
const TICKET_TTL_SEC = 30;
const USE_REDIS = process.env.USE_REDIS_RATE_LIMIT === 'true' && !!process.env.REDIS_URL;

let redis = null;
if (USE_REDIS) {
  redis = new Redis(process.env.REDIS_URL);
  redis.on('error', (err) => console.error('[Redis] SSE ticket error:', err?.message || err));
}

const tickets = new Map();

function redisKey(ticket) {
  return `sse:ticket:${ticket}`;
}

export async function issueSseTicket({ userId, sv, role }) {
  const ticket = crypto.randomBytes(24).toString('hex');
  const payload = {
    userId,
    sv: Number.isFinite(sv) ? sv : 0,
    role: role || 'user',
    expiresAt: Date.now() + TICKET_TTL_MS,
  };

  if (redis) {
    try {
      await redis.set(redisKey(ticket), JSON.stringify(payload), 'EX', TICKET_TTL_SEC);
      return ticket;
    } catch {
      // Fallback to local map
    }
  }

  tickets.set(ticket, payload);
  return ticket;
}

export async function peekSseTicket(ticket) {
  if (!ticket || typeof ticket !== 'string') return null;

  if (redis) {
    try {
      const raw = await redis.get(redisKey(ticket));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.expiresAt > Date.now() ? parsed : null;
    } catch {
      // Fall through
    }
  }

  const entry = tickets.get(ticket);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    tickets.delete(ticket);
    return null;
  }
  return entry;
}

export async function consumeSseTicket(ticket) {
  if (!ticket || typeof ticket !== 'string') return null;

  if (redis) {
    try {
      const raw = await redis.getdel(redisKey(ticket));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.expiresAt > Date.now() ? parsed : null;
    } catch {
      // Fall through
    }
  }

  const entry = tickets.get(ticket);
  if (!entry) return null;
  tickets.delete(ticket);
  if (entry.expiresAt <= Date.now()) return null;
  return entry;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of tickets.entries()) {
    if (v.expiresAt <= now) tickets.delete(k);
  }
}, 30_000).unref?.();
