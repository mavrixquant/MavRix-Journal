import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified, requirePro } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import { cryptoExchangeCreateSchema } from '@mavrix/shared/validators';
import * as cryptoSyncService from '../services/cryptoSync.service.js';

export const cryptoSyncRoutes = Router();

const mutationLimiter = rateLimit({ windowMs: 60_000, max: 20 });

cryptoSyncRoutes.use(requireAuth, requireVerified, requirePro);

cryptoSyncRoutes.get('/connections', async (req, res, next) => {
  try {
    const connections = await cryptoSyncService.listCryptoConnections(req.userId);
    res.json({ connections });
  } catch (e) {
    next(e);
  }
});

cryptoSyncRoutes.post('/connections', mutationLimiter, (req, _res, next) => {
  try {
    req.body = cryptoExchangeCreateSchema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
}, async (req, res, next) => {
  try {
    const connection = await cryptoSyncService.createCryptoConnection(req.userId, req.body);
    res.status(201).json({ connection });
  } catch (e) {
    next(e);
  }
});

cryptoSyncRoutes.post('/connections/:id/sync', mutationLimiter, (req, _res, next) => {
  try {
    req.body = z.object({ accountId: z.string().trim().min(1).max(64).optional() }).parse(req.body || {});
    next();
  } catch (e) {
    next(e);
  }
}, async (req, res, next) => {
  try {
    const result = await cryptoSyncService.syncCryptoConnection(req.userId, req.params.id, {
      targetAccountId: req.body.accountId,
    });
    res.json(result);
  } catch (e) {
    next(e);
  }
});

cryptoSyncRoutes.delete('/connections/:id', mutationLimiter, async (req, res, next) => {
  try {
    const result = await cryptoSyncService.deleteCryptoConnection(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
});
