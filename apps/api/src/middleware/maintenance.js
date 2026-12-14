// ============================================================================
// Maintenance & Per-Page Access Gate.
//
// Runs before every /api/* route (except SSE which is mounted after it).
// Enforces:
//   1. Global site maintenance (with emergency QA allowlist + exempt public routes)
//   2. Per-page lifecycle/visibility restrictions mapped by exclusive API prefix
// ============================================================================

import {
  findPageKeyByApiPath,
  normalizePageControls,
  normalizeSiteMaintenance,
  resolveEffectivePageAccess,
} from '@mavrix/shared';
import { getSettings } from '../lib/settings.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { resolveSessionState } from '../lib/session.js';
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
      let role = payload.role || 'user';
      let plan = payload.plan || 'free';
      try {
        const liveState = await resolveSessionState(payload.sub);
        if (liveState) {
          role = liveState.role || role;
          plan = liveState.plan || plan;
        }
      } catch {
        // Fallback cleanly to signed JWT claims if DB session check is unavailable
      }
      return { hasToken: true, valid: true, userId: payload.sub || null, role, plan };
    } catch {
      return { hasToken: true, valid: false, userId: null, role: null, plan: null };
    }
  }

  if (path === '/api/events' && typeof req.query?.ticket === 'string') {
    const entry = await peekSseTicket(req.query.ticket);
    if (entry) {
      return {
        hasToken: true,
        valid: true,
        userId: entry.userId || null,
        role: entry.role || 'user',
        plan: 'free',
      };
    }
    return { hasToken: true, valid: false, userId: null, role: null, plan: null };
  }

  return { hasToken: false, valid: false, userId: null, role: null, plan: null };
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

  const siteMaint = normalizeSiteMaintenance(settings.siteMaintenance, {
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage,
  });
  const pageControls = normalizePageControls(settings.pageControls);
  const apiPageKey = findPageKeyByApiPath(path);

  const hasGlobalMaint = Boolean(siteMaint.enabled);
  const hasPageRestriction = Boolean(apiPageKey);

  if (!hasGlobalMaint && !hasPageRestriction) {
    return next();
  }

  const { hasToken, valid, userId, role, plan } = await tokenState(req, path);

  if (valid && BYPASS_ROLES.has(role)) return next();
  if (hasToken && !valid) return next();

  const effectiveUser = valid && userId ? { id: userId, role, plan } : null;

  // Public shared reports remain accessible unless explicitly restricted via pageControls
  if (apiPageKey === 'public.reports') {
    const publicAccess = resolveEffectivePageAccess({
      pageKey: 'public.reports',
      pageControls,
      siteMaintenance: siteMaint,
      user: effectiveUser,
    });
    if (publicAccess.canVisit) return next();
    if (publicAccess.state === 'maintenance' || publicAccess.state === 'in_development') {
      res.set('Retry-After', '60');
      return res.status(503).json({
        error: publicAccess.message || 'Shared reports temporarily unavailable',
        maintenance: publicAccess.state === 'maintenance',
        inDevelopment: publicAccess.state === 'in_development',
        pageKey: 'public.reports',
      });
    }
    return res.status(403).json({
      error: 'Shared reports access is restricted',
      pageKey: 'public.reports',
    });
  }

  // Global site maintenance check (respects emergency allowlist)
  if (hasGlobalMaint) {
    const emergencyAllowed = Boolean(
      effectiveUser?.id && siteMaint.allowUserIds.includes(effectiveUser.id)
    );
    if (!emergencyAllowed) {
      res.set('Retry-After', '60');
      return res.status(503).json({
        error: 'Maintenance in progress',
        maintenance: true,
        message:
          siteMaint.message ||
          'We are performing scheduled maintenance. Back shortly.',
        eta: siteMaint.eta || null,
      });
    }
  }

  // Per-page API restriction check (only blocks exclusive page APIs when page is locked/restricted)
  if (apiPageKey && effectiveUser) {
    const access = resolveEffectivePageAccess({
      pageKey: apiPageKey,
      pageControls,
      siteMaintenance: siteMaint,
      user: effectiveUser,
    });

    if (access.state === 'maintenance' || access.state === 'in_development') {
      res.set('Retry-After', '60');
      return res.status(503).json({
        error:
          access.message ||
          'This module is temporarily unavailable while updates are in progress.',
        maintenance: access.state === 'maintenance',
        inDevelopment: access.state === 'in_development',
        pageKey: apiPageKey,
        eta: access.eta || null,
      });
    }

    if (access.state === 'hidden') {
      return res.status(403).json({
        error: 'You do not have access to this page.',
        pageKey: apiPageKey,
      });
    }
  }

  return next();
}