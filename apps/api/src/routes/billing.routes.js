import { Router } from 'express';
import { redeemPromoSchema, checkoutIntentSchema } from '@mavrix/shared';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import * as ctrl from '../controllers/billing.controller.js';

export const billingRoutes = Router();

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) { next(e); }
};

const writeLimit = rateLimit({
  windowMs: 60_000,
  max: 20,
  message: 'Too many billing requests. Try again in a minute.',
});

// Public plans catalog for Pricing page & Landing
billingRoutes.get('/plans', ctrl.plans);

// Authenticated user subscription & promo endpoints
billingRoutes.get('/me', requireAuth, requireVerified, ctrl.me);
billingRoutes.post('/redeem-promo', requireAuth, requireVerified, writeLimit, validate(redeemPromoSchema), ctrl.redeemPromo);
billingRoutes.post('/checkout-intent', requireAuth, requireVerified, writeLimit, validate(checkoutIntentSchema), ctrl.checkoutIntent);
