// ============================================================================
// Wave 3 Automated Tax Accounting & Corporate Action Adjustments
// Uses FIFO/LIFO/Spec-ID lot engine + 30-day Wash-Sale detector + Keyless
// Frankfurter ECB FX rates with graceful static ECB fallback.
// ============================================================================

import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import {
  isPortfolioAccountId,
  getPortfolioAccountType,
  computeTaxLots,
  buildForm8949Csv,
  applyCorporateActionToTrade,
  STATIC_USD_FX_FALLBACK,
} from '@mavrix/shared';
import { getLatestFxQuote } from '../lib/marketData/frankfurterProvider.js';

const FX_PAIRS_TO_USD = ['EURUSD', 'GBPUSD', 'AUDUSD', 'NZDUSD', 'USDCAD', 'USDCHF', 'USDJPY'];

export async function getLiveUsdFxRates() {
  const rates = { ...STATIC_USD_FX_FALLBACK };
  let source = 'static_ecb_fallback';

  const results = await Promise.allSettled(
    FX_PAIRS_TO_USD.map((pair) => getLatestFxQuote(pair))
  );

  let liveCount = 0;
  for (const res of results) {
    if (res.status !== 'fulfilled' || !res.value?.price) continue;
    const { pair, price } = res.value;
    if (!Number.isFinite(price) || price <= 0) continue;
    liveCount += 1;
    if (pair.endsWith('USD')) {
      rates[pair.slice(0, 3)] = price;
    } else if (pair.startsWith('USD')) {
      rates[pair.slice(3, 6)] = 1 / price;
    }
  }
  if (liveCount > 0) source = 'frankfurter_ecb';
  return { rates, source };
}

export async function generateTaxReport(userId, { accountId, year, method = 'fifo', baseCurrency = 'USD', preferredLotIds = {} } = {}) {
  let accountIds;
  if (accountId && isPortfolioAccountId(accountId)) {
    const type = getPortfolioAccountType(accountId);
    const owned = await prisma.account.findMany({ where: { userId, type }, select: { id: true } });
    accountIds = owned.map((a) => a.id);
  } else if (accountId) {
    const acc = await prisma.account.findFirst({ where: { id: accountId, userId }, select: { id: true } });
    if (!acc) throw new HttpError(404, 'Account not found');
    accountIds = [acc.id];
  } else {
    const owned = await prisma.account.findMany({
      where: { userId, type: { in: ['Live', 'Demo'] } },
      select: { id: true },
    });
    accountIds = owned.map((a) => a.id);
  }

  const yearPrefix = year && /^\d{4}$/.test(String(year)) ? `${year}-` : null;

  const [trades, cashEvents, fx] = await Promise.all([
    accountIds.length > 0
      ? prisma.trade.findMany({
          where: {
            accountId: { in: accountIds },
            ...(yearPrefix ? { date: { startsWith: yearPrefix } } : {}),
          },
          include: {
            account: { select: { name: true, currency: true } },
            executionLegs: { orderBy: { createdAt: 'asc' } },
          },
          orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
        })
      : Promise.resolve([]),
    accountIds.length > 0
      ? prisma.accountCashEvent.findMany({
          where: {
            userId,
            accountId: { in: accountIds },
            ...(yearPrefix ? { date: { startsWith: yearPrefix } } : {}),
          },
          orderBy: { date: 'asc' },
        })
      : Promise.resolve([]),
    getLiveUsdFxRates(),
  ]);

  const normalizedTrades = trades.map((t) => ({
    ...t,
    accountName: t.account?.name || '',
    accountCurrency: t.account?.currency || 'USD',
  }));

  const report = computeTaxLots({
    trades: normalizedTrades,
    cashEvents,
    method,
    baseCurrency,
    fxRates: fx.rates,
    preferredLotIds,
  });

  const csv = buildForm8949Csv({ rows: report.rows, baseCurrency: report.baseCurrency });

  return {
    ...report,
    year: year || 'all',
    fxSource: fx.source,
    fxRates: fx.rates,
    csv,
  };
}

export async function listCorporateActions(userId) {
  return prisma.corporateAction.findMany({
    where: { userId },
    orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
  });
}

export async function createAndApplyCorporateAction(userId, payload) {
  const symbol = String(payload.symbol || '').trim().toUpperCase();
  if (!symbol) throw new HttpError(400, 'Symbol is required');

  const actionType = payload.actionType;
  if (!['split', 'reverse_split', 'rollover'].includes(actionType)) {
    throw new HttpError(400, 'Invalid corporate action type');
  }

  if ((actionType === 'split' || actionType === 'reverse_split') && (!payload.ratio || Number(payload.ratio) <= 0)) {
    throw new HttpError(400, 'Split ratio must be positive (e.g. 4 for 4:1 split or 0.1 for 1:10 reverse split)');
  }
  if (actionType === 'rollover' && (payload.rollAdjustment === null || payload.rollAdjustment === undefined || !Number.isFinite(Number(payload.rollAdjustment)))) {
    throw new HttpError(400, 'Rollover price adjustment points are required');
  }

  let appliedCount = 0;

  const created = await prisma.$transaction(async (tx) => {
    const action = await tx.corporateAction.create({
      data: {
        userId,
        symbol,
        actionType,
        ratio: payload.ratio != null ? Number(payload.ratio) : null,
        rollAdjustment: payload.rollAdjustment != null ? Number(payload.rollAdjustment) : null,
        effectiveDate: payload.effectiveDate,
        notes: String(payload.notes || '').slice(0, 300),
      },
    });

    if (payload.applyToExisting !== false) {
      const candidateTrades = await tx.trade.findMany({
        where: {
          account: { userId },
          symbol,
          date: { lt: payload.effectiveDate },
        },
      });
      for (const t of candidateTrades) {
        const patch = applyCorporateActionToTrade(t, action);
        if (!patch) continue;
        await tx.trade.update({
          where: { id: t.id },
          data: patch,
        });
        appliedCount += 1;
      }
      if (appliedCount > 0) {
        return tx.corporateAction.update({
          where: { id: action.id },
          data: { appliedCount },
        });
      }
    }

    return action;
  });

  broadcastToUser(userId, 'invalidate', { keys: [['tax-report'], ['corporate-actions'], ['trades']] });
  return { action: created, appliedCount };
}

export async function deleteCorporateAction(userId, id) {
  const existing = await prisma.corporateAction.findFirst({ where: { id, userId } });
  if (!existing) throw new HttpError(404, 'Corporate action not found');
  await prisma.corporateAction.delete({ where: { id } });
  broadcastToUser(userId, 'invalidate', { keys: [['corporate-actions']] });
  return { ok: true };
}
