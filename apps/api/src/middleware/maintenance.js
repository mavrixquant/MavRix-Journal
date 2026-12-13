// ============================================================================
// Maintenance-mode gate.
//
// Runs before every /api/* route (except SSE which is mounted after it).
// If site_settings.maintenanceMode is ON, requests are rejected with 503
// unless:
//   • the path is one of the always-public endpoints below, OR
//   • the caller is an admin/superadmin with a valid access token (or valid
//     SSE ticket on /api/events), OR
//   • the caller sent an expired/invalid token — in which case the request
//     passes through so requireAuth can answer 401 and trigger a client
//     refresh. OR
//   • the request carries a valid, verified health-check run + token pair.
// ============================================================================

import { getSettings } from '../lib/settings.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { isValidHealthCheckRun } from '../lib/healthCheckMode.js';
import { peekSseTicket } from '../lib/sseTickets.js';

const ALWAYS_ALLOWED = new Set([
  '/api/health',
  '/api/version',
  '/api/changelog',
  '/api/system/status',
]);

const ALLOWED_PREFIXES = ['/api/auth/'];
const BYPASS_ROLES = new Set(['superadmin', 'admin']);

function readBearerToken(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return null;
}

async function tokenState(req, path) {
  const token = readBearerToken(req);
  if (token) {
    try {
      const payload = verifyAccessToken(token);
      return { hasToken: true, valid: true, role: payload.role || 'user' };
    } catch {
      return { hasToken: true, valid: false, role: null };
    }
  }

  if (path === '/api/events' && typeof req.query?.ticket === 'string') {
    const entry = await peekSseTicket(req.query.ticket);
    if (entry) {
      return { hasToken: true, valid: true, role: entry.role || 'user' };
    }
    return { hasToken: true, valid: false, role: null };
  }

  return { hasToken: false, valid: false, role: null };
}

export async function maintenanceGate(req, res, next) {
  // Only internal health-check runs presenting the live per-run secret bypass.
  if (
    isValidHealthCheckRun(
      req.headers['x-health-check-run'],
      req.headers['x-health-check-token']
    )
  ) {
    return next();
  }

  const path = req.originalUrl.split('?')[0];

  if (ALWAYS_ALLOWED.has(path)) return next();
  for (const prefix of ALLOWED_PREFIXES) {
    if (path.startsWith(prefix)) return next();
  }

  let settings;
  try {
    settings = await getSettings();
  } catch (err) {
    console.warn('[maintenance-gate] getSettings failed, allowing request:', err?.message);
    return next();
  }

  if (!settings.maintenanceMode) return next();

  const { hasToken, valid, role } = await tokenState(req, path);

  if (valid && BYPASS_ROLES.has(role)) return next();
  if (hasToken && !valid) return next();

  res.set('Retry-After', '60');
  return res.status(503).json({
    error: 'Maintenance in progress',
    maintenance: true,
    message:
      settings.maintenanceMessage ||
      'We are performing scheduled maintenance. Back shortly.',
  });
}