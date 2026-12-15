import { Router } from 'express';
import { GEX_SYMBOLS } from '@mavrix/shared';
import { requireAuth, requireVerified, requirePro } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { rateLimit } from '../lib/rateLimit.js';
import * as ctrl from '../controllers/gex.controller.js';

export const gexRoutes = Router();

gexRoutes.use(requireAuth, requireVerified, requirePro);

const validateSymbolQuery = (req, _res, next) => {
  const sym = req.query.symbol || req.body?.symbol;
  if (sym && !GEX_SYMBOLS.includes(String(sym).toUpperCase())) {
    return next(
      new HttpError(400, `Invalid symbol. Allowed: ${GEX_SYMBOLS.join(', ')}`)
    );
  }
  next();
};

const userRefreshLimiter = rateLimit({
  windowMs: 60_000,
  max: 12,
  message: 'Refresh rate limit reached. Try again shortly.',
});

gexRoutes.get('/status', ctrl.status);
gexRoutes.post('/refresh', userRefreshLimiter, validateSymbolQuery, ctrl.refresh);
gexRoutes.get('/', validateSymbolQuery, ctrl.list);
gexRoutes.get('/:date', validateSymbolQuery, ctrl.get);