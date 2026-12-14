// ============================================================================
// Direct Broker Auto Sync Service
// Orchestrates encrypted connection lifecycle, 1:1 sub-account linking,
// idempotent execution reconciliation, manual/scheduled sync locks, and webhooks.
// ============================================================================

import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import { getSettings } from '../lib/settings.js';
import { generateTradeId } from '@mavrix/shared';
import {
  encryptCredentials,
  decryptCredentials,
  generateWebhookSecret,
  hashWebhookToken,
} from '../lib/brokerCrypto.js';
import { getBrokerAdapter } from '../lib/brokers/registry.js';
import { BrokerAdapterError } from '../lib/brokers/baseAdapter.js';
import {
  pairExecutionsFifo,
  normalizeClosedTrade,
  buildFuzzyReconcileSignature,
} from '../lib/brokers/executionPairing.js';
import { pushNotification } from './notifications.service.js';
import { evaluateAndPushAccountRiskAlerts } from './proFeatures.service.js';
import { applyAutoTagsForAccount } from './autoTags.service.js';

const MANUAL_COOLDOWN_MS = 30_000;
const LOCK_LEASE_MS = 90_000;
const OVERLAP_BUFFER_MS = 15 * 60_000;

function serializeRun(r) {
  return {
    id: r.id,
    linkId: r.linkId,
    trigger: r.trigger,
    status: r.status,
    fetchedFills: r.fetchedFills,
    tradesCreated: r.tradesCreated,
    tradesUpdated: r.tradesUpdated,
    tradesSkipped: r.tradesSkipped,
    unpairedFills: r.unpairedFills,
    errorCode: r.errorCode,
    errorMessage: r.errorMessage,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt,
  };
}

function serializeLink(l) {
  return {
    id: l.id,
    connectionId: l.connectionId,
    accountId: l.accountId,
    externalAccountId: l.externalAccountId,
    externalAccountName: l.externalAccountName,
    externalAccountType: l.externalAccountType,
    timezone: l.timezone,
    syncEnabled: l.syncEnabled,
    syncIntervalSec: l.syncIntervalSec,
    lastSyncedAt: l.lastSyncedAt,
    nextSyncAt: l.nextSyncAt,
    lastSyncStatus: l.lastSyncStatus,
    lastSyncError: l.lastSyncError,
    webhookTokenPrefix: l.webhookTokenPrefix || null,
    dismissedCount: Array.isArray(l.dismissedExternalIds) ? l.dismissedExternalIds.length : 0,
    openLotsCount: Array.isArray(l.openLotsBuffer) ? l.openLotsBuffer.length : 0,
    account: l.account
      ? {
          id: l.account.id,
          name: l.account.name,
          balance: l.account.balance,
          currency: l.account.currency,
          type: l.account.type,
        }
      : null,
    recentRuns: Array.isArray(l.syncRuns) ? l.syncRuns.map(serializeRun) : [],
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  };
}

function serializeConnection(c) {
  return {
    id: c.id,
    provider: c.provider,
    displayName: c.displayName,
    status: c.status,
    providerMeta: c.providerMeta || {},
    lastError: c.lastError,
    lastCheckedAt: c.lastCheckedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    accountLinks: Array.isArray(c.accountLinks) ? c.accountLinks.map(serializeLink) : [],
  };
}

async function assertAccountCap(userId, userRole, userPlan, addingNewAccounts) {
  if (addingNewAccounts <= 0) return;
  const settings = await getSettings();
  const isPrivileged = userPlan === 'pro' || userRole === 'admin' || userRole === 'superadmin';
  const baseLimit = Number(settings.maxAccountsPerUser) || 10;
  const proLimit = Number(settings.maxSyncedAccountsPro) || 25;
  const maxAccounts = isPrivileged ? Math.max(baseLimit, proLimit) : baseLimit;

  if (maxAccounts > 0) {
    const current = await prisma.account.count({ where: { userId } });
    if (current + addingNewAccounts > maxAccounts) {
      throw new HttpError(
        403,
        `Account limit reached (max ${maxAccounts} accounts). Unlink or delete an unused account first.`
      );
    }
  }
}

function mapAdapterErrorToHttp(err) {
  if (err instanceof HttpError) return err;
  if (err instanceof BrokerAdapterError) {
    return new HttpError(err.status || 400, err.message);
  }
  return new HttpError(502, err?.message || 'Broker provider error');
}

export async function testBrokerConnection({ provider, credentials }) {
  const adapter = getBrokerAdapter(provider);
  try {
    const discovery = await adapter.testAndDiscover(credentials);
    return {
      ok: true,
      provider,
      accounts: discovery.accounts || [],
      providerMeta: discovery.providerMeta || {},
    };
  } catch (err) {
    throw mapAdapterErrorToHttp(err);
  }
}

export async function listConnections(userId) {
  const rows = await prisma.brokerConnection.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: {
      accountLinks: {
        orderBy: { createdAt: 'asc' },
        include: {
          account: true,
          syncRuns: {
            orderBy: { startedAt: 'desc' },
            take: 5,
          },
        },
      },
    },
  });
  return rows.map(serializeConnection);
}

export async function createConnectionAndLinks(
  userId,
  { userRole, userPlan, provider, displayName, credentials, lookbackDays = 30, runInitialSync = true, mappings }
) {
  // Verify adapter connectivity and metadata first before touching DB
  const adapter = getBrokerAdapter(provider);
  let discovery;
  try {
    discovery = await adapter.testAndDiscover(credentials);
  } catch (err) {
    throw mapAdapterErrorToHttp(err);
  }

  // Validate mappings cleanly
  const createCount = mappings.filter((m) => m.mode === 'create').length;
  await assertAccountCap(userId, userRole, userPlan, createCount);

  const linkAccountIds = mappings
    .filter((m) => m.mode === 'link')
    .map((m) => m.existingAccountId)
    .filter(Boolean);

  if (new Set(linkAccountIds).size !== linkAccountIds.length) {
    throw new HttpError(400, 'Each MavRix account can only be linked to one broker sub-account.');
  }

  if (linkAccountIds.length > 0) {
    const owned = await prisma.account.findMany({
      where: { id: { in: linkAccountIds }, userId },
      include: { brokerLink: { select: { id: true } } },
    });
    if (owned.length !== linkAccountIds.length) {
      throw new HttpError(404, 'One or more selected MavRix accounts were not found.');
    }
    const alreadyLinked = owned.find((a) => !!a.brokerLink);
    if (alreadyLinked) {
      throw new HttpError(
        409,
        `Account "${alreadyLinked.name}" is already connected to a broker sync link.`
      );
    }
  }

  const encrypted = encryptCredentials(credentials);
  const lookbackDate = new Date(Date.now() - lookbackDays * 86_400_000).toISOString();
  const createdWebhookSecrets = [];

  const result = await prisma.$transaction(async (tx) => {
    const connection = await tx.brokerConnection.create({
      data: {
        userId,
        provider,
        displayName: displayName.trim(),
        status: 'active',
        encryptedCredentials: encrypted.encrypted,
        credentialsIv: encrypted.iv,
        credentialsTag: encrypted.tag,
        providerMeta: discovery.providerMeta || {},
        lastCheckedAt: new Date(),
      },
    });

    const links = [];
    for (const m of mappings) {
      let targetAccountId = m.existingAccountId || null;

      if (m.mode === 'create') {
        const account = await tx.account.create({
          data: {
            userId,
            name: (m.accountName || m.externalAccountName || `${displayName} · ${m.externalAccountId}`).slice(0, 120),
            balance: Number.isFinite(Number(m.balance)) ? Number(m.balance) : 0,
            currency: m.currency || 'USD',
            type: m.accountType || m.externalAccountType || 'Live',
          },
        });
        targetAccountId = account.id;
      }

      let webhookHash = null;
      let webhookPrefix = null;
      if (provider === 'webhook_bridge') {
        const gen = generateWebhookSecret();
        webhookHash = gen.hash;
        webhookPrefix = gen.prefix;
        createdWebhookSecrets.push({
          externalAccountId: m.externalAccountId,
          accountId: targetAccountId,
          webhookToken: gen.token,
        });
      }

      const intervalSec = provider === 'webhook_bridge'
        ? 0
        : (m.syncIntervalSec != null ? Number(m.syncIntervalSec) : 300);
      const nextSyncAt =
        provider === 'webhook_bridge' || intervalSec <= 0
          ? null
          : new Date(Date.now() + intervalSec * 1000);

      const link = await tx.brokerAccountLink.create({
        data: {
          connectionId: connection.id,
          accountId: targetAccountId,
          externalAccountId: m.externalAccountId,
          externalAccountName: m.externalAccountName || m.accountName || m.externalAccountId,
          externalAccountType: m.externalAccountType || m.accountType || 'Live',
          timezone: m.timezone || 'UTC',
          syncEnabled: true,
          syncIntervalSec: intervalSec,
          syncCursor: lookbackDate,
          webhookTokenHash: webhookHash,
          webhookTokenPrefix: webhookPrefix,
          nextSyncAt,
        },
      });
      links.push(link);
    }

    return { connection, links };
  });

  // Trigger initial backfill sequentially for each non-webhook link
  const initialRuns = [];
  if (runInitialSync && provider !== 'webhook_bridge') {
    for (const link of result.links) {
      try {
        const syncRes = await syncLinkById(link.id, {
          userId,
          trigger: 'initial_backfill',
          lookbackDays,
          bypassCooldown: true,
        });
        initialRuns.push({ linkId: link.id, accountId: link.accountId, ...syncRes });
      } catch (err) {
        initialRuns.push({
          linkId: link.id,
          accountId: link.accountId,
          ok: false,
          error: err?.message || 'Initial backfill failed',
        });
      }
    }
  }

  broadcastToUser(userId, 'invalidate', { keys: [['accounts'], ['broker', 'connections']] });

  const fullConnections = await listConnections(userId);
  const createdConnection = fullConnections.find((c) => c.id === result.connection.id) || null;

  return {
    connection: createdConnection,
    webhookSecrets: createdWebhookSecrets,
    initialRuns,
  };
}

/**
 * Core idempotent reconciliation pipeline shared by API polling & Webhook ingest.
 */
async function reconcileTradesIntoAccount({
  tx,
  userId,
  accountId,
  connectionId,
  dismissedSet,
  incomingTrades,
  maxTradesPerAccount,
}) {
  if (!incomingTrades || incomingTrades.length === 0) {
    return { created: 0, skipped: 0, ignoredDismissed: 0 };
  }

  const existingTrades = await tx.trade.findMany({
    where: { accountId },
    select: {
      id: true,
      tradeId: true,
      externalBrokerId: true,
      date: true,
      symbol: true,
      direction: true,
      pnl: true,
      quantity: true,
      source: true,
    },
  });

  const existingExternalSet = new Set(
    existingTrades.map((t) => t.externalBrokerId).filter(Boolean)
  );
  const existingTradeIdSet = new Set(existingTrades.map((t) => t.tradeId));

  // Index existing CSV / manual rows without an externalBrokerId by fuzzy signature
  const fuzzyManualMap = new Map();
  for (const t of existingTrades) {
    if (t.externalBrokerId) continue;
    const sig = buildFuzzyReconcileSignature(t);
    if (!fuzzyManualMap.has(sig)) fuzzyManualMap.set(sig, []);
    fuzzyManualMap.get(sig).push(t);
  }

  const toInsert = [];
  const toAttachExternal = [];
  let skipped = 0;
  let ignoredDismissed = 0;

  for (const trade of incomingTrades) {
    if (!trade?.externalBrokerId) continue;

    if (dismissedSet.has(trade.externalBrokerId)) {
      ignoredDismissed += 1;
      continue;
    }

    if (existingExternalSet.has(trade.externalBrokerId)) {
      skipped += 1;
      continue;
    }

    const sig = buildFuzzyReconcileSignature(trade);
    const fuzzyBucket = fuzzyManualMap.get(sig);
    if (fuzzyBucket && fuzzyBucket.length > 0) {
      const matched = fuzzyBucket.shift();
      toAttachExternal.push({ id: matched.id, externalBrokerId: trade.externalBrokerId });
      existingExternalSet.add(trade.externalBrokerId);
      skipped += 1;
      continue;
    }

    // Ensure unique (accountId, tradeId) without colliding with same-second partial closes
    let candidateTradeId = generateTradeId({
      date: trade.date,
      entryTime: trade.entryTime,
      exitTime: trade.exitTime,
      direction: trade.direction,
      symbol: trade.symbol,
    });
    if (existingTradeIdSet.has(candidateTradeId)) {
      let suffix = 2;
      while (existingTradeIdSet.has(`${candidateTradeId}_${suffix}`)) {
        suffix += 1;
      }
      candidateTradeId = `${candidateTradeId}_${suffix}`;
    }
    existingTradeIdSet.add(candidateTradeId);
    existingExternalSet.add(trade.externalBrokerId);

    toInsert.push({
      accountId,
      tradeId: candidateTradeId,
      date: trade.date,
      entryTime: trade.entryTime,
      exitTime: trade.exitTime,
      direction: trade.direction,
      symbol: trade.symbol,
      entryPrice: trade.entryPrice,
      exitPrice: trade.exitPrice,
      stopLoss: trade.stopLoss,
      takeProfit: trade.takeProfit,
      pnl: trade.pnl,
      quantity: trade.quantity,
      commission: trade.commission,
      notes: trade.notes || '',
      source: 'broker_sync',
      externalBrokerId: trade.externalBrokerId,
      brokerConnectionId: connectionId,
      dynamic: {},
    });
  }

  for (const patch of toAttachExternal) {
    await tx.trade.update({
      where: { id: patch.id },
      data: {
        externalBrokerId: patch.externalBrokerId,
        brokerConnectionId: connectionId,
      },
    });
  }

  let created = 0;
  if (toInsert.length > 0) {
    const limit = Number(maxTradesPerAccount);
    if (Number.isFinite(limit) && limit > 0) {
      const available = Math.max(0, limit - existingTrades.length);
      if (available <= 0) {
        throw new HttpError(403, `Trade limit reached (max ${limit} trades per account).`);
      }
      if (toInsert.length > available) {
        toInsert.length = available;
      }
    }

    const res = await tx.trade.createMany({
      data: toInsert,
      skipDuplicates: true,
    });
    created = res.count;
  }

  if (created > 0) {
    broadcastToUser(userId, 'invalidate', {
      keys: [['trades', accountId], ['accounts'], ['strategies'], ['notebook']],
    });
  }

  return { created, skipped, ignoredDismissed };
}

export async function syncLinkById(
  linkId,
  { userId = null, trigger = 'manual', lookbackDays = null, bypassCooldown = false } = {}
) {
  const link = await prisma.brokerAccountLink.findUnique({
    where: { id: linkId },
    include: { connection: true, account: true },
  });

  if (!link) throw new HttpError(404, 'Broker sync link not found');
  if (userId && link.connection.userId !== userId) {
    throw new HttpError(404, 'Broker sync link not found');
  }

  const ownerId = link.connection.userId;

  if (link.connection.provider === 'webhook_bridge') {
    throw new HttpError(400, 'Bridge links receive trades automatically via webhook push.');
  }

  if (
    trigger === 'manual' &&
    !bypassCooldown &&
    link.lastSyncedAt &&
    Date.now() - new Date(link.lastSyncedAt).getTime() < MANUAL_COOLDOWN_MS
  ) {
    const waitSec = Math.ceil(
      (MANUAL_COOLDOWN_MS - (Date.now() - new Date(link.lastSyncedAt).getTime())) / 1000
    );
    throw new HttpError(429, `Please wait ${waitSec}s before manually syncing this account again.`);
  }

  // Acquire atomic lease lock
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + LOCK_LEASE_MS);
  const lockRes = await prisma.brokerAccountLink.updateMany({
    where: {
      id: linkId,
      OR: [{ syncLockUntil: null }, { syncLockUntil: { lt: now } }],
    },
    data: {
      syncLockUntil: leaseUntil,
      lastSyncStatus: 'running',
    },
  });

  if (lockRes.count === 0) {
    throw new HttpError(409, 'A sync is already running for this account.');
  }

  const run = await prisma.brokerSyncRun.create({
    data: {
      linkId,
      trigger,
      status: 'running',
      startedAt: now,
    },
  });

  broadcastToUser(ownerId, 'invalidate', { keys: [['broker', 'connections'], ['accounts']] });

  try {
    const credentials = decryptCredentials({
      encrypted: link.connection.encryptedCredentials,
      iv: link.connection.credentialsIv,
      tag: link.connection.credentialsTag,
    });

    const adapter = getBrokerAdapter(link.connection.provider);

    let fromIso;
    if (lookbackDays) {
      fromIso = new Date(now.getTime() - lookbackDays * 86_400_000).toISOString();
    } else if (link.syncCursor) {
      const cursorMs = new Date(link.syncCursor).getTime();
      fromIso = Number.isFinite(cursorMs)
        ? new Date(cursorMs - OVERLAP_BUFFER_MS).toISOString()
        : new Date(now.getTime() - 30 * 86_400_000).toISOString();
    } else {
      fromIso = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    }

    const toIso = new Date().toISOString();
    const activity = await adapter.fetchActivity({
      credentials,
      externalAccountId: link.externalAccountId,
      fromIso,
      toIso,
    });

    const executions = Array.isArray(activity.executions) ? activity.executions : [];
    const directClosed = (Array.isArray(activity.closedTrades) ? activity.closedTrades : [])
      .map((t) => normalizeClosedTrade(t, link.timezone))
      .filter(Boolean);

    const openLotsBefore = Array.isArray(link.openLotsBuffer) ? link.openLotsBuffer : [];
    const { closedTrades: pairedTrades, remainingOpenLots } = pairExecutionsFifo(
      executions,
      openLotsBefore,
      { timeZone: link.timezone }
    );

    const allClosed = [...directClosed, ...pairedTrades];
    const settings = await getSettings();
    const dismissedSet = new Set(link.dismissedExternalIds || []);

    const reconcile = await prisma.$transaction((tx) =>
      reconcileTradesIntoAccount({
        tx,
        userId: ownerId,
        accountId: link.accountId,
        connectionId: link.connectionId,
        dismissedSet,
        incomingTrades: allClosed,
        maxTradesPerAccount: settings.maxTradesPerAccount,
      })
    );

    const finishedAt = new Date();
    const nextSyncAt =
      link.syncEnabled && link.syncIntervalSec > 0
        ? new Date(finishedAt.getTime() + link.syncIntervalSec * 1000)
        : null;

    await prisma.$transaction([
      prisma.brokerAccountLink.update({
        where: { id: linkId },
        data: {
          syncCursor: activity.highWaterMark || toIso,
          openLotsBuffer: remainingOpenLots,
          lastSyncedAt: finishedAt,
          nextSyncAt,
          syncLockUntil: null,
          lastSyncStatus: 'completed',
          lastSyncError: null,
        },
      }),
      prisma.brokerConnection.update({
        where: { id: link.connectionId },
        data: {
          status: 'active',
          lastError: null,
          lastCheckedAt: finishedAt,
        },
      }),
      prisma.brokerSyncRun.update({
        where: { id: run.id },
        data: {
          status: 'completed',
          fetchedFills: executions.length + directClosed.length,
          tradesCreated: reconcile.created,
          tradesSkipped: reconcile.skipped + reconcile.ignoredDismissed,
          unpairedFills: remainingOpenLots.length,
          finishedAt,
        },
      }),
    ]);

    broadcastToUser(ownerId, 'invalidate', {
      keys: [['broker', 'connections'], ['broker', 'runs', linkId], ['accounts']],
    });
    if (reconcile.created > 0) {
      void evaluateAndPushAccountRiskAlerts(ownerId, link.accountId).catch(() => {});
      void applyAutoTagsForAccount(ownerId, link.accountId).catch(() => {});
    }

    return {
      ok: true,
      runId: run.id,
      fetchedFills: executions.length + directClosed.length,
      created: reconcile.created,
      skipped: reconcile.skipped + reconcile.ignoredDismissed,
      unpairedFills: remainingOpenLots.length,
    };
  } catch (err) {
    const finishedAt = new Date();
    const isAuth = err instanceof BrokerAdapterError && err.isAuthError;
    const errorCode = err instanceof BrokerAdapterError ? err.code : 'SYNC_ERROR';
    const message = err?.message || 'Broker sync failed';

    const backoffMs =
      err instanceof BrokerAdapterError && err.retryAfterMs
        ? err.retryAfterMs
        : Math.max(link.syncIntervalSec * 1000, 120_000);

    await prisma.$transaction([
      prisma.brokerAccountLink.update({
        where: { id: linkId },
        data: {
          syncLockUntil: null,
          lastSyncStatus: 'failed',
          lastSyncError: message,
          nextSyncAt: isAuth ? null : new Date(finishedAt.getTime() + backoffMs),
        },
      }),
      prisma.brokerSyncRun.update({
        where: { id: run.id },
        data: {
          status: 'failed',
          errorCode,
          errorMessage: message,
          finishedAt,
        },
      }),
      ...(isAuth
        ? [
            prisma.brokerConnection.update({
              where: { id: link.connectionId },
              data: {
                status: 'auth_error',
                lastError: message,
                lastCheckedAt: finishedAt,
              },
            }),
          ]
        : []),
    ]);

    if (isAuth) {
      pushNotification(ownerId, {
        type: 'broker_auth_error',
        section: 'common',
        title: `Broker reconnection required: ${link.connection.displayName}`,
        body: message,
        data: { connectionId: link.connectionId, linkId },
      });
    }

    broadcastToUser(ownerId, 'invalidate', {
      keys: [['broker', 'connections'], ['broker', 'runs', linkId], ['accounts']],
    });

    throw mapAdapterErrorToHttp(err);
  }
}

export async function ingestWebhookTrades(rawToken, payload) {
  const token = String(rawToken || '').trim();
  if (!token) throw new HttpError(401, 'Missing webhook token');

  const hash = hashWebhookToken(token);
  const link = await prisma.brokerAccountLink.findFirst({
    where: { webhookTokenHash: hash },
    include: { connection: true },
  });

  if (!link) throw new HttpError(401, 'Invalid webhook token');
  if (!link.syncEnabled || link.connection.status !== 'active') {
    throw new HttpError(403, 'Auto-sync is paused or disconnected for this account.');
  }

  const rawList = Array.isArray(payload.trades)
    ? payload.trades
    : payload.trade
      ? [payload.trade]
      : [];

  const normalized = rawList
    .map((t) => normalizeClosedTrade(t, link.timezone))
    .filter(Boolean);

  if (normalized.length === 0) {
    throw new HttpError(400, 'No valid closed trades found in webhook payload.');
  }

  const settings = await getSettings();
  const dismissedSet = new Set(link.dismissedExternalIds || []);
  const startedAt = new Date();

  const reconcile = await prisma.$transaction((tx) =>
    reconcileTradesIntoAccount({
      tx,
      userId: link.connection.userId,
      accountId: link.accountId,
      connectionId: link.connectionId,
      dismissedSet,
      incomingTrades: normalized,
      maxTradesPerAccount: settings.maxTradesPerAccount,
    })
  );

  const finishedAt = new Date();
  await prisma.$transaction([
    prisma.brokerAccountLink.update({
      where: { id: link.id },
      data: {
        lastSyncedAt: finishedAt,
        lastSyncStatus: 'completed',
        lastSyncError: null,
      },
    }),
    prisma.brokerSyncRun.create({
      data: {
        linkId: link.id,
        trigger: 'webhook',
        status: 'completed',
        fetchedFills: normalized.length,
        tradesCreated: reconcile.created,
        tradesSkipped: reconcile.skipped + reconcile.ignoredDismissed,
        startedAt,
        finishedAt,
      },
    }),
  ]);

  broadcastToUser(link.connection.userId, 'invalidate', {
    keys: [['broker', 'connections'], ['broker', 'runs', link.id], ['accounts']],
  });
  if (reconcile.created > 0) {
    void evaluateAndPushAccountRiskAlerts(link.connection.userId, link.accountId).catch(() => {});
  }

  return {
    ok: true,
    accountId: link.accountId,
    created: reconcile.created,
    skipped: reconcile.skipped + reconcile.ignoredDismissed,
  };
}

export async function updateLink(userId, linkId, patch) {
  const link = await prisma.brokerAccountLink.findUnique({
    where: { id: linkId },
    include: { connection: true },
  });
  if (!link || link.connection.userId !== userId) {
    throw new HttpError(404, 'Broker sync link not found');
  }

  const data = {};
  if (typeof patch.syncEnabled === 'boolean') data.syncEnabled = patch.syncEnabled;
  if (patch.syncIntervalSec !== undefined) {
    data.syncIntervalSec = link.connection.provider === 'webhook_bridge' ? 0 : Number(patch.syncIntervalSec);
  }
  if (patch.timezone) data.timezone = patch.timezone;
  if (patch.clearDismissed) data.dismissedExternalIds = [];

  const effectiveEnabled = data.syncEnabled ?? link.syncEnabled;
  const effectiveInterval = data.syncIntervalSec ?? link.syncIntervalSec;
  if (link.connection.provider === 'webhook_bridge' || !effectiveEnabled || effectiveInterval <= 0) {
    data.nextSyncAt = null;
  } else {
    data.nextSyncAt = new Date(Date.now() + effectiveInterval * 1000);
  }

  const updated = await prisma.brokerAccountLink.update({
    where: { id: linkId },
    data,
    include: {
      account: true,
      syncRuns: { orderBy: { startedAt: 'desc' }, take: 5 },
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['broker', 'connections'], ['accounts']] });
  return serializeLink(updated);
}

export async function reconnectConnection(userId, connectionId, { displayName, credentials }) {
  const conn = await prisma.brokerConnection.findFirst({
    where: { id: connectionId, userId },
  });
  if (!conn) throw new HttpError(404, 'Broker connection not found');

  const adapter = getBrokerAdapter(conn.provider);
  let discovery;
  try {
    discovery = await adapter.testAndDiscover(credentials);
  } catch (err) {
    throw mapAdapterErrorToHttp(err);
  }

  const encrypted = encryptCredentials(credentials);
  const now = new Date();

  await prisma.brokerConnection.update({
    where: { id: connectionId },
    data: {
      ...(displayName ? { displayName: displayName.trim() } : {}),
      status: 'active',
      encryptedCredentials: encrypted.encrypted,
      credentialsIv: encrypted.iv,
      credentialsTag: encrypted.tag,
      providerMeta: discovery.providerMeta || conn.providerMeta,
      lastError: null,
      lastCheckedAt: now,
    },
  });

  await prisma.brokerAccountLink.updateMany({
    where: { connectionId, syncEnabled: true, syncIntervalSec: { gt: 0 } },
    data: { nextSyncAt: new Date(now.getTime() + 5_000), lastSyncError: null },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['broker', 'connections'], ['accounts']] });
  const connections = await listConnections(userId);
  return connections.find((c) => c.id === connectionId);
}

export async function rotateWebhookToken(userId, linkId) {
  const link = await prisma.brokerAccountLink.findUnique({
    where: { id: linkId },
    include: { connection: true },
  });
  if (!link || link.connection.userId !== userId) {
    throw new HttpError(404, 'Broker sync link not found');
  }
  if (link.connection.provider !== 'webhook_bridge') {
    throw new HttpError(400, 'Only webhook bridge links support token rotation.');
  }

  const gen = generateWebhookSecret();
  await prisma.brokerAccountLink.update({
    where: { id: linkId },
    data: {
      webhookTokenHash: gen.hash,
      webhookTokenPrefix: gen.prefix,
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['broker', 'connections']] });
  return { webhookToken: gen.token, webhookTokenPrefix: gen.prefix };
}

export async function unlinkAccount(userId, linkId) {
  const link = await prisma.brokerAccountLink.findUnique({
    where: { id: linkId },
    include: { connection: true },
  });
  if (!link || link.connection.userId !== userId) {
    throw new HttpError(404, 'Broker sync link not found');
  }

  await prisma.brokerAccountLink.delete({ where: { id: linkId } });
  const remaining = await prisma.brokerAccountLink.count({
    where: { connectionId: link.connectionId },
  });
  if (remaining === 0) {
    await prisma.brokerConnection.delete({ where: { id: link.connectionId } });
  }

  broadcastToUser(userId, 'invalidate', { keys: [['broker', 'connections'], ['accounts']] });
  return { ok: true };
}

export async function deleteConnection(userId, connectionId) {
  const conn = await prisma.brokerConnection.findFirst({
    where: { id: connectionId, userId },
  });
  if (!conn) throw new HttpError(404, 'Broker connection not found');

  await prisma.brokerConnection.delete({ where: { id: connectionId } });
  broadcastToUser(userId, 'invalidate', { keys: [['broker', 'connections'], ['accounts']] });
  return { ok: true };
}

export async function listSyncRuns(userId, linkId, { limit = 30 } = {}) {
  const link = await prisma.brokerAccountLink.findUnique({
    where: { id: linkId },
    include: { connection: true },
  });
  if (!link || link.connection.userId !== userId) {
    throw new HttpError(404, 'Broker sync link not found');
  }

  const take = Math.min(Math.max(1, Number(limit) || 30), 100);
  const runs = await prisma.brokerSyncRun.findMany({
    where: { linkId },
    orderBy: { startedAt: 'desc' },
    take,
  });
  return runs.map(serializeRun);
}

/**
 * Called during background scheduler tick to process due auto-sync links.
 */
export async function runDueBrokerSyncs({ maxBatch = 5 } = {}) {
  const now = new Date();
  const dueLinks = await prisma.brokerAccountLink.findMany({
    where: {
      syncEnabled: true,
      syncIntervalSec: { gt: 0 },
      nextSyncAt: { lte: now },
      OR: [{ syncLockUntil: null }, { syncLockUntil: { lt: now } }],
      connection: {
        status: 'active',
        provider: { not: 'webhook_bridge' },
      },
    },
    orderBy: { nextSyncAt: 'asc' },
    take: maxBatch,
    select: { id: true },
  });

  const results = [];
  for (const item of dueLinks) {
    try {
      const r = await syncLinkById(item.id, { trigger: 'scheduled', bypassCooldown: true });
      results.push({ linkId: item.id, ...r });
    } catch (err) {
      results.push({ linkId: item.id, ok: false, error: err?.message });
    }
  }
  return results;
}

export async function resetStaleBrokerSyncLocks() {
  try {
    await prisma.brokerAccountLink.updateMany({
      where: { syncLockUntil: { not: null } },
      data: { syncLockUntil: null },
    });
    await prisma.brokerSyncRun.updateMany({
      where: { status: 'running' },
      data: {
        status: 'failed',
        errorCode: 'SERVER_RESTART',
        errorMessage: 'Interrupted by server restart',
        finishedAt: new Date(),
      },
    });
  } catch (err) {
    console.error('[broker-sync] boot lock cleanup failed:', err?.message || err);
  }
}
