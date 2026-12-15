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
import { get as cacheGet, set as cacheSet } from '../lib/marketData/cache.js';
import { getQuote as getYahooQuote, getBars as getYahooBars } from '../lib/marketData/yahooProvider.js';
import { getQuote as getBiquoteQuote, getBars as getBiquoteBars } from '../lib/marketData/biquoteProvider.js';
import {
  getLatestFxQuote as getFrankfurterQuote,
  getDailySeries as getFrankfurterDailySeries,
} from '../lib/marketData/frankfurterProvider.js';
import { BIQUOTE_SYMBOL_MAP } from '../lib/marketData/symbolMap.js';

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

let warnedMissingKillzones = false;

// 1. Killzones & Custom User Killzones
export async function getKillzonesForUser(userId) {
  let custom;
  try {
    custom = await prisma.userKillzone.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
  } catch (err) {
    if (err?.code === 'P2021') {
      if (!warnedMissingKillzones) {
        warnedMissingKillzones = true;
        console.warn('[quant] user_killzones table missing; serving built-in killzones only');
      }
      custom = [];
    } else {
      throw err;
    }
  }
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

// 5. Automated Live FX Currency Strength & Cross-Asset Correlation Matrix
const FX_BASKET_PAIRS = [
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'AUDUSD',
  'USDCAD',
  'USDCHF',
  'NZDUSD',
  'EURJPY',
  'GBPJPY',
  'EURGBP',
];

const DEFAULT_CORR_SYMBOLS = ['NQ', 'ES', 'YM', 'CL', 'GC', 'EURUSD', 'GBPUSD', 'USDJPY'];

const MACRO_YAHOO_ALIASES = {
  NQ: 'NQ=F',
  MNQ: 'MNQ=F',
  ES: 'ES=F',
  MES: 'MES=F',
  YM: 'YM=F',
  MYM: 'MYM=F',
  RTY: 'RTY=F',
  GC: 'GC=F',
  MGC: 'MGC=F',
  CL: 'CL=F',
  MCL: 'MCL=F',
  SI: 'SI=F',
  ZB: 'ZB=F',
  DXY: 'DX-Y.NYB',
  BTCUSD: 'BTC-USD',
  ETHUSD: 'ETH-USD',
  SOLUSD: 'SOL-USD',
  EURUSD: 'EURUSD=X',
  GBPUSD: 'GBPUSD=X',
  USDJPY: 'USDJPY=X',
  AUDUSD: 'AUDUSD=X',
  USDCAD: 'USDCAD=X',
  USDCHF: 'USDCHF=X',
  NZDUSD: 'NZDUSD=X',
  EURJPY: 'EURJPY=X',
  GBPJPY: 'GBPJPY=X',
  EURGBP: 'EURGBP=X',
  US100: '^NDX',
  US500: '^GSPC',
  SPY: 'SPY',
  QQQ: 'QQQ',
  IWM: 'IWM',
  DIA: 'DIA',
  GLD: 'GLD',
  USO: 'USO',
  NVDA: 'NVDA',
  AAPL: 'AAPL',
  TSLA: 'TSLA',
  MSFT: 'MSFT',
};

async function fetchLiveFxPairQuote(pair) {
  let quote;
  let provider = null;
  try {
    quote = await getBiquoteQuote(pair);
    if (quote && quote.price != null) provider = 'Biquote';
  } catch {
    quote = null;
  }

  if (!quote || quote.changePct == null) {
    try {
      const yq = await getYahooQuote(`${pair}=X`);
      if (yq && yq.price != null) {
        quote = yq;
        provider = 'Yahoo';
      }
    } catch {
      // ignore
    }
  }

  if (!quote || quote.changePct == null) {
    try {
      const fq = await getFrankfurterQuote(pair);
      if (fq && fq.price != null && fq.changePct != null) {
        quote = fq;
        provider = 'Frankfurter';
      }
    } catch {
      // ignore
    }
  }

  if (quote && Number.isFinite(Number(quote.changePct))) {
    return {
      pair,
      price: quote.price != null ? Number(quote.price) : null,
      changePct: Number(quote.changePct),
      provider,
    };
  }

  // Fallback to DB 1d MarketBar latest two closes
  try {
    const bars = await prisma.marketBar.findMany({
      where: { symbol: pair, interval: '1d' },
      orderBy: { time: 'desc' },
      take: 2,
    });
    if (bars.length >= 2 && bars[1].close > 0) {
      return {
        pair,
        price: Number(bars[0].close),
        changePct: Number((((bars[0].close - bars[1].close) / bars[1].close) * 100).toFixed(3)),
        provider: 'MarketBar',
      };
    }
  } catch {
    // ignore
  }

  return null;
}

export async function getLiveFxStrength({ forceRefresh = false } = {}) {
  const cacheKey = 'quant:fx-strength:v1';
  if (!forceRefresh) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  const results = await Promise.all(FX_BASKET_PAIRS.map((pair) => fetchLiveFxPairQuote(pair)));
  const pairs = results.filter(Boolean);
  const liveCount = pairs.filter(
    (p) => p.provider === 'Biquote' || p.provider === 'Yahoo' || p.provider === 'Frankfurter',
  ).length;
  const dbCount = pairs.filter((p) => p.provider === 'MarketBar').length;

  const payload = {
    source: liveCount > 0 ? 'live' : dbCount > 0 ? 'market_bars' : 'unavailable',
    updatedAt: new Date().toISOString(),
    pairs,
    currencyStrength: computeCurrencyStrength(pairs),
  };

  if (pairs.length > 0) {
    cacheSet(cacheKey, payload, 60_000);
  }
  return payload;
}

async function fetchLiveDailyCloses(sym, lookbackDays) {
  const range = lookbackDays > 90 ? '6mo' : '3mo';
  const cacheKey = `quant:macro-daily:${sym}:${range}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  let closes = [];
  const ySym = MACRO_YAHOO_ALIASES[sym] || (sym.length <= 5 ? sym : null);

  if (BIQUOTE_SYMBOL_MAP[sym]) {
    try {
      const from = new Date(Date.now() - Math.max(30, lookbackDays + 15) * 86_400_000);
      const bars = await getBiquoteBars(BIQUOTE_SYMBOL_MAP[sym], '1d', { from, to: new Date() });
      if (bars.length >= 5) {
        closes = bars.map((b) => Number(b.close)).filter(Number.isFinite);
      }
    } catch {
      // fall through to Yahoo
    }
  }

  if (closes.length < 5 && ySym) {
    try {
      const bars = await getYahooBars(ySym, '1d', { range });
      if (bars.length >= 5) {
        closes = bars.map((b) => Number(b.close)).filter(Number.isFinite);
      }
    } catch {
      // ignore
    }
  }

  if (closes.length < 5 && /^[A-Z]{6}$/.test(sym)) {
    try {
      const bars = await getFrankfurterDailySeries(sym, lookbackDays);
      if (bars.length >= 5) {
        closes = bars.map((b) => Number(b.close)).filter(Number.isFinite);
      }
    } catch {
      // ignore
    }
  }

  if (closes.length >= 5) {
    cacheSet(cacheKey, closes, 15 * 60_000);
  }
  return closes;
}

export async function getMacroCorrelations(symbols = DEFAULT_CORR_SYMBOLS, lookbackDays = 60) {
  const cleanSyms = (Array.isArray(symbols) ? symbols : DEFAULT_CORR_SYMBOLS)
    .map((s) => String(s || '').trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 12);

  const days = Math.max(14, Math.min(365, Number(lookbackDays) || 60));
  const from = new Date(Date.now() - days * 86_400_000);
  const seriesMap = {};
  const pairChanges = [];

  await Promise.all(
    cleanSyms.map(async (sym) => {
      const candidates = normalizeChartSymbolCandidates(sym);
      let closes = [];
      for (const c of candidates) {
        const bars = await prisma.marketBar.findMany({
          where: { symbol: c, interval: '1d', time: { gte: from } },
          orderBy: { time: 'asc' },
          take: 180,
        });
        if (bars.length >= 5) {
          closes = bars.map((b) => Number(b.close)).filter(Number.isFinite);
          break;
        }
      }

      if (closes.length < 5) {
        closes = await fetchLiveDailyCloses(sym, days);
      }

      if (closes.length >= 5) {
        seriesMap[sym] = closes.slice(-Math.max(10, days));
        const last = closes[closes.length - 1];
        const prev = closes[closes.length - 2];
        if (/^[A-Z]{6}$/.test(sym) && prev > 0) {
          pairChanges.push({ pair: sym, changePct: ((last - prev) / prev) * 100 });
        }
      }
    })
  );

  // Preserve requested symbol order
  const orderedSeriesMap = {};
  for (const sym of cleanSyms) {
    if (seriesMap[sym]) orderedSeriesMap[sym] = seriesMap[sym];
  }

  return {
    symbolsAvailable: Object.keys(orderedSeriesMap),
    correlation: computeCorrelationMatrix(orderedSeriesMap),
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
