import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SIM_CONFIG,
  extractPropRulesFromTemplate,
  normalizeTradePool,
  runMonteCarloSweep,
  simulateRiskTier,
} from '../monteCarlo.js';

function makeTrade(overrides = {}) {
  return {
    id: Math.random().toString(36).slice(2),
    date: '2026-10-01',
    entryMinutes: 570,
    strategyId: 'strat-1',
    symbol: 'NQ',
    session: 'New York',
    dir: 'Long',
    realizedR: 1.5,
    pnl: 1500,
    ...overrides,
  };
}

describe('Monte Carlo & Risk-of-Ruin engine', () => {
  it('handles empty trade pool gracefully without crashing', () => {
    const res = runMonteCarloSweep({
      trades: [],
      config: { simulations: 500, horizonTrades: 50, riskPerTradePct: 1.0 },
    });
    expect(res.poolStats.eligibleCount).toBe(0);
    expect(res.tiers.length).toBeGreaterThan(0);
    expect(res.tiers[0].riskOfRuinPct).toBe(0);
    expect(res.tiers[0].medianFinalEquity).toBe(100000);
  });

  it('produces identical deterministic outputs for the same locked seed', () => {
    const trades = [
      makeTrade({ date: '2026-10-01', realizedR: 2.0, pnl: 2000 }),
      makeTrade({ date: '2026-10-01', realizedR: -1.0, pnl: -1000 }),
      makeTrade({ date: '2026-10-02', realizedR: 1.5, pnl: 1500 }),
      makeTrade({ date: '2026-10-03', realizedR: -1.0, pnl: -1000 }),
      makeTrade({ date: '2026-10-04', realizedR: 2.5, pnl: 2500 }),
    ];

    const cfg = {
      ...DEFAULT_SIM_CONFIG,
      simulations: 500,
      horizonTrades: 60,
      seed: 99123,
      lockSeed: true,
    };

    const runA = runMonteCarloSweep({ trades, config: cfg });
    const runB = runMonteCarloSweep({ trades, config: cfg });
    const runDiffSeed = runMonteCarloSweep({
      trades,
      config: { ...cfg, seed: 55443 },
    });

    expect(runA.seedUsed).toBe(99123);
    expect(runA.tiers).toEqual(runB.tiers);
    expect(runA.tiers[3].medianFinalEquity).not.toEqual(runDiffSeed.tiers[3].medianFinalEquity);
  });

  it('computes 0% ruin & 100% pass for an all-winning trade pool meeting min days', () => {
    const trades = [
      makeTrade({ date: '2026-10-01', realizedR: 2.0, pnl: 2000 }),
      makeTrade({ date: '2026-10-02', realizedR: 2.5, pnl: 2500 }),
      makeTrade({ date: '2026-10-03', realizedR: 1.5, pnl: 1500 }),
    ];

    const res = runMonteCarloSweep({
      trades,
      config: {
        mode: 'prop',
        simulations: 300,
        horizonTrades: 40,
        riskPerTradePct: 2.0,
        sweepTiers: [2.0],
        initialBalance: 100000,
        tradesPerDayMode: 'custom',
        customTradesPerDay: 1,
        propRules: {
          phase1TargetPct: 10,
          phase2TargetPct: 5,
          hasPhase2: true,
          dailyLossLimitPct: 5,
          hasDailyLimit: true,
          maxDrawdownPct: 10,
          drawdownType: 'static',
          minDaysPerPhase: 4,
        },
        seed: 777,
        lockSeed: true,
      },
    });

    const t = res.tiers[0];
    expect(t.riskOfRuinPct).toBe(0);
    expect(t.targetPassPct).toBe(100);
    expect(t.medianMaxDdPct).toBe(0);
    expect(t.medianMaxLoseStreak).toBe(0);
  });

  it('computes 100% ruin & daily/max drawdown breach for an all-losing trade pool', () => {
    const trades = [
      makeTrade({ date: '2026-10-01', realizedR: -1.0, pnl: -1000 }),
      makeTrade({ date: '2026-10-02', realizedR: -1.2, pnl: -1200 }),
    ];

    const res = runMonteCarloSweep({
      trades,
      config: {
        mode: 'prop',
        simulations: 300,
        horizonTrades: 50,
        riskPerTradePct: 2.0,
        sweepTiers: [2.0],
        initialBalance: 100000,
        ruinThresholdPct: 15,
        tradesPerDayMode: 'custom',
        customTradesPerDay: 3,
        propRules: {
          phase1TargetPct: 10,
          hasPhase2: false,
          dailyLossLimitPct: 4,
          hasDailyLimit: true,
          maxDrawdownPct: 8,
          drawdownType: 'static',
          minDaysPerPhase: 0,
        },
        seed: 1234,
        lockSeed: true,
      },
    });

    const t = res.tiers[0];
    expect(t.riskOfRuinPct).toBe(100);
    expect(t.targetPassPct).toBe(0);
    expect(t.breachReasons.dailyLossPct + t.breachReasons.maxDrawdownPct).toBe(100);
  });

  it('enforces intraday-trailing drawdown strictly tighter than static drawdown on volatile winners-then-pullback', () => {
    // Expectancy > 0 overall, but large intraday swings: +3R then -2R/-2R
    const trades = [
      makeTrade({ date: '2026-10-01', realizedR: 3.0 }),
      makeTrade({ date: '2026-10-02', realizedR: -2.0 }),
      makeTrade({ date: '2026-10-03', realizedR: -1.5 }),
      makeTrade({ date: '2026-10-04', realizedR: 2.5 }),
    ];

    const pool = normalizeTradePool(trades);

    const staticTier = simulateRiskTier({
      pool,
      riskPct: 2.0,
      seed: 42,
      config: {
        mode: 'prop',
        simulations: 600,
        horizonTrades: 50,
        initialBalance: 100000,
        tradesPerDayMode: 'custom',
        customTradesPerDay: 2,
        propRules: {
          phase1TargetPct: 8,
          hasPhase2: false,
          hasDailyLimit: false,
          maxDrawdownPct: 6,
          drawdownType: 'static',
          minDaysPerPhase: 0,
        },
      },
    });

    const trailingTier = simulateRiskTier({
      pool,
      riskPct: 2.0,
      seed: 42,
      config: {
        mode: 'prop',
        simulations: 600,
        horizonTrades: 50,
        initialBalance: 100000,
        tradesPerDayMode: 'custom',
        customTradesPerDay: 2,
        propRules: {
          phase1TargetPct: 8,
          hasPhase2: false,
          hasDailyLimit: false,
          maxDrawdownPct: 6,
          drawdownType: 'intraday-trailing',
          minDaysPerPhase: 0,
        },
      },
    });

    expect(trailingTier.breachReasons.maxDrawdownPct).toBeGreaterThanOrEqual(
      staticTier.breachReasons.maxDrawdownPct
    );
    expect(trailingTier.targetPassPct).toBeLessThanOrEqual(staticTier.targetPassPct);
  });

  it('normalizes trades with missing stop-loss cleanly in r-prefer vs r-only modes', () => {
    const trades = [
      makeTrade({ realizedR: 2.0, pnl: 2000 }),
      makeTrade({ realizedR: null, slPoints: null, entryPrice: null, stopLoss: null, pnl: -500 }),
      makeTrade({ realizedR: null, slPoints: null, entryPrice: null, stopLoss: null, pnl: 1000 }),
    ];

    const preferPool = normalizeTradePool(trades, {
      normalization: 'r-prefer',
      initialBalance: 100000,
      fallbackRiskPct: 1.0,
    });
    expect(preferPool.stats.eligibleCount).toBe(3);
    expect(preferPool.stats.rExplicitCount).toBe(1);
    expect(preferPool.stats.fallbackCount).toBe(2);
    expect(preferPool.stats.rCoveragePct).toBe(33);
    expect(preferPool.units).toEqual([2.0, -0.5, 1.0]);

    const strictPool = normalizeTradePool(trades, {
      normalization: 'r-only',
      initialBalance: 100000,
    });
    expect(strictPool.stats.eligibleCount).toBe(1);
    expect(strictPool.units).toEqual([2.0]);
  });

  it('extracts valid prop templates for Forex & Futures firms', () => {
    const ftmo = extractPropRulesFromTemplate('ftmo', 'ftmo-2step', 100000);
    expect(ftmo.initialBalance).toBe(100000);
    expect(ftmo.propRules.hasPhase2).toBe(true);
    expect(ftmo.propRules.phase1TargetPct).toBe(10);
    expect(ftmo.propRules.phase2TargetPct).toBe(5);
    expect(ftmo.propRules.dailyLossLimitPct).toBe(5);
    expect(ftmo.propRules.maxDrawdownPct).toBe(10);
    expect(ftmo.propRules.minDaysPerPhase).toBe(4);

    const apex = extractPropRulesFromTemplate('apex', 'apex-eod', 50000);
    expect(apex.initialBalance).toBe(50000);
    expect(apex.propRules.drawdownType).toBe('eod-trailing');
    expect(apex.propRules.maxDrawdownPct).toBe(4); // $2000 / $50000
    expect(apex.propRules.dailyLossLimitPct).toBe(2); // $1000 / $50000
  });

  it('supports daily-block bootstrap while filtering by strategy', () => {
    const trades = [
      makeTrade({ date: '2026-10-01', strategyId: 's1', realizedR: 2.0 }),
      makeTrade({ date: '2026-10-01', strategyId: 's1', realizedR: -1.0 }),
      makeTrade({ date: '2026-10-02', strategyId: 's1', realizedR: 1.5 }),
      makeTrade({ date: '2026-10-02', strategyId: 's2', realizedR: -4.0 }),
    ];

    const pool = normalizeTradePool(trades, { strategyId: 's1' });
    expect(pool.stats.eligibleCount).toBe(3);
    expect(pool.stats.activeDays).toBe(2);
    expect(pool.dayBlocks.length).toBe(2);

    const res = simulateRiskTier({
      pool,
      riskPct: 1.0,
      seed: 111,
      config: { samplingMode: 'daily-block', simulations: 200, horizonTrades: 30 },
    });
    expect(res.riskOfRuinPct).toBe(0);
    expect(res.equityQuantileSeries.length).toBe(31);
  });
});
