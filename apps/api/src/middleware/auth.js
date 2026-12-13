import { verifyAccessToken } from '../lib/jwt.js';
import { HttpError } from './error.js';
import { resolveSessionState } from '../lib/session.js';
import { consumeSseTicket } from '../lib/sseTickets.js';
import { getSettings } from '../lib/settings.js';

function applySessionToReq(req, userId, sv, state) {
  req.userId = userId;
  req.userRole = state.role || 'user';
  req.userPlan = state.plan || 'free';
  req.userEmailVerified = Boolean(state.emailVerified);
  req.userSv = sv;
}

async function validateState(userId, expectedSv) {
  const state = await resolveSessionState(userId);
  if (!state) {
    throw new HttpError(401, 'User no longer exists');
  }
  if (state.isBanned) {
    const reason = state.bannedReason ? `: ${state.bannedReason}` : '';
    throw new HttpError(403, `Account suspended${reason}`);
  }
  if (state.sv !== expectedSv) {
    throw new HttpError(401, 'Session revoked');
  }
  return state;
}

/**
 * Shared token verification logic for Bearer-authenticated API requests.
 * Checks purpose-scoped JWT signature + authoritative session state (sv, ban,
 * role, plan, emailVerified).
 */
async function verifyToken(req, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;

  if (!token) return next(new HttpError(401, 'Missing access token'));

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return next(new HttpError(401, 'Invalid or expired access token'));
  }

  const tokenSv = Number.isFinite(payload.sv) ? payload.sv : 0;

  let state;
  try {
    state = await validateState(payload.sub, tokenSv);
  } catch (e) {
    return next(e);
  }

  applySessionToReq(req, payload.sub, tokenSv, state);
  return { ok: true };
}

export async function requireAuth(req, _res, next) {
  const result = await verifyToken(req, next);
  if (result?.ok) return next();
}

export async function requireAuthSSE(req, res, next) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const result = await verifyToken(req, next);
    if (result?.ok) return next();
    return;
  }

  const ticket = typeof req.query?.ticket === 'string' ? req.query.ticket.trim() : '';
  if (!ticket) {
    return next(new HttpError(401, 'Missing SSE ticket'));
  }

  let entry;
  try {
    entry = await consumeSseTicket(ticket);
  } catch (e) {
    return next(e);
  }
  if (!entry || !entry.userId) {
    return next(new HttpError(401, 'Invalid or expired SSE ticket'));
  }

  let state;
  try {
    state = await validateState(entry.userId, entry.sv);
  } catch (e) {
    return next(e);
  }

  applySessionToReq(req, entry.userId, entry.sv, state);
  return next();
}

export async function requireVerified(req, _res, next) {
  try {
    const settings = await getSettings();
    if (settings.requireEmailVerification && !req.userEmailVerified) {
      return next(new HttpError(403, 'Email verification required'));
    }
    return next();
  } catch (e) {
    return next(e);
  }
}

export function requirePro(req, _res, next) {
  if (
    req.userPlan === 'pro' ||
    req.userRole === 'admin' ||
    req.userRole === 'superadmin'
  ) {
    return next();
  }
  return next(new HttpError(403, 'Pro subscription required'));
}