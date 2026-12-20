import { Router } from 'express';
import { getVersion, getChangelog, getSystemStatus } from '../controllers/version.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/admin.js';
import { authRoutes } from './auth.routes.js';
import { accountsRoutes } from './accounts.routes.js';
import { tradesRoutes } from './trades.routes.js';
import { strategiesRoutes } from './strategies.routes.js';
import { backtestSessionsRoutes } from './backtestSessions.routes.js';
import { usersRoutes } from './users.routes.js';
import { calendarRoutes } from './calendar.routes.js';
import { gexRoutes } from './gex.routes.js';
import { marketDataRoutes } from './marketData.routes.js';
import { adminRoutes } from './admin.routes.js';
import { chatRoutes } from './chat.routes.js';
import { friendsRoutes } from './friends.routes.js';
import { bugReportRoutes } from './bugReport.routes.js';
import { notificationsRoutes } from './notifications.routes.js';
import { notebookRoutes } from './notebook.routes.js';
import { tagsRoutes } from './tags.routes.js';
import { reportsRoutes } from './reports.routes.js';
import { brokersRoutes } from './brokers.routes.js';
import { alertsRoutes } from './alerts.routes.js';
import { autoTagsRoutes } from './autoTags.routes.js';
import { quantRoutes } from './quant.routes.js';
import { cryptoSyncRoutes } from './cryptoSync.routes.js';
import { newsRoutes } from './news.routes.js';
import { nvidiaNimRoutes } from './nvidiaNim.routes.js';
import { billingRoutes } from './billing.routes.js';
import { importsRoutes } from './imports.routes.js';
import { paperRoutes } from './paper.routes.js';
import { taxRoutes } from './tax.routes.js';
import { publicRoutes } from './public.routes.js';
import { coachRoutes } from './coach.routes.js';
import { getMetrics } from '../lib/metrics.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) =>
  res.json({ ok: true, ts: Date.now() }));

// Observability endpoint - Prometheus metrics (admin-only)
apiRouter.get('/metrics', requireAuth, requireAdmin, async (_req, res) => {
  res.set('Content-Type', 'text/plain; charset=utf-8');
  res.end(await getMetrics());
});

apiRouter.get('/version', getVersion);
apiRouter.get('/changelog', getChangelog);

// FIXED 2026-11-15 — public maintenance probe.
apiRouter.get('/system/status', getSystemStatus);

apiRouter.use('/auth', authRoutes);
apiRouter.use('/accounts', accountsRoutes);
apiRouter.use('/trades', tradesRoutes);
apiRouter.use('/strategies', strategiesRoutes);
apiRouter.use('/tags', tagsRoutes);
apiRouter.use('/backtest-sessions', backtestSessionsRoutes);
apiRouter.use('/users', usersRoutes);
apiRouter.use('/calendar', calendarRoutes);
apiRouter.use('/gex', gexRoutes);
apiRouter.use('/market-data', marketDataRoutes);
apiRouter.use('/chat', chatRoutes);
apiRouter.use('/friends', friendsRoutes);
apiRouter.use('/bug-reports', bugReportRoutes);
apiRouter.use('/notifications', notificationsRoutes);
apiRouter.use('/notebook', notebookRoutes);
apiRouter.use('/reports', reportsRoutes);
apiRouter.use('/brokers', brokersRoutes);
apiRouter.use('/alerts', alertsRoutes);
apiRouter.use('/auto-tags', autoTagsRoutes);
apiRouter.use('/quant', quantRoutes);
apiRouter.use('/crypto-sync', cryptoSyncRoutes);
apiRouter.use('/news', newsRoutes);
apiRouter.use('/nvidia-nim', nvidiaNimRoutes);
apiRouter.use('/billing', billingRoutes);
apiRouter.use('/imports', importsRoutes);
apiRouter.use('/paper', paperRoutes);
apiRouter.use('/tax', taxRoutes);
apiRouter.use('/public', publicRoutes);
apiRouter.use('/coach', coachRoutes);
apiRouter.use('/admin', adminRoutes);