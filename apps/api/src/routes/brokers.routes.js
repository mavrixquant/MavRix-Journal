import { Router } from 'express';
import {
  brokerTestConnectionSchema,
  brokerCreateConnectionSchema,
  brokerUpdateLinkSchema,
  brokerReconnectSchema,
  brokerWebhookPayloadSchema,
} from '@mavrix/shared/validators';
import { requireAuth, requireVerified, requirePro } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import * as brokersController from '../controllers/brokers.controller.js';

export const brokersRoutes = Router();

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
};

const webhookLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  message: 'Too many broker webhook deliveries. Slow down.',
});

const connectLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  message: 'Too many broker connection attempts. Try again shortly.',
});

const syncLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: 'Too many manual sync requests. Slow down.',
});

// Public token-authenticated webhook endpoint for MT4/MT5 EA & NinjaTrader bridges
brokersRoutes.post(
  '/webhook',
  webhookLimiter,
  validate(brokerWebhookPayloadSchema),
  brokersController.ingestWebhook
);

// Public OAuth2 redirect callback (validated via state + HttpOnly nonce cookie)
brokersRoutes.get('/oauth/:provider/callback', brokersController.oauthCallback);
brokersRoutes.get('/oauth/:provider/callback/', brokersController.oauthCallback);

// Authenticated user routes
brokersRoutes.use(requireAuth, requireVerified);

brokersRoutes.get('/providers', brokersController.catalog);
brokersRoutes.get('/bridge-templates', brokersController.bridgeTemplates);
brokersRoutes.post('/oauth/:provider/start', requirePro, connectLimiter, brokersController.startOAuth);
brokersRoutes.post('/oauth/exchange', requirePro, connectLimiter, brokersController.redeemOAuthResult);
brokersRoutes.get('/connections', brokersController.listConnections);
brokersRoutes.get('/links/:id/runs', brokersController.listRuns);
brokersRoutes.delete('/connections/:id', brokersController.removeConnection);
brokersRoutes.delete('/links/:id', brokersController.unlinkAccount);
brokersRoutes.patch('/links/:id', validate(brokerUpdateLinkSchema), brokersController.updateLink);

// Pro-gated live auto-sync actions
brokersRoutes.post(
  '/test',
  requirePro,
  connectLimiter,
  validate(brokerTestConnectionSchema),
  brokersController.testConnection
);
brokersRoutes.post(
  '/connections',
  requirePro,
  connectLimiter,
  validate(brokerCreateConnectionSchema),
  brokersController.createConnection
);
brokersRoutes.post(
  '/connections/:id/reconnect',
  requirePro,
  connectLimiter,
  validate(brokerReconnectSchema),
  brokersController.reconnectConnection
);
brokersRoutes.post('/links/:id/sync', requirePro, syncLimiter, brokersController.syncLink);
brokersRoutes.post('/links/:id/rotate-webhook', requirePro, brokersController.rotateWebhook);
