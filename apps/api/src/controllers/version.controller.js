import {
  normalizeSiteMaintenance,
  resolveAllPageAccess,
} from '@mavrix/shared';
import { listPublished, getCurrentRelease } from '../services/releases.service.js';
import { getSettings } from '../lib/settings.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { resolveSessionState } from '../lib/session.js';

export async function getVersion(_req, res, next) {
  try {
    const current = await getCurrentRelease();
    res.json({
      version: current?.version || null,
      latestRelease: current
        ? { version: current.version, date: current.date, highlights: current.highlights }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getChangelog(_req, res, next) {
  try {
    const releases = await listPublished();
    res.json({ releases });
  } catch (err) {
    next(err);
  }
}

async function resolveOptionalUser(req) {
  const header = req?.headers?.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    const payload = verifyAccessToken(token);
    const state = await resolveSessionState(payload.sub);
    if (!state || state.isBanned) return null;
    const tokenSv = Number.isFinite(payload.sv) ? payload.sv : 0;
    if (state.sv !== tokenSv) return null;
    return {
      id: payload.sub,
      role: state.role || 'user',
      plan: state.plan || 'free',
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public & authenticated system status + resolved per-user effectivePages.
// Never exposes admin allowlists/blocklists to regular callers.
// ---------------------------------------------------------------------------
export async function getSystemStatus(req, res, next) {
  try {
    const [settings, current, reqUser] = await Promise.all([
      getSettings(),
      getCurrentRelease().catch(() => null),
      resolveOptionalUser(req),
    ]);

    let banner = settings.announcementBanner;
    if (typeof banner === 'string' && banner.trim()) {
      banner = { message: banner.trim(), level: 'info', expiresAt: null };
    } else if (banner && typeof banner === 'object' && banner.message) {
      if (banner.expiresAt && new Date(banner.expiresAt).getTime() < Date.now()) {
        banner = null;
      }
    } else {
      banner = null;
    }

    const siteMaintenance = normalizeSiteMaintenance(settings.siteMaintenance, {
      maintenanceMode: settings.maintenanceMode,
      maintenanceMessage: settings.maintenanceMessage,
    });

    const isAdmin = reqUser?.role === 'admin' || reqUser?.role === 'superadmin';
    const isEmergencyAllowed = Boolean(
      reqUser?.id && siteMaintenance.allowUserIds.includes(reqUser.id)
    );

    const effectivePages = resolveAllPageAccess({
      pageControls: settings.pageControls,
      siteMaintenance,
      user: reqUser,
    });

    res.json({
      maintenanceMode: !!siteMaintenance.enabled,
      maintenanceMessage: siteMaintenance.message || '',
      maintenanceEta: siteMaintenance.eta || null,
      siteMaintenanceActiveForUser: Boolean(
        siteMaintenance.enabled && !isAdmin && !isEmergencyAllowed
      ),
      evaluatedForUserId: reqUser?.id || null,
      effectivePages,
      announcementBanner: banner,
      version: current?.version || null,
      ts: Date.now(),
    });
  } catch (err) {
    next(err);
  }
}