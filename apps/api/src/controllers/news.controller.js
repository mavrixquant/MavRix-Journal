import { z } from 'zod';
import * as newsService from '../services/news.service.js';
import { getNewsSyncStatus, runNewsSyncOnce } from '../lib/newsSync.js';
import { buildActor } from '../lib/buildActor.js';
import { writeAudit } from '../lib/audit.js';

const newsQuerySchema = z.object({
  category: z
    .enum(['all', 'macro', 'central_bank', 'forex', 'equities', 'crypto'])
    .optional()
    .default('all'),
  impact: z.enum(['all', 'high', 'medium', 'low']).optional().default('all'),
  symbol: z.string().trim().max(24).optional(),
  currency: z.string().trim().max(8).optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(40),
  before: z.string().datetime({ offset: true }).optional(),
});

export async function list(req, res, next) {
  try {
    const query = newsQuerySchema.parse(req.query);
    const data = await newsService.listMarketNews(query);
    res.json(data);
  } catch (e) {
    next(e);
  }
}

export async function status(_req, res, next) {
  try {
    const [stats, sync] = await Promise.all([
      newsService.getNewsOverviewStats(),
      Promise.resolve(getNewsSyncStatus()),
    ]);
    res.json({
      stats,
      sync: {
        enabled: sync.enabled,
        running: sync.running,
        lastRunAt: sync.lastRunAt,
        lastSuccessAt: sync.lastSuccessAt,
        lastCreated: sync.lastCreated,
        lastFetched: sync.lastFetched,
        coverage: sync.coverage,
      },
    });
  } catch (e) {
    next(e);
  }
}

export async function adminStatus(_req, res, next) {
  try {
    const [stats, sync] = await Promise.all([
      newsService.getNewsOverviewStats(),
      Promise.resolve(getNewsSyncStatus()),
    ]);
    res.json({ stats, sync });
  } catch (e) {
    next(e);
  }
}

export async function syncNow(req, res, next) {
  try {
    const actor = await buildActor(req);
    const result = await runNewsSyncOnce({ force: true });
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'news.sync',
      targetType: 'market_news',
      targetId: null,
      metadata: {
        fetched: result?.fetched ?? 0,
        created: result?.created ?? 0,
        activeSources: result?.coverage?.activeSources ?? 0,
        totalSources: result?.coverage?.totalSources ?? 0,
      },
      req: actor.req,
    });
    res.json({
      ...result,
      sync: getNewsSyncStatus(),
    });
  } catch (e) {
    next(e);
  }
}
