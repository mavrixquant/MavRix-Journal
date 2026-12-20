import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import {
  computeBacktestPnl,
  computeOvernightSwap,
  getAssetSpec,
  BACKTEST_INTERVAL_MAX_DAYS,
} from '@mavrix/shared';

async function validateFillAgainstBars({
  symbol,
  side,
  stopLoss,
  takeProfit,
  exitTime,
  exitPrice,
  interval,
}) {
  if (!exitTime || !exitPrice) return null;

  const exitDt = new Date(exitTime);
  const oneBarMs = getIntervalMs(interval);
  const from = new Date(exitDt.getTime() - oneBarMs * 2);
  const to = new Date(exitDt.getTime() + oneBarMs * 2);

  const bars = await prisma.marketBar.findMany({
    where: {
      symbol: symbol.toUpperCase(),
      interval,
      time: { gte: from, lte: to },
    },
    orderBy: { time: 'asc' },
    take: 10,
  });

  if (bars.length === 0) {
    console.warn(`[validateFill] No bars for ${symbol} ${interval} at ${exitTime}`);
    return { validated: false, reason: 'no_data', exitPrice };
  }

  const exitBar =
    bars.find((b) => b.time <= exitDt && b.time.getTime() + oneBarMs >= exitDt.getTime()) ||
    bars[bars.length - 1];

  const long = side === 'long';
  const sl = Number(stopLoss) || null;
  const tp = Number(takeProfit) || null;

  let expectedPrice = exitPrice;
  let expectedReason = null;

  const slHit = sl != null && (long ? exitBar.low <= sl : exitBar.high >= sl);
  const tpHit = tp != null && (long ? exitBar.high >= tp : exitBar.low <= tp);

  if (slHit) {
    const gap = long ? exitBar.open < sl : exitBar.open > sl;
    expectedPrice = gap ? exitBar.open : sl;
    expectedReason = 'sl_validated';
  } else if (tpHit) {
    const gap = long ? exitBar.open > tp : exitBar.open < tp;
    expectedPrice = gap ? exitBar.open : tp;
    expectedReason = 'tp_validated';
  }

  const tick = getTickSize(symbol, interval);
  const deviation = Math.abs(exitPrice - expectedPrice);

  if (expectedReason === 'sl_validated' || expectedReason === 'tp_validated') {
    if (deviation > tick * 20) {
      console.warn(
        `[validateFill] ${symbol} exit price ${exitPrice} deviates ${deviation} from expected ${expectedPrice} (${expectedReason})`,
      );
      return {
        validated: false,
        reason: 'price_deviation',
        expectedPrice,
        actualPrice: exitPrice,
        deviation,
      };
    }
    return {
      validated: true,
      reason: expectedReason,
      exitPrice: deviation <= tick * 5 ? exitPrice : expectedPrice,
    };
  }

  return { validated: true, reason: 'manual', exitPrice };
}

function getIntervalMs(interval) {
  const map = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 };
  return map[interval] || 300_000;
}

function getTickSize(symbol, interval) {
  try {
    const spec = getAssetSpec(symbol);
    const base = Number(spec.tickSize) || 0.01;
    const mult = interval === '1d' ? 10 : interval === '4h' ? 5 : interval === '1h' ? 3 : 1;
    return base * mult;
  } catch {
    return 0.01;
  }
}

const notify = (userId) =>
  broadcastToUser(userId, 'invalidate', { keys: [['backtest-sessions']] });

/* ───────────────────────────── serializers ───────────────────────────── */

const serializeTrade = (t) => ({
  id: t.id,
  sessionId: t.sessionId,
  tradeId: t.tradeId,
  symbol: t.symbol,
  side: t.side,
  entryTime: t.entryTime,
  entryPrice: t.entryPrice,
  exitTime: t.exitTime,
  exitPrice: t.exitPrice,
  quantity: t.quantity,
  originalQuantity: t.originalQuantity ?? t.quantity,
  pnl: t.pnl,
  realizedPartialPnl: t.realizedPartialPnl ?? 0,
  swapAccrued: t.swapAccrued ?? 0,
  slippageCost: t.slippageCost ?? 0,
  breakevenR: t.breakevenR ?? null,
  breakevenTriggered: !!t.breakevenTriggered,
  trailingStopPoints: t.trailingStopPoints ?? null,
  peakPrice: t.peakPrice ?? null,
  legs: Array.isArray(t.legs) ? t.legs : [],
  simulationMeta: t.simulationMeta && typeof t.simulationMeta === 'object' ? t.simulationMeta : {},
  slPoints: t.slPoints,
  stopLoss: t.stopLoss,
  takeProfit: t.takeProfit,
  commission: t.commission,
  exitReason: t.exitReason,
  orderType: t.orderType,
  orderPrice: t.orderPrice,
  filledAt: t.filledAt,
  strategyId: t.strategyId,
  strategy: t.strategy
    ? { id: t.strategy.id, name: t.strategy.name, color: t.strategy.color }
    : null,
  notes: t.notes,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
  idempotencyKey: t.idempotencyKey ?? undefined,
});

const EMPTY_AGG = { tradesCount: 0, openCount: 0, pendingCount: 0, netPnl: 0 };

const serializeSession = (s, agg = EMPTY_AGG) => ({
  id: s.id,
  name: s.name,
  type: s.type,
  currency: s.currency,
  startingBalance: s.startingBalance,
  fromDate: s.fromDate,
  toDate: s.toDate,
  instruments: s.instruments,
  interval: s.interval,
  status: s.status,
  propFirmConfig: s.propFirmConfig && typeof s.propFirmConfig === 'object' ? s.propFirmConfig : null,
  simulationConfig: s.simulationConfig && typeof s.simulationConfig === 'object' ? s.simulationConfig : {},
  replayTime: s.replayTime,
  createdAt: s.createdAt,
  updatedAt: s.updatedAt,
  tradesCount: agg.tradesCount,
  openCount: agg.openCount,
  pendingCount: agg.pendingCount,
  netPnl: agg.netPnl,
  currentBalance: +(s.startingBalance + agg.netPnl).toFixed(2),
});

const PENDING = { orderType: { not: 'market' }, filledAt: null };

async function aggregateFor(sessionIds) {
  const map = new Map();
  if (sessionIds.length === 0) return map;

  const [all, open, pending] = await Promise.all([
    prisma.backtestTrade.groupBy({
      by: ['sessionId'],
      where: { sessionId: { in: sessionIds } },
      _count: { _all: true },
      _sum: { pnl: true, realizedPartialPnl: true, swapAccrued: true, commission: true },
    }),
    prisma.backtestTrade.groupBy({
      by: ['sessionId'],
      where: { sessionId: { in: sessionIds }, exitTime: null, NOT: PENDING },
      _count: { _all: true },
    }),
    prisma.backtestTrade.groupBy({
      by: ['sessionId'],
      where: { sessionId: { in: sessionIds }, exitTime: null, ...PENDING },
      _count: { _all: true },
    }),
  ]);

  for (const g of all) {
    const gross = (g._sum.pnl || 0) + (g._sum.realizedPartialPnl || 0) + (g._sum.swapAccrued || 0);
    map.set(g.sessionId, {
      tradesCount: g._count._all,
      openCount: 0,
      pendingCount: 0,
      netPnl: +(gross - (g._sum.commission || 0)).toFixed(2),
    });
  }
  for (const g of open) {
    const cur = map.get(g.sessionId);
    if (cur) cur.openCount = g._count._all;
  }
  for (const g of pending) {
    const cur = map.get(g.sessionId);
    if (cur) cur.pendingCount = g._count._all;
  }
  return map;
}

/* ───────────────────────────── ownership ───────────────────────────── */

async function requireSession(userId, id) {
  const s = await prisma.backtestSession.findFirst({ where: { id, userId } });
  if (!s) throw new HttpError(404, 'Session not found');
  return s;
}

async function requireStrategy(userId, strategyId) {
  if (!strategyId) return;
  const s = await prisma.strategy.findFirst({
    where: { id: strategyId, userId },
    select: { id: true },
  });
  if (!s) throw new HttpError(404, 'Strategy not found');
}

const dupName = (name) => `A session named "${name}" already exists.`;

/* ──────────────────────────── data availability ──────────────────────────── */

const dayOf = (d) => new Date(d).toISOString().slice(0, 10);

export async function getAvailability() {
  const rows = await prisma.marketBarCoverage.findMany({
    select: { symbol: true, interval: true, fromTime: true, toTime: true },
    orderBy: [{ symbol: 'asc' }, { interval: 'asc' }],
  });
  return rows
    .filter((r) => r.fromTime && r.toTime && r.toTime > r.fromTime)
    .map((r) => ({ symbol: r.symbol, interval: r.interval, from: dayOf(r.fromTime), to: dayOf(r.toTime) }));
}

async function assertDataAvailable({ instruments, interval, fromDate, toDate }) {
  const rows = await prisma.marketBarCoverage.findMany({
    where: { symbol: { in: instruments }, interval },
    select: { symbol: true, fromTime: true, toTime: true },
  });
  const bySym = new Map(rows.map((r) => [r.symbol, r]));
  for (const sym of instruments) {
    const c = bySym.get(sym);
    if (!c || !c.fromTime || !c.toTime) {
      throw new HttpError(400, `No ${interval} data is available for ${sym}.`);
    }
    if (fromDate < dayOf(c.fromTime) || toDate > dayOf(c.toTime)) {
      throw new HttpError(
        400,
        `${sym} ${interval} data is only available from ${dayOf(c.fromTime)} to ${dayOf(c.toTime)}.`,
      );
    }
  }
}

/* ───────────────────────────── sessions ───────────────────────────── */

export async function listSessions(userId, { status } = {}) {
  const where = { userId };
  if (status) where.status = status;
  const rows = await prisma.backtestSession.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
  });
  const agg = await aggregateFor(rows.map((r) => r.id));
  return rows.map((r) => serializeSession(r, agg.get(r.id)));
}

export async function getSession(userId, id) {
  const s = await requireSession(userId, id);
  const agg = await aggregateFor([s.id]);
  return serializeSession(s, agg.get(s.id));
}

export async function createSession(userId, data) {
  await assertDataAvailable(data);
  try {
    const s = await prisma.backtestSession.create({
      data: {
        userId,
        name: data.name,
        type: data.type,
        currency: data.currency.toUpperCase(),
        startingBalance: data.startingBalance,
        fromDate: data.fromDate,
        toDate: data.toDate,
        instruments: data.instruments,
        interval: data.interval,
        propFirmConfig: data.type === 'prop' ? data.propFirmConfig : undefined,
        simulationConfig: data.simulationConfig || {},
        replayTime: null,
      },
    });
    notify(userId);
    return serializeSession(s);
  } catch (err) {
    if (err.code === 'P2002') throw new HttpError(409, dupName(data.name));
    throw err;
  }
}

const LOCKED_WHEN_TRADES = [
  'type', 'currency', 'startingBalance', 'fromDate', 'toDate', 'instruments', 'interval', 'propFirmConfig',
];

export async function updateSession(userId, id, patch) {
  const existing = await requireSession(userId, id);

  const data = {};
  for (const k of ['name', 'status', 'replayTime', 'simulationConfig', ...LOCKED_WHEN_TRADES]) {
    if (patch[k] !== undefined) data[k] = patch[k];
  }
  if (data.replayTime) data.replayTime = new Date(data.replayTime);
  if (data.currency) data.currency = data.currency.toUpperCase();
  if (Object.keys(data).length === 0) return getSession(userId, id);

  const touchesLocked = LOCKED_WHEN_TRADES.some((k) => data[k] !== undefined);
  if (touchesLocked) {
    const count = await prisma.backtestTrade.count({ where: { sessionId: id } });
    if (count > 0) {
      throw new HttpError(409, 'Setup can’t be changed once a session has trades.');
    }
    const merged = { ...existing, ...data };
    if (merged.fromDate > merged.toDate) throw new HttpError(400, 'End date must be after the start date');
    const max = BACKTEST_INTERVAL_MAX_DAYS[merged.interval];
    const days =
      Math.round(
        (Date.parse(`${merged.toDate}T00:00:00Z`) - Date.parse(`${merged.fromDate}T00:00:00Z`)) / 86400000,
      ) + 1;
    if (max && days > max) throw new HttpError(400, `${merged.interval} sessions can cover at most ${max} days`);
    if (merged.type === 'prop' && !merged.propFirmConfig) throw new HttpError(400, 'Prop firm rules are required');
    if (merged.type === 'standard') data.propFirmConfig = null;
  }

  try {
    const s = await prisma.backtestSession.update({ where: { id }, data });
    notify(userId);
    const agg = await aggregateFor([s.id]);
    return serializeSession(s, agg.get(s.id));
  } catch (err) {
    if (err.code === 'P2002') throw new HttpError(409, dupName(data.name));
    throw err;
  }
}

export async function deleteSession(userId, id) {
  await requireSession(userId, id);
  const { count } = await prisma.backtestTrade.deleteMany({ where: { sessionId: id } });
  await prisma.backtestSession.delete({ where: { id } });
  notify(userId);
  return { ok: true, deletedTrades: count };
}

export async function listSessionEvents(userId, sessionId) {
  const session = await requireSession(userId, sessionId);
  const rows = await prisma.economicEvent.findMany({
    where: {
      date: { gte: session.fromDate, lte: session.toDate },
      impact: { in: ['high', 'medium'] },
    },
    orderBy: { dateTimeUtc: 'asc' },
    take: 600,
  });
  return rows.map((e) => ({
    id: e.id,
    date: e.date,
    timeUtc: e.timeUtc,
    dateTimeUtc: e.dateTimeUtc,
    utcSec: Math.floor(e.dateTimeUtc.getTime() / 1000),
    currency: e.currency,
    countryCode: e.countryCode,
    event: e.event,
    impact: e.impact,
    actual: e.actual,
    forecast: e.forecast,
    previous: e.previous,
  }));
}

/* ───────────────────────────── trades ───────────────────────────── */

export async function listTrades(userId, sessionId) {
  await requireSession(userId, sessionId);
  const rows = await prisma.backtestTrade.findMany({
    where: { sessionId },
    orderBy: [{ entryTime: 'asc' }, { createdAt: 'asc' }],
    include: { strategy: true },
  });
  return rows.map(serializeTrade);
}

function assertWritable(session) {
  if (session.status !== 'active') {
    throw new HttpError(409, `This session is ${session.status}. Reopen it to change trades.`);
  }
}

const slPointsFrom = (entry, stop) =>
  stop != null && Number.isFinite(stop) ? +Math.abs(entry - stop).toFixed(6) : null;

function assertBrackets({ side, entryPrice, stopLoss, takeProfit }) {
  const long = side === 'long';
  if (stopLoss != null && (long ? stopLoss >= entryPrice : stopLoss <= entryPrice)) {
    throw new HttpError(400, `Stop loss must be ${long ? 'below' : 'above'} the entry price`);
  }
  if (takeProfit != null && (long ? takeProfit <= entryPrice : takeProfit >= entryPrice)) {
    throw new HttpError(400, `Take profit must be ${long ? 'above' : 'below'} the entry price`);
  }
}

let warnedMissingIdempotencyColumn = false;

function isMissingIdempotencyColumnError(err) {
  if (!err || err.code !== 'P2022') return false;
  const col = String(err.meta?.column || '');
  const msg = String(err.message || '');
  return col.includes('idempotencyKey') || msg.includes('idempotencyKey');
}

function warnMissingIdempotencyColumnOnce() {
  if (warnedMissingIdempotencyColumn) return;
  warnedMissingIdempotencyColumn = true;
  console.warn(
    '[backtest] backtest_trades.idempotencyKey column is missing in DB; continuing without idempotency persistence until migration runs.',
  );
}

// Used only when PostgreSQL lacks backtest_trades.idempotencyKey so Prisma's
// RETURNING clause does not re-trigger P2022.
const TRADE_FALLBACK_SELECT_NO_IDEM = {
  id: true,
  sessionId: true,
  tradeId: true,
  symbol: true,
  side: true,
  entryTime: true,
  entryPrice: true,
  exitTime: true,
  exitPrice: true,
  quantity: true,
  originalQuantity: true,
  pnl: true,
  realizedPartialPnl: true,
  slPoints: true,
  takeProfit: true,
  stopLoss: true,
  commission: true,
  swapAccrued: true,
  slippageCost: true,
  breakevenR: true,
  breakevenTriggered: true,
  trailingStopPoints: true,
  peakPrice: true,
  legs: true,
  simulationMeta: true,
  exitReason: true,
  orderType: true,
  orderPrice: true,
  filledAt: true,
  strategyId: true,
  strategy: { select: { id: true, name: true, color: true } },
  notes: true,
  createdAt: true,
  updatedAt: true,
};

export function resetBacktestFallbackWarningsForTests() {
  warnedMissingIdempotencyColumn = false;
}

export async function createTrade(userId, sessionId, data) {
  const session = await requireSession(userId, sessionId);
  assertWritable(session);

  if (!session.instruments.includes(data.symbol)) {
    throw new HttpError(400, `${data.symbol} is not part of this session`);
  }
  const cfg = session.propFirmConfig;
  if (session.type === 'prop' && cfg?.maxPositionSize && data.quantity > cfg.maxPositionSize) {
    throw new HttpError(400, `Max position size is ${cfg.maxPositionSize}`);
  }
  await requireStrategy(userId, data.strategyId);

  const stopLoss = data.stopLoss ?? null;
  const takeProfit = data.takeProfit ?? null;
  assertBrackets({ side: data.side, entryPrice: data.entryPrice, stopLoss, takeProfit });

  // Check idempotency BEFORE the active-position guard so retried submissions
  // return the original trade instead of failing with a 409 conflict.
  let canUseIdempotencyColumn = true;
  if (data.idempotencyKey) {
    try {
      const existing = await prisma.backtestTrade.findFirst({
        where: { sessionId, idempotencyKey: data.idempotencyKey },
        select: { id: true },
      });
      if (existing) {
        const t = await prisma.backtestTrade.findUnique({
          where: { id: existing.id },
          include: { strategy: true },
        });
        return serializeTrade(t);
      }
    } catch (err) {
      if (isMissingIdempotencyColumnError(err)) {
        canUseIdempotencyColumn = false;
        warnMissingIdempotencyColumnOnce();
      } else {
        throw err;
      }
    }
  }

  const active = await prisma.backtestTrade.findFirst({
    where: { sessionId, symbol: data.symbol, exitTime: null },
    select: { orderType: true, filledAt: true },
  });
  if (active) {
    const pending = active.orderType !== 'market' && !active.filledAt;
    throw new HttpError(
      409,
      pending
        ? `You already have a pending ${data.symbol} order. Cancel it first.`
        : `You already have an open ${data.symbol} position. Use Scale In or close it first.`,
    );
  }
  const orderType = data.orderType || 'market';
  const pendingOrder = orderType !== 'market';

  const sim = session.simulationConfig && typeof session.simulationConfig === 'object' ? session.simulationConfig : {};
  const defaultComm = Number(sim.commissionPerUnit) > 0 ? +(Number(sim.commissionPerUnit) * data.quantity).toFixed(2) : null;
  const initComm = data.commission ?? defaultComm;

  const baseData = {
    sessionId,
    tradeId: data.tradeId || `bt_${randomUUID()}`,
    symbol: data.symbol,
    side: data.side,
    entryTime: new Date(data.entryTime),
    entryPrice: data.entryPrice,
    orderType,
    orderPrice: pendingOrder ? data.entryPrice : null,
    filledAt: pendingOrder ? null : new Date(data.entryTime),
    quantity: data.quantity,
    originalQuantity: data.quantity,
    stopLoss,
    takeProfit,
    slPoints: slPointsFrom(data.entryPrice, stopLoss),
    breakevenR: data.breakevenR ?? null,
    trailingStopPoints: data.trailingStopPoints ?? null,
    peakPrice: pendingOrder ? null : data.entryPrice,
    commission: initComm,
    legs: [
      {
        id: randomUUID(),
        action: pendingOrder ? 'placed' : 'open',
        qty: data.quantity,
        price: data.entryPrice,
        time: data.entryTime,
        commission: initComm || 0,
      },
    ],
    strategyId: data.strategyId ?? null,
    notes: data.notes ?? '',
    pnl: 0,
  };

  try {
    let t;
    if (canUseIdempotencyColumn) {
      try {
        t = await prisma.backtestTrade.create({
          data: {
            ...baseData,
            idempotencyKey: data.idempotencyKey ?? undefined,
          },
          include: { strategy: true },
        });
      } catch (err) {
        if (!isMissingIdempotencyColumnError(err)) throw err;
        warnMissingIdempotencyColumnOnce();
        t = await prisma.backtestTrade.create({
          data: baseData,
          select: TRADE_FALLBACK_SELECT_NO_IDEM,
        });
      }
    } else {
      t = await prisma.backtestTrade.create({
        data: baseData,
        select: TRADE_FALLBACK_SELECT_NO_IDEM,
      });
    }
    await prisma.backtestSession.update({ where: { id: sessionId }, data: { updatedAt: new Date() } });
    notify(userId);
    return serializeTrade(t);
  } catch (err) {
    if (err.code === 'P2002') throw new HttpError(409, 'Trade already exists');
    throw err;
  }
}

export async function scaleInTrade(userId, sessionId, tradeId, { addQuantity, price, time, commission }) {
  const session = await requireSession(userId, sessionId);
  assertWritable(session);

  const trade = await prisma.backtestTrade.findFirst({ where: { sessionId, tradeId } });
  if (!trade) throw new HttpError(404, 'Trade not found');
  if (trade.exitTime) throw new HttpError(409, 'Cannot scale into a closed trade.');
  if (trade.orderType !== 'market' && !trade.filledAt) {
    throw new HttpError(409, 'Cannot scale into a pending order before it fills.');
  }

  const nextQty = +(trade.quantity + addQuantity).toFixed(6);
  const cfg = session.propFirmConfig;
  if (session.type === 'prop' && cfg?.maxPositionSize && nextQty > cfg.maxPositionSize) {
    throw new HttpError(400, `Max position size is ${cfg.maxPositionSize}`);
  }

  const avgEntry = +(((trade.entryPrice * trade.quantity) + (price * addQuantity)) / nextQty).toFixed(6);
  const sim = session.simulationConfig && typeof session.simulationConfig === 'object' ? session.simulationConfig : {};
  const addedComm = commission ?? (Number(sim.commissionPerUnit) > 0 ? +(Number(sim.commissionPerUnit) * addQuantity).toFixed(2) : 0);
  const nextComm = +((trade.commission || 0) + addedComm).toFixed(2);
  const existingLegs = Array.isArray(trade.legs) ? trade.legs : [];

  const updated = await prisma.backtestTrade.update({
    where: { id: trade.id },
    data: {
      originalQuantity: trade.originalQuantity ?? trade.quantity,
      quantity: nextQty,
      entryPrice: avgEntry,
      slPoints: slPointsFrom(avgEntry, trade.stopLoss),
      commission: nextComm > 0 ? nextComm : trade.commission,
      legs: [
        ...existingLegs,
        {
          id: randomUUID(),
          action: 'scale_in',
          qty: addQuantity,
          price,
          time,
          avgAfter: avgEntry,
          commission: addedComm,
        },
      ],
    },
    include: { strategy: true },
  });

  await prisma.backtestSession.update({ where: { id: sessionId }, data: { updatedAt: new Date() } });
  notify(userId);
  return serializeTrade(updated);
}

export async function partialCloseTrade(userId, sessionId, tradeId, { closeQuantity, price, time, reason = 'partial' }) {
  const session = await requireSession(userId, sessionId);
  assertWritable(session);

  const trade = await prisma.backtestTrade.findFirst({ where: { sessionId, tradeId } });
  if (!trade) throw new HttpError(404, 'Trade not found');
  if (trade.exitTime) throw new HttpError(409, 'Trade is already closed.');
  if (trade.orderType !== 'market' && !trade.filledAt) {
    throw new HttpError(409, 'Pending order cannot be partially closed.');
  }

  if (closeQuantity >= trade.quantity - 1e-9) {
    return updateTrade(userId, sessionId, tradeId, {
      exitTime: time,
      exitPrice: price,
      exitReason: reason === 'partial' ? 'manual' : reason,
    });
  }

  const partialPnl = computeBacktestPnl({
    side: trade.side,
    entryPrice: trade.entryPrice,
    exitPrice: price,
    quantity: closeQuantity,
    symbol: trade.symbol,
  });

  const remainingQty = +(trade.quantity - closeQuantity).toFixed(6);
  const nextRealized = +((trade.realizedPartialPnl || 0) + partialPnl).toFixed(2);
  const existingLegs = Array.isArray(trade.legs) ? trade.legs : [];

  const updated = await prisma.backtestTrade.update({
    where: { id: trade.id },
    data: {
      originalQuantity: trade.originalQuantity ?? trade.quantity,
      quantity: remainingQty,
      realizedPartialPnl: nextRealized,
      legs: [
        ...existingLegs,
        {
          id: randomUUID(),
          action: 'partial_close',
          qty: closeQuantity,
          price,
          time,
          pnl: partialPnl,
          reason,
        },
      ],
    },
    include: { strategy: true },
  });

  await prisma.backtestSession.update({ where: { id: sessionId }, data: { updatedAt: new Date() } });
  notify(userId);
  return serializeTrade(updated);
}

export async function updateTrade(userId, sessionId, tradeId, patch) {
  const session = await requireSession(userId, sessionId);
  assertWritable(session);

  const trade = await prisma.backtestTrade.findFirst({ where: { sessionId, tradeId } });
  if (!trade) throw new HttpError(404, 'Trade not found');

  const isClosed = trade.exitTime != null;
  const isPending = !isClosed && trade.orderType !== 'market' && !trade.filledAt;
  const data = {};

  if (patch.fillTime !== undefined || patch.fillPrice !== undefined) {
    if (!isPending) throw new HttpError(409, 'This order is not pending.');
    if (patch.fillTime === undefined || patch.fillPrice === undefined) {
      throw new HttpError(400, 'fillTime and fillPrice are required together');
    }
    const fillTime = new Date(patch.fillTime);
    if (fillTime < trade.entryTime) throw new HttpError(400, 'Fill can’t be before the order was placed');
    data.entryTime = fillTime;
    data.entryPrice = patch.fillPrice;
    data.filledAt = fillTime;
    data.peakPrice = patch.fillPrice;
    data.slPoints = slPointsFrom(patch.fillPrice, trade.stopLoss);
  }

  if (patch.notes !== undefined) data.notes = patch.notes;
  if (patch.commission !== undefined) data.commission = patch.commission;
  if (patch.breakevenR !== undefined) data.breakevenR = patch.breakevenR;
  if (patch.breakevenTriggered !== undefined) data.breakevenTriggered = patch.breakevenTriggered;
  if (patch.trailingStopPoints !== undefined) data.trailingStopPoints = patch.trailingStopPoints;
  if (patch.peakPrice !== undefined) data.peakPrice = patch.peakPrice;
  if (patch.strategyId !== undefined) {
    await requireStrategy(userId, patch.strategyId);
    data.strategyId = patch.strategyId;
  }

  const wantsExit = patch.exitTime !== undefined || patch.exitPrice !== undefined;
  const wantsBrackets = patch.stopLoss !== undefined || patch.takeProfit !== undefined;

  if ((wantsExit || wantsBrackets) && isClosed) {
    throw new HttpError(409, 'This trade is already closed.');
  }
  if (wantsExit && isPending) throw new HttpError(409, 'Cancel the pending order instead of closing it.');

  if (wantsBrackets) {
    const effectiveEntry = data.entryPrice ?? trade.entryPrice;
    const stopLoss = patch.stopLoss !== undefined ? patch.stopLoss : trade.stopLoss;
    const takeProfit = patch.takeProfit !== undefined ? patch.takeProfit : trade.takeProfit;
    assertBrackets({ side: trade.side, entryPrice: effectiveEntry, stopLoss, takeProfit });
    data.stopLoss = stopLoss;
    data.takeProfit = takeProfit;
    data.slPoints = slPointsFrom(effectiveEntry, stopLoss);
  }

  if (wantsExit) {
    if (patch.exitTime === undefined || patch.exitPrice === undefined) {
      throw new HttpError(400, 'exitTime and exitPrice are required together');
    }
    const exitTime = new Date(patch.exitTime);
    if (exitTime < trade.entryTime) throw new HttpError(400, 'Exit can’t be before entry');

    const validation = await validateFillAgainstBars({
      symbol: trade.symbol,
      side: trade.side,
      stopLoss: data.stopLoss !== undefined ? data.stopLoss : trade.stopLoss,
      takeProfit: data.takeProfit !== undefined ? data.takeProfit : trade.takeProfit,
      exitTime: exitTime.toISOString(),
      exitPrice: patch.exitPrice,
      interval: session.interval,
    });

    if (validation && !validation.validated) {
      if (validation.reason === 'price_deviation') {
        throw new HttpError(
          400,
          `Exit price ${patch.exitPrice} differs from validated price ${validation.expectedPrice}`,
        );
      }
      if (validation.reason === 'no_data') {
        console.warn(`[validateFill] No data for ${trade.symbol}, allowing manual close`);
      }
    }

    const finalExitPrice = validation?.exitPrice ?? patch.exitPrice;
    const sim = session.simulationConfig && typeof session.simulationConfig === 'object' ? session.simulationConfig : {};
    const swap = computeOvernightSwap({
      side: trade.side,
      quantity: trade.quantity,
      entryTime: trade.entryTime.toISOString(),
      exitTime: exitTime.toISOString(),
      swapLongPerDay: sim.swapLongPerDay,
      swapShortPerDay: sim.swapShortPerDay,
    });
    const finalLegPnl = computeBacktestPnl({
      side: trade.side,
      entryPrice: trade.entryPrice,
      exitPrice: finalExitPrice,
      quantity: trade.quantity,
      symbol: trade.symbol,
    });
    const existingLegs = Array.isArray(trade.legs) ? trade.legs : [];

    data.exitTime = exitTime;
    data.exitPrice = finalExitPrice;
    data.exitReason = patch.exitReason ?? 'manual';
    data.pnl = finalLegPnl;
    data.swapAccrued = swap;
    data.legs = [
      ...existingLegs,
      {
        id: randomUUID(),
        action: 'close',
        qty: trade.quantity,
        price: finalExitPrice,
        time: exitTime.toISOString(),
        pnl: finalLegPnl,
        reason: data.exitReason,
      },
    ];
  }

  if (Object.keys(data).length === 0) {
    const same = await prisma.backtestTrade.findFirst({ where: { id: trade.id }, include: { strategy: true } });
    return serializeTrade(same);
  }

  const t = await prisma.backtestTrade.update({
    where: { id: trade.id },
    data,
    include: { strategy: true },
  });
  await prisma.backtestSession.update({ where: { id: sessionId }, data: { updatedAt: new Date() } });
  notify(userId);
  return serializeTrade(t);
}

export async function deleteTrade(userId, sessionId, tradeId) {
  const session = await requireSession(userId, sessionId);
  assertWritable(session);
  const trade = await prisma.backtestTrade.findFirst({ where: { sessionId, tradeId }, select: { id: true } });
  if (!trade) throw new HttpError(404, 'Trade not found');
  await prisma.backtestTrade.delete({ where: { id: trade.id } });
  notify(userId);
  return { ok: true };
}
