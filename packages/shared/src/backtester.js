import { z } from 'zod';

/* ============================================================================
   Backtester — shared multi-asset specs, P&L maths, simulation costs & validators.
   Used by BOTH apps/api (authoritative) and apps/web (previews / prop HUD).
   ============================================================================ */

export const BACKTEST_SESSION_TYPES = ['standard', 'prop'];
export const BACKTEST_STATUSES = ['active', 'completed', 'archived'];
export const BACKTEST_SIDES = ['long', 'short'];
export const BACKTEST_EXIT_REASONS = ['manual', 'sl', 'tp', 'prop_breach', 'conclude', 'partial'];
export const BACKTEST_ORDER_TYPES = ['market', 'limit', 'stop'];
export const PROP_LIMIT_MODES = ['pct', 'usd'];

export const BACKTEST_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'];
export const BACKTEST_INTERVAL_SECONDS = {
  '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400,
};

/** Max replay range per base interval (days). Multi-year free Dukascopy/Binance 1m support. */
export const BACKTEST_INTERVAL_MAX_DAYS = {
  '1m': 1095, '5m': 1460, '15m': 1825, '1h': 2555, '4h': 3650, '1d': 7300,
};

export const BACKTEST_MAX_INSTRUMENTS = 8;
export const BACKTEST_DEFAULT_INSTRUMENT = 'NQ';

export const PROP_FIRMS = ['FTMO', 'Topstep', 'Apex', 'MyFundedFX', 'Other'];

export const PROP_DEFAULTS = {
  profitTargetPct: 10,
  maxDailyLossPct: 5,
  maxTotalLossPct: 10,
  minTradingDays: 5,
};

/**
 * Turns a propFirmConfig into absolute amounts, whichever way each limit was entered
 * (percent of account size, or a fixed currency amount).
 */
export function resolvePropLimits(cfg) {
  const size = Number(cfg?.accountSize) || 0;
  const one = (mode, pct, usd, fallbackPct) => {
    if (mode === 'usd') {
      const amount = Number(usd) || 0;
      return { mode: 'usd', amount, pct: size > 0 ? (amount / size) * 100 : 0 };
    }
    const p = Number(pct ?? fallbackPct) || 0;
    return { mode: 'pct', amount: (size * p) / 100, pct: p };
  };
  return {
    size,
    target: one(cfg?.profitTargetMode, cfg?.profitTargetPct, cfg?.profitTargetUsd, PROP_DEFAULTS.profitTargetPct),
    daily: one(cfg?.maxDailyLossMode, cfg?.maxDailyLossPct, cfg?.maxDailyLossUsd, PROP_DEFAULTS.maxDailyLossPct),
    total: one(cfg?.maxTotalLossMode, cfg?.maxTotalLossPct, cfg?.maxTotalLossUsd, PROP_DEFAULTS.maxTotalLossPct),
  };
}

/**
 * Futures contract specs (pointValue = USD per 1.0 price point per contract).
 */
export const FUTURES_SPECS = {
  NQ:  { assetClass: 'futures', pointValue: 20, tickSize: 0.25, qtyUnit: 'contracts', defaultCommission: 2.25 },
  MNQ: { assetClass: 'futures', pointValue: 2, tickSize: 0.25, qtyUnit: 'contracts', defaultCommission: 0.62 },
  ES:  { assetClass: 'futures', pointValue: 50, tickSize: 0.25, qtyUnit: 'contracts', defaultCommission: 2.25 },
  MES: { assetClass: 'futures', pointValue: 5, tickSize: 0.25, qtyUnit: 'contracts', defaultCommission: 0.62 },
  YM:  { assetClass: 'futures', pointValue: 5, tickSize: 1, qtyUnit: 'contracts', defaultCommission: 2.25 },
  MYM: { assetClass: 'futures', pointValue: 0.5, tickSize: 1, qtyUnit: 'contracts', defaultCommission: 0.62 },
  RTY: { assetClass: 'futures', pointValue: 50, tickSize: 0.1, qtyUnit: 'contracts', defaultCommission: 2.25 },
  M2K: { assetClass: 'futures', pointValue: 5, tickSize: 0.1, qtyUnit: 'contracts', defaultCommission: 0.62 },
  CL:  { assetClass: 'futures', pointValue: 1000, tickSize: 0.01, qtyUnit: 'contracts', defaultCommission: 2.5 },
  MCL: { assetClass: 'futures', pointValue: 100, tickSize: 0.01, qtyUnit: 'contracts', defaultCommission: 0.75 },
  GC:  { assetClass: 'futures', pointValue: 100, tickSize: 0.1, qtyUnit: 'contracts', defaultCommission: 2.5 },
  MGC: { assetClass: 'futures', pointValue: 10, tickSize: 0.1, qtyUnit: 'contracts', defaultCommission: 0.75 },
  SI:  { assetClass: 'futures', pointValue: 5000, tickSize: 0.005, qtyUnit: 'contracts', defaultCommission: 2.5 },
  NG:  { assetClass: 'futures', pointValue: 10000, tickSize: 0.001, qtyUnit: 'contracts', defaultCommission: 2.5 },
  ZB:  { assetClass: 'futures', pointValue: 1000, tickSize: 0.03125, qtyUnit: 'contracts', defaultCommission: 2.25 },
  ZN:  { assetClass: 'futures', pointValue: 1000, tickSize: 0.015625, qtyUnit: 'contracts', defaultCommission: 2.25 },
  '6E': { assetClass: 'futures', pointValue: 125000, tickSize: 0.00005, qtyUnit: 'contracts', defaultCommission: 2.5 },
};

/**
 * Forex (standard lot = 100,000 units), Metals, Indices, Equities/ETFs, and Crypto specs.
 * `quoteMode`:
 *   - 'direct_usd': quote currency is USD (1.0 price move per 1 standard unit = pointValue USD)
 *   - 'usd_base': USD is base (e.g., USDJPY, USDCAD, USDCHF) -> USD move divides by exit/ref price
 *   - 'cross_gbp' | 'cross_jpy': cross pairs converted into USD via fallback conversion factor or supplied rate
 */
export const NON_FUTURES_SPECS = {
  // Forex (1.0 lot = 100,000 base units)
  EURUSD: { assetClass: 'forex', pointValue: 100000, tickSize: 0.00001, pipSize: 0.0001, quoteMode: 'direct_usd', qtyUnit: 'lots', defaultCommission: 7 },
  GBPUSD: { assetClass: 'forex', pointValue: 100000, tickSize: 0.00001, pipSize: 0.0001, quoteMode: 'direct_usd', qtyUnit: 'lots', defaultCommission: 7 },
  AUDUSD: { assetClass: 'forex', pointValue: 100000, tickSize: 0.00001, pipSize: 0.0001, quoteMode: 'direct_usd', qtyUnit: 'lots', defaultCommission: 7 },
  NZDUSD: { assetClass: 'forex', pointValue: 100000, tickSize: 0.00001, pipSize: 0.0001, quoteMode: 'direct_usd', qtyUnit: 'lots', defaultCommission: 7 },
  USDCAD: { assetClass: 'forex', pointValue: 100000, tickSize: 0.00001, pipSize: 0.0001, quoteMode: 'usd_base', fallbackUsdRate: 1.38, qtyUnit: 'lots', defaultCommission: 7 },
  USDCHF: { assetClass: 'forex', pointValue: 100000, tickSize: 0.00001, pipSize: 0.0001, quoteMode: 'usd_base', fallbackUsdRate: 0.88, qtyUnit: 'lots', defaultCommission: 7 },
  USDJPY: { assetClass: 'forex', pointValue: 100000, tickSize: 0.001, pipSize: 0.01, quoteMode: 'usd_base', fallbackUsdRate: 152, qtyUnit: 'lots', defaultCommission: 7 },
  EURGBP: { assetClass: 'forex', pointValue: 100000, tickSize: 0.00001, pipSize: 0.0001, quoteMode: 'quote_fx', quoteToUsd: 1.27, qtyUnit: 'lots', defaultCommission: 7 },
  EURJPY: { assetClass: 'forex', pointValue: 100000, tickSize: 0.001, pipSize: 0.01, quoteMode: 'jpy_cross', fallbackJpyUsd: 152, qtyUnit: 'lots', defaultCommission: 7 },
  GBPJPY: { assetClass: 'forex', pointValue: 100000, tickSize: 0.001, pipSize: 0.01, quoteMode: 'jpy_cross', fallbackJpyUsd: 152, qtyUnit: 'lots', defaultCommission: 7 },

  // Spot Metals (1.0 lot = 100 oz Gold, 5000 oz Silver)
  XAUUSD: { assetClass: 'metals', pointValue: 100, tickSize: 0.01, pipSize: 0.1, quoteMode: 'direct_usd', qtyUnit: 'lots', defaultCommission: 7 },
  XAGUSD: { assetClass: 'metals', pointValue: 5000, tickSize: 0.001, pipSize: 0.01, quoteMode: 'direct_usd', qtyUnit: 'lots', defaultCommission: 7 },

  // Index CFDs / Spot Indices ($1 per point per unit)
  US100: { assetClass: 'indices', pointValue: 1, tickSize: 0.25, qtyUnit: 'contracts', defaultCommission: 0 },
  US500: { assetClass: 'indices', pointValue: 1, tickSize: 0.25, qtyUnit: 'contracts', defaultCommission: 0 },
  SPX:   { assetClass: 'indices', pointValue: 1, tickSize: 0.25, qtyUnit: 'contracts', defaultCommission: 0 },
  NDX:   { assetClass: 'indices', pointValue: 1, tickSize: 0.25, qtyUnit: 'contracts', defaultCommission: 0 },

  // Equities & ETFs ($1 per point per share)
  SPY:  { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  QQQ:  { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  IWM:  { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  DIA:  { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  GLD:  { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  USO:  { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  NVDA: { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  AAPL: { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  TSLA: { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },
  MSFT: { assetClass: 'equities', pointValue: 1, tickSize: 0.01, qtyUnit: 'shares', defaultCommission: 0 },

  // Crypto ($1 per point per coin)
  BTCUSD: { assetClass: 'crypto', pointValue: 1, tickSize: 1, qtyUnit: 'coins', defaultCommission: 0 },
  ETHUSD: { assetClass: 'crypto', pointValue: 1, tickSize: 0.1, qtyUnit: 'coins', defaultCommission: 0 },
  SOLUSD: { assetClass: 'crypto', pointValue: 1, tickSize: 0.01, qtyUnit: 'coins', defaultCommission: 0 },
};

export const ASSET_SPECS = {
  ...FUTURES_SPECS,
  ...NON_FUTURES_SPECS,
};

function normalizeSymbolKey(symbol) {
  const raw = String(symbol || '').trim().toUpperCase();
  if (!raw) return '';
  if (ASSET_SPECS[raw]) return raw;
  // Strip common futures contract suffixes: month codes (F,G,H,J,K,M,N,Q,U,V,X,Z) + year digits + optional !
  return raw.replace(/[FGHJKMNQUVXZ]\d{1,2}!?$/, '').replace(/\d+!?$/, '');
}

export function getAssetSpec(symbol) {
  const raw = String(symbol || '').trim().toUpperCase();
  if (!raw) {
    throw new Error('Symbol is required');
  }
  const key = normalizeSymbolKey(raw);
  if (ASSET_SPECS[raw]) return { symbol: raw, ...ASSET_SPECS[raw] };
  if (ASSET_SPECS[key]) return { symbol: key, ...ASSET_SPECS[key] };

  // Dynamic 6-letter FX pair fallback (e.g. CADJPY, AUDNZD)
  if (/^[A-Z]{6}$/.test(raw) && !raw.endsWith('USD')) {
    const isJpy = raw.endsWith('JPY');
    return {
      symbol: raw,
      assetClass: 'forex',
      pointValue: 100000,
      tickSize: isJpy ? 0.001 : 0.00001,
      pipSize: isJpy ? 0.01 : 0.0001,
      quoteMode: isJpy ? 'jpy_cross' : 'direct_usd',
      fallbackJpyUsd: 152,
      qtyUnit: 'lots',
      defaultCommission: 7,
    };
  }

  // Fallback for unlisted stocks/ETFs/crypto pairs: $1 per 1.0 price move per unit
  return {
    symbol: raw,
    assetClass: 'equities',
    pointValue: 1,
    tickSize: 0.01,
    qtyUnit: 'units',
    defaultCommission: 0,
  };
}

export function getPointValue(symbol, { price, quoteToUsdRate } = {}) {
  const spec = getAssetSpec(symbol);
  if (spec.quoteMode === 'usd_base') {
    const denom = Number(price) > 0 ? Number(price) : spec.fallbackUsdRate || 1;
    return spec.pointValue / denom;
  }
  if (spec.quoteMode === 'jpy_cross') {
    const jpyRate = Number(quoteToUsdRate) > 0 ? Number(quoteToUsdRate) : spec.fallbackJpyUsd || 152;
    return spec.pointValue / jpyRate;
  }
  if (spec.quoteMode === 'quote_fx') {
    const fx = Number(quoteToUsdRate) > 0 ? Number(quoteToUsdRate) : spec.quoteToUsd || 1;
    return spec.pointValue * fx;
  }
  return spec.pointValue;
}

const round = (n, d = 2) => {
  const f = 10 ** d;
  return Math.round((Number(n) + Number.EPSILON) * f) / f;
};

/** Gross P&L (commission & swaps are tracked separately, same as the journal Trade model). */
export function computeBacktestPnl({ side, entryPrice, exitPrice, quantity, symbol, quoteToUsdRate }) {
  const dir = String(side).toLowerCase() === 'short' ? -1 : 1;
  const pxEntry = Number(entryPrice);
  const pxExit = Number(exitPrice);
  const qty = Number(quantity);
  if (!Number.isFinite(pxEntry) || !Number.isFinite(pxExit) || !Number.isFinite(qty)) return 0;
  const pts = (pxExit - pxEntry) * dir;
  const pv = getPointValue(symbol, { price: pxExit, quoteToUsdRate });
  return round(pts * qty * pv);
}

/* --------------------- Spread, Slippage & Swap Simulation --------------------- */

export const SIMULATION_PRESETS = [
  { id: 'raw', label: 'Raw / Zero Cost', spreadTicks: 0, slippageTicks: 0, commissionPerUnit: 0, swapLongPerDay: 0, swapShortPerDay: 0 },
  { id: 'futures_cme', label: 'CME Futures (Typical)', spreadTicks: 1, slippageTicks: 1, commissionPerUnit: 2.25, swapLongPerDay: 0, swapShortPerDay: 0 },
  { id: 'fx_ecn', label: 'Forex ECN (Raw + Comm)', spreadTicks: 3, slippageTicks: 1, commissionPerUnit: 7, swapLongPerDay: -4.5, swapShortPerDay: -1.8 },
  { id: 'crypto_perp', label: 'Crypto Perp (Taker)', spreadTicks: 2, slippageTicks: 1, commissionPerUnit: 1.5, swapLongPerDay: -2.0, swapShortPerDay: -2.0 },
];

export function computeSpreadSlippagePrice({ side, action = 'entry', rawPrice, symbol, spreadTicks = 0, slippageTicks = 0 }) {
  const px = Number(rawPrice);
  if (!Number.isFinite(px)) return rawPrice;
  const spec = getAssetSpec(symbol);
  const tick = Number(spec.tickSize) || 0.01;
  const halfSpread = (Math.max(0, Number(spreadTicks) || 0) * tick) / 2;
  const slip = Math.max(0, Number(slippageTicks) || 0) * tick;
  const totalShift = halfSpread + slip;
  const isLong = String(side).toLowerCase() !== 'short';
  // Opening long or covering short pays ask (+shift); opening short or closing long hits bid (-shift)
  const buying = (isLong && action === 'entry') || (!isLong && action === 'exit');
  const adjusted = buying ? px + totalShift : px - totalShift;
  return Number(adjusted.toFixed(6));
}

export function computeOvernightSwap({ side, quantity, entryTime, exitTime, swapLongPerDay = 0, swapShortPerDay = 0 }) {
  const startMs = Date.parse(entryTime);
  const endMs = Date.parse(exitTime);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  const startDay = Math.floor(startMs / 86_400_000);
  const endDay = Math.floor(endMs / 86_400_000);
  const rollovers = Math.max(0, endDay - startDay);
  if (rollovers === 0) return 0;
  const rate = String(side).toLowerCase() === 'short' ? Number(swapShortPerDay) || 0 : Number(swapLongPerDay) || 0;
  return round(rollovers * Math.abs(Number(quantity) || 0) * rate, 2);
}

/* ------------------------------ validators ------------------------------ */

const num = z.number().finite();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

const limitMode = z.enum(PROP_LIMIT_MODES).default('pct');

export const simulationConfigSchema = z.object({
  presetId: z.string().max(40).optional(),
  spreadTicks: num.min(0).max(500).default(0),
  slippageTicks: num.min(0).max(500).default(0),
  commissionPerUnit: num.min(0).max(1000).default(0),
  swapLongPerDay: num.min(-1000).max(1000).default(0),
  swapShortPerDay: num.min(-1000).max(1000).default(0),
  multiTfLayout: z.enum(['1', '2', '3']).optional(),
  htfIntervals: z.array(z.enum(BACKTEST_INTERVALS)).max(3).optional(),
}).default({});

// Each of the three limits can be entered as a % of the account size OR as a currency amount.
export const propFirmConfigSchema = z
  .object({
    firmName: z.enum(PROP_FIRMS),
    firmNameCustom: z.string().trim().max(60).optional(),
    accountSize: num.positive(),
    profitTargetMode: limitMode,
    profitTargetPct: num.positive().max(100).optional(),
    profitTargetUsd: num.positive().optional(),
    maxDailyLossMode: limitMode,
    maxDailyLossPct: num.positive().max(100).optional(),
    maxDailyLossUsd: num.positive().optional(),
    maxTotalLossMode: limitMode,
    maxTotalLossPct: num.positive().max(100).optional(),
    maxTotalLossUsd: num.positive().optional(),
    minTradingDays: z.number().int().min(0).max(365).default(PROP_DEFAULTS.minTradingDays),
    maxPositionSize: num.positive().optional().nullable(),
    notes: z.string().trim().max(1000).optional(),
  })
  .superRefine((c, ctx) => {
    if (c.firmName === 'Other' && !c.firmNameCustom) {
      ctx.addIssue({ code: 'custom', path: ['firmNameCustom'], message: 'Enter the firm name' });
    }
    const need = [
      ['profitTarget', 'Profit target', c.profitTargetMode],
      ['maxDailyLoss', 'Max daily loss', c.maxDailyLossMode],
      ['maxTotalLoss', 'Max total loss', c.maxTotalLossMode],
    ];
    for (const [k, label, mode] of need) {
      const field = mode === 'usd' ? `${k}Usd` : `${k}Pct`;
      if (c[field] == null) {
        if (mode === 'usd') ctx.addIssue({ code: 'custom', path: [field], message: `${label}: enter an amount` });
      }
    }
    const lim = resolvePropLimits(c);
    if (lim.daily.amount > lim.total.amount && lim.total.amount > 0) {
      ctx.addIssue({ code: 'custom', path: ['maxDailyLossPct'], message: 'Daily loss limit can’t exceed the total loss limit' });
    }
    if (lim.total.amount >= lim.size) {
      ctx.addIssue({ code: 'custom', path: ['maxTotalLossPct'], message: 'Total loss limit must be below the account size' });
    }
  });

const sessionBase = z.object({
  name: z.string().trim().min(1, 'Give the session a name').max(80),
  type: z.enum(BACKTEST_SESSION_TYPES).default('standard'),
  currency: z.string().trim().min(3).max(3).default('USD'),
  startingBalance: num.positive(),
  fromDate: isoDate,
  toDate: isoDate,
  instruments: z
    .array(z.string().trim().toUpperCase().min(1).max(20))
    .min(1)
    .max(BACKTEST_MAX_INSTRUMENTS)
    .default([BACKTEST_DEFAULT_INSTRUMENT]),
  interval: z.enum(BACKTEST_INTERVALS).default('5m'),
  propFirmConfig: propFirmConfigSchema.nullable().optional(),
  simulationConfig: simulationConfigSchema.optional(),
});

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export const backtestSessionSchema = sessionBase.superRefine((s, ctx) => {
  if (s.fromDate > s.toDate) {
    ctx.addIssue({ code: 'custom', path: ['toDate'], message: 'End date must be after the start date' });
  } else {
    const max = BACKTEST_INTERVAL_MAX_DAYS[s.interval];
    if (daysBetween(s.fromDate, s.toDate) + 1 > max) {
      ctx.addIssue({
        code: 'custom',
        path: ['toDate'],
        message: `${s.interval} sessions can cover at most ${max} days`,
      });
    }
  }
  if (s.type === 'prop' && !s.propFirmConfig) {
    ctx.addIssue({ code: 'custom', path: ['propFirmConfig'], message: 'Prop firm rules are required' });
  }
});

export const backtestSessionPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  status: z.enum(BACKTEST_STATUSES).optional(),
  replayTime: z.string().datetime().nullable().optional(),
  simulationConfig: simulationConfigSchema.optional(),
  // Only accepted while the session has no trades (service enforces):
  type: z.enum(BACKTEST_SESSION_TYPES).optional(),
  currency: z.string().trim().min(3).max(3).optional(),
  startingBalance: num.positive().optional(),
  fromDate: isoDate.optional(),
  toDate: isoDate.optional(),
  instruments: z.array(z.string().trim().toUpperCase().min(1).max(20)).min(1).max(BACKTEST_MAX_INSTRUMENTS).optional(),
  interval: z.enum(BACKTEST_INTERVALS).optional(),
  propFirmConfig: propFirmConfigSchema.nullable().optional(),
});

export const backtestTradeCreateSchema = z.object({
  tradeId: z.string().trim().min(1).max(80).optional(),
  symbol: z.string().trim().toUpperCase().min(1).max(20),
  side: z.enum(BACKTEST_SIDES),
  entryTime: z.string().datetime(),
  entryPrice: num.positive(),
  quantity: num.positive(),
  stopLoss: num.positive().nullable().optional(),
  takeProfit: num.positive().nullable().optional(),
  commission: num.min(0).nullable().optional(),
  breakevenR: num.positive().max(20).nullable().optional(),
  trailingStopPoints: num.positive().nullable().optional(),
  strategyId: z.string().trim().min(1).nullable().optional(),
  notes: z.string().max(4000).optional(),
  orderType: z.enum(BACKTEST_ORDER_TYPES).default('market'),
  idempotencyKey: z.string().trim().min(1).max(64).optional(),
});

export const backtestTradePatchSchema = z.object({
  fillTime: z.string().datetime().optional(),
  fillPrice: num.positive().optional(),
  exitTime: z.string().datetime().optional(),
  exitPrice: num.positive().optional(),
  exitReason: z.enum(BACKTEST_EXIT_REASONS).optional(),
  stopLoss: num.positive().nullable().optional(),
  takeProfit: num.positive().nullable().optional(),
  breakevenR: num.positive().max(20).nullable().optional(),
  breakevenTriggered: z.boolean().optional(),
  trailingStopPoints: num.positive().nullable().optional(),
  peakPrice: num.positive().nullable().optional(),
  commission: num.min(0).nullable().optional(),
  strategyId: z.string().trim().min(1).nullable().optional(),
  notes: z.string().max(4000).optional(),
});

export const backtestScaleInSchema = z.object({
  addQuantity: num.positive(),
  price: num.positive(),
  time: z.string().datetime(),
  commission: num.min(0).optional(),
});

export const backtestPartialCloseSchema = z.object({
  closeQuantity: num.positive(),
  price: num.positive(),
  time: z.string().datetime(),
  reason: z.enum(['partial', 'manual', 'tp']).default('partial'),
});
