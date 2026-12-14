import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import { autoTagRuleCreateSchema, autoTagRuleUpdateSchema } from '@mavrix/shared/validators';
import * as autoTagsService from '../services/autoTags.service.js';

export const autoTagsRoutes = Router();

const applySchema = z.object({
  accountId: z.string().trim().min(1).max(64),
  tradeIds: z.array(z.string().trim().min(1).max(64)).max(500).optional(),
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

autoTagsRoutes.use(requireAuth, requireVerified);

autoTagsRoutes.get('/', async (req, res, next) => {
  try {
    const rules = await autoTagsService.listAutoTagRules(req.userId);
    res.json({ rules });
  } catch (e) {
    next(e);
  }
});

autoTagsRoutes.post('/', mutationLimiter, validate(autoTagRuleCreateSchema), async (req, res, next) => {
  try {
    const rule = await autoTagsService.createAutoTagRule(req.userId, req.userPlan, req.userRole, req.body);
    res.status(201).json({ rule });
  } catch (e) {
    next(e);
  }
});

autoTagsRoutes.patch('/:id', mutationLimiter, validate(autoTagRuleUpdateSchema), async (req, res, next) => {
  try {
    const rule = await autoTagsService.updateAutoTagRule(req.userId, req.params.id, req.body);
    res.json({ rule });
  } catch (e) {
    next(e);
  }
});

autoTagsRoutes.delete('/:id', mutationLimiter, async (req, res, next) => {
  try {
    const result = await autoTagsService.deleteAutoTagRule(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

autoTagsRoutes.post('/apply', mutationLimiter, validate(applySchema), async (req, res, next) => {
  try {
    const result = await autoTagsService.applyAutoTagsForAccount(req.userId, req.body.accountId, req.body.tradeIds);
    res.json(result);
  } catch (e) {
    next(e);
  }
});
