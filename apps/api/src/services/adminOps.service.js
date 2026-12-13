
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { writeAudit } from '../lib/audit.js';
import { broadcastToAll, disconnectUser, getTotalClientCount } from '../lib/broadcaster.js';
import { runCalendarSyncOnce } from '../lib/calendarSync.js';
import { pushSyncLog, getSyncLogs, clearSyncLogs } from '../lib/syncLog.js';
import { sendBroadcastEmail } from '../lib/mailer.js';
import { pushNotificationBulk } from './notifications.service.js';
import { invalidateSettingsCache } from '../lib/settings.js';

export async function listAuditLog({
  actorId,
  action,
  actionPrefix,
  targetType,
  targetId,
  q,
  from,
  to,
  page = 1,
  limit = 50,
} = {}) {
  const take = Math.min(Math.max(1, Number(limit)), 200);
  const skip = (Math.max(1, Number(page)) - 1) * take;

  const where = {};
  if (actorId) where.actorId = actorId;
  if (action) where.action = action;
  if (actionPrefix) where.action = { startsWith: String(actionPrefix) };
  if (targetType) where.targetType = targetType;
  if (targetId) where.targetId = targetId;
  if (q) where.actorEmail = { contains: String(q), mode: 'insensitive' };
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }

  const [rows, total] = await Promise.all([
    prisma.adminAuditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.adminAuditLog.count({ where }),
  ]);

  return {
    entries: rows,
    total,
    page: Math.max(1, Number(page)),
    limit: take,
    pages: Math.ceil(total / take),
  };
}

export async function getActiveSessions() {
  return { totalClients: getTotalClientCount() };
}

export async function disconnectUserSessions(actor, userId) {
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) throw new HttpError(404, 'User not found');
  if (actor.role !== 'superadmin' && (target.role === 'admin' || target.role === 'superadmin')) {
    throw new HttpError(403, `Only superadmins can disconnect ${target.role} sessions.`);
  }

  const closed = disconnectUser(userId);

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'session.disconnect',
    targetType: 'user',
    targetId: userId,
    metadata: { closedSockets: closed },
    req: actor.req,
  });

  return { ok: true, closedSockets: closed };
}

export async function broadcast(actor, { message, level = 'info', sendEmail = false, showBanner = false, bannerExpiresIn = 'never' }) {
  if (!message || !message.trim()) {
    throw new HttpError(400, 'message is required');
  }
  const clean = String(message).trim().slice(0, 2000);
  const cleanLevel = ['info', 'warning', 'critical'].includes(level) ? level : 'info';

  // Handle announcement banner
  if (showBanner) {
    // Calculate expiry timestamp (in milliseconds from now)
    let expiresAt = null;
    if (bannerExpiresIn && bannerExpiresIn !== 'never') {
      const durationMs = parseInt(bannerExpiresIn, 10);
      if (!Number.isNaN(durationMs) && durationMs > 0) {
        expiresAt = new Date(Date.now() + durationMs);
      }
    }

    // Store in site_settings as JSON
    const bannerData = {
      message: clean,
      level: cleanLevel,
      createdAt: new Date().toISOString(),
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      sentBy: actor.email,
    };

    await prisma.siteSetting.upsert({
      where: { key: 'announcementBanner' },
      create: { key: 'announcementBanner', value: bannerData },
      update: { value: bannerData },
    });
  }

  const sseSent = broadcastToAll('broadcast', {
    message: clean,
    level: cleanLevel,
    ts: Date.now(),
    sentBy: actor.email,
  });
  // Persistent notifications for every non-banned user.
  try {
    const recipients = await prisma.user.findMany({
      where: { isBanned: false },
      select: { id: true },
    });
    const notifTitle =
      cleanLevel === 'critical'
        ? 'Important announcement'
        : cleanLevel === 'warning'
          ? 'Warning'
          : 'New announcement';
    await pushNotificationBulk(
      recipients.map((u) => u.id),
      {
        type: 'broadcast',
        section: 'broadcasts',
        title: notifTitle,
        body: clean,
        data: { level: cleanLevel, sentBy: actor.email },
      }
    );
  } catch (err) {
    console.error('[notify] broadcast bulk push failed:', err?.message || err);
  }

  // Update settings cache to refresh announcement banner for new broadcasts
  if (showBanner) {
    invalidateSettingsCache();
  }

  let emailsSent = 0;
  let emailsFailed = 0;
  if (sendEmail) {
    const users = await prisma.user.findMany({
      where: { isBanned: false, emailVerified: true },
      select: { email: true },
    });
    for (const u of users) {
      try {
        await sendBroadcastEmail({ to: u.email, message: clean, level: cleanLevel });
        emailsSent++;
      } catch (err) {
        emailsFailed++;
        console.error('[admin-broadcast] email failed for', u.email, err?.message || err);
      }
    }
  }

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'broadcast.send',
    targetType: 'system',
    metadata: {
      message: clean,
      level: cleanLevel,
      sseSent,
      emailsSent,
      emailsFailed,
      sendEmail,
      showBanner,
      bannerExpiresIn,
    },
    req: actor.req,
  });

  return {
    ok: true,
    sseSent,
    emailsSent,
    emailsFailed,
    showBanner,
    bannerExpiresIn,
  };
}

export async function forceCalendarSync(actor) {
  const startedAt = Date.now();
  let result = null;
  let error = null;

  try {
    result = await runCalendarSyncOnce();
  } catch (err) {
    error = err?.message || String(err);
  }

  const entry = {
    source: 'admin',
    actor: actor.email,
    elapsedMs: Date.now() - startedAt,
    ok: !error,
    result,
    error,
  };
  pushSyncLog(entry);

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'calendar.sync',
    targetType: 'system',
    metadata: { ok: !error, elapsedMs: entry.elapsedMs, error },
    req: actor.req,
  });

  if (error) throw new HttpError(500, `Calendar sync failed: ${error}`);
  return { ok: true, elapsedMs: entry.elapsedMs, result };
}

export async function wipeCalendarCache(actor) {
  const before = await prisma.economicEvent.count();
  await prisma.economicEvent.deleteMany({});

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'calendar.cache-wipe',
    targetType: 'system',
    metadata: { deleted: before },
    req: actor.req,
  });

  return { ok: true, deleted: before };
}

export function calendarSyncLogs() {
  return { entries: getSyncLogs() };
}

export function clearCalendarSyncLogs() {
  clearSyncLogs();
  return { ok: true };
}