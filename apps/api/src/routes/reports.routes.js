import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified } from '../middleware/auth.js';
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

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const createShareSchema = z
  .object({
    accountId: z.string().trim().min(1).max(64).nullable().optional(),
    shareType: z.enum(['performance', 'trades', 'trade']).default('performance'),
    period: z.enum(['all', 'month', '30d', '90d', 'ytd', 'custom']).default('all'),
    dateFrom: z.string().regex(ISO_DATE_RE, 'Invalid start date').nullable().optional(),
    dateTo: z.string().regex(ISO_DATE_RE, 'Invalid end date').nullable().optional(),
    tradeIds: z.array(z.string().trim().min(1).max(64)).max(500).default([]),
    hideAmounts: z.boolean().default(false),
    showAccountName: z.boolean().default(true),
    includeTrades: z.boolean().default(false),
    includeNotes: z.boolean().default(false),
    snapshotOnly: z.boolean().optional(),
    title: z.string().trim().max(80).default(''),
  })
  .refine(
    (data) => data.shareType !== 'performance' || data.period !== 'custom' || Boolean(data.dateFrom || data.dateTo),
    { message: 'Custom period requires at least one start or end date', path: ['dateFrom'] }
  )
  .refine(
    (data) => data.shareType === 'performance' || data.tradeIds.length > 0,
    { message: 'Select at least one trade to share', path: ['tradeIds'] }
  );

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
reportsRoutes.get('/preview', requireAuth, requireVerified, reportsController.preview);
reportsRoutes.get('/shares', requireAuth, requireVerified, reportsController.listShares);
reportsRoutes.post('/shares', requireAuth, requireVerified, shareCreateLimiter, validate(createShareSchema), reportsController.createShare);
reportsRoutes.delete('/shares/:id', requireAuth, requireVerified, reportsController.revokeShare);
