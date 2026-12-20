import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import * as svc from '../services/publicAndCoach.service.js';

export const publicRoutes = Router();

const publicReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  message: 'Too many requests to public profiles.',
});

const profileUpdateSchema = z.object({
  handle: z.string().trim().min(3).max(32),
  displayName: z.string().trim().max(80).optional().default(''),
  bio: z.string().trim().max(400).optional().default(''),
  isPublic: z.boolean().default(false),
  showDollarAmounts: z.boolean().default(false),
  verifiedAccountIds: z.array(z.string().trim().min(1).max(64)).max(25).optional().default([]),
});

publicRoutes.get('/trader/:handle', publicReadLimiter, async (req, res, next) => {
  try {
    res.json(await svc.getPublicTraderTrackRecord(req.params.handle));
  } catch (e) {
    next(e);
  }
});

publicRoutes.get('/profile', requireAuth, requireVerified, async (req, res, next) => {
  try {
    res.json(await svc.getMyPublicProfile(req.userId));
  } catch (e) {
    next(e);
  }
});

publicRoutes.put('/profile', requireAuth, requireVerified, async (req, res, next) => {
  try {
    const body = profileUpdateSchema.parse(req.body);
    res.json(await svc.upsertMyPublicProfile(req.userId, body));
  } catch (e) {
    next(e);
  }
});
