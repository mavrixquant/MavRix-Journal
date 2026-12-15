import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import compression from 'compression';

import { env } from './config/env.js';
import { apiRouter } from './routes/index.js';
import { eventsRoutes } from './routes/events.routes.js';
import { maintenanceGate } from './middleware/maintenance.js';
import { csrfGuard } from './middleware/csrf.js';
import { errorHandler, notFound } from './middleware/error.js';
import { startCalendarSync, stopCalendarSync } from './lib/calendarSync.js';
import { startCboeGexSync, stopCboeGexSync } from './services/cboeGexSync.service.js';
import { startNewsSync, stopNewsSync } from './lib/newsSync.js';
import { startLiveTickBridge, stopLiveTickBridge } from './lib/liveTickBridge.js';
import { startBrokerSyncScheduler, stopBrokerSyncScheduler } from './lib/brokerSyncScheduler.js';
import { ensureSuperadmin } from './lib/adminBootstrap.js';
import { ensureDefaultChannels } from './services/channelBootstrap.js';
import { ensureExtensionTables } from './lib/ensureExtensionTables.js';
import { markInterruptedJobs } from './services/adminMarketData.service.js';
import logger, { log, warn, error } from './lib/logger.js';
import { metricsMiddleware } from './lib/metrics.js';

const app = express();
app.set('trust proxy', env.trustProxy);

app.use(helmet());
app.use(compression());
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const normalized = origin.replace(/\/+$/, '');
    if (env.allowedOrigins.includes(normalized)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  // Admin GEX export returns the server-chosen filename in this header; it
  // must be exposed or the browser can't read it on a cross-origin response.
  exposedHeaders: ['X-Suggested-Filename'],
}));
app.use(express.json({ limit: '12mb' }));
app.use(cookieParser());
app.use(morgan(env.isProd ? 'combined' : 'dev'));

// FIXED 2026-11-15 — maintenance gate runs BEFORE every /api route,
// including SSE. If maintenance is ON, non-superadmin requests get a 503
// before any controller/DB work is done. The gate itself respects the
// allowlist (/api/health, /api/system/status, /api/auth/*) and the
// superadmin token, so the superadmin can always log in and toggle it off.
app.use('/api', maintenanceGate);
// FIXED 2026-11-18 — origin validation for cookie-authenticated mutations.
app.use('/api', csrfGuard);

app.use('/api/events', eventsRoutes);
app.use(metricsMiddleware);
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});
app.use('/api', apiRouter);
app.use(notFound);
app.use(errorHandler);

const server = app.listen(env.port, async () => {
  log('api', `listening on http://localhost:${env.port} (${env.nodeEnv})`);
  try { await ensureSuperadmin(); } catch (err) { log('admin', 'bootstrap failed', err); }
  try { await ensureDefaultChannels(); } catch (err) { log('channels', 'bootstrap failed', err); }
  try { await ensureExtensionTables(); } catch (err) { log('db', 'extension table bootstrap failed', err); }
  try { await markInterruptedJobs(); } catch (err) { log('market-data', 'boot sweep failed', err); }
  if (env.calendar.syncEnabled) startCalendarSync();
  if (process.env.CBOE_GEX_SYNC_ENABLED !== 'false') startCboeGexSync();
  if (process.env.NEWS_SYNC_ENABLED !== 'false') startNewsSync();
  if (process.env.LIVE_TICK_BRIDGE_ENABLED !== 'false') startLiveTickBridge();
  if (env.brokerSync.enabled) {
    try { await startBrokerSyncScheduler(); } catch (err) { log('broker-sync', 'scheduler start failed', err); }
  }
});

const shutdown = (signal) => {
  log('api', `received ${signal}, shutting down`);
  stopCalendarSync();
  stopCboeGexSync();
  stopNewsSync();
  stopLiveTickBridge();
  stopBrokerSyncScheduler();
  server.close(() => process.exit(0));
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Export logger for use in other modules
export { logger, log, warn, error };