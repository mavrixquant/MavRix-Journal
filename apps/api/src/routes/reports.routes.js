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
    mentorEnabled: z.boolean().optional().default(false),
    includeHeatmap: z.boolean().optional().default(true),
    includeCalendar: z.boolean().optional().default(true),
    includeEquityCurve: z.boolean().optional().default(true),
    includeBreakdowns: z.boolean().optional().default(true),
    expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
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

const annotationSchema = z.object({
  tradeId: z.string().trim().min(1).max(64),
  authorName: z.string().trim().min(1).max(60),
  comment: z.string().trim().min(1).max(1000),
  pinTimestamp: z.string().trim().max(32).nullable().optional(),
});

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
};

// Public read-only endpoints — NO login required.
reportsRoutes.get('/public/:token', publicReadLimiter, reportsController.getPublic);
reportsRoutes.get('/public/handle/:handle/tear-sheet', publicReadLimiter, reportsController.getPublicByHandle);
reportsRoutes.get('/public/:token/annotations', publicReadLimiter, reportsController.listPublicAnnotations);
reportsRoutes.post('/public/:token/annotations', shareCreateLimiter, validate(annotationSchema), reportsController.createPublicAnnotation);

// Owner-authenticated endpoints.
reportsRoutes.get('/preview', requireAuth, requireVerified, reportsController.preview);
reportsRoutes.get('/shares', requireAuth, requireVerified, reportsController.listShares);
reportsRoutes.post('/shares', requireAuth, requireVerified, shareCreateLimiter, validate(createShareSchema), reportsController.createShare);
reportsRoutes.delete('/shares/:id', requireAuth, requireVerified, reportsController.revokeShare);
reportsRoutes.get('/trades/:tradeId/annotations', requireAuth, requireVerified, reportsController.listTradeAnnotations);
reportsRoutes.post('/trades/:tradeId/annotations', requireAuth, requireVerified, shareCreateLimiter, validate(annotationSchema), reportsController.createTradeAnnotation);
reportsRoutes.delete('/annotations/:id', requireAuth, requireVerified, reportsController.deleteTradeAnnotation);
