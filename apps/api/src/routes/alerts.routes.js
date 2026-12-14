import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified, requirePro } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import {
  alertRuleCreateSchema,
  alertRuleUpdateSchema,
  webhookEndpointCreateSchema,
} from '@mavrix/shared/validators';
import * as alertsService from '../services/alerts.service.js';

export const alertsRoutes = Router();

const evaluateSchema = z.object({
  marketStates: z.array(
    z.object({
      symbol: z.string().trim().max(30).optional().default(''),
      price: z.number().finite().optional(),
      prevPrice: z.number().finite().optional(),
      rsi: z.number().finite().optional(),
      vwap: z.number().finite().optional(),
      dailyLossPct: z.number().finite().optional(),
      minutesToHighImpactNews: z.number().finite().optional(),
    })
  ).max(50),
});

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
};

const mutationLimiter = rateLimit({ windowMs: 60_000, max: 30 });

alertsRoutes.use(requireAuth, requireVerified);

alertsRoutes.get('/', async (req, res, next) => {
  try {
    const data = await alertsService.listAlertsAndWebhooks(req.userId);
    res.json(data);
  } catch (e) {
    next(e);
  }
});

alertsRoutes.post('/rules', mutationLimiter, validate(alertRuleCreateSchema), async (req, res, next) => {
  try {
    const rule = await alertsService.createAlertRule(req.userId, req.userPlan, req.userRole, req.body);
    res.status(201).json({ rule });
  } catch (e) {
    next(e);
  }
});

alertsRoutes.patch('/rules/:id', mutationLimiter, validate(alertRuleUpdateSchema), async (req, res, next) => {
  try {
    const rule = await alertsService.updateAlertRule(req.userId, req.userPlan, req.userRole, req.params.id, req.body);
    res.json({ rule });
  } catch (e) {
    next(e);
  }
});

alertsRoutes.delete('/rules/:id', mutationLimiter, async (req, res, next) => {
  try {
    const result = await alertsService.deleteAlertRule(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

alertsRoutes.post('/evaluate', mutationLimiter, validate(evaluateSchema), async (req, res, next) => {
  try {
    const result = await alertsService.evaluateUserAlerts(req.userId, req.body.marketStates);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

alertsRoutes.post('/webhooks', requirePro, mutationLimiter, validate(webhookEndpointCreateSchema), async (req, res, next) => {
  try {
    const webhook = await alertsService.createWebhookEndpoint(req.userId, req.body);
    res.status(201).json({ webhook });
  } catch (e) {
    next(e);
  }
});

alertsRoutes.post('/webhooks/:id/test', requirePro, mutationLimiter, async (req, res, next) => {
  try {
    const result = await alertsService.testWebhookEndpoint(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

alertsRoutes.delete('/webhooks/:id', requirePro, mutationLimiter, async (req, res, next) => {
  try {
    const result = await alertsService.deleteWebhookEndpoint(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
});
