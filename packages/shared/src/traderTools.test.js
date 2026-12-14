import { describe, it, expect } from 'vitest';
import {
  getFuturesRollCalendar,
  computeKillzoneStatus,
  computeOrbLevelsManual,
  computeSessionLevelsFromBars,
  findNewsBlackoutMatches,
  classifyMarketRegimeFromBars,
  computeCurrencyStrength,
  computeCorrelationMatrix,
  simulateCounterfactualEquity,
  computeOptimalStopTarget,
  computeStrategyDrift,
  detectTiltPatterns,
  evaluateAutoTagRules,
  evaluatePriceIndicatorAlert,
} from './traderTools.js';

describe('traderTools quantitative engines', () => {
  it('computes quarterly futures roll calendar and US holidays', () => {
    const cal = getFuturesRollCalendar(2026);
    expect(cal.rolls).toHaveLength(4);
    expect(cal.rolls[0].fromContract).toBe('H26');
    expect(cal.rolls[0].toContract).toBe('M26');
    expect(cal.holidays.some((h) => h.name === 'Thanksgiving Day')).toBe(true);
  });

  it('computes active killzone status and next macro', () => {
    // 2026-06-15 14:00:00Z = 10:00:00 EDT (NY AM Killzone + London Close KZ + RTH 09:50 Macro active)
    const ts = Date.parse('2026-06-15T14:00:00Z');
    const status = computeKillzoneStatus(ts, [
      { id: 'u1', name: 'Personal Open', startMin: 570, endMin: 630 },
    ]);
    expect(status.activeKillzones.some((k) => k.id === 'ny_am_kz')).toBe(true);
    expect(status.activeKillzones.some((k) => k.id === 'u1')).toBe(true);
    expect(status.nextMacro.id).toBe('macro_0950');
    expect(status.nextMacro.active).toBe(true);
  });

  it('computes ORB manual levels & notebook payload', () => {
    const orb = computeOrbLevelsManual({
      rangeHigh: 20100,
      rangeLow: 20000,
      priorHigh: 20200,
      priorLow: 19800,
      priorClose: 20050,
    });
    expect(orb.width).toBe(100);
    expect(orb.midpoint).toBe(20050);
    expect(orb.extensions[1].up).toBe(20200);
    expect(orb.keyLevelsPayload.length).toBeGreaterThanOrEqual(5);
  });

  it('computes RTH ORB, IB, PDH/PDL, and Value Area from bars', () => {
    // 2026-06-15 EDT = UTC-4 -> 09:30 ET = 13:30 UTC
    const basePrev = Date.parse('2026-06-12T13:30:00Z') / 1000;
    const baseDay = Date.parse('2026-06-15T13:30:00Z') / 1000;
    const bars = [
      { time: basePrev, open: 100, high: 112, low: 98, close: 110, volume: 1000 },
      { time: basePrev + 3600, open: 110, high: 115, low: 105, close: 108, volume: 900 },
      { time: baseDay, open: 109, high: 114, low: 106, close: 113, volume: 1200 }, // 09:30 ET
      { time: baseDay + 900, open: 113, high: 120, low: 112, close: 119, volume: 1500 }, // 09:45 ET
      { time: baseDay + 1800, open: 119, high: 122, low: 115, close: 121, volume: 1100 }, // 10:00 ET
      { time: baseDay + 3600, open: 121, high: 125, low: 118, close: 124, volume: 1400 }, // 10:30 ET
    ];
    const levels = computeSessionLevelsFromBars(bars, { orbMinutes: 15 });
    expect(levels.orbHigh).toBe(114);
    expect(levels.orbLow).toBe(106);
    expect(levels.pdh).toBe(115);
    expect(levels.pdl).toBe(98);
    expect(levels.valueArea.poc).toBeGreaterThan(106);
    expect(levels.orbStats.breakoutDays).toBe(1);
  });

  it('matches high-impact news blackout trades accurately', () => {
    const trades = [
      { id: 't1', date: '2026-06-15', entryTime: '12:35', pnl: -250 },
      { id: 't2', date: '2026-06-15', entryTime: '15:00', pnl: 300 },
    ];
    const events = [
      { id: 'e1', date: '2026-06-15', time: '12:30', impact: 'high', title: 'CPI YoY', currency: 'USD' },
    ];
    const res = findNewsBlackoutMatches(trades, events, 15);
    expect(res.newsWindowTrades).toBe(1);
    expect(res.cleanTrades).toBe(1);
    expect(res.newsWindowPnl).toBe(-250);
    expect(res.cleanPnl).toBe(300);
  });

  it('classifies trending vs ranging market regimes', () => {
    const trendBars = Array.from({ length: 15 }, (_, i) => ({
      open: 100 + i * 2,
      high: 101 + i * 2,
      low: 99 + i * 2,
      close: 101 + i * 2,
    }));
    const res = classifyMarketRegimeFromBars(trendBars);
    expect(res.regime.startsWith('trend_')).toBe(true);
  });

  it('computes currency strength and cross-asset correlation matrix', () => {
    const strength = computeCurrencyStrength([
      { pair: 'EURUSD', changePct: 0.8 },
      { pair: 'GBPUSD', changePct: 0.6 },
      { pair: 'USDJPY', changePct: -0.9 },
    ]);
    const eur = strength.find((s) => s.currency === 'EUR');
    const usd = strength.find((s) => s.currency === 'USD');
    expect(eur.strengthScore).toBeGreaterThan(usd.strengthScore);

    const corr = computeCorrelationMatrix({
      NQ: [100, 102, 105, 108, 112],
      ES: [50, 51, 52.5, 54, 56],
      DXY: [100, 98, 95.12, 92.4, 88.98],
    });
    expect(corr.matrix[0][1]).toBeGreaterThan(0.95);
    expect(corr.matrix[0][2]).toBeLessThan(-0.95);
  });

  it('simulates counterfactual equity and optimal stop/target sweep', () => {
    const trades = [
      { id: '1', date: '2026-06-01', entryTime: '09:35', exitTime: '09:45', pnl: -100, slPoints: 10, mae: 12, mfe: 4, behaviorTags: [] },
      { id: '2', date: '2026-06-01', entryTime: '09:47', exitTime: '09:55', pnl: -200, slPoints: 10, mae: 11, mfe: 2, behaviorTags: ['revenge_trade'] },
      { id: '3', date: '2026-06-01', entryTime: '10:05', exitTime: '10:30', pnl: 300, slPoints: 10, mae: 3, mfe: 35, behaviorTags: [] },
    ];
    const whatIf = simulateCounterfactualEquity(trades, { excludeBehaviorTags: ['revenge_trade'] });
    expect(whatIf.skippedTrades).toBe(1);
    expect(whatIf.netDelta).toBe(200);

    const opt = computeOptimalStopTarget(trades);
    expect(opt.sampleSize).toBe(3);
    expect(opt.bestCell).not.toBeNull();
  });

  it('detects strategy drift, tilt incidents, auto-tag rules, and alerts', () => {
    const live = [{ strategyId: 's1', pnl: -100, commission: 5 }, { strategyId: 's1', pnl: 120, commission: 5 }];
    const bt = [{ strategyId: 's1', pnl: 200 }, { strategyId: 's1', pnl: 250 }];
    const drift = computeStrategyDrift(live, bt, [{ id: 's1', name: 'ORB' }]);
    expect(drift.strategies[0].winRateDriftPct).toBe(-50);

    const tilt = detectTiltPatterns([
      { id: 'a', date: '2026-06-02', entryTime: '09:30', exitTime: '09:35', pnl: -150, quantity: 1 },
      { id: 'b', date: '2026-06-02', entryTime: '09:37', exitTime: '09:45', pnl: -300, quantity: 3 },
      { id: 'c', date: '2026-06-02', entryTime: '11:00', exitTime: '11:20', pnl: 200, quantity: 1 },
    ]);
    expect(tilt.totalIncidents).toBe(1);
    expect(tilt.totalTiltCost).toBe(300);

    const tagRes = evaluateAutoTagRules(
      { symbol: 'NQ', entryTime: '09:37', exitTime: '09:38', quantity: 3, mae: 15, mfe: 5 },
      [
        { conditionType: 'reentry_within_min', thresholdValue: '5', assignBehaviorTag: 'revenge_trade', enabled: true },
        { conditionType: 'hold_minutes_lt', thresholdValue: '2', assignBehaviorTag: 'early_exit', enabled: true },
      ],
      { prevWasLoss: true, minutesSinceLastExit: 2 }
    );
    expect(tagRes.behaviorTags).toContain('revenge_trade');
    expect(tagRes.behaviorTags).toContain('early_exit');

    expect(
      evaluatePriceIndicatorAlert(
        { conditionType: 'price_cross_above', threshold: 20000, enabled: true },
        { prevPrice: 19995, price: 20002 }
      )
    ).toBe(true);
  });
});
