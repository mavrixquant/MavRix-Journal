import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import { pushNotification } from './notifications.service.js';
import {
  isPortfolioAccountId,
  getPortfolioAccountType,
  evaluateLiveAccountRisk,
  computeCashRoiStats,
  tradeNetAmount,
} from '@mavrix/shared';

const MAX_ATTACHMENTS_PER_TRADE = 6;

const SYMBOL_FALLBACKS = {
  MNQ: ['MNQ', 'NQ'],
  MES: ['MES', 'ES'],
  MYM: ['MYM', 'YM'],
  MGC: ['MGC', 'GC'],
  MCL: ['MCL', 'CL'],
};

export function normalizeChartSymbolCandidates(rawSymbol) {
  const cleaned = String(rawSymbol || '')
    .trim()
    .toUpperCase()
    .replace(/^\//, '')
    .replace(/\//g, '');
  if (!cleaned) return [];
  const stripped = cleaned
    .replace(/=F$/i, '')
    .replace(/1!$/, '')
    .replace(/[FGHJKMNQUVXZ]\d{1,2}!?$/, '');
  const list = [cleaned];
  if (stripped && stripped !== cleaned) list.push(stripped);
  const fallbacks = SYMBOL_FALLBACKS[stripped] || SYMBOL_FALLBACKS[cleaned] || [];
  for (const f of fallbacks) {
    if (!list.includes(f)) list.push(f);
  }
  return list;
}

function getTzOffsetMs(dateStr, timeZone = 'UTC') {
  if (!timeZone || timeZone === 'UTC') return 0;
  try {
    const probe = new Date(`${dateStr}T12:00:00.000Z`);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(probe);
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const tzIso = `${map.year}-${map.month}-${map.day}T${map.hour === '24' ? '00' : map.hour}:${map.minute}:00.000Z`;
    const tzMs = Date.parse(tzIso);
    if (!Number.isFinite(tzMs)) return 0;
    return tzMs - probe.getTime();
  } catch {
    return 0;
  }
}

export function buildTradeTimeBoundsUtc(trade, timeZone = 'UTC') {
  const dateStr = String(trade?.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const entryHHMM = /^\d{2}:\d{2}$/.test(String(trade?.entryTime || ''))
    ? trade.entryTime
    : '00:00';
  const exitHHMM = /^\d{2}:\d{2}$/.test(String(trade?.exitTime || ''))
    ? trade.exitTime
    : entryHHMM;

  const offsetMs = getTzOffsetMs(dateStr, timeZone);
  const entryMs = Date.parse(`${dateStr}T${entryHHMM}:00.000Z`) - offsetMs;
  let exitMs = Date.parse(`${dateStr}T${exitHHMM}:00.000Z`) - offsetMs;
  if (exitMs < entryMs) exitMs += 86_400_000;
  if (exitMs === entryMs) exitMs += 60_000;
  return {
    entryAt: new Date(entryMs),
    exitAt: new Date(exitMs),
  };
}

async function resolveAccountScope(userId, accountId) {
  if (isPortfolioAccountId(accountId)) {
    const targetType = getPortfolioAccountType(accountId);
    const accounts = await prisma.account.findMany({
      where: { userId, type: targetType },
      select: { id: true, name: true, currency: true, type: true, balance: true, riskProfile: true },
    });
    return {
      isPortfolio: true,
      targetType,
      accountIds: accounts.map((a) => a.id),
      accounts,
      primaryAccount: accounts[0] || null,
    };
  }
  const account = await prisma.account.findFirst({
    where: { id: accountId, userId },
    include: { brokerLink: { select: { timezone: true } } },
  });
  if (!account) throw new HttpError(404, 'Account not found');
  return {
    isPortfolio: false,
    targetType: account.type,
    accountIds: [account.id],
    accounts: [account],
    primaryAccount: account,
  };
}

// ---------------------------------------------------------------------------
// 1. Live Risk Guardian Alerts (SSE + persistent notifications)
// ---------------------------------------------------------------------------
export async function evaluateAndPushAccountRiskAlerts(userId, accountId) {
  if (!userId || !accountId) return [];
  const account = await prisma.account.findFirst({
    where: { id: accountId, userId },
    select: { id: true, name: true, balance: true, type: true, riskProfile: true },
  });
  if (!account || !account.riskProfile?.enabled) return [];

  const trades = await prisma.trade.findMany({
    where: { accountId },
    select: { id: true, date: true, entryTime: true, pnl: true, commission: true },
    orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
  });

  const today = new Date().toISOString().slice(0, 10);
  const evaluation = evaluateLiveAccountRisk(account, trades, { todayDate: today });
  if (!evaluation || evaluation.alerts.length === 0) return [];

  const startOfDay = new Date(`${today}T00:00:00.000Z`);
  const existingToday = await prisma.notification.findMany({
    where: {
      userId,
      type: 'risk_guard',
      createdAt: { gte: startOfDay },
    },
    select: { data: true },
  });

  const sentKeys = new Set(
    existingToday
      .map((n) => n?.data?.dedupeKey)
      .filter(Boolean)
  );

  const createdAlerts = [];
  for (const alert of evaluation.alerts) {
    const dedupeKey = `${account.id}:${alert.code}:${today}`;
    if (sentKeys.has(dedupeKey)) continue;

    const severityPrefix = alert.severity === 'breach' ? 'Risk Limit Breached' : 'Risk Caution';
    const notif = await pushNotification(userId, {
      type: 'risk_guard',
      section: 'common',
      title: `${severityPrefix} · ${account.name}`,
      body: alert.label,
      data: {
        accountId: account.id,
        accountName: account.name,
        code: alert.code,
        severity: alert.severity,
        dedupeKey,
      },
    });
    if (notif) {
      sentKeys.add(dedupeKey);
      createdAlerts.push(notif);
    }
  }
  return createdAlerts;
}

// ---------------------------------------------------------------------------
// 2. Trade Attachments (Screenshots)
// ---------------------------------------------------------------------------
function serializeAttachment(a) {
  return {
    id: a.id,
    tradeId: a.tradeId,
    tag: a.tag,
    caption: a.caption,
    mimeType: a.mimeType,
    width: a.width,
    height: a.height,
    dataUrl: a.dataUrl,
    createdAt: a.createdAt,
  };
}

export async function listTradeAttachments(userId, tradeId) {
  const trade = await prisma.trade.findFirst({
    where: { id: tradeId, account: { userId } },
    select: { id: true },
  });
  if (!trade) throw new HttpError(404, 'Trade not found');

  const rows = await prisma.tradeAttachment.findMany({
    where: { tradeId, userId },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map(serializeAttachment);
}

export async function createTradeAttachment(userId, tradeId, payload) {
  const trade = await prisma.trade.findFirst({
    where: { id: tradeId, account: { userId } },
    select: { id: true, accountId: true },
  });
  if (!trade) throw new HttpError(404, 'Trade not found');

  const count = await prisma.tradeAttachment.count({ where: { tradeId } });
  if (count >= MAX_ATTACHMENTS_PER_TRADE) {
    throw new HttpError(400, `Maximum ${MAX_ATTACHMENTS_PER_TRADE} screenshots per trade.`);
  }

  const created = await prisma.tradeAttachment.create({
    data: {
      tradeId,
      userId,
      tag: payload.tag || 'setup',
      caption: payload.caption || '',
      mimeType: payload.mimeType || 'image/webp',
      width: payload.width ?? null,
      height: payload.height ?? null,
      dataUrl: payload.dataUrl,
    },
  });

  broadcastToUser(userId, 'invalidate', {
    keys: [['trade-attachments', tradeId], ['trades', trade.accountId]],
  });
  return serializeAttachment(created);
}

export async function deleteTradeAttachment(userId, attachmentId) {
  const row = await prisma.tradeAttachment.findFirst({
    where: { id: attachmentId, userId },
    include: { trade: { select: { id: true, accountId: true } } },
  });
  if (!row) throw new HttpError(404, 'Screenshot not found');

  await prisma.tradeAttachment.delete({ where: { id: attachmentId } });
  broadcastToUser(userId, 'invalidate', {
    keys: [['trade-attachments', row.tradeId], ['trades', row.trade.accountId]],
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// 3. Trade Chart Replay Bars & Auto MFE/MAE Enrichment
// ---------------------------------------------------------------------------
export async function getTradeChartBars(userId, tradeId, { interval = '5m' } = {}) {
  const trade = await prisma.trade.findFirst({
    where: { id: tradeId, account: { userId } },
    include: {
      account: {
        select: {
          id: true,
          brokerLink: { select: { timezone: true } },
        },
      },
    },
  });
  if (!trade) throw new HttpError(404, 'Trade not found');

  const candidates = normalizeChartSymbolCandidates(trade.symbol);
  if (candidates.length === 0) {
    return { symbol: trade.symbol || '', usedSymbol: null, interval, bars: [], hasData: false };
  }

  const tz = trade.account?.brokerLink?.timezone || 'UTC';
  const bounds = buildTradeTimeBoundsUtc(trade, tz);
  if (!bounds) {
    return { symbol: trade.symbol, usedSymbol: null, interval, bars: [], hasData: false };
  }

  const padMs = interval === '1d' ? 14 * 86_400_000 : 8 * 3_600_000;
  const from = new Date(bounds.entryAt.getTime() - padMs);
  const to = new Date(bounds.exitAt.getTime() + padMs);

  const allowedIntervals = ['1m', '5m', '15m', '1h', '4h', '1d'];
  const requestedInterval = allowedIntervals.includes(interval) ? interval : '5m';
  const intervalOrder = [requestedInterval, '5m', '15m', '1m', '1h'].filter(
    (v, idx, arr) => arr.indexOf(v) === idx
  );

  let usedSymbol = null;
  let usedInterval = requestedInterval;
  let rows = [];

  for (const sym of candidates) {
    for (const iv of intervalOrder) {
      const found = await prisma.marketBar.findMany({
        where: {
          symbol: sym,
          interval: iv,
          time: { gte: from, lte: to },
        },
        orderBy: { time: 'asc' },
        take: 1500,
      });
      if (found.length > 0) {
        usedSymbol = sym;
        usedInterval = iv;
        rows = found;
        break;
      }
    }
    if (rows.length > 0) break;
  }

  const bars = rows.map((b) => ({
    time: usedInterval === '1d' ? b.time.toISOString().slice(0, 10) : Math.floor(b.time.getTime() / 1000),
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    volume: b.volume,
  }));

  return {
    symbol: trade.symbol,
    usedSymbol,
    interval: usedInterval,
    entryTs: Math.floor(bounds.entryAt.getTime() / 1000),
    exitTs: Math.floor(bounds.exitAt.getTime() / 1000),
    bars,
    hasData: bars.length > 0,
  };
}

export function computeExcursionFromBars(trade, bars) {
  const entry = Number(trade?.entryPrice);
  if (!Number.isFinite(entry) || !Array.isArray(bars) || bars.length === 0) return null;

  let maxHigh = -Infinity;
  let minLow = Infinity;
  for (const b of bars) {
    if (Number.isFinite(b.high) && b.high > maxHigh) maxHigh = b.high;
    if (Number.isFinite(b.low) && b.low < minLow) minLow = b.low;
  }
  if (!Number.isFinite(maxHigh) || !Number.isFinite(minLow)) return null;

  const isShort = String(trade.direction || '').toLowerCase() === 'short';
  const mfe = isShort ? Math.max(0, entry - minLow) : Math.max(0, maxHigh - entry);
  const mae = isShort ? Math.max(0, maxHigh - entry) : Math.max(0, entry - minLow);

  return {
    mfe: Math.round((mfe + Number.EPSILON) * 10000) / 10000,
    mae: Math.round((mae + Number.EPSILON) * 10000) / 10000,
  };
}

export async function enrichTradesMfeMae(userId, { accountId, tradeIds, overwriteManual = false }) {
  const scope = await resolveAccountScope(userId, accountId);
  if (scope.accountIds.length === 0) {
    return { updated: 0, skipped: 0, noMarketData: 0 };
  }

  const where = { accountId: { in: scope.accountIds } };
  if (Array.isArray(tradeIds) && tradeIds.length > 0) {
    where.id = { in: tradeIds };
  }

  const trades = await prisma.trade.findMany({
    where,
    include: {
      account: {
        select: {
          id: true,
          brokerLink: { select: { timezone: true } },
        },
      },
    },
    take: 500,
  });

  let updated = 0;
  let skipped = 0;
  let noMarketData = 0;
  const touchedAccounts = new Set();

  for (const t of trades) {
    if (!Number.isFinite(Number(t.entryPrice))) {
      skipped += 1;
      continue;
    }

    const hasManualMfe = t.mfe != null && t.mfeSource === 'manual';
    const hasManualMae = t.mae != null && t.maeSource === 'manual';
    if (!overwriteManual && hasManualMfe && hasManualMae) {
      skipped += 1;
      continue;
    }

    const candidates = normalizeChartSymbolCandidates(t.symbol);
    const tz = t.account?.brokerLink?.timezone || 'UTC';
    const bounds = buildTradeTimeBoundsUtc(t, tz);
    if (candidates.length === 0 || !bounds) {
      noMarketData += 1;
      continue;
    }

    let bars = [];
    for (const sym of candidates) {
      for (const iv of ['1m', '5m']) {
        const found = await prisma.marketBar.findMany({
          where: {
            symbol: sym,
            interval: iv,
            time: { gte: bounds.entryAt, lte: bounds.exitAt },
          },
          select: { high: true, low: true },
          take: 2000,
        });
        if (found.length > 0) {
          bars = found;
          break;
        }
      }
      if (bars.length > 0) break;
    }

    if (bars.length === 0) {
      noMarketData += 1;
      continue;
    }

    const exc = computeExcursionFromBars(t, bars);
    if (!exc) {
      skipped += 1;
      continue;
    }

    const data = {};
    if (overwriteManual || !hasManualMfe) {
      data.mfe = exc.mfe;
      data.mfeSource = 'ohlc_auto';
    }
    if (overwriteManual || !hasManualMae) {
      data.mae = exc.mae;
      data.maeSource = 'ohlc_auto';
    }

    if (Object.keys(data).length > 0) {
      await prisma.trade.update({ where: { id: t.id }, data });
      touchedAccounts.add(t.accountId);
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  if (updated > 0) {
    broadcastToUser(userId, 'invalidate', {
      keys: [...[...touchedAccounts].map((aid) => ['trades', aid]), ['trades']],
    });
  }

  return { updated, skipped, noMarketData };
}

// ---------------------------------------------------------------------------
// 4. Multi-Leg Scale Grouping
// ---------------------------------------------------------------------------
export async function groupOrUngroupTradeLegs(userId, { tradeIds, action = 'group' }) {
  const uniqueIds = [...new Set(tradeIds || [])];
  if (uniqueIds.length === 0) throw new HttpError(400, 'Select at least one trade');

  const trades = await prisma.trade.findMany({
    where: { id: { in: uniqueIds }, account: { userId } },
    select: { id: true, accountId: true },
  });
  if (trades.length !== uniqueIds.length) {
    throw new HttpError(404, 'One or more trades not found');
  }

  if (action === 'group' && uniqueIds.length < 2) {
    throw new HttpError(400, 'Select at least 2 trades to combine as scale legs');
  }

  const groupId = action === 'ungroup' ? null : `grp_${randomUUID().slice(0, 12)}`;
  await prisma.trade.updateMany({
    where: { id: { in: uniqueIds } },
    data: { parentTradeGroupId: groupId },
  });

  const accountIds = [...new Set(trades.map((t) => t.accountId))];
  broadcastToUser(userId, 'invalidate', {
    keys: [...accountIds.map((aid) => ['trades', aid]), ['trades']],
  });

  return { parentTradeGroupId: groupId, updated: trades.length };
}

// ---------------------------------------------------------------------------
// 5. Account Cash Ledger (Prop-Firm Fees, Payouts & Tax/CPA Export)
// ---------------------------------------------------------------------------
function serializeCashEvent(e) {
  return {
    id: e.id,
    accountId: e.accountId,
    accountName: e.account?.name || '',
    type: e.type,
    amount: e.amount,
    currency: e.currency,
    date: e.date,
    firmName: e.firmName,
    splitPct: e.splitPct,
    notes: e.notes,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

export async function listAccountCashEvents(userId, accountId) {
  const scope = await resolveAccountScope(userId, accountId);
  const rows = await prisma.accountCashEvent.findMany({
    where: { userId, accountId: { in: scope.accountIds } },
    include: { account: { select: { name: true } } },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  });
  const events = rows.map(serializeCashEvent);
  const stats = computeCashRoiStats(events);
  return { events, stats };
}

export async function createAccountCashEvent(userId, accountId, payload) {
  if (isPortfolioAccountId(accountId)) {
    throw new HttpError(400, 'Select a specific account to add a cash ledger entry');
  }
  const account = await prisma.account.findFirst({
    where: { id: accountId, userId },
    select: { id: true, currency: true, riskProfile: true },
  });
  if (!account) throw new HttpError(404, 'Account not found');

  const row = await prisma.accountCashEvent.create({
    data: {
      accountId,
      userId,
      type: payload.type,
      amount: payload.amount,
      currency: payload.currency || account.currency || 'USD',
      date: payload.date,
      firmName: payload.firmName || account.riskProfile?.firmLabel || '',
      splitPct: payload.splitPct ?? null,
      notes: payload.notes || '',
    },
    include: { account: { select: { name: true } } },
  });

  broadcastToUser(userId, 'invalidate', {
    keys: [['cash-events', accountId], ['accounts']],
  });
  return serializeCashEvent(row);
}

export async function updateAccountCashEvent(userId, accountId, eventId, payload) {
  const existing = await prisma.accountCashEvent.findFirst({
    where: { id: eventId, accountId, userId },
  });
  if (!existing) throw new HttpError(404, 'Cash event not found');

  const row = await prisma.accountCashEvent.update({
    where: { id: eventId },
    data: payload,
    include: { account: { select: { name: true } } },
  });

  broadcastToUser(userId, 'invalidate', {
    keys: [['cash-events', accountId], ['accounts']],
  });
  return serializeCashEvent(row);
}

export async function deleteAccountCashEvent(userId, accountId, eventId) {
  const existing = await prisma.accountCashEvent.findFirst({
    where: { id: eventId, accountId, userId },
  });
  if (!existing) throw new HttpError(404, 'Cash event not found');

  await prisma.accountCashEvent.delete({ where: { id: eventId } });
  broadcastToUser(userId, 'invalidate', {
    keys: [['cash-events', accountId], ['accounts']],
  });
  return { ok: true };
}

function escapeCsvCell(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function getAccountTaxSummary(userId, accountId, { year } = {}) {
  const scope = await resolveAccountScope(userId, accountId);
  const yearPrefix = year && /^\d{4}$/.test(String(year)) ? `${year}-` : null;

  const [trades, events] = await Promise.all([
    prisma.trade.findMany({
      where: {
        accountId: { in: scope.accountIds },
        ...(yearPrefix ? { date: { startsWith: yearPrefix } } : {}),
      },
      include: { account: { select: { name: true, currency: true } } },
      orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
    }),
    prisma.accountCashEvent.findMany({
      where: {
        userId,
        accountId: { in: scope.accountIds },
        ...(yearPrefix ? { date: { startsWith: yearPrefix } } : {}),
      },
      include: { account: { select: { name: true } } },
      orderBy: [{ date: 'asc' }],
    }),
  ]);

  let grossPnl = 0;
  let commissions = 0;
  const bySymbol = new Map();
  const byMonth = new Map();

  for (const t of trades) {
    const g = Number(t.pnl) || 0;
    const c = Math.max(0, Number(t.commission) || 0);
    const net = g - c;
    grossPnl += g;
    commissions += c;

    const sym = (t.symbol || 'UNKNOWN').toUpperCase();
    const sEntry = bySymbol.get(sym) || { symbol: sym, trades: 0, grossPnl: 0, commissions: 0, netPnl: 0 };
    sEntry.trades += 1;
    sEntry.grossPnl += g;
    sEntry.commissions += c;
    sEntry.netPnl += net;
    bySymbol.set(sym, sEntry);

    const month = String(t.date || '').slice(0, 7);
    const mEntry = byMonth.get(month) || { month, trades: 0, grossPnl: 0, commissions: 0, netPnl: 0 };
    mEntry.trades += 1;
    mEntry.grossPnl += g;
    mEntry.commissions += c;
    mEntry.netPnl += net;
    byMonth.set(month, mEntry);
  }

  const cashStats = computeCashRoiStats(events);
  const netTradingPnl = Math.round((grossPnl - commissions + Number.EPSILON) * 100) / 100;

  const csvLines = [
    ['Section', 'Date', 'Account', 'Category', 'Symbol', 'Direction', 'Quantity', 'Gross P&L', 'Commission', 'Net Amount', 'Currency', 'Notes']
      .map(escapeCsvCell)
      .join(','),
  ];

  for (const t of trades) {
    const g = Number(t.pnl) || 0;
    const c = Math.max(0, Number(t.commission) || 0);
    csvLines.push(
      [
        'TRADE',
        t.date,
        t.account?.name || '',
        'Closed Execution',
        t.symbol || '',
        t.direction || '',
        t.quantity ?? '',
        g.toFixed(2),
        c.toFixed(2),
        (g - c).toFixed(2),
        t.account?.currency || 'USD',
        t.notes || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const e of events) {
    const signed = ['eval_fee', 'reset_fee', 'deposit'].includes(e.type) ? -Math.abs(e.amount) : Math.abs(e.amount);
    csvLines.push(
      [
        'LEDGER',
        e.date,
        e.account?.name || '',
        e.type,
        '',
        '',
        '',
        '',
        '',
        signed.toFixed(2),
        e.currency || 'USD',
        [e.firmName, e.notes].filter(Boolean).join(' — '),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return {
    year: year || 'all',
    tradeCount: trades.length,
    grossPnl: Math.round((grossPnl + Number.EPSILON) * 100) / 100,
    commissions: Math.round((commissions + Number.EPSILON) * 100) / 100,
    netTradingPnl,
    cashStats,
    bySymbol: [...bySymbol.values()].sort((a, b) => Math.abs(b.netPnl) - Math.abs(a.netPnl)),
    byMonth: [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)),
    csv: csvLines.join('\n'),
  };
}

// ---------------------------------------------------------------------------
// 6. Weekly & Monthly Periodic Reviews
// ---------------------------------------------------------------------------
export function resolvePeriodDateRange(periodType, periodKey) {
  if (periodType === 'monthly') {
    const [y, m] = periodKey.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      fromDate: `${y}-${String(m).padStart(2, '0')}-01`,
      toDate: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  // ISO week YYYY-Www
  const match = /^(\d{4})-W(\d{2})$/.exec(periodKey);
  if (!match) throw new HttpError(400, 'Invalid ISO week format');
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4.getTime() - (jan4Dow - 1) * 86_400_000);
  const start = new Date(week1Monday.getTime() + (week - 1) * 7 * 86_400_000);
  const end = new Date(start.getTime() + 6 * 86_400_000);
  return {
    fromDate: start.toISOString().slice(0, 10),
    toDate: end.toISOString().slice(0, 10),
  };
}

export async function getPeriodicReview(userId, { periodType, periodKey, accountId }) {
  const { fromDate, toDate } = resolvePeriodDateRange(periodType, periodKey);

  const accountWhere = accountId && !isPortfolioAccountId(accountId)
    ? { userId, id: accountId }
    : accountId && isPortfolioAccountId(accountId)
      ? { userId, type: getPortfolioAccountType(accountId) }
      : { userId, type: { in: ['Live', 'Demo'] } };

  const [saved, trades] = await Promise.all([
    prisma.periodicReview.findUnique({
      where: { userId_periodType_periodKey: { userId, periodType, periodKey } },
    }),
    prisma.trade.findMany({
      where: {
        date: { gte: fromDate, lte: toDate },
        account: accountWhere,
      },
      select: {
        id: true,
        date: true,
        symbol: true,
        pnl: true,
        commission: true,
        executionScore: true,
        behaviorTags: true,
      },
      orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
    }),
  ]);

  let netPnl = 0;
  let wins = 0;
  let losses = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  const dayPnl = new Map();
  const symMap = new Map();
  const tagMap = new Map();

  for (const t of trades) {
    const net = tradeNetAmount(t);
    netPnl += net;
    if (net > 0) {
      wins += 1;
      grossWin += net;
    } else if (net < 0) {
      losses += 1;
      grossLoss += Math.abs(net);
    }
    if (typeof t.executionScore === 'number') {
      scoreSum += t.executionScore;
      scoreCount += 1;
    }
    dayPnl.set(t.date, (dayPnl.get(t.date) || 0) + net);
    const sym = (t.symbol || 'UNLABELED').toUpperCase();
    const curS = symMap.get(sym) || { symbol: sym, trades: 0, netPnl: 0 };
    curS.trades += 1;
    curS.netPnl += net;
    symMap.set(sym, curS);

    for (const tag of t.behaviorTags || []) {
      tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
    }
  }

  const days = [...dayPnl.entries()].map(([date, pnl]) => ({ date, pnl: Math.round(pnl * 100) / 100 }));
  days.sort((a, b) => b.pnl - a.pnl);

  const stats = {
    fromDate,
    toDate,
    tradeCount: trades.length,
    wins,
    losses,
    winRate: trades.length > 0 ? Math.round((wins / trades.length) * 1000) / 10 : 0,
    profitFactor: grossLoss > 0 ? Math.round((grossWin / grossLoss) * 100) / 100 : grossWin > 0 ? 99 : 0,
    netPnl: Math.round((netPnl + Number.EPSILON) * 100) / 100,
    avgExecutionScore: scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 100) / 100 : null,
    bestDay: days[0] || null,
    worstDay: days.length > 0 ? days[days.length - 1] : null,
    topSymbols: [...symMap.values()].sort((a, b) => b.trades - a.trades).slice(0, 5),
    topTags: [...tagMap.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count).slice(0, 6),
  };

  return {
    review: saved || {
      periodType,
      periodKey,
      accountId: accountId || null,
      summary: '',
      winsHighlights: '',
      mistakesToFix: '',
      actionItems: [],
      processGrade: '',
      statsSnapshot: stats,
      updatedAt: null,
    },
    stats,
  };
}

export async function listPeriodicReviews(userId, { periodType } = {}) {
  return prisma.periodicReview.findMany({
    where: { userId, ...(periodType ? { periodType } : {}) },
    orderBy: { periodKey: 'desc' },
    take: 24,
  });
}

export async function upsertPeriodicReview(userId, payload) {
  const computed = await getPeriodicReview(userId, {
    periodType: payload.periodType,
    periodKey: payload.periodKey,
    accountId: payload.accountId,
  });

  const saved = await prisma.periodicReview.upsert({
    where: {
      userId_periodType_periodKey: {
        userId,
        periodType: payload.periodType,
        periodKey: payload.periodKey,
      },
    },
    create: {
      userId,
      periodType: payload.periodType,
      periodKey: payload.periodKey,
      accountId: payload.accountId ?? null,
      summary: payload.summary ?? '',
      winsHighlights: payload.winsHighlights ?? '',
      mistakesToFix: payload.mistakesToFix ?? '',
      actionItems: payload.actionItems ?? [],
      processGrade: payload.processGrade ?? '',
      statsSnapshot: computed.stats,
    },
    update: {
      accountId: payload.accountId ?? null,
      summary: payload.summary ?? '',
      winsHighlights: payload.winsHighlights ?? '',
      mistakesToFix: payload.mistakesToFix ?? '',
      actionItems: payload.actionItems ?? [],
      processGrade: payload.processGrade ?? '',
      statsSnapshot: computed.stats,
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['periodic-reviews'], ['notebook']] });
  return { review: saved, stats: computed.stats };
}

// ---------------------------------------------------------------------------
// 7. Global Journal Search (Cmd+K Palette)
// ---------------------------------------------------------------------------
export async function searchJournal(userId, rawQuery) {
  const q = String(rawQuery || '').trim();
  if (q.length < 2) {
    return { trades: [], notebookEntries: [], strategies: [], periodicReviews: [], accounts: [] };
  }

  const [trades, notebookEntries, strategies, periodicReviews, accounts] = await Promise.all([
    prisma.trade.findMany({
      where: {
        account: { userId },
        OR: [
          { symbol: { contains: q, mode: 'insensitive' } },
          { notes: { contains: q, mode: 'insensitive' } },
          { tradeId: { contains: q, mode: 'insensitive' } },
          { externalBrokerId: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        accountId: true,
        date: true,
        symbol: true,
        direction: true,
        pnl: true,
        commission: true,
        notes: true,
        account: { select: { name: true, type: true } },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 10,
    }),
    prisma.dailyNotebookEntry.findMany({
      where: {
        userId,
        OR: [
          { morningPlan: { contains: q, mode: 'insensitive' } },
          { eodReview: { contains: q, mode: 'insensitive' } },
          { lessons: { contains: q, mode: 'insensitive' } },
          { bias: { contains: q, mode: 'insensitive' } },
          { date: { contains: q } },
        ],
      },
      select: { date: true, bias: true, morningPlan: true, eodReview: true, lessons: true },
      orderBy: { date: 'desc' },
      take: 8,
    }),
    prisma.strategy.findMany({
      where: {
        userId,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: { id: true, name: true, color: true, status: true },
      take: 6,
    }),
    prisma.periodicReview.findMany({
      where: {
        userId,
        OR: [
          { periodKey: { contains: q, mode: 'insensitive' } },
          { summary: { contains: q, mode: 'insensitive' } },
          { winsHighlights: { contains: q, mode: 'insensitive' } },
          { mistakesToFix: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: { id: true, periodType: true, periodKey: true, processGrade: true, summary: true },
      orderBy: { periodKey: 'desc' },
      take: 6,
    }),
    prisma.account.findMany({
      where: { userId, name: { contains: q, mode: 'insensitive' } },
      select: { id: true, name: true, type: true, balance: true, currency: true },
      take: 6,
    }),
  ]);

  return { trades, notebookEntries, strategies, periodicReviews, accounts };
}

// ---------------------------------------------------------------------------
// 8. Cross-Device Chart Drawings
// ---------------------------------------------------------------------------
export async function getChartDrawings(userId, rawSymbol) {
  const symbol = String(rawSymbol || '').trim().toUpperCase();
  if (!symbol) throw new HttpError(400, 'Symbol is required');
  const row = await prisma.userChartDrawing.findUnique({
    where: { userId_symbol: { userId, symbol } },
  });
  return {
    symbol,
    drawings: Array.isArray(row?.drawings) ? row.drawings : [],
    updatedAt: row?.updatedAt ?? null,
  };
}

export async function upsertChartDrawings(userId, rawSymbol, drawings) {
  const symbol = String(rawSymbol || '').trim().toUpperCase();
  if (!symbol || symbol.length > 32) throw new HttpError(400, 'Invalid symbol');

  const row = await prisma.userChartDrawing.upsert({
    where: { userId_symbol: { userId, symbol } },
    create: { userId, symbol, drawings },
    update: { drawings },
  });
  return {
    symbol,
    drawings: Array.isArray(row.drawings) ? row.drawings : [],
    updatedAt: row.updatedAt,
  };
}
