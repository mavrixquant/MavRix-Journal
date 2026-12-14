import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import {
  isPortfolioAccountId,
  getPortfolioAccountType,
  computeKillzoneStatus,
  computeSessionLevelsFromBars,
  findNewsBlackoutMatches,
  classifyMarketRegimeFromBars,
  computeRegimePerformanceBreakdown,
  computeCurrencyStrength,
  computeCorrelationMatrix,
  simulateCounterfactualEquity,
  computeOptimalStopTarget,
  computeStrategyDrift,
  detectTiltPatterns,
} from '@mavrix/shared';
import { normalizeChartSymbolCandidates } from './proFeatures.service.js';

async function loadScopedTrades(userId, accountId) {
  let accountIds;
  if (accountId && isPortfolioAccountId(accountId)) {
    const targetType = getPortfolioAccountType(accountId);
    const accs = await prisma.account.findMany({ where: { userId, type: targetType }, select: { id: true } });
    accountIds = accs.map((a) => a.id);
  } else if (accountId) {
    const acc = await prisma.account.findFirst({ where: { id: accountId, userId }, select: { id: true } });
    if (!acc) throw new HttpError(404, 'Account not found');
    accountIds = [acc.id];
  } else {
    const accs = await prisma.account.findMany({ where: { userId, type: { not: 'Backtest' } }, select: { id: true } });
    accountIds = accs.map((a) => a.id);
  }

  if (accountIds.length === 0) return [];
  return prisma.trade.findMany({
    where: { accountId: { in: accountIds } },
    orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
    take: 5000,
  });
}

// 1. Killzones & Custom User Killzones
export async function getKillzonesForUser(userId) {
  const custom = await prisma.userKillzone.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });
  return {
    ...computeKillzoneStatus(Date.now(), custom),
    customKillzones: custom,
  };
}

export async function createUserKillzone(userId, payload) {
  const count = await prisma.userKillzone.count({ where: { userId } });
  if (count >= 12) throw new HttpError(400, 'Maximum 12 custom killzones allowed');
  return prisma.userKillzone.create({
    data: {
      userId,
      name: payload.name,
      startMin: payload.startMin,
      endMin: payload.endMin,
      category: payload.category || 'custom',
      note: payload.note || '',
    },
  });
}

export async function deleteUserKillzone(userId, id) {
  const existing = await prisma.userKillzone.findFirst({ where: { id, userId } });
  if (!existing) throw new HttpError(404, 'Custom killzone not found');
  await prisma.userKillzone.delete({ where: { id } });
  return { ok: true };
}

// 2. News Blackout Shield & Historical News-Day Performance
export async function getNewsAudit(userId, { accountId, windowMin = 15, isPro = false } = {}) {
  const now = new Date();
  const nextHorizon = new Date(now.getTime() + 48 * 3600_000);

  const upcomingHigh = await prisma.economicEvent.findMany({
    where: {
      impact: 'high',
      dateTimeUtc: { gte: new Date(now.getTime() - 30 * 60_000), lte: nextHorizon },
    },
    orderBy: { dateTimeUtc: 'asc' },
    take: 10,
  });

  const mappedUpcoming = upcomingHigh.map((e) => ({
    id: e.id,
    title: e.event,
    currency: e.currency,
    date: e.date,
    timeUtc: e.timeUtc,
    dateTimeUtc: e.dateTimeUtc,
    minutesAway: Math.round((new Date(e.dateTimeUtc).getTime() - now.getTime()) / 60_000),
    forecast: e.forecast,
    previous: e.previous,
  }));

  let forensics = null;
  if (isPro) {
    const trades = await loadScopedTrades(userId, accountId);
    const dates = [...new Set(trades.map((t) => t.date).filter(Boolean))];
    const events = dates.length
      ? await prisma.economicEvent.findMany({
          where: { impact: 'high', date: { in: dates } },
        })
      : [];
    const normalizedEvents = events.map((e) => ({
      id: e.id,
      date: e.date,
      time: e.timeUtc,
      timestamp: e.dateTimeUtc,
      impact: e.impact,
      title: e.event,
      currency: e.currency,
    }));
    forensics = findNewsBlackoutMatches(trades, normalizedEvents, Math.max(5, Math.min(60, Number(windowMin) || 15)));
  }

  return {
    upcomingHighImpact: mappedUpcoming,
    nextBlackoutEvent: mappedUpcoming.find((e) => e.minutesAway >= -15) || null,
    forensics,
  };
}

// 3. Auto ORB / IB / ONH-ONL / PDH-PDL / Value Area from cached MarketBar
export async function getSessionLevels(rawSymbol = 'NQ', orbMinutes = 15) {
  const candidates = normalizeChartSymbolCandidates(rawSymbol);
  if (candidates.length === 0) throw new HttpError(400, 'Symbol is required');

  let rows = [];
  let usedSymbol = null;
  const from = new Date(Date.now() - 10 * 86_400_000);

  for (const sym of candidates) {
    for (const iv of ['5m', '15m', '1h']) {
      const found = await prisma.marketBar.findMany({
        where: { symbol: sym, interval: iv, time: { gte: from } },
        orderBy: { time: 'asc' },
        take: 1500,
      });
      if (found.length >= 10) {
        rows = found;
        usedSymbol = sym;
        break;
      }
    }
    if (rows.length > 0) break;
  }

  const bars = rows.map((b) => ({
    time: Math.floor(b.time.getTime() / 1000),
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    volume: b.volume,
  }));

  const levels = computeSessionLevelsFromBars(bars, { orbMinutes });
  return {
    requestedSymbol: rawSymbol,
    usedSymbol,
    hasData: Boolean(levels),
    levels,
  };
}

// 4. Volatility & Market Regime Performance
export async function getRegimeBreakdown(userId, { accountId } = {}) {
  const trades = await loadScopedTrades(userId, accountId);
  const symbols = [...new Set(trades.map((t) => normalizeChartSymbolCandidates(t.symbol)[0]).filter(Boolean))].slice(0, 6);
  const dayRegimeMap = {};

  if (symbols.length > 0) {
    const dates = trades.map((t) => t.date).filter(Boolean).sort();
    if (dates.length > 0) {
      const from = new Date(`${dates[0]}T00:00:00Z`);
      const to = new Date(`${dates[dates.length - 1]}T23:59:59Z`);
      const bars = await prisma.marketBar.findMany({
        where: { symbol: symbols[0], interval: '1h', time: { gte: from, lte: to } },
        orderBy: { time: 'asc' },
        take: 2500,
      });
      const byDay = new Map();
      for (const b of bars) {
        const d = b.time.toISOString().slice(0, 10);
        if (!byDay.has(d)) byDay.set(d, []);
        byDay.get(d).push(b);
      }
      for (const [d, dayBars] of byDay.entries()) {
        dayRegimeMap[d] = classifyMarketRegimeFromBars(dayBars).regime;
      }
    }
  }

  return {
    regimes: computeRegimePerformanceBreakdown(trades, dayRegimeMap),
    tradeCount: trades.length,
  };
}

// 5. Currency Strength & Cross-Asset Correlation Matrix
const DEFAULT_CORR_SYMBOLS = ['NQ', 'ES', 'YM', 'CL', 'GC', 'EURUSD', 'GBPUSD', 'USDJPY'];

export async function getMacroCorrelations(symbols = DEFAULT_CORR_SYMBOLS, lookbackDays = 60) {
  const cleanSyms = (Array.isArray(symbols) ? symbols : DEFAULT_CORR_SYMBOLS)
    .map((s) => String(s || '').trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 12);

  const from = new Date(Date.now() - Math.max(14, Math.min(365, Number(lookbackDays) || 60)) * 86_400_000);
  const seriesMap = {};
  const pairChanges = [];

  for (const sym of cleanSyms) {
    const candidates = normalizeChartSymbolCandidates(sym);
    let bars = [];
    for (const c of candidates) {
      bars = await prisma.marketBar.findMany({
        where: { symbol: c, interval: '1d', time: { gte: from } },
        orderBy: { time: 'asc' },
        take: 180,
      });
      if (bars.length >= 5) break;
    }
    if (bars.length >= 5) {
      seriesMap[sym] = bars.map((b) => b.close);
      const last = bars[bars.length - 1].close;
      const prev = bars[bars.length - 2].close;
      if (/^[A-Z]{6}$/.test(sym) && prev > 0) {
        pairChanges.push({ pair: sym, changePct: ((last - prev) / prev) * 100 });
      }
    }
  }

  return {
    symbolsAvailable: Object.keys(seriesMap),
    correlation: computeCorrelationMatrix(seriesMap),
    currencyStrength: computeCurrencyStrength(pairChanges),
  };
}

// 6. What-If Counterfactual Equity Lab
export async function runWhatIfSimulation(userId, { accountId, rules } = {}) {
  const trades = await loadScopedTrades(userId, accountId);
  return simulateCounterfactualEquity(trades, rules);
}

// 7. Optimal Stop & Target Matrix
export async function runOptimalStopTarget(userId, { accountId } = {}) {
  const trades = await loadScopedTrades(userId, accountId);
  return computeOptimalStopTarget(trades);
}

// 8. Live vs Backtest Strategy Drift
export async function runStrategyDrift(userId) {
  const [accounts, strategies] = await Promise.all([
    prisma.account.findMany({ where: { userId }, select: { id: true, type: true } }),
    prisma.strategy.findMany({ where: { userId }, select: { id: true, name: true, color: true } }),
  ]);
  const liveIds = accounts.filter((a) => a.type === 'Live' || a.type === 'Demo').map((a) => a.id);
  const btIds = accounts.filter((a) => a.type === 'Backtest').map((a) => a.id);

  const [liveTrades, backtestTrades] = await Promise.all([
    liveIds.length ? prisma.trade.findMany({ where: { accountId: { in: liveIds } }, take: 5000 }) : [],
    btIds.length ? prisma.trade.findMany({ where: { accountId: { in: btIds } }, take: 5000 }) : [],
  ]);

  return computeStrategyDrift(liveTrades, backtestTrades, strategies);
}

// 9. Automated Tilt Forensics
export async function runTiltForensics(userId, { accountId } = {}) {
  const trades = await loadScopedTrades(userId, accountId);
  return detectTiltPatterns(trades);
}
