import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import * as paperSvc from '../services/paperTrading.service.js';

export const paperRoutes = Router();

paperRoutes.use(requireAuth, requireVerified);

const placeOrderSchema = z.object({
  paperAccountId: z.string().trim().min(1).max(64).optional(),
  symbol: z.string().trim().min(1).max(24),
  side: z.enum(['long', 'short']),
  orderType: z.enum(['market', 'limit', 'stop']).default('market'),
  quantity: z.number().positive(),
  requestedPrice: z.number().positive().nullable().optional(),
  stopLoss: z.number().positive().nullable().optional(),
  takeProfit: z.number().positive().nullable().optional(),
  notes: z.string().max(500).optional(),
});

const closeOrderSchema = z.object({
  closePrice: z.number().positive().nullable().optional(),
  quantity: z.number().positive().nullable().optional(),
  logToJournal: z.boolean().optional(),
});

const updateAccountSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  startingBalance: z.number().min(100).max(100_000_000).optional(),
  linkedAccountId: z.string().trim().max(64).nullable().optional(),
  commissionPerUnit: z.number().min(0).max(1000).optional(),
  reset: z.boolean().optional(),
});

paperRoutes.get('/', async (req, res, next) => {
  try {
    res.json(await paperSvc.getPaperDeskState(req.userId, req.query.paperAccountId || null));
  } catch (e) {
    next(e);
  }
});

paperRoutes.get('/risk/live', async (req, res, next) => {
  try {
    res.json(await paperSvc.getFloatingPropRiskSummary(req.userId, req.query.accountId || null));
  } catch (e) {
    next(e);
  }
});

paperRoutes.patch('/account/:id', async (req, res, next) => {
  try {
    const body = updateAccountSchema.parse(req.body);
    const account = await paperSvc.updatePaperAccountSettings(req.userId, req.params.id, body);
    res.json({ account });
  } catch (e) {
    next(e);
  }
});

paperRoutes.post('/orders', async (req, res, next) => {
  try {
    const body = placeOrderSchema.parse(req.body);
    res.status(201).json(await paperSvc.placePaperOrder(req.userId, body));
  } catch (e) {
    next(e);
  }
});

paperRoutes.post('/orders/:id/close', async (req, res, next) => {
  try {
    const body = closeOrderSchema.parse(req.body || {});
    res.json(await paperSvc.closePaperOrder(req.userId, req.params.id, body));
  } catch (e) {
    next(e);
  }
});

paperRoutes.post('/orders/:id/cancel', async (req, res, next) => {
  try {
    res.json({ order: await paperSvc.cancelPaperOrder(req.userId, req.params.id) });
  } catch (e) {
    next(e);
  }
});
