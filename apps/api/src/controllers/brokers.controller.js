import {
  BROKER_PROVIDERS,
  BROKER_LOOKBACK_OPTIONS,
  BROKER_INTERVAL_OPTIONS,
} from '@mavrix/shared';
import * as brokerSyncService from '../services/brokerSync.service.js';
import { buildBridgeTemplates } from '../lib/brokers/bridgeTemplates.js';
import {
  createOAuthAuthorizationSession,
  handleOAuthCallback,
  consumeOAuthResult,
  getNonceCookieName,
  renderOAuthCallbackHtml,
} from '../lib/brokers/oauthProviders.js';

export async function catalog(_req, res) {
  res.json({
    providers: BROKER_PROVIDERS,
    lookbackOptions: BROKER_LOOKBACK_OPTIONS,
    intervalOptions: BROKER_INTERVAL_OPTIONS,
  });
}

export async function bridgeTemplates(req, res) {
  const hostUrl = `${req.protocol || 'http'}://${req.get?.('host') || 'localhost:4000'}`;
  const webhookUrl = req.query?.webhookUrl || `${hostUrl}/api/brokers/webhook`;
  const token = req.query?.token || 'YOUR_BRIDGE_BEARER_TOKEN';
  res.json({ templates: buildBridgeTemplates({ webhookUrl, token }) });
}

export async function startOAuth(req, res) {
  const provider = String(req.params.provider || '').trim().toLowerCase();
  const openerOrigin = String(req.headers.origin || req.body?.openerOrigin || '').trim();
  const session = createOAuthAuthorizationSession({
    userId: req.userId,
    provider,
    openerOrigin,
    req,
  });

  if (session.nonce && session.cookieName) {
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie(session.cookieName, session.nonce, {
      httpOnly: true,
      sameSite: isHttps ? 'none' : 'lax',
      secure: Boolean(isHttps),
      maxAge: 10 * 60_000,
      path: '/api/brokers/oauth',
    });
  }

  res.json({
    supported: session.supported,
    configured: session.configured,
    authorizeUrl: session.authorizeUrl || null,
    redirectUri: session.redirectUri || null,
    state: session.state || null,
    reason: session.reason || null,
  });
}

export async function oauthCallback(req, res) {
  const provider = String(req.params.provider || '').trim().toLowerCase();
  const cookieName = getNonceCookieName();
  const nonceCookie = req.cookies?.[cookieName] || '';
  const result = await handleOAuthCallback({
    provider,
    code: req.query?.code,
    state: req.query?.state,
    error: req.query?.error,
    errorDescription: req.query?.error_description,
    nonceCookie,
  });

  res.clearCookie(cookieName, { path: '/api/brokers/oauth' });
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderOAuthCallbackHtml(result));
}

export async function redeemOAuthResult(req, res) {
  const resultKey = String(req.body?.resultKey || '').trim();
  if (!resultKey) {
    return res.status(400).json({ error: 'resultKey is required' });
  }
  const redeemed = consumeOAuthResult(req.userId, resultKey);
  if (!redeemed) {
    return res.status(404).json({ error: 'OAuth result expired or already consumed' });
  }
  return res.json(redeemed);
}

export async function listConnections(req, res, next) {
  try {
    const connections = await brokerSyncService.listConnections(req.userId);
    res.json({ connections });
  } catch (e) {
    next(e);
  }
}

export async function testConnection(req, res, next) {
  try {
    const result = await brokerSyncService.testBrokerConnection(req.body);
    res.json(result);
  } catch (e) {
    next(e);
  }
}

export async function createConnection(req, res, next) {
  try {
    const result = await brokerSyncService.createConnectionAndLinks(req.userId, {
      userRole: req.userRole,
      userPlan: req.userPlan,
      ...req.body,
    });
    res.status(201).json(result);
  } catch (e) {
    next(e);
  }
}

export async function reconnectConnection(req, res, next) {
  try {
    const connection = await brokerSyncService.reconnectConnection(
      req.userId,
      req.params.id,
      req.body
    );
    res.json({ connection });
  } catch (e) {
    next(e);
  }
}

export async function removeConnection(req, res, next) {
  try {
    const result = await brokerSyncService.deleteConnection(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
}

export async function syncLink(req, res, next) {
  try {
    const result = await brokerSyncService.syncLinkById(req.params.id, {
      userId: req.userId,
      trigger: 'manual',
    });
    res.json(result);
  } catch (e) {
    next(e);
  }
}

export async function updateLink(req, res, next) {
  try {
    const link = await brokerSyncService.updateLink(req.userId, req.params.id, req.body);
    res.json({ link });
  } catch (e) {
    next(e);
  }
}

export async function rotateWebhook(req, res, next) {
  try {
    const result = await brokerSyncService.rotateWebhookToken(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
}

export async function unlinkAccount(req, res, next) {
  try {
    const result = await brokerSyncService.unlinkAccount(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
}

export async function listRuns(req, res, next) {
  try {
    const runs = await brokerSyncService.listSyncRuns(req.userId, req.params.id, {
      limit: req.query?.limit,
    });
    res.json({ runs });
  } catch (e) {
    next(e);
  }
}

export async function ingestWebhook(req, res, next) {
  try {
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerToken = String(req.headers['x-webhook-token'] || '').trim();
    const rawToken = bearer || headerToken;

    const result = await brokerSyncService.ingestWebhookTrades(rawToken, req.body);
    res.json(result);
  } catch (e) {
    next(e);
  }
}
