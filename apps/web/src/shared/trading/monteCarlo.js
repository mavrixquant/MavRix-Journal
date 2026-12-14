import { computeRealizedR } from '@mavrix/shared';
import { getTradeNetPnl } from './sl.js';
import { getSession } from './time.js';
import { ALL_PROPFIRES } from '../data/propFirmsData.js';

export const DEFAULT_RISK_SWEEP = [0.25, 0.5, 0.75, 1.0, 1.5, 2.0];
export const LOW_SAMPLE_THRESHOLD = 20;

export const DEFAULT_SIM_CONFIG = {
  strategyId: 'all',
  symbol: 'all',
  session: 'all',
  direction: 'all',
  dateFrom: '',
  dateTo: '',
  samplingMode: 'bootstrap', // 'bootstrap' | 'daily-block'
  normalization: 'r-prefer', // 'r-prefer' | 'r-only' | 'pct-equity'
  fallbackRiskPct: 1.0,
  compounding: 'fractional', // 'fractional' | 'fixed-initial'
  simulations: 2500,
  horizonTrades: 100,
  tradesPerDayMode: 'empirical', // 'empirical' | 'custom'
  customTradesPerDay: 2,
  riskPerTradePct: 1.0,
  sweepTiers: DEFAULT_RISK_SWEEP,
  initialBalance: 100000,
  ruinThresholdPct: 20,
  personalTargetPct: 20,
  mode: 'prop', // 'prop' | 'personal'
  firmId: 'ftmo',
  planId: 'ftmo-2step',
  tierSize: 100000,
  propRules: {
    phase1TargetPct: 10,
    phase2TargetPct: 5,
    hasPhase2: true,
    dailyLossLimitPct: 5,
    hasDailyLimit: true,
    maxDrawdownPct: 10,
    drawdownType: 'static', // 'static' | 'eod-trailing' | 'intraday-trailing'
    minDaysPerPhase: 4,
    consistencyLimitPct: 30,
    payoutFrequencyDays: 14,
  },
  multiStrategyEnabled: false,
  strategyWeights: [],
  crossCorrelation: 0.25,
  seed: 42107,
  lockSeed: true,
};

export function normalizeSeed(seed) {
  if (seed !== null && seed !== undefined && seed !== '' && Number.isFinite(Number(seed))) {
    return (Number(seed) >>> 0) || 1;
  }
  return ((Math.random() * 0xffffffff) >>> 0) || 1;
}

/**
 * Deterministic Mulberry32 32-bit PRNG.
 */
export function createRng(seed) {
  const initialSeed = normalizeSeed(seed);
  let state = initialSeed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, seed: initialSeed };
}

function parseEntryMinutes(trade) {
  if (Number.isFinite(Number(trade?.entryMinutes))) return Number(trade.entryMinutes);
  const raw = trade?.entry || trade?.entryTime || '';
  if (!raw || typeof raw !== 'string') return 0;
  const [h, m] = raw.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getTradeDateStr(trade) {
  const raw = trade?.date;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  if (typeof raw === 'string' && raw.length >= 10) return raw.slice(0, 10);
  return '1970-01-01';
}

function getTradeDirection(trade) {
  const raw = String(trade?.dir ?? trade?.direction ?? '').toLowerCase();
  if (raw === 'long' || raw === 'buy') return 'Long';
  if (raw === 'short' || raw === 'sell') return 'Short';
  return '—';
}

function getTradeStrategyKey(trade) {
  if (trade?.strategyId != null && trade.strategyId !== '') {
    return String(trade.strategyId);
  }
  if (typeof trade?.strategy === 'object' && trade.strategy?.id != null) {
    return String(trade.strategy.id);
  }
  if (typeof trade?.strategy === 'string' && trade.strategy.trim()) {
    return `name:${trade.strategy.trim()}`;
  }
  return 'unassigned';
}

function getExplicitR(trade) {
  const pre = trade?.realizedR;
  if (pre !== null && pre !== undefined && pre !== '' && Number.isFinite(Number(pre))) {
    return Number(pre);
  }
  const computed = computeRealizedR(trade);
  if (computed !== null && Number.isFinite(Number(computed))) {
    return Number(computed);
  }
  return null;
}

/**
 * Filter & normalize journal trades into empirical simulation units.
 */
export function normalizeTradePool(trades, options = {}) {
  const {
    strategyId = 'all',
    symbol = 'all',
    session = 'all',
    direction = 'all',
    dateFrom = '',
    dateTo = '',
    normalization = 'r-prefer',
    initialBalance = 100000,
    fallbackRiskPct = 1.0,
    multiStrategyEnabled = false,
    strategyWeights = [],
    crossCorrelation = 0.25,
  } = options;

  const refBalance = Number(initialBalance) > 0 ? Number(initialBalance) : 100000;
  const fallbackRiskFraction = Math.max(0.0005, (Number(fallbackRiskPct) || 1.0) / 100);
  const baseRiskUsd = refBalance * fallbackRiskFraction;

  const weightMap = new Map();
  let weightSum = 0;
  if (multiStrategyEnabled && Array.isArray(strategyWeights)) {
    for (const sw of strategyWeights) {
      const w = Number(sw?.weightPct);
      if (sw?.strategyId && Number.isFinite(w) && w > 0) {
        weightMap.set(String(sw.strategyId), w);
        weightSum += w;
      }
    }
  }
  const hasPortfolioBlend = multiStrategyEnabled && weightMap.size > 0 && weightSum > 0;
  let portfolioHhi = 1;
  if (hasPortfolioBlend) {
    portfolioHhi = 0;
    for (const w of weightMap.values()) {
      const share = w / weightSum;
      portfolioHhi += share * share;
    }
  }
  const parsedCorr =
    crossCorrelation === null || crossCorrelation === undefined || crossCorrelation === ''
      ? 0.25
      : Number(crossCorrelation);
  const corrClamped = Math.max(0, Math.min(1, Number.isFinite(parsedCorr) ? parsedCorr : 0.25));
  const varianceDampener = hasPortfolioBlend
    ? Math.sqrt(Math.max(0.25, corrClamped + (1 - corrClamped) * portfolioHhi))
    : 1;

  const rawList = Array.isArray(trades) ? trades : [];

  const filtered = rawList.filter((t) => {
    if (!t || typeof t !== 'object') return false;
    const dStr = getTradeDateStr(t);
    if (dateFrom && dStr < dateFrom) return false;
    if (dateTo && dStr > dateTo) return false;
    const sk = getTradeStrategyKey(t);
    if (hasPortfolioBlend) {
      if (!weightMap.has(sk)) return false;
    } else if (strategyId && strategyId !== 'all') {
      if (strategyId === 'unassigned') {
        if (sk !== 'unassigned') return false;
      } else if (sk !== String(strategyId)) {
        return false;
      }
    }
    if (symbol && symbol !== 'all' && String(t.symbol || '—') !== symbol) return false;
    const sess = t.session || getSession(parseEntryMinutes(t));
    if (session && session !== 'all' && sess !== session) return false;
    const dir = getTradeDirection(t);
    if (direction && direction !== 'all' && dir.toLowerCase() !== String(direction).toLowerCase()) {
      return false;
    }
    return true;
  });

  // Chronological sort for day clustering & sequential consistency.
  const ordered = [...filtered].sort((a, b) => {
    const da = getTradeDateStr(a);
    const db = getTradeDateStr(b);
    if (da !== db) return da.localeCompare(db);
    return parseEntryMinutes(a) - parseEntryMinutes(b);
  });

  const units = [];
  const dayMap = new Map();
  let rExplicitCount = 0;
  let fallbackCount = 0;
  const activeStratCount = Math.max(1, weightMap.size);

  for (const t of ordered) {
    const explicitR = getExplicitR(t);
    const netPnl = getTradeNetPnl(t);
    const hasNetPnl = Number.isFinite(netPnl) && (t.pnl !== undefined || t.netPnl !== undefined);

    let unitValue = null;

    if (normalization === 'pct-equity') {
      if (hasNetPnl) {
        unitValue = netPnl / refBalance;
      } else if (explicitR !== null) {
        unitValue = explicitR * fallbackRiskFraction;
      }
    } else if (normalization === 'r-only') {
      if (explicitR !== null) {
        unitValue = explicitR;
      }
    } else {
      // 'r-prefer'
      if (explicitR !== null) {
        unitValue = explicitR;
      } else if (hasNetPnl) {
        unitValue = netPnl / baseRiskUsd;
      }
    }

    if (unitValue === null || !Number.isFinite(unitValue)) continue;

    if (hasPortfolioBlend) {
      const sk = getTradeStrategyKey(t);
      const w = weightMap.get(sk) || 0;
      const relWeight = (w / weightSum) * activeStratCount;
      unitValue *= relWeight;
    }

    if (explicitR !== null && (normalization !== 'pct-equity')) {
      rExplicitCount += 1;
    } else {
      fallbackCount += 1;
    }

    // Clamp extreme outlier percentage losses below -99% so compounding stays mathematically finite
    if (normalization === 'pct-equity' && unitValue < -0.99) {
      unitValue = -0.99;
    }

    units.push(unitValue);
    const dStr = getTradeDateStr(t);
    if (!dayMap.has(dStr)) dayMap.set(dStr, []);
    dayMap.get(dStr).push(unitValue);
  }

  // Apply multi-strategy cross-correlation diversification scaling around pool mean
  if (hasPortfolioBlend && units.length > 1 && varianceDampener < 0.999) {
    const meanU = units.reduce((acc, v) => acc + v, 0) / units.length;
    for (let i = 0; i < units.length; i++) {
      units[i] = meanU + (units[i] - meanU) * varianceDampener;
    }
    for (const vals of dayMap.values()) {
      for (let i = 0; i < vals.length; i++) {
        vals[i] = meanU + (vals[i] - meanU) * varianceDampener;
      }
    }
  }

  const dayBlocks = [...dayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, vals]) => vals);

  const n = units.length;
  const activeDays = dayBlocks.length;
  const avgTradesPerDay = activeDays > 0 ? Math.max(1, +(n / activeDays).toFixed(2)) : 1;

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let winSum = 0;
  let lossSum = 0;
  let sum = 0;
  let maxSingleWin = -Infinity;
  let maxSingleLoss = Infinity;

  for (const v of units) {
    sum += v;
    if (v > 1e-9) {
      wins += 1;
      winSum += v;
      if (v > maxSingleWin) maxSingleWin = v;
    } else if (v < -1e-9) {
      losses += 1;
      lossSum += v;
      if (v < maxSingleLoss) maxSingleLoss = v;
    } else {
      breakevens += 1;
    }
  }

  const winRatePct = n ? (wins / n) * 100 : 0;
  const lossRatePct = n ? (losses / n) * 100 : 0;
  const expectancy = n ? sum / n : 0;
  const avgWin = wins ? winSum / wins : 0;
  const avgLoss = losses ? lossSum / losses : 0;
  const profitFactor =
    lossSum < 0 ? winSum / Math.abs(lossSum) : winSum > 0 ? Infinity : 0;

  let variance = 0;
  if (n > 0) {
    for (const v of units) {
      variance += (v - expectancy) ** 2;
    }
    variance /= n;
  }
  const stdDev = Math.sqrt(variance);

  // Fractional Kelly expressed cleanly as risk-per-trade % (for R-mode: E[R] / (|avgLoss| * avgWinRatio) or W - (1-W)/b)
  let fullKellyPct = 0;
  if (n > 0 && wins > 0 && losses > 0) {
    const p = wins / n;
    const q = losses / n;
    const payoff = Math.abs(avgLoss) > 0 ? avgWin / Math.abs(avgLoss) : 0;
    if (payoff > 0) {
      // Scale into standard 1R risk percentage when using R-units (avgLoss ~ -1R, normalized by |avgLoss|)
      const rawKelly = (p - q / payoff) / Math.max(0.2, Math.abs(avgLoss));
      if (Number.isFinite(rawKelly) && rawKelly > 0) {
        fullKellyPct = Math.min(25, +(rawKelly * 100).toFixed(2));
      }
    }
  } else if (n > 0 && wins === n && expectancy > 0) {
    fullKellyPct = 10;
  }

  const halfKellyPct = +(fullKellyPct / 2).toFixed(2);

  return {
    units,
    dayBlocks,
    stats: {
      totalFilteredTrades: filtered.length,
      eligibleCount: n,
      rExplicitCount,
      fallbackCount,
      rCoveragePct: n > 0 ? Math.round((rExplicitCount / n) * 100) : 0,
      unitType: normalization === 'pct-equity' ? 'pct' : 'R',
      activeDays,
      avgTradesPerDay,
      wins,
      losses,
      breakevens,
      winRatePct,
      lossRatePct,
      avgWin,
      avgLoss,
      expectancy,
      stdDev,
      profitFactor,
      maxSingleWin: maxSingleWin === -Infinity ? 0 : maxSingleWin,
      maxSingleLoss: maxSingleLoss === Infinity ? 0 : maxSingleLoss,
      fullKellyPct,
      halfKellyPct,
    },
  };
}

export function extractPropRulesFromTemplate(firmId, planId, tierSize) {
  const firm = ALL_PROPFIRES.find((f) => f.id === firmId);
  if (!firm) return null;
  const plan = firm.plans.find((p) => p.id === planId) || firm.plans[0];
  if (!plan || !Array.isArray(plan.tiers) || plan.tiers.length === 0) return null;

  const tier =
    plan.tiers.find((t) => t.size === Number(tierSize)) ||
    plan.tiers[Math.min(plan.tiers.length - 1, Math.floor(plan.tiers.length / 2))];

  const balance = Number(tier.size) || 100000;
  const toPct = (val, fallbackPct = null) => {
    if (val == null) return fallbackPct;
    if (tier.mode === 'pct') return Number(val);
    return +((Number(val) / balance) * 100).toFixed(2);
  };

  const phaseTargets = Array.isArray(plan.phaseTargets) && plan.phaseTargets.length > 0
    ? plan.phaseTargets
    : [toPct(tier.target, 6)];

  const phase1TargetPct = phaseTargets[0] ?? 10;
  const hasPhase2 = phaseTargets.length > 1;
  const phase2TargetPct = hasPhase2 ? phaseTargets[1] : 5;

  const dailyPct = toPct(tier.daily, null);
  const maxDdPct = toPct(tier.total, 10) ?? 10;

  let drawdownType = 'static';
  if (
    plan.drawdownType === 'eod-trailing' ||
    plan.drawdownType === 'eod-dynamic' ||
    plan.drawdownType === 'selectable-eod-or-intraday-trailing'
  ) {
    drawdownType = 'eod-trailing';
  } else if (
    plan.drawdownType === 'trailing' ||
    plan.drawdownType === 'intraday-trailing' ||
    plan.drawdownType === 'dynamic'
  ) {
    drawdownType = 'intraday-trailing';
  }

  const minDaysPerPhase =
    plan.minDaysPerPhase != null
      ? Number(plan.minDaysPerPhase)
      : phaseTargets.length > 1
        ? Math.ceil((Number(plan.minDays) || 0) / phaseTargets.length)
        : Number(plan.minDays) || 0;

  return {
    initialBalance: balance,
    propRules: {
      phase1TargetPct,
      phase2TargetPct,
      hasPhase2,
      dailyLossLimitPct: dailyPct ?? 5,
      hasDailyLimit: dailyPct !== null,
      maxDrawdownPct: maxDdPct,
      drawdownType,
      minDaysPerPhase,
    },
    meta: {
      firmName: firm.name,
      planName: plan.name,
      evaluation: plan.evaluation !== false,
      notes: plan.notes || '',
      profitSplit: plan.profitSplit || '',
      consistency: plan.consistency || null,
    },
  };
}

export function resolvePropRuleSpec(config) {
  const initialBalance = Math.max(100, Number(config?.initialBalance) || 100000);
  const pr = config?.propRules || DEFAULT_SIM_CONFIG.propRules;

  const p1Pct = Math.max(0.5, Number(pr.phase1TargetPct) || 10);
  const p2Pct = Math.max(0.5, Number(pr.phase2TargetPct) || 5);
  const hasPhase2 = !!pr.hasPhase2;
  const minDaysPerPhase = Math.max(0, Math.round(Number(pr.minDaysPerPhase) || 0));

  const phases = [
    {
      name: 'Phase 1',
      targetPct: p1Pct,
      targetUsd: initialBalance * (p1Pct / 100),
      minDays: minDaysPerPhase,
    },
  ];

  if (hasPhase2) {
    phases.push({
      name: 'Phase 2',
      targetPct: p2Pct,
      targetUsd: initialBalance * (p2Pct / 100),
      minDays: minDaysPerPhase,
    });
  }

  const maxDrawdownPct = Math.max(0.5, Math.min(99, Number(pr.maxDrawdownPct) || 10));
  const maxDrawdownUsd = initialBalance * (maxDrawdownPct / 100);

  const hasDailyLimit = pr.hasDailyLimit !== false && Number(pr.dailyLossLimitPct) > 0;
  const dailyLossLimitPct = hasDailyLimit
    ? Math.max(0.25, Math.min(99, Number(pr.dailyLossLimitPct) || 5))
    : null;
  const dailyLossLimitUsd = hasDailyLimit ? initialBalance * (dailyLossLimitPct / 100) : null;

  const drawdownType =
    pr.drawdownType === 'eod-trailing' || pr.drawdownType === 'intraday-trailing'
      ? pr.drawdownType
      : 'static';

  return {
    initialBalance,
    phases,
    maxDrawdownPct,
    maxDrawdownUsd,
    hasDailyLimit,
    dailyLossLimitPct,
    dailyLossLimitUsd,
    drawdownType,
    minDaysPerPhase,
  };
}

function percentileSorted(sortedArr, p) {
  const len = sortedArr.length;
  if (len === 0) return 0;
  if (len === 1) return sortedArr[0];
  const idx = (p / 100) * (len - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedArr[lo];
  const frac = idx - lo;
  return sortedArr[lo] + (sortedArr[hi] - sortedArr[lo]) * frac;
}

function buildDdHistogram(maxDdValues, thresholdPct) {
  const n = maxDdValues.length;
  if (n === 0) return [];
  const sorted = Float64Array.from(maxDdValues).sort();
  const maxObs = Math.max(5, percentileSorted(sorted, 99), thresholdPct * 1.1);
  const binCount = 10;
  const rawStep = maxObs / binCount;
  const stepOptions = [0.5, 1, 2, 2.5, 5, 10, 15, 20];
  const step = stepOptions.find((s) => s >= rawStep) || Math.ceil(rawStep);

  const bins = Array.from({ length: binCount }, (_, i) => {
    const minPct = +(i * step).toFixed(2);
    const maxPct = +((i + 1) * step).toFixed(2);
    const isLast = i === binCount - 1;
    return {
      label: isLast ? `${minPct}%+` : `${minPct}–${maxPct}%`,
      shortLabel: isLast ? `${minPct}%+` : `${minPct}%`,
      minPct,
      maxPct,
      count: 0,
      pctOfPaths: 0,
      exceedsThreshold: maxPct > thresholdPct + 1e-6,
    };
  });

  for (let i = 0; i < n; i++) {
    const v = maxDdValues[i];
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor(v / step)));
    bins[idx].count += 1;
  }

  for (const b of bins) {
    b.pctOfPaths = +((b.count / n) * 100).toFixed(1);
  }
  return bins;
}

function buildStreakHistogram(streaks) {
  const n = streaks.length;
  if (n === 0) return [];
  let maxObs = 0;
  for (let i = 0; i < n; i++) {
    if (streaks[i] > maxObs) maxObs = streaks[i];
  }
  const cap = Math.min(12, Math.max(6, maxObs));
  const counts = new Array(cap + 1).fill(0);

  for (let i = 0; i < n; i++) {
    const s = Math.min(cap, Math.max(0, streaks[i]));
    counts[s] += 1;
  }

  // Omit 0-streak bar unless 0 streaks are common, show 1..cap (or 0..cap) cleanly: start at 1 if all >0 or keep 0..cap?
  // Starting at 1 when 0 count is low, or starting at 0 if paths had zero losses (100% win rate).
  const startAt = counts[0] > 0 ? 0 : 1;
  const out = [];
  for (let s = startAt; s <= cap; s++) {
    out.push({
      streakNum: s,
      streakLabel: s === cap && maxObs > cap ? `${s}+` : `${s}`,
      count: counts[s],
      pctOfPaths: +((counts[s] / n) * 100).toFixed(1),
    });
  }
  return out;
}

function buildMilestoneIndices(horizonTrades) {
  const maxPoints = 100;
  if (horizonTrades <= maxPoints) {
    return Array.from({ length: horizonTrades + 1 }, (_, i) => i);
  }
  const indices = new Set([0, horizonTrades]);
  for (let k = 1; k < maxPoints; k++) {
    indices.add(Math.round((k / maxPoints) * horizonTrades));
  }
  return [...indices].sort((a, b) => a - b);
}

/**
 * Simulate one risk-per-trade tier across `simulations` paths.
 */
export function simulateRiskTier({ pool, config, riskPct, seed, collectPaths = true }) {
  const units = pool?.units || [];
  const dayBlocks = pool?.dayBlocks || [];
  const nUnits = units.length;

  const initialBalance = Math.max(100, Number(config?.initialBalance) || 100000);
  const simulations = Math.min(10000, Math.max(100, Math.round(Number(config?.simulations) || 1000)));
  const horizonTrades = Math.min(500, Math.max(5, Math.round(Number(config?.horizonTrades) || 100)));
  const compounding = config?.compounding === 'fixed-initial' ? 'fixed-initial' : 'fractional';
  const samplingMode =
    config?.samplingMode === 'daily-block' && dayBlocks.length > 0 ? 'daily-block' : 'bootstrap';
  const isPctReturnMode = config?.normalization === 'pct-equity';
  const ruinThresholdPct = Math.max(1, Math.min(99, Number(config?.ruinThresholdPct) || 20));
  const personalTargetPct = Math.max(1, Math.min(500, Number(config?.personalTargetPct) || 20));
  const mode = config?.mode === 'personal' ? 'personal' : 'prop';

  const empiricalTpd = pool?.stats?.avgTradesPerDay || 1;
  const tradesPerDay =
    config?.tradesPerDayMode === 'custom'
      ? Math.max(1, Number(config?.customTradesPerDay) || 1)
      : Math.max(1, empiricalTpd);

  const propSpec = resolvePropRuleSpec(config);
  const ruinFloor = initialBalance * (1 - ruinThresholdPct / 100);
  const personalTargetEquity = initialBalance * (1 + personalTargetPct / 100);

  const milestones = buildMilestoneIndices(horizonTrades);
  const milestoneCount = milestones.length;
  // Map trade index (0..horizonTrades) to milestone slot or -1
  const milestoneSlot = new Int32Array(horizonTrades + 1).fill(-1);
  for (let m = 0; m < milestoneCount; m++) {
    milestoneSlot[milestones[m]] = m;
  }

  // Matrix stored column-major by milestone so sorting each milestone is cache-friendly
  const milestoneMatrix = collectPaths
    ? Array.from({ length: milestoneCount }, () => new Float64Array(simulations))
    : null;

  const samplePathQuota = collectPaths ? Math.min(20, simulations) : 0;
  const sampleStep = samplePathQuota > 0 ? Math.max(1, Math.floor(simulations / samplePathQuota)) : 1;
  const samplePaths = [];

  const finalEquities = new Float64Array(simulations);
  const maxDdPcts = new Float64Array(simulations);
  const maxLoseStreaks = new Int32Array(simulations);

  let ruinedCount = 0;
  let personalHitCount = 0;
  let propPassedCount = 0;
  let propPhase1PassCount = 0;
  let dailyBreachCount = 0;
  let maxDdBreachCount = 0;
  let horizonExpiredCount = 0;
  let consistencyPassOnPassCount = 0;
  let payoutCycleReadyCount = 0;
  let totalPassDays = 0;
  const consistencyLimitPct = Math.max(5, Math.min(100, Number(config?.propRules?.consistencyLimitPct) || 30));
  const payoutFreqDays = Math.max(5, Math.min(60, Number(config?.propRules?.payoutFrequencyDays) || 14));

  const rng = createRng(seed);
  const riskFraction = Math.max(0.0001, Number(riskPct) / 100);

  if (nUnits === 0) {
    return {
      riskPct: Number(riskPct),
      simulations,
      horizonTrades,
      initialBalance,
      riskOfRuinPct: 0,
      targetPassPct: 0,
      phase1PassPct: 0,
      medianFinalEquity: initialBalance,
      medianReturnPct: 0,
      p5FinalEquity: initialBalance,
      p95FinalEquity: initialBalance,
      medianMaxDdPct: 0,
      p95MaxDdPct: 0,
      medianMaxLoseStreak: 0,
      p95MaxLoseStreak: 0,
      breachReasons: { dailyLossPct: 0, maxDrawdownPct: 0, horizonExpiredPct: 0 },
      propPayoutStats: { payoutReadyPct: 0, consistencyPassPct: 0, avgDaysToPass: 0, consistencyLimitPct, payoutFreqDays },
      equityQuantileSeries: [],
      samplePaths: [],
      ddHistogram: [],
      streakHistogram: [],
    };
  }

  const numDays = dayBlocks.length;

  for (let s = 0; s < simulations; s++) {
    let equity = initialBalance;
    let peakEquity = initialBalance;
    let maxDdPct = 0;
    let curLoseStreak = 0;
    let maxLoseStreak = 0;
    let ruined = false;
    let personalTargetHit = false;

    // Prop challenge state machine
    let phaseIdx = 0;
    let phaseEquity = initialBalance;
    let phaseDayStartEquity = initialBalance;
    let phaseIntradayPeak = initialBalance;
    let phaseEodPeak = initialBalance;
    let phaseDaysTraded = 0;
    let totalPropDays = 0;
    let maxSingleDayGain = 0;
    let totalGainForConsistency = 0;
    let propStatus = 'active'; // 'active' | 'passed' | 'daily-loss' | 'max-drawdown'
    let passedPhase1 = false;

    const captureSample = collectPaths && samplePaths.length < samplePathQuota && s % sampleStep === 0;
    const pathTrace = captureSample ? new Array(milestoneCount) : null;

    if (milestoneMatrix) {
      milestoneMatrix[0][s] = initialBalance;
    }
    if (pathTrace) {
      pathTrace[0] = initialBalance;
    }

    // State for daily-block sampler cursor
    let curBlock = null;
    let curBlockIdx = 0;

    for (let t = 0; t < horizonTrades; t++) {
      let rVal;
      let isDayEnd;

      if (samplingMode === 'daily-block') {
        if (!curBlock || curBlockIdx >= curBlock.length) {
          curBlock = dayBlocks[Math.floor(rng.next() * numDays)];
          curBlockIdx = 0;
        }
        rVal = curBlock[curBlockIdx];
        curBlockIdx += 1;
        isDayEnd = curBlockIdx >= curBlock.length || t === horizonTrades - 1;
      } else {
        rVal = units[Math.floor(rng.next() * nUnits)];
        isDayEnd =
          t === horizonTrades - 1 ||
          Math.floor((t + 1) / tradesPerDay) > Math.floor(t / tradesPerDay);
      }

      // 1. Personal equity & drawdown progression
      let pnlUsd;
      if (isPctReturnMode) {
        const base = compounding === 'fractional' ? equity : initialBalance;
        pnlUsd = Math.max(0, base) * rVal;
      } else {
        const riskBase = compounding === 'fractional' ? equity : initialBalance;
        const riskUsd = Math.max(0, riskBase) * riskFraction;
        pnlUsd = riskUsd * rVal;
      }

      equity = Math.max(0, equity + pnlUsd);

      if (equity > peakEquity) {
        peakEquity = equity;
      } else if (peakEquity > 0) {
        const ddPct = ((peakEquity - equity) / peakEquity) * 100;
        if (ddPct > maxDdPct) maxDdPct = ddPct;
      }

      if (pnlUsd < -1e-9) {
        curLoseStreak += 1;
        if (curLoseStreak > maxLoseStreak) maxLoseStreak = curLoseStreak;
      } else if (pnlUsd > 1e-9) {
        curLoseStreak = 0;
      }

      if (equity <= ruinFloor + 1e-6) {
        ruined = true;
      }
      if (equity >= personalTargetEquity - 1e-6) {
        personalTargetHit = true;
      }

      // 2. Prop evaluation state machine (active only until pass or breach)
      if (mode === 'prop' && propStatus === 'active') {
        let phasePnlUsd;
        if (isPctReturnMode) {
          const base = compounding === 'fractional' ? phaseEquity : initialBalance;
          phasePnlUsd = Math.max(0, base) * rVal;
        } else {
          const base = compounding === 'fractional' ? phaseEquity : initialBalance;
          phasePnlUsd = Math.max(0, base) * riskFraction * rVal;
        }

        phaseEquity = Math.max(0, phaseEquity + phasePnlUsd);
        if (phaseEquity > phaseIntradayPeak) {
          phaseIntradayPeak = phaseEquity;
        }

        let ddFloor;
        if (propSpec.drawdownType === 'intraday-trailing') {
          ddFloor = phaseIntradayPeak - propSpec.maxDrawdownUsd;
        } else if (propSpec.drawdownType === 'eod-trailing') {
          ddFloor = phaseEodPeak - propSpec.maxDrawdownUsd;
        } else {
          ddFloor = initialBalance - propSpec.maxDrawdownUsd;
        }

        if (
          propSpec.hasDailyLimit &&
          propSpec.dailyLossLimitUsd !== null &&
          phaseDayStartEquity - phaseEquity >= propSpec.dailyLossLimitUsd - 1e-6
        ) {
          propStatus = 'daily-loss';
        } else if (phaseEquity <= ddFloor + 1e-6) {
          propStatus = 'max-drawdown';
        }

        if (propStatus === 'active' && isDayEnd) {
          const dayNet = phaseEquity - phaseDayStartEquity;
          if (dayNet > maxSingleDayGain) maxSingleDayGain = dayNet;
          totalGainForConsistency += dayNet;
          phaseDaysTraded += 1;
          totalPropDays += 1;
          if (phaseEquity > phaseEodPeak) {
            phaseEodPeak = phaseEquity;
          }
          phaseDayStartEquity = phaseEquity;
        }

        if (propStatus === 'active') {
          const curPhase = propSpec.phases[phaseIdx];
          const targetEquity = initialBalance + curPhase.targetUsd;
          if (phaseEquity >= targetEquity - 1e-6 && phaseDaysTraded >= curPhase.minDays) {
            if (phaseIdx === 0) passedPhase1 = true;
            if (phaseIdx >= propSpec.phases.length - 1) {
              propStatus = 'passed';
            } else {
              phaseIdx += 1;
              phaseEquity = initialBalance;
              phaseDayStartEquity = initialBalance;
              phaseIntradayPeak = initialBalance;
              phaseEodPeak = initialBalance;
              phaseDaysTraded = 0;
            }
          }
        }
      }

      const stepNum = t + 1;
      const slot = milestoneSlot[stepNum];
      if (slot !== -1) {
        if (milestoneMatrix) {
          milestoneMatrix[slot][s] = equity;
        }
        if (pathTrace) {
          pathTrace[slot] = +equity.toFixed(2);
        }
      }
    }

    if (ruined) ruinedCount += 1;
    if (personalTargetHit) personalHitCount += 1;
    if (passedPhase1 || propStatus === 'passed') propPhase1PassCount += 1;

    if (mode === 'prop') {
      if (propStatus === 'passed') {
        propPassedCount += 1;
        totalPassDays += totalPropDays;
        const maxDayShare =
          totalGainForConsistency > 0 ? (maxSingleDayGain / totalGainForConsistency) * 100 : 100;
        const meetsConsistency = maxDayShare <= consistencyLimitPct + 1e-6;
        if (meetsConsistency) consistencyPassOnPassCount += 1;
        if (meetsConsistency && totalPropDays >= payoutFreqDays) payoutCycleReadyCount += 1;
      } else if (propStatus === 'daily-loss') dailyBreachCount += 1;
      else if (propStatus === 'max-drawdown') maxDdBreachCount += 1;
      else horizonExpiredCount += 1;
    }

    finalEquities[s] = equity;
    maxDdPcts[s] = maxDdPct;
    maxLoseStreaks[s] = maxLoseStreak;

    if (pathTrace) {
      samplePaths.push({ id: s, values: pathTrace, propStatus, ruined });
    }
  }

  const sortedFinal = Float64Array.from(finalEquities).sort();
  const sortedDd = Float64Array.from(maxDdPcts).sort();
  const sortedStreaks = Float64Array.from(maxLoseStreaks).sort();

  const medianFinalEquity = +percentileSorted(sortedFinal, 50).toFixed(2);
  const p5FinalEquity = +percentileSorted(sortedFinal, 5).toFixed(2);
  const p95FinalEquity = +percentileSorted(sortedFinal, 95).toFixed(2);
  const medianReturnPct = +(((medianFinalEquity - initialBalance) / initialBalance) * 100).toFixed(2);

  const equityQuantileSeries = collectPaths
    ? milestones.map((tradeIdx, m) => {
        const colSorted = Float64Array.from(milestoneMatrix[m]).sort();
        return {
          trade: tradeIdx,
          p5: +percentileSorted(colSorted, 5).toFixed(2),
          p25: +percentileSorted(colSorted, 25).toFixed(2),
          p50: +percentileSorted(colSorted, 50).toFixed(2),
          p75: +percentileSorted(colSorted, 75).toFixed(2),
          p95: +percentileSorted(colSorted, 95).toFixed(2),
        };
      })
    : [];

  const ddThresholdForHistogram = mode === 'prop' ? propSpec.maxDrawdownPct : ruinThresholdPct;

  return {
    riskPct: Number(riskPct),
    simulations,
    horizonTrades,
    initialBalance,
    riskOfRuinPct: +((ruinedCount / simulations) * 100).toFixed(1),
    targetPassPct:
      mode === 'prop'
        ? +((propPassedCount / simulations) * 100).toFixed(1)
        : +((personalHitCount / simulations) * 100).toFixed(1),
    phase1PassPct: +((propPhase1PassCount / simulations) * 100).toFixed(1),
    medianFinalEquity,
    medianReturnPct,
    p5FinalEquity,
    p95FinalEquity,
    medianMaxDdPct: +percentileSorted(sortedDd, 50).toFixed(1),
    p95MaxDdPct: +percentileSorted(sortedDd, 95).toFixed(1),
    medianMaxLoseStreak: Math.round(percentileSorted(sortedStreaks, 50)),
    p95MaxLoseStreak: Math.round(percentileSorted(sortedStreaks, 95)),
    breachReasons: {
      dailyLossPct: +((dailyBreachCount / simulations) * 100).toFixed(1),
      maxDrawdownPct: +((maxDdBreachCount / simulations) * 100).toFixed(1),
      horizonExpiredPct: +((horizonExpiredCount / simulations) * 100).toFixed(1),
    },
    propPayoutStats: {
      consistencyPassPct: propPassedCount > 0 ? +((consistencyPassOnPassCount / propPassedCount) * 100).toFixed(1) : 0,
      payoutReadyPct: +((payoutCycleReadyCount / simulations) * 100).toFixed(1),
      avgDaysToPass: propPassedCount > 0 ? Math.round(totalPassDays / propPassedCount) : 0,
      consistencyLimitPct,
      payoutFreqDays,
    },
    equityQuantileSeries,
    samplePaths,
    ddHistogram: collectPaths ? buildDdHistogram(maxDdPcts, ddThresholdForHistogram) : [],
    streakHistogram: collectPaths ? buildStreakHistogram(maxLoseStreaks) : [],
  };
}

/**
 * Run a full multi-risk Monte Carlo sweep across the user's primary risk size
 * plus standard comparison tiers, collecting complete charts for every tier so
 * clicking any row updates the Fan Chart & Histograms instantaneously.
 */
export function runMonteCarloSweep({ trades, config = {}, onProgress } = {}) {
  const mergedConfig = {
    ...DEFAULT_SIM_CONFIG,
    ...config,
    propRules: {
      ...DEFAULT_SIM_CONFIG.propRules,
      ...(config.propRules || {}),
    },
  };

  const pool = normalizeTradePool(trades, mergedConfig);
  const baseSeed = normalizeSeed(mergedConfig.lockSeed ? mergedConfig.seed : null);

  const primaryRisk = +(Math.max(0.05, Math.min(25, Number(mergedConfig.riskPerTradePct) || 1.0))).toFixed(2);
  const rawTiers = Array.isArray(mergedConfig.sweepTiers) && mergedConfig.sweepTiers.length > 0
    ? mergedConfig.sweepTiers
    : DEFAULT_RISK_SWEEP;

  const tierSet = new Set(rawTiers.map((r) => +Number(r).toFixed(2)).filter((r) => r > 0 && r <= 25));
  tierSet.add(primaryRisk);
  const tiers = [...tierSet].sort((a, b) => a - b);

  const tierResults = [];
  for (let i = 0; i < tiers.length; i++) {
    const r = tiers[i];
    // Derive independent deterministic sub-seed per risk percentage
    const tierSeed = (baseSeed ^ Math.imul(Math.round(r * 100) + 1, 0x9e3779b1)) >>> 0;
    const res = simulateRiskTier({
      pool,
      config: mergedConfig,
      riskPct: r,
      seed: tierSeed,
      collectPaths: true,
    });
    tierResults.push(res);
    if (typeof onProgress === 'function') {
      onProgress({
        completedTiers: i + 1,
        totalTiers: tiers.length,
        pct: Math.round(((i + 1) / tiers.length) * 100),
      });
    }
  }

  // Pick optimal recommended risk tier:
  // In Prop mode: maximize targetPassPct (break ties by lower P95 Max DD, then higher median return)
  // In Personal mode: maximize medianFinalEquity among tiers with riskOfRuinPct <= 5% (else lowest ruin)
  let recommendedRiskPct = primaryRisk;
  if (tierResults.length > 0) {
    if (mergedConfig.mode === 'prop') {
      const sorted = [...tierResults].sort((a, b) => {
        if (b.targetPassPct !== a.targetPassPct) return b.targetPassPct - a.targetPassPct;
        if (a.p95MaxDdPct !== b.p95MaxDdPct) return a.p95MaxDdPct - b.p95MaxDdPct;
        return b.medianFinalEquity - a.medianFinalEquity;
      });
      recommendedRiskPct = sorted[0].riskPct;
    } else {
      const safe = tierResults.filter((t) => t.riskOfRuinPct <= 5);
      const candidates = safe.length > 0 ? safe : tierResults;
      const sorted = [...candidates].sort((a, b) => {
        if (safe.length === 0 && a.riskOfRuinPct !== b.riskOfRuinPct) {
          return a.riskOfRuinPct - b.riskOfRuinPct;
        }
        return b.medianFinalEquity - a.medianFinalEquity;
      });
      recommendedRiskPct = sorted[0].riskPct;
    }
  }

  return {
    seedUsed: baseSeed,
    primaryRiskPct: primaryRisk,
    recommendedRiskPct,
    poolStats: pool.stats,
    propSpec: resolvePropRuleSpec(mergedConfig),
    tiers: tierResults,
  };
}
