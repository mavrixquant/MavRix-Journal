import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import { getSettings } from '../lib/settings.js';
import { isUnsafeDynamicKey } from '@mavrix/shared/validators';
import { normalizeRiskProfile } from '@mavrix/shared';

const stripReservedColumnNames = (configs) => {
  if (!configs || typeof configs !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(configs)) {
    if (!isUnsafeDynamicKey(k)) out[k] = v;
  }
  return out;
};

const serialize = (a) => ({
  id: a.id,
  name: a.name,
  balance: a.balance,
  currency: a.currency,
  type: a.type,
  columnConfigs: a.columnConfigs ?? {},
  riskProfile: a.riskProfile ? normalizeRiskProfile(a.riskProfile) : null,
  brokerLink: a.brokerLink
    ? {
        id: a.brokerLink.id,
        connectionId: a.brokerLink.connectionId,
        provider: a.brokerLink.connection?.provider || null,
        connectionName: a.brokerLink.connection?.displayName || '',
        connectionStatus: a.brokerLink.connection?.status || 'active',
        externalAccountId: a.brokerLink.externalAccountId,
        externalAccountName: a.brokerLink.externalAccountName,
        syncEnabled: a.brokerLink.syncEnabled,
        syncIntervalSec: a.brokerLink.syncIntervalSec,
        lastSyncedAt: a.brokerLink.lastSyncedAt,
        lastSyncStatus: a.brokerLink.lastSyncStatus,
        lastSyncError: a.brokerLink.lastSyncError,
        webhookTokenPrefix: a.brokerLink.webhookTokenPrefix || null,
        dismissedCount: Array.isArray(a.brokerLink.dismissedExternalIds)
          ? a.brokerLink.dismissedExternalIds.length
          : 0,
      }
    : null,
  createdAt: a.createdAt,
  updatedAt: a.updatedAt,
});

const notify = (userId, keys) =>
  broadcastToUser(userId, 'invalidate', { keys });

const ACCOUNT_INCLUDE = {
  brokerLink: {
    include: {
      connection: {
        select: { provider: true, displayName: true, status: true },
      },
    },
  },
};

export async function listAccounts(userId) {
  const accounts = await prisma.account.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: ACCOUNT_INCLUDE,
  });
  return accounts.map(serialize);
}

export async function getAccount(userId, accountId) {
  const account = await prisma.account.findFirst({
    where: { id: accountId, userId },
    include: ACCOUNT_INCLUDE,
  });
  if (!account) throw new HttpError(404, 'Account not found');
  return serialize(account);
}

export async function createAccount(userId, data) {
  const settings = await getSettings();
  const maxAccounts = Number(settings.maxAccountsPerUser);
  if (Number.isFinite(maxAccounts) && maxAccounts > 0) {
    const count = await prisma.account.count({ where: { userId } });
    if (count >= maxAccounts) {
      throw new HttpError(403, `Account limit reached (max ${maxAccounts} accounts).`);
    }
  }

  const payload = { ...data };
  if (payload.columnConfigs) {
    payload.columnConfigs = stripReservedColumnNames(payload.columnConfigs);
  }
  if (payload.riskProfile !== undefined) {
    payload.riskProfile = payload.riskProfile ? normalizeRiskProfile(payload.riskProfile) : null;
  }
  const account = await prisma.account.create({ data: { userId, ...payload } });
  notify(userId, [['accounts']]);
  return serialize(account);
}

export async function updateAccount(userId, accountId, data) {
  const existing = await prisma.account.findFirst({
    where: { id: accountId, userId },
  });
  if (!existing) throw new HttpError(404, 'Account not found');
  const payload = { ...data };
  if (payload.columnConfigs) {
    payload.columnConfigs = stripReservedColumnNames(payload.columnConfigs);
  }
  if (payload.riskProfile !== undefined) {
    payload.riskProfile = payload.riskProfile ? normalizeRiskProfile(payload.riskProfile) : null;
  }
  const account = await prisma.account.update({
    where: { id: accountId },
    data: payload,
  });
  notify(userId, [['accounts']]);
  return serialize(account);
}

export async function updateColumnConfigs(userId, accountId, columnConfigs) {
  const existing = await prisma.account.findFirst({
    where: { id: accountId, userId },
  });
  if (!existing) throw new HttpError(404, 'Account not found');
  const account = await prisma.account.update({
    where: { id: accountId },
    data: { columnConfigs: stripReservedColumnNames(columnConfigs) },
  });
  notify(userId, [['accounts']]);
  return serialize(account);
}

export async function deleteAccount(userId, accountId) {
  const existing = await prisma.account.findFirst({
    where: { id: accountId, userId },
  });
  if (!existing) throw new HttpError(404, 'Account not found');
  await prisma.account.delete({ where: { id: accountId } });
  notify(userId, [['accounts'], ['trades', accountId]]);
  return { ok: true };
}