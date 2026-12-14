import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import {
  DANGEROUS_OBJECT_KEYS,
  isUnsafeDynamicKey,
} from '@mavrix/shared/validators';
import {
  generateTradeId,
  normalizeBehaviorTags,
  normalizeColumnConfigs,
  normalizeCustomTagIds,
  normalizeExecutionScore,
  normalizePlaybookChecks,
  isPortfolioAccountId,
  getPortfolioAccountType,
} from '@mavrix/shared';
import { broadcastToUser } from '../lib/broadcaster.js';
import { getSettings } from '../lib/settings.js';
import { evaluateAndPushAccountRiskAlerts } from './proFeatures.service.js';
import { applyAutoTagsForAccount } from './autoTags.service.js';

const RESERVED = new Set([
  'date',
  'entryTime',
  'exitTime',
  'direction',
  'symbol',
  'strategyId',

  'mae',
  'mfe',
  'slPoints',

  'entryPrice',
  'exitPrice',

  'takeProfit',
  'stopLoss',

  'pnl',
  'quantity',
  'commission',
  'notes',
  'behaviorTags',
  'customTagIds',
  'executionScore',
  'playbookChecks',
  'parentTradeGroupId',
  'initialStopLoss',
  'initialRiskAmount',
  'slippagePoints',
  'mfeSource',
  'maeSource',
]);

// Structural or legacy fields that must never be stored in custom dynamic JSON.
const DEPRECATED_TRADE_FIELDS = new Set([
  'id',
  'accountId',
  'tradeId',
  'userId',
  'strategy',
  'createdAt',
  'updatedAt',
]);

function stripDeprecatedTradeFields(input) {
  if (!input || typeof input !== 'object') return input;
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (DEPRECATED_TRADE_FIELDS.has(k) || DANGEROUS_OBJECT_KEYS.has(k)) continue;
    out[k] = v;
  }
  return out;
}

function splitTradePayload(rawPayload) {
  const payload = stripDeprecatedTradeFields(rawPayload);
  const reserved = {};
  const dynamic = Object.create(null);

  const NUMERIC_FIELDS = new Set([
    'pnl', 'quantity', 'commission', 'mae', 'mfe', 'slPoints',
    'entryPrice', 'exitPrice', 'takeProfit', 'stopLoss',
    'initialStopLoss', 'initialRiskAmount', 'slippagePoints'
  ]);

  Object.entries(payload).forEach(([k, v]) => {
    if (RESERVED.has(k)) {
      if (k === 'behaviorTags') {
        reserved.behaviorTags = normalizeBehaviorTags(v);
      } else if (k === 'customTagIds') {
        reserved.customTagIds = normalizeCustomTagIds(v);
      } else if (k === 'playbookChecks') {
        reserved.playbookChecks = normalizePlaybookChecks(v);
      } else if (k === 'executionScore') {
        if (v === 'null' || v === null || v === undefined || v === '') {
          reserved.executionScore = null;
        } else {
          const score = normalizeExecutionScore(v);
          if (score === null) {
            throw new HttpError(400, 'executionScore must be an integer between 1 and 5');
          }
          reserved.executionScore = score;
        }
      } else if (NUMERIC_FIELDS.has(k)) {
        if (v === 'null' || v === null || v === undefined || v === '') {
          reserved[k] = null;
        } else {
          const num = Number(v);
          reserved[k] = Number.isFinite(num) ? num : null;
        }
      } else {
        reserved[k] = v;
      }
    } else if (!isUnsafeDynamicKey(k)) {
      dynamic[k] = v === undefined || v === null ? '' : String(v);
    }
  });
  return { reserved, dynamic: { ...dynamic } };
}

function sanitizeDynamic(dynamic) {
  if (!dynamic || typeof dynamic !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(dynamic)) {
    if (isUnsafeDynamicKey(k)) continue;
    out[k] = v;
  }
  return out;
}

function serialize(t) {
  const dyn = sanitizeDynamic(t.dynamic);

  return {
    ...dyn,
    id: t.id,
    accountId: t.accountId,
    strategyId: t.strategyId,
    strategy: t.strategy
      ? {
          id: t.strategy.id,
          name: t.strategy.name,
          color: t.strategy.color,
          status: t.strategy.status,
          direction: t.strategy.direction,
          playbook: t.strategy.playbook && typeof t.strategy.playbook === 'object' ? t.strategy.playbook : {},
        }
      : null,
    tradeId: t.tradeId,
    date: t.date,
    entryTime: t.entryTime,
    exitTime: t.exitTime,
    direction: t.direction,
    symbol: t.symbol,
    mae: t.mae,
    mfe: t.mfe,
    slPoints: t.slPoints,
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    takeProfit: t.takeProfit,
    stopLoss: t.stopLoss,
    pnl: t.pnl,
    quantity: t.quantity,
    commission: t.commission,
    notes: t.notes,
    behaviorTags: Array.isArray(t.behaviorTags) ? t.behaviorTags : [],
    customTagIds: Array.isArray(t.customTagIds) ? t.customTagIds : [],
    executionScore: t.executionScore ?? null,
    playbookChecks: normalizePlaybookChecks(t.playbookChecks),
    source: t.source || 'manual',
    externalBrokerId: t.externalBrokerId || null,
    parentTradeGroupId: t.parentTradeGroupId || null,
    initialStopLoss: t.initialStopLoss ?? null,
    initialRiskAmount: t.initialRiskAmount ?? null,
    slippagePoints: t.slippagePoints ?? null,
    mfeSource: t.mfeSource || 'manual',
    maeSource: t.maeSource || 'manual',
    attachmentsCount: t._count?.attachments ?? 0,
    ...(t.account ? { accountName: t.account.name, accountCurrency: t.account.currency } : {}),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

const notify = (userId, keys) =>
  broadcastToUser(userId, 'invalidate', { keys });

async function assertAccountOwnership(userId, accountId) {
  const account = await prisma.account.findFirst({
    where: { id: accountId, userId },
    select: { id: true },
  });
  if (!account) throw new HttpError(404, 'Account not found');
}

async function assertTradeOwnership(userId, tradeId) {
  const trade = await prisma.trade.findFirst({
    where: { id: tradeId, account: { userId } },
    include: {
      strategy: true,
      account: { select: { id: true, name: true, currency: true } },
      _count: { select: { attachments: true } },
    },
  });
  if (!trade) throw new HttpError(404, 'Trade not found');
  return trade;
}

async function assertStrategyOwnership(userId, strategyId) {
  const strategy = await prisma.strategy.findFirst({
    where: { id: strategyId, userId },
    select: { id: true },
  });
  if (!strategy) throw new HttpError(404, 'Strategy not found');
}

export async function listTrades(userId, { accountId, strategyId } = {}) {
  if (!accountId && !strategyId) {
    throw new HttpError(400, 'accountId or strategyId query param required');
  }

  if (strategyId) await assertStrategyOwnership(userId, strategyId);

  if (accountId && isPortfolioAccountId(accountId)) {
    const targetType = getPortfolioAccountType(accountId);
    const ownedAccounts = await prisma.account.findMany({
      where: { userId, type: targetType },
      select: { id: true },
    });
    const ids = ownedAccounts.map((a) => a.id);
    if (ids.length === 0) return [];
    const trades = await prisma.trade.findMany({
      where: {
        accountId: { in: ids },
        ...(strategyId ? { strategyId } : {}),
      },
      orderBy: [{ date: 'desc' }, { entryTime: 'desc' }],
      include: {
        strategy: true,
        account: { select: { id: true, name: true, currency: true } },
        _count: { select: { attachments: true } },
      },
    });
    return trades.map(serialize);
  }

  if (accountId) await assertAccountOwnership(userId, accountId);

  const where = {};
  if (accountId) where.accountId = accountId;
  if (strategyId) where.strategyId = strategyId;

  const trades = await prisma.trade.findMany({
    where,
    orderBy: [{ date: 'desc' }, { entryTime: 'desc' }],
    include: {
      strategy: true,
      _count: { select: { attachments: true } },
    },
  });
  return trades.map(serialize);
}

export async function getTrade(userId, id) {
  const t = await assertTradeOwnership(userId, id);
  return serialize(t);
}

async function assertTradeLimitAvailable(accountId, addingCount = 1) {
  const settings = await getSettings();
  const maxTrades = Number(settings.maxTradesPerAccount);
  if (!Number.isFinite(maxTrades) || maxTrades <= 0) return;

  const currentCount = await prisma.trade.count({ where: { accountId } });
  if (currentCount + addingCount > maxTrades) {
    throw new HttpError(403, `Trade limit reached (max ${maxTrades} trades per account).`);
  }
}

export async function createTrade(userId, payload) {
  const { accountId, strategyId } = payload;
  if (!accountId) throw new HttpError(400, 'accountId is required');
  await assertAccountOwnership(userId, accountId);
  await assertTradeLimitAvailable(accountId, 1);
  if (strategyId) await assertStrategyOwnership(userId, strategyId);

  const { reserved, dynamic } = splitTradePayload(payload);
  const tradeId = generateTradeId(reserved);

  try {
    const t = await prisma.trade.create({
      data: { accountId, tradeId, ...reserved, dynamic },
      include: { strategy: true, _count: { select: { attachments: true } } },
    });
    notify(userId, [['trades', accountId], ['strategies'], ['notebook']]);
    void evaluateAndPushAccountRiskAlerts(userId, accountId).catch(() => {});
    void applyAutoTagsForAccount(userId, accountId, [t.id]).catch(() => {});
    return serialize(t);
  } catch (err) {
    if (err.code === 'P2002') {
      throw new HttpError(409, `Trade already exists (tradeId: ${tradeId})`);
    }
    throw err;
  }
}

export async function bulkCreateTrades(userId, { accountId, trades, columnConfigs }) {
  await assertAccountOwnership(userId, accountId);
  await assertTradeLimitAvailable(accountId, trades.length);

  const strategyIds = [
    ...new Set(trades.map((t) => t.strategyId).filter(Boolean)),
  ];
  if (strategyIds.length > 0) {
    const owned = await prisma.strategy.findMany({
      where: { id: { in: strategyIds }, userId },
      select: { id: true },
    });
    if (owned.length !== strategyIds.length) {
      throw new HttpError(404, 'One or more strategies do not exist or are not yours.');
    }
  }

  const prepared = trades.map((raw) => {
    const { reserved, dynamic } = splitTradePayload(raw);
    return {
      accountId,
      tradeId: generateTradeId(reserved),
      ...reserved,
      dynamic,
    };
  });

  const seen = new Set();
  for (const p of prepared) {
    if (seen.has(p.tradeId)) {
      throw new HttpError(409, `Duplicate tradeId in batch: ${p.tradeId}`);
    }
    seen.add(p.tradeId);
  }

  const existing = await prisma.trade.findMany({
    where: { accountId, tradeId: { in: prepared.map((p) => p.tradeId) } },
    select: { tradeId: true },
  });
  if (existing.length > 0) {
    throw new HttpError(409, `Trade already exists: ${existing[0].tradeId}`);
  }

  await prisma.$transaction(async (tx) => {
    await tx.trade.createMany({ data: prepared });
    if (columnConfigs) {
      await tx.account.update({
        where: { id: accountId },
        data: { columnConfigs },
      });
    }
  });

  notify(userId, [['trades', accountId], ['accounts'], ['strategies'], ['notebook']]);
  void evaluateAndPushAccountRiskAlerts(userId, accountId).catch(() => {});
  void applyAutoTagsForAccount(userId, accountId).catch(() => {});
  return { created: prepared.length };
}

export async function updateTrade(userId, id, payload) {
  const existing = await assertTradeOwnership(userId, id);

  if (payload.strategyId) {
    await assertStrategyOwnership(userId, payload.strategyId);
  }

  const { reserved, dynamic } = splitTradePayload(payload);

  const merged = {
    date: reserved.date ?? existing.date,
    entryTime: reserved.entryTime ?? existing.entryTime,
    exitTime: reserved.exitTime ?? existing.exitTime,
    direction: reserved.direction ?? existing.direction,
    symbol: reserved.symbol ?? existing.symbol,
  };
  const tradeId = generateTradeId(merged);

  const baseDynamic = sanitizeDynamic(existing.dynamic);
  const nextDynamic = { ...baseDynamic, ...dynamic };

  try {
    const t = await prisma.trade.update({
      where: { id },
      data: { ...reserved, tradeId, dynamic: nextDynamic },
      include: { strategy: true, _count: { select: { attachments: true } } },
    });
    notify(userId, [['trades', existing.accountId], ['strategies'], ['notebook']]);
    return serialize(t);
  } catch (err) {
    if (err.code === 'P2002') {
      throw new HttpError(409, `Trade already exists (tradeId: ${tradeId})`);
    }
    throw err;
  }
}

export async function bulkUpdateTrades(userId, payload) {
  const tradeIds = [...new Set(payload.tradeIds || [])];
  if (tradeIds.length === 0) {
    throw new HttpError(400, 'Select at least one trade');
  }

  const trades = await prisma.trade.findMany({
    where: { id: { in: tradeIds }, account: { userId } },
    select: { id: true, accountId: true, behaviorTags: true, customTagIds: true },
  });
  if (trades.length !== tradeIds.length) {
    throw new HttpError(404, 'One or more trades do not exist or are not yours.');
  }

  if (payload.strategyId !== undefined && payload.strategyId !== null) {
    await assertStrategyOwnership(userId, payload.strategyId);
  }

  const addCustom = normalizeCustomTagIds(payload.addCustomTagIds || []);
  const removeCustomSet = new Set(payload.removeCustomTagIds || []);
  if (addCustom.length > 0) {
    const ownedTags = await prisma.userTag.findMany({
      where: { id: { in: addCustom }, userId },
      select: { id: true },
    });
    if (ownedTags.length !== addCustom.length) {
      throw new HttpError(400, 'One or more custom tags are invalid or not yours.');
    }
  }

  const addBehavior = normalizeBehaviorTags(payload.addBehaviorTags || []);
  const removeBehaviorSet = new Set(payload.removeBehaviorTags || []);
  const hasBehaviorMutation = addBehavior.length > 0 || removeBehaviorSet.size > 0;
  const hasCustomMutation = addCustom.length > 0 || removeCustomSet.size > 0;

  const updates = trades.map((t) => {
    const data = {};
    if (payload.strategyId !== undefined) {
      data.strategyId = payload.strategyId;
    }
    if (payload.executionScore !== undefined) {
      data.executionScore = payload.executionScore;
    }
    if (hasBehaviorMutation) {
      const base = Array.isArray(t.behaviorTags) ? t.behaviorTags : [];
      const filtered = base.filter((tag) => !removeBehaviorSet.has(tag));
      data.behaviorTags = normalizeBehaviorTags([...filtered, ...addBehavior]);
    }
    if (hasCustomMutation) {
      const base = Array.isArray(t.customTagIds) ? t.customTagIds : [];
      const filtered = base.filter((id) => !removeCustomSet.has(id));
      data.customTagIds = normalizeCustomTagIds([...filtered, ...addCustom]);
    }
    return prisma.trade.update({ where: { id: t.id }, data });
  });

  await prisma.$transaction(updates, { timeout: 30000 });

  const accountKeys = [...new Set(trades.map((t) => t.accountId))].map((aid) => ['trades', aid]);
  notify(userId, [...accountKeys, ['trades'], ['strategies'], ['notebook']]);
  return { updated: trades.length };
}

export async function deleteTrade(userId, id) {
  const existing = await assertTradeOwnership(userId, id);
  const accountId = existing.accountId;

  await prisma.$transaction(async (tx) => {
    await tx.trade.delete({ where: { id } });

    if (existing.externalBrokerId && existing.source === 'broker_sync') {
      const link = await tx.brokerAccountLink.findUnique({
        where: { accountId },
        select: { id: true, dismissedExternalIds: true },
      });
      if (link) {
        const current = Array.isArray(link.dismissedExternalIds) ? link.dismissedExternalIds : [];
        if (!current.includes(existing.externalBrokerId)) {
          await tx.brokerAccountLink.update({
            where: { id: link.id },
            data: {
              dismissedExternalIds: [...current.slice(-999), existing.externalBrokerId],
            },
          });
        }
      }
    }
  });

  notify(userId, [['trades', accountId], ['strategies'], ['notebook'], ['broker', 'connections']]);
  return { ok: true };
}

export async function deleteTradesByAccount(userId, accountId) {
  await assertAccountOwnership(userId, accountId);
  const res = await prisma.trade.deleteMany({ where: { accountId } });
  notify(userId, [['trades', accountId], ['strategies'], ['notebook']]);
  return { deleted: res.count };
}


export async function addCustomColumn(userId, accountId, columnName) {
  await assertAccountOwnership(userId, accountId);
  if (!columnName || !columnName.trim()) {
    throw new HttpError(400, 'columnName is required');
  }
  if (isUnsafeDynamicKey(columnName)) {
    throw new HttpError(400, `"${columnName}" is a reserved or invalid column name`);
  }
  const trades = await prisma.trade.findMany({
    where: { accountId },
    select: { id: true, dynamic: true },
  });
  await prisma.$transaction(
    trades.map((t) =>
      prisma.trade.update({
        where: { id: t.id },
        data: {
          dynamic: { ...sanitizeDynamic(t.dynamic), [columnName]: '' },
        },
      })
    )
  );
  notify(userId, [['trades', accountId]]);
  return { updated: trades.length };
}

export async function deleteCustomColumn(userId, accountId, columnName) {
  await assertAccountOwnership(userId, accountId);
  if (isUnsafeDynamicKey(columnName)) {
    throw new HttpError(400, `"${columnName}" is a reserved or invalid column name`);
  }
  const trades = await prisma.trade.findMany({
    where: { accountId },
    select: { id: true, dynamic: true },
  });
  await prisma.$transaction(
    trades.map((t) => {
      const next = { ...sanitizeDynamic(t.dynamic) };
      delete next[columnName];
      return prisma.trade.update({
        where: { id: t.id },
        data: { dynamic: next },
      });
    })
  );
  notify(userId, [['trades', accountId]]);
  return { updated: trades.length };
}

export async function renameCustomColumn(userId, accountId, oldName, newName) {
  await assertAccountOwnership(userId, accountId);
  if (!newName || !newName.trim()) {
    throw new HttpError(400, 'newName is required');
  }
  if (isUnsafeDynamicKey(oldName) || isUnsafeDynamicKey(newName)) {
    throw new HttpError(400, `"${newName}" is a reserved or invalid column name`);
  }
  const trades = await prisma.trade.findMany({
    where: { accountId },
    select: { id: true, dynamic: true },
  });
  await prisma.$transaction(
    trades.map((t) => {
      const next = { ...sanitizeDynamic(t.dynamic) };
      if (Object.hasOwn(next, oldName)) {
        next[newName] = next[oldName];
        delete next[oldName];
      }
      return prisma.trade.update({
        where: { id: t.id },
        data: { dynamic: next },
      });
    })
  );
  notify(userId, [['trades', accountId]]);
  return { updated: trades.length };
}


export async function renameColumnValue(
  userId,
  accountId,
  columnName,
  { oldValue, newValue }
) {
  await assertAccountOwnership(userId, accountId);

  if (!columnName || !String(columnName).trim()) {
    throw new HttpError(400, 'columnName is required');
  }
  if (isUnsafeDynamicKey(columnName)) {
    throw new HttpError(400, `"${columnName}" is a reserved or invalid column name`);
  }
  if (typeof oldValue !== 'string' || !oldValue.trim()) {
    throw new HttpError(400, 'oldValue is required and must be a non-empty string');
  }
  if (typeof newValue !== 'string' || !newValue.trim()) {
    throw new HttpError(400, 'newValue is required and must be a non-empty string');
  }
  if (oldValue === newValue) {
    return { tradesUpdated: 0, optionsUpdated: false };
  }

  const [trades, account] = await Promise.all([
    prisma.trade.findMany({
      where: { accountId },
      select: { id: true, dynamic: true },
    }),
    prisma.account.findUnique({
      where: { id: accountId },
      select: { columnConfigs: true },
    }),
  ]);

  const updates = [];
  for (const t of trades) {
    const dyn = sanitizeDynamic(t.dynamic);
    if (dyn[columnName] === oldValue) {
      dyn[columnName] = newValue;
      updates.push(
        prisma.trade.update({
          where: { id: t.id },
          data: { dynamic: dyn },
        })
      );
    }
  }

  const configs = normalizeColumnConfigs(account?.columnConfigs || {});
  let optionsUpdated = false;
  const cfg = configs[columnName];
  if (cfg?.type === 'dropdown') {
    const opts = Array.isArray(cfg.options) ? cfg.options : [];
    if (opts.includes(oldValue)) {
      const nextOpts = opts.map((o) => (o === oldValue ? newValue : o));
      const seen = new Set();
      const deduped = [];
      for (const o of nextOpts) {
        if (!seen.has(o)) {
          seen.add(o);
          deduped.push(o);
        }
      }
      configs[columnName] = { type: 'dropdown', options: deduped };
      optionsUpdated = true;
    }
  }

  const ops = [...updates];
  if (optionsUpdated) {
    ops.push(
      prisma.account.update({
        where: { id: accountId },
        data: { columnConfigs: configs },
      })
    );
  }

  if (ops.length > 0) {
    await prisma.$transaction(ops, { timeout: 30000 });
  }

  notify(userId, [['trades', accountId], ['accounts']]);
  return { tradesUpdated: updates.length, optionsUpdated };
}

export async function clearColumnValue(
  userId,
  accountId,
  columnName,
  { value }
) {
  await assertAccountOwnership(userId, accountId);

  if (!columnName || !String(columnName).trim()) {
    throw new HttpError(400, 'columnName is required');
  }
  if (isUnsafeDynamicKey(columnName)) {
    throw new HttpError(400, `"${columnName}" is a reserved or invalid column name`);
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, 'value is required and must be a non-empty string');
  }

  const [trades, account] = await Promise.all([
    prisma.trade.findMany({
      where: { accountId },
      select: { id: true, dynamic: true },
    }),
    prisma.account.findUnique({
      where: { id: accountId },
      select: { columnConfigs: true },
    }),
  ]);

  const updates = [];
  for (const t of trades) {
    const dyn = sanitizeDynamic(t.dynamic);
    if (dyn[columnName] === value) {
      dyn[columnName] = '';
      updates.push(
        prisma.trade.update({
          where: { id: t.id },
          data: { dynamic: dyn },
        })
      );
    }
  }

  const configs = normalizeColumnConfigs(account?.columnConfigs || {});
  let optionsUpdated = false;
  const cfg = configs[columnName];
  if (cfg?.type === 'dropdown') {
    const opts = Array.isArray(cfg.options) ? cfg.options : [];
    if (opts.includes(value)) {
      configs[columnName] = {
        type: 'dropdown',
        options: opts.filter((o) => o !== value),
      };
      optionsUpdated = true;
    }
  }

  const ops = [...updates];
  if (optionsUpdated) {
    ops.push(
      prisma.account.update({
        where: { id: accountId },
        data: { columnConfigs: configs },
      })
    );
  }

  if (ops.length > 0) {
    await prisma.$transaction(ops, { timeout: 30000 });
  }

  notify(userId, [['trades', accountId], ['accounts']]);
  return { tradesUpdated: updates.length, optionsUpdated };
}