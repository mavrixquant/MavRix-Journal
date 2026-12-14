import {
  APP_PAGE_REGISTRY,
  APP_PAGE_MAP,
  VALID_PAGE_KEYS,
  normalizePageControls,
  normalizeSiteMaintenance,
  resolveAllPageAccess,
} from '@mavrix/shared';
import { prisma } from '../lib/prisma.js';
import { getSettings, updateSettings } from '../lib/settings.js';
import { writeAudit } from '../lib/audit.js';
import { broadcastToAll } from '../lib/broadcaster.js';
import { HttpError } from '../middleware/error.js';
import { warn } from '../lib/logger.js';

function collectReferencedUserIds(siteMaintenance, pageControls) {
  const ids = new Set();
  for (const id of siteMaintenance?.allowUserIds || []) ids.add(id);
  for (const rule of Object.values(pageControls || {})) {
    for (const id of rule?.allowUserIds || []) ids.add(id);
    for (const id of rule?.blockUserIds || []) ids.add(id);
  }
  return [...ids];
}

async function resolveUserSummaries(userIds) {
  if (!userIds.length) return {};
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: {
      id: true,
      email: true,
      username: true,
      firstName: true,
      lastName: true,
      role: true,
      plan: true,
    },
  });
  return Object.fromEntries(users.map((u) => [u.id, u]));
}

export async function getPageControlsConfig() {
  const settings = await getSettings();
  const siteMaintenance = normalizeSiteMaintenance(settings.siteMaintenance, {
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage,
  });
  const pageControls = normalizePageControls(settings.pageControls);
  const referencedIds = collectReferencedUserIds(siteMaintenance, pageControls);
  const userMap = await resolveUserSummaries(referencedIds);

  return {
    siteMaintenance,
    pageControls,
    registry: APP_PAGE_REGISTRY,
    userMap,
  };
}

function broadcastPageControlsUpdates(siteMaintenanceChanged, siteMaintenance) {
  try {
    broadcastToAll('page-controls:update', { ts: Date.now() });
    if (siteMaintenanceChanged) {
      broadcastToAll('maintenance:update', {
        active: !!siteMaintenance.enabled,
        message: siteMaintenance.message || '',
        eta: siteMaintenance.eta || null,
        ts: Date.now(),
      });
    }
  } catch (err) {
    warn('admin', 'page-controls broadcast failed', err?.message || err);
  }
}

export async function updatePageControlsConfig(actor, payload = {}, req = null) {
  const beforeSettings = await getSettings();
  const beforeSiteMaint = normalizeSiteMaintenance(
    beforeSettings.siteMaintenance,
    {
      maintenanceMode: beforeSettings.maintenanceMode,
      maintenanceMessage: beforeSettings.maintenanceMessage,
    }
  );
  const beforeControls = normalizePageControls(beforeSettings.pageControls);

  const nextSiteMaint =
    'siteMaintenance' in payload
      ? normalizeSiteMaintenance(payload.siteMaintenance)
      : beforeSiteMaint;

  const mergedRawControls =
    'pageControls' in payload && payload.pageControls && typeof payload.pageControls === 'object'
      ? { ...beforeControls, ...payload.pageControls }
      : beforeControls;
  const nextControls = normalizePageControls(mergedRawControls);

  const changedPages = APP_PAGE_REGISTRY.filter(
    (def) =>
      JSON.stringify(beforeControls[def.key]) !==
      JSON.stringify(nextControls[def.key])
  ).map((def) => def.key);

  const siteMaintChanged =
    JSON.stringify(beforeSiteMaint) !== JSON.stringify(nextSiteMaint);

  await updateSettings(
    {
      siteMaintenance: nextSiteMaint,
      pageControls: nextControls,
    },
    actor.id
  );

  broadcastPageControlsUpdates(siteMaintChanged, nextSiteMaint);

  if (siteMaintChanged || changedPages.length > 0) {
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'page_controls.update',
      targetType: 'setting',
      metadata: {
        siteMaintenanceChanged: siteMaintChanged
          ? { before: beforeSiteMaint, after: nextSiteMaint }
          : null,
        changedPages,
      },
      req,
    });
  }

  return getPageControlsConfig();
}

export async function getUserPageAccess(userId) {
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, plan: true, email: true, username: true },
  });
  if (!target) throw new HttpError(404, 'User not found');

  const settings = await getSettings();
  const siteMaintenance = normalizeSiteMaintenance(settings.siteMaintenance, {
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage,
  });
  const pageControls = normalizePageControls(settings.pageControls);
  const effectivePages = resolveAllPageAccess({
    pageControls,
    siteMaintenance,
    user: target,
  });

  const overrides = {};
  for (const def of APP_PAGE_REGISTRY) {
    const rule = pageControls[def.key];
    if (rule.blockUserIds.includes(userId)) overrides[def.key] = 'block';
    else if (rule.allowUserIds.includes(userId)) overrides[def.key] = 'allow';
    else overrides[def.key] = 'default';
  }

  return {
    user: target,
    siteEmergencyAllowed: siteMaintenance.allowUserIds.includes(userId),
    siteMaintenance,
    pageControls,
    effectivePages,
    overrides,
    registry: APP_PAGE_REGISTRY,
  };
}

export async function updateUserPageOverride(
  actor,
  targetUserId,
  { pageKey, mode, siteEmergencyAllowed },
  req = null
) {
  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, email: true, role: true, plan: true },
  });
  if (!target) throw new HttpError(404, 'User not found');

  const settings = await getSettings();
  const siteMaint = normalizeSiteMaintenance(settings.siteMaintenance, {
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage,
  });
  const controls = normalizePageControls(settings.pageControls);

  if (typeof siteEmergencyAllowed === 'boolean') {
    const nextAllow = new Set(siteMaint.allowUserIds);
    if (siteEmergencyAllowed) nextAllow.add(targetUserId);
    else nextAllow.delete(targetUserId);
    siteMaint.allowUserIds = [...nextAllow];
  }

  if (pageKey) {
    if (!VALID_PAGE_KEYS.has(pageKey) || !APP_PAGE_MAP[pageKey]) {
      throw new HttpError(400, `Invalid page key: ${pageKey}`);
    }
    const rule = { ...controls[pageKey] };
    const allowSet = new Set(rule.allowUserIds);
    const blockSet = new Set(rule.blockUserIds);
    allowSet.delete(targetUserId);
    blockSet.delete(targetUserId);

    if (mode === 'allow') allowSet.add(targetUserId);
    else if (mode === 'block') blockSet.add(targetUserId);

    rule.allowUserIds = [...allowSet];
    rule.blockUserIds = [...blockSet];
    controls[pageKey] = rule;
  }

  await updateSettings(
    {
      siteMaintenance: siteMaint,
      pageControls: controls,
    },
    actor.id
  );

  broadcastPageControlsUpdates(typeof siteEmergencyAllowed === 'boolean', siteMaint);

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'page_controls.user_override',
    targetType: 'user',
    targetId: targetUserId,
    metadata: {
      pageKey: pageKey || null,
      mode: mode || null,
      siteEmergencyAllowed:
        typeof siteEmergencyAllowed === 'boolean' ? siteEmergencyAllowed : null,
      targetEmail: target.email,
    },
    req,
  });

  return getUserPageAccess(targetUserId);
}
