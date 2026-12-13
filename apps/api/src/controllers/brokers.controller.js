import {
  BROKER_PROVIDERS,
  BROKER_LOOKBACK_OPTIONS,
  BROKER_INTERVAL_OPTIONS,
} from '@mavrix/shared';
import * as brokerSyncService from '../services/brokerSync.service.js';

export async function catalog(_req, res) {
  res.json({
    providers: BROKER_PROVIDERS,
    lookbackOptions: BROKER_LOOKBACK_OPTIONS,
    intervalOptions: BROKER_INTERVAL_OPTIONS,
  });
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
