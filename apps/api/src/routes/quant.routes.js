import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified, requirePro } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import { userKillzoneCreateSchema } from '@mavrix/shared/validators';
import * as quantService from '../services/quant.service.js';

export const quantRoutes = Router();

const whatIfSchema = z.object({
  accountId: z.string().trim().max(64).optional(),
  stopAfterConsecutiveLosses: z.number().int().min(1).max(20).nullable().optional(),
  dailyLossCapAmount: z.number().finite().positive().nullable().optional(),
  excludeBehaviorTags: z.array(z.string().trim().max(40)).max(20).optional(),
  cutoffAfterTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  fixedRiskPerTrade: z.number().finite().positive().nullable().optional(),
});

const isProReq = (req) =>
  req.userPlan === 'pro' || req.userRole === 'admin' || req.userRole === 'superadmin';

const mutationLimiter = rateLimit({ windowMs: 60_000, max: 30 });

quantRoutes.use(requireAuth, requireVerified);

// Free + Pro: Killzones & CME Roll Calendar
quantRoutes.get('/killzones', async (req, res, next) => {
  try {
    const data = await quantService.getKillzonesForUser(req.userId);
    res.json(data);
  } catch (e) {
    next(e);
  }
});

quantRoutes.post('/killzones', requirePro, mutationLimiter, (req, _res, next) => {
  try {
    req.body = userKillzoneCreateSchema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
}, async (req, res, next) => {
  try {
    const row = await quantService.createUserKillzone(req.userId, req.body);
    res.status(201).json({ killzone: row });
  } catch (e) {
    next(e);
  }
});

quantRoutes.delete('/killzones/:id', requirePro, mutationLimiter, async (req, res, next) => {
  try {
    const result = await quantService.deleteUserKillzone(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

// Free (upcoming countdown) + Pro (trade-window forensics)
quantRoutes.get('/news-audit', async (req, res, next) => {
  try {
    const data = await quantService.getNewsAudit(req.userId, {
      accountId: typeof req.query.accountId === 'string' ? req.query.accountId : undefined,
      windowMin: req.query.windowMin ? Number(req.query.windowMin) : 15,
      isPro: isProReq(req),
    });
    res.json(data);
  } catch (e) {
    next(e);
  }
});

// Pro Quant Endpoints
quantRoutes.get('/session-levels', requirePro, async (req, res, next) => {
  try {
    const data = await quantService.getSessionLevels(
      typeof req.query.symbol === 'string' ? req.query.symbol : 'NQ',
      req.query.orbMinutes ? Number(req.query.orbMinutes) : 15
    );
    res.json(data);
  } catch (e) {
    next(e);
  }
});

quantRoutes.get('/regimes', requirePro, async (req, res, next) => {
  try {
    const data = await quantService.getRegimeBreakdown(req.userId, {
      accountId: typeof req.query.accountId === 'string' ? req.query.accountId : undefined,
    });
    res.json(data);
  } catch (e) {
    next(e);
  }
});

// Free + Pro: Automated Live FX Currency Strength
quantRoutes.get('/fx-strength', async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const data = await quantService.getLiveFxStrength({ forceRefresh });
    res.json(data);
  } catch (e) {
    next(e);
  }
});

quantRoutes.get('/correlations', requirePro, async (req, res, next) => {
  try {
    const syms = typeof req.query.symbols === 'string'
      ? req.query.symbols.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const data = await quantService.getMacroCorrelations(
      syms,
      req.query.lookbackDays ? Number(req.query.lookbackDays) : 60
    );
    res.json(data);
  } catch (e) {
    next(e);
  }
});

quantRoutes.post('/what-if', requirePro, (req, _res, next) => {
  try {
    req.body = whatIfSchema.parse(req.body || {});
    next();
  } catch (e) {
    next(e);
  }
}, async (req, res, next) => {
  try {
    const { accountId, ...rules } = req.body;
    const data = await quantService.runWhatIfSimulation(req.userId, { accountId, rules });
    res.json(data);
  } catch (e) {
    next(e);
  }
});

quantRoutes.get('/optimal-stops', requirePro, async (req, res, next) => {
  try {
    const data = await quantService.runOptimalStopTarget(req.userId, {
      accountId: typeof req.query.accountId === 'string' ? req.query.accountId : undefined,
    });
    res.json(data);
  } catch (e) {
    next(e);
  }
});

quantRoutes.get('/strategy-drift', requirePro, async (req, res, next) => {
  try {
    const data = await quantService.runStrategyDrift(req.userId);
    res.json(data);
  } catch (e) {
    next(e);
  }
});

quantRoutes.get('/tilt-forensics', requirePro, async (req, res, next) => {
  try {
    const data = await quantService.runTiltForensics(req.userId, {
      accountId: typeof req.query.accountId === 'string' ? req.query.accountId : undefined,
    });
    res.json(data);
  } catch (e) {
    next(e);
  }
});
