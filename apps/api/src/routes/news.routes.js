import { Router } from 'express';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import * as ctrl from '../controllers/news.controller.js';

export const newsRoutes = Router();

const newsReadLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  message: 'Too many news requests. Slow down.',
});

newsRoutes.use(requireAuth, requireVerified, newsReadLimiter);

newsRoutes.get('/', ctrl.list);
newsRoutes.get('/status', ctrl.status);
