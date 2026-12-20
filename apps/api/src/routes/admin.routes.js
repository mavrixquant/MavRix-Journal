import { Router } from 'express';
import { z } from 'zod';
import {
  gexDaySchema,
  gexConfigSchema,
  createGroupSchema,
  updateGroupSchema,
  groupMemberAddSchema,
  groupMemberRoleSchema,
} from '@mavrix/shared/validators';
import { GEX_SYMBOLS, PAGE_STATUSES, PAGE_VISIBILITIES, adminPromoCreateSchema, adminPromoUpdateSchema } from '@mavrix/shared';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin, requireSuperadmin } from '../middleware/admin.js';
import { HttpError } from '../middleware/error.js';
import { rateLimit } from '../lib/rateLimit.js';
import * as ctrl from '../controllers/admin.controller.js';
import * as accCtrl from '../controllers/adminAccounts.controller.js';
import * as tradeCtrl from '../controllers/adminTrades.controller.js';
import * as opsCtrl from '../controllers/adminOps.controller.js';
import * as calendarCtrl from '../controllers/adminCalendar.controller.js';
import * as gexCtrl from '../controllers/adminGex.controller.js';
import * as strategyCtrl from '../controllers/adminStrategies.controller.js';
import * as groupCtrl from '../controllers/adminGroups.controller.js';
import * as hcCtrl from '../controllers/healthCheck.controller.js';
import * as bugCtrl from '../controllers/adminBugReports.controller.js';
import * as marketDataCtrl from '../controllers/adminMarketData.controller.js';
import * as releasesCtrl from '../controllers/adminReleases.controller.js';
import * as newsCtrl from '../controllers/news.controller.js';
import * as billingCtrl from '../controllers/billing.controller.js';

export const adminRoutes = Router();

adminRoutes.use(requireAuth);
adminRoutes.use(requireAdmin);

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) { next(e); }
};

const validateSymbolQuery = (req, _res, next) => {
  const sym = req.query.symbol;
  if (sym && !GEX_SYMBOLS.includes(sym)) {
    return next(
      new HttpError(400, `Invalid symbol. Allowed: ${GEX_SYMBOLS.join(', ')}`)
    );
  }
  next();
};

const userUpdateSchema = z.object({
  firstName: z.string().trim().max(60).optional(),
  lastName: z.string().trim().max(60).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(30)
    .regex(/^[a-z0-9_]+$/)
    .optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  role: z.enum(['user', 'admin', 'superadmin']).optional(),
  plan: z.enum(['free', 'pro']).optional(),
});

const banSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

// FIXED 2026-11-18 — the previous `z.record(z.any())` accepted arbitrary
// types, sizes and shapes for every setting key. The settings service
// already filters to known keys, but a strict schema at the route layer
// rejects oversized or malformed values before they reach the database.
const settingsSchema = z.object({
  signupsEnabled: z.boolean().optional(),
  requireEmailVerification: z.boolean().optional(),
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: z.string().trim().max(500).optional(),
  maxAccountsPerUser: z.number().int().min(1).max(100).optional(),
  maxSyncedAccountsPro: z.number().int().min(1).max(200).optional(),
  maxTradesPerAccount: z.number().int().min(1).max(1_000_000).optional(),
  announcementBanner: z.string().max(500).optional(),
});

const pageRuleSchema = z.object({
  status: z.enum(PAGE_STATUSES).optional(),
  visibility: z.enum(PAGE_VISIBILITIES).optional(),
  allowUserIds: z.array(z.string().trim().min(1).max(64)).max(500).optional(),
  blockUserIds: z.array(z.string().trim().min(1).max(64)).max(500).optional(),
  message: z.string().max(500).optional(),
  eta: z.string().max(64).nullable().optional(),
  showTeaserInNav: z.boolean().optional(),
});

const pageControlsSchema = z.object({
  siteMaintenance: z
    .object({
      enabled: z.boolean().optional(),
      message: z.string().max(500).optional(),
      eta: z.string().max(64).nullable().optional(),
      allowUserIds: z.array(z.string().trim().min(1).max(64)).max(500).optional(),
    })
    .optional(),
  pageControls: z.record(z.string().min(1).max(64), pageRuleSchema).optional(),
});

const userPageOverrideSchema = z.object({
  pageKey: z.string().trim().min(1).max(64).optional(),
  mode: z.enum(['default', 'allow', 'block']).optional(),
  siteEmergencyAllowed: z.boolean().optional(),
});

const accountUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  balance: z.number().finite().nonnegative().optional(),
  currency: z.enum(['USD', 'EUR', 'INR', 'GBP']).optional(),
  type: z.enum(['Backtest', 'Live', 'Demo']).optional(),
});

const reassignSchema = z.object({
  newUserId: z.string().min(1),
});

const broadcastSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  level: z.enum(['info', 'warning', 'critical']).optional().default('info'),
  sendEmail: z.boolean().optional().default(false),
  showBanner: z.boolean().optional().default(false),
  bannerExpiresIn: z.string().optional().default('never'),
});

const healthCheckStartSchema = z.object({
  phases: z.array(z.string().min(1)).max(64).optional(),
});

const bugReportUpdateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  adminNote: z.string().trim().max(2000).nullable().optional(),
});

const sensitive = rateLimit({
  windowMs: 60_000,
  max: 20,
  message: 'Too many sensitive actions. Try again in a minute.',
});

const broadcastLimiter = rateLimit({
  windowMs: 60_000,
  max: 5,
  message: 'Broadcast rate limit reached.',
});

const writeLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  message: 'Too many write operations. Slow down.',
});

const groupLimiter = rateLimit({
  windowMs: 60_000,
  max: 40,
  message: 'Too many group operations. Slow down.',
});

const healthCheckLimiter = rateLimit({
  windowMs: 10_000,
  max: 3,
  message: 'Health check launched too recently. Wait a few seconds.',
});

// FIXED 2026-11-18 — broad admin read endpoints (users, accounts, trades,
// audit, stats) had no rate limit, so a compromised admin token could be
// used to enumerate the entire dataset at high speed. A shared read limiter
// now guards all GET routes on the admin router.
const adminReadLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  message: 'Too many read requests. Slow down.',
});

adminRoutes.use(async (req, _res, next) => {
  if (req.method === 'GET') return adminReadLimiter(req, _res, next);
  next();
});

adminRoutes.get('/me', ctrl.me);
adminRoutes.get('/stats', ctrl.stats);
adminRoutes.get('/health', ctrl.health);

adminRoutes.get('/users', ctrl.listUsers);
adminRoutes.get('/users/:id', ctrl.getUser);
adminRoutes.patch('/users/:id', validate(userUpdateSchema), ctrl.updateUser);

adminRoutes.post('/users/:id/verify-email', sensitive, ctrl.verifyEmail);
adminRoutes.post('/users/:id/unverify-email', sensitive, ctrl.unverifyEmail);
adminRoutes.post('/users/:id/password-reset', sensitive, ctrl.triggerPasswordReset);

adminRoutes.post('/users/:id/ban', sensitive, validate(banSchema), ctrl.ban);
adminRoutes.post('/users/:id/unban', ctrl.unban);
adminRoutes.post('/users/:id/force-logout', ctrl.forceLogout);

adminRoutes.delete('/users/:id', requireSuperadmin, sensitive, ctrl.removeUser);

adminRoutes.get('/sessions', ctrl.sessions);
adminRoutes.get('/sessions/:id', ctrl.userSessions);
adminRoutes.post('/sessions/:id/disconnect', sensitive, opsCtrl.kickSession);

adminRoutes.get('/users/:id/page-access', ctrl.getUserPageAccessCtrl);
adminRoutes.post(
  '/users/:id/page-access',
  requireSuperadmin,
  writeLimiter,
  validate(userPageOverrideSchema),
  ctrl.updateUserPageOverrideCtrl
);

adminRoutes.get('/settings', ctrl.getSettingsCtrl);
adminRoutes.put('/settings', requireSuperadmin, validate(settingsSchema), ctrl.updateSettingsCtrl);

adminRoutes.get('/page-controls', ctrl.getPageControlsCtrl);
adminRoutes.put(
  '/page-controls',
  requireSuperadmin,
  writeLimiter,
  validate(pageControlsSchema),
  ctrl.updatePageControlsCtrl
);

adminRoutes.get('/accounts', accCtrl.list);
adminRoutes.get('/accounts/:id', accCtrl.get);
adminRoutes.patch('/accounts/:id', writeLimiter, validate(accountUpdateSchema), accCtrl.update);
adminRoutes.post('/accounts/:id/reassign', requireSuperadmin, sensitive, validate(reassignSchema), accCtrl.reassign);
adminRoutes.delete('/accounts/:id', requireSuperadmin, sensitive, accCtrl.remove);

adminRoutes.get('/trades', tradeCtrl.list);
adminRoutes.delete('/trades/by-account/:accountId', requireSuperadmin, sensitive, tradeCtrl.removeByAccount);
adminRoutes.delete('/trades/:id', requireSuperadmin, sensitive, tradeCtrl.remove);

adminRoutes.get('/strategies', strategyCtrl.list);
adminRoutes.get('/strategies/:id', strategyCtrl.get);
adminRoutes.delete('/strategies/:id', requireSuperadmin, sensitive, strategyCtrl.remove);

adminRoutes.get('/groups', groupLimiter, groupCtrl.list);
adminRoutes.post('/groups', groupLimiter, validate(createGroupSchema), groupCtrl.create);

adminRoutes.get('/groups/:id', groupLimiter, groupCtrl.get);
adminRoutes.patch('/groups/:id', groupLimiter, validate(updateGroupSchema), groupCtrl.update);
adminRoutes.patch('/groups/:id/default', requireSuperadmin, groupLimiter, (req, _res, next) => {
  try {
    z.object({ isDefault: z.boolean() }).parse(req.body);
    next();
  } catch (e) { next(e); }
}, groupCtrl.setDefault);
adminRoutes.delete('/groups/:id', groupLimiter, groupCtrl.remove);

adminRoutes.post(
  '/groups/:id/members',
  groupLimiter,
  validate(groupMemberAddSchema),
  groupCtrl.addMember
);
adminRoutes.patch(
  '/groups/:id/members/:userId',
  groupLimiter,
  validate(groupMemberRoleSchema),
  groupCtrl.setMemberRole
);
adminRoutes.delete(
  '/groups/:id/members/:userId',
  groupLimiter,
  groupCtrl.removeMember
);

adminRoutes.get('/audit', opsCtrl.audit);

adminRoutes.post('/broadcast', broadcastLimiter, validate(broadcastSchema), opsCtrl.broadcast);

adminRoutes.post('/calendar/sync', sensitive, opsCtrl.calendarSync);
adminRoutes.delete('/calendar/cache', requireSuperadmin, sensitive, opsCtrl.calendarWipe);
adminRoutes.get('/calendar/logs', opsCtrl.calendarLogs);

adminRoutes.get('/news/status', newsCtrl.adminStatus);
adminRoutes.post('/news/sync', writeLimiter, newsCtrl.syncNow);

// GEX — full automated pipeline management + stored archive governance.
adminRoutes.get('/gex', validateSymbolQuery, gexCtrl.list);
adminRoutes.get('/gex/archive', gexCtrl.archive);
adminRoutes.get('/gex/status', gexCtrl.status);
adminRoutes.get('/gex/config', gexCtrl.getConfig);
adminRoutes.put('/gex/config', writeLimiter, validate(gexConfigSchema), gexCtrl.updateConfig);
adminRoutes.post('/gex/diagnostics', writeLimiter, gexCtrl.diagnostics);
adminRoutes.post('/gex/sync', writeLimiter, gexCtrl.syncNow);
adminRoutes.post('/gex/purge', sensitive, gexCtrl.purge);
adminRoutes.get('/gex/export', validateSymbolQuery, gexCtrl.download);
adminRoutes.get('/gex/:date', validateSymbolQuery, gexCtrl.get);
adminRoutes.patch(
  '/gex/:date/lock',
  writeLimiter,
  validateSymbolQuery,
  validate(z.object({ isLocked: z.boolean() })),
  gexCtrl.toggleLock
);
adminRoutes.post('/gex', writeLimiter, validate(gexDaySchema), gexCtrl.upsert);
adminRoutes.delete('/gex/:date', requireSuperadmin, sensitive, validateSymbolQuery, gexCtrl.remove);

// Bug reports — new admin tab.
adminRoutes.get('/bug-reports', bugCtrl.list);
adminRoutes.patch('/bug-reports/:id', writeLimiter, validate(bugReportUpdateSchema), bugCtrl.update);
adminRoutes.delete('/bug-reports/:id', requireSuperadmin, sensitive, bugCtrl.remove);

adminRoutes.get(
  '/health-check/phases',
  requireSuperadmin,
  hcCtrl.listPhases
);
adminRoutes.post(
  '/health-check/run',
  requireSuperadmin,
  healthCheckLimiter,
  validate(healthCheckStartSchema),
  hcCtrl.start
);
adminRoutes.get(
  '/health-check/stream/:runId',
  requireSuperadmin,
  hcCtrl.stream
);
adminRoutes.get(
  '/health-check/status/:runId',
  requireSuperadmin,
  hcCtrl.status
);

// ---------------------------------------------------------------------------
// Market data cache — read stats, force import chunks, wipe per (symbol, interval).
// ---------------------------------------------------------------------------
const marketDataIntervalEnum = z.enum(['1m', '5m', '15m', '1h', '4h', '1d']);

const marketDataImportSchema = z.object({
    symbol:   z.string().trim().min(1).max(32),
    from:     z.string().trim().min(1, 'from date is required'),
    to:       z.string().trim().min(1, 'to date is required'),
    dryRun:   z.boolean().optional().default(false),
  })
  .refine(
    (d) => new Date(d.from) < new Date(d.to),
    { message: 'from must be before to' }
  );

const marketDataWipeSchema = z.object({
  symbol:   z.string().trim().min(1).max(32),
  interval: marketDataIntervalEnum.optional().nullable(),
});

adminRoutes.get('/market-data/stats', marketDataCtrl.stats);
adminRoutes.post(
  '/market-data/import',
  writeLimiter,
  validate(marketDataImportSchema),
  marketDataCtrl.startJob
);
adminRoutes.get('/market-data/jobs', marketDataCtrl.listJobs);
adminRoutes.get('/market-data/jobs/:id', marketDataCtrl.getJob);
adminRoutes.get('/market-data/jobs/:id/chunks', marketDataCtrl.getChunks);
adminRoutes.post('/market-data/jobs/:id/stop', writeLimiter, marketDataCtrl.stopJob);
adminRoutes.delete(
  '/market-data/cache',
  requireSuperadmin,
  sensitive,
  validate(marketDataWipeSchema),
  marketDataCtrl.wipe
);


// ---------------------------------------------------------------------------
// Calendar data — view, sync-range, import, delete.
// The legacy /calendar/sync, /calendar/cache, /calendar/logs routes above are
// kept for backwards compatibility with older admin clients.
// ---------------------------------------------------------------------------
const calendarSyncRangeSchema = z
  .object({
    from: z.string().trim().optional(),
    to: z.string().trim().optional(),
  })
  .refine(
    (d) => {
      if (!d.from || !d.to) return true;
      const a = new Date(d.from);
      const b = new Date(d.to);
      if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return false;
      return a < b;
    },
    { message: '"from" must be before "to" and both must be valid dates' }
  );

const calendarImportSchema = z.object({
  rows: z.array(z.record(z.any())).min(1).max(50_000),
  mode: z.enum(['merge', 'replace']).optional().default('merge'),
});

const calendarDeleteSchema = z
  .object({
    ids: z.array(z.string().min(1)).max(500).optional(),
    currency: z.string().trim().max(10).optional(),
    impact: z.enum(['high', 'medium', 'low']).optional(),
    from: z.string().trim().optional(),
    to: z.string().trim().optional(),
    all: z.boolean().optional(),
  })
  .refine(
    (d) =>
      (Array.isArray(d.ids) && d.ids.length > 0) ||
      d.all === true ||
      !!(d.currency || d.impact || d.from || d.to),
    {
      message:
        'Provide at least one of: ids, currency, impact, from, to, or all=true',
    }
  );

adminRoutes.get('/calendar/events', calendarCtrl.listEvents);
adminRoutes.get('/calendar/events/:id', calendarCtrl.getEvent);
adminRoutes.get('/calendar/stats', calendarCtrl.stats);
adminRoutes.post(
  '/calendar/sync-range',
  sensitive,
  validate(calendarSyncRangeSchema),
  calendarCtrl.syncRange
);
adminRoutes.post(
  '/calendar/import',
  requireSuperadmin,
  sensitive,
  validate(calendarImportSchema),
  calendarCtrl.importEvents
);
adminRoutes.delete(
  '/calendar/events',
  requireSuperadmin,
  sensitive,
  validate(calendarDeleteSchema),
  calendarCtrl.deleteEvents
);

// ---------------------------------------------------------------------------
// Releases - DB-backed changelog + version. Publishing fires a broadcast to
// every active user; no rebuild required.
// ---------------------------------------------------------------------------
adminRoutes.get('/releases', releasesCtrl.list);
adminRoutes.post('/releases', writeLimiter, releasesCtrl.create);
adminRoutes.patch('/releases/:id', writeLimiter, releasesCtrl.update);
adminRoutes.post('/releases/:id/publish', writeLimiter, releasesCtrl.publish);
adminRoutes.post('/releases/:id/rebroadcast', writeLimiter, releasesCtrl.rebroadcast);
adminRoutes.post('/releases/:id/unpublish', writeLimiter, releasesCtrl.unpublish);
adminRoutes.delete('/releases/:id', sensitive, releasesCtrl.remove);

// ---------------------------------------------------------------------------
// Billing & Promo Codes (Free-resource self-serve invite/promo + manual approval)
// ---------------------------------------------------------------------------
adminRoutes.get('/promos', billingCtrl.adminListPromos);
adminRoutes.post('/promos', writeLimiter, validate(adminPromoCreateSchema), billingCtrl.adminCreatePromo);
adminRoutes.patch('/promos/:id', writeLimiter, validate(adminPromoUpdateSchema), billingCtrl.adminUpdatePromo);
adminRoutes.delete('/promos/:id', sensitive, billingCtrl.adminDeletePromo);
adminRoutes.get('/billing/requests', billingCtrl.adminUpgradeRequests);
adminRoutes.post('/billing/requests/:userId/approve', writeLimiter, billingCtrl.adminApproveUpgrade);
