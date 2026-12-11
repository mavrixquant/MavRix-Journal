import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import * as reportsController from '../controllers/reports.controller.js';

export const reportsRoutes = Router();

const publicReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many report requests. Please try again in a moment.',
});

const shareCreateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many share links created. Please wait a few minutes.',
});

const createShareSchema = z.object({
  accountId: z.string().trim().min(1).max(64).nullable().optional(),
  period: z.enum(['all', 'month', '30d', '90d', 'ytd']).default('all'),
  hideAmounts: z.boolean().default(false),
  showAccountName: z.boolean().default(true),
  includeTrades: z.boolean().default(false),
  title: z.string().trim().max(80).default(''),
});

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
};

// Public read-only endpoint — NO login required.
reportsRoutes.get('/public/:token', publicReadLimiter, reportsController.getPublic);

// Owner-authenticated endpoints.
reportsRoutes.get('/preview', requireAuth, reportsController.preview);
reportsRoutes.get('/shares', requireAuth, reportsController.listShares);
reportsRoutes.post('/shares', requireAuth, shareCreateLimiter, validate(createShareSchema), reportsController.createShare);
reportsRoutes.delete('/shares/:id', requireAuth, reportsController.revokeShare);
