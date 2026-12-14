import { describe, it, expect } from 'vitest';
import {
  PORTFOLIO_ALL_LIVE_ID,
  PORTFOLIO_ALL_DEMO_ID,
  isPortfolioAccountId,
  getPortfolioAccountType,
  normalizeRiskProfile,
  evaluateLiveAccountRisk,
  detectCorrelatedCopyRisk,
  computeCashRoiStats,
  computeTradeManagementMetrics,
} from './proRisk.js';

describe('shared/proRisk', () => {
  describe('portfolio helpers', () => {
    it('identifies live and demo portfolio virtual IDs', () => {
      expect(isPortfolioAccountId(PORTFOLIO_ALL_LIVE_ID)).toBe(true);
      expect(isPortfolioAccountId(PORTFOLIO_ALL_DEMO_ID)).toBe(true);
      expect(isPortfolioAccountId('acc-123')).toBe(false);
      expect(getPortfolioAccountType(PORTFOLIO_ALL_LIVE_ID)).toBe('Live');
      expect(getPortfolioAccountType(PORTFOLIO_ALL_DEMO_ID)).toBe('Demo');
      expect(getPortfolioAccountType('acc-123')).toBeNull();
    });
  });

  describe('evaluateLiveAccountRisk', () => {
    it('computes static, eod_trailing, and intraday_trailing drawdown floors correctly', () => {
      const baseTrades = [
        // Day 1: +1500 then -500 -> Peak intraday = 51,500, EOD = 51,000
        { id: 't1', date: '2026-04-01', entryTime: '09:30', pnl: 1500, commission: 0 },
        { id: 't2', date: '2026-04-01', entryTime: '11:00', pnl: -500, commission: 0 },
        // Day 2 (today): -600 -> current equity = 50,400
        { id: 't3', date: '2026-04-02', entryTime: '10:00', pnl: -600, commission: 0 },
      ];

      const staticRes = evaluateLiveAccountRisk(
        {
          id: 'a1',
          balance: 50000,
          riskProfile: normalizeRiskProfile({
            enabled: true,
            drawdownType: 'static',
            maxDrawdownAmount: 2000,
          }),
        },
        baseTrades,
        { todayDate: '2026-04-02' }
      );
      expect(staticRes.currentEquity).toBe(50400);
      expect(staticRes.referencePeak).toBe(50000);
      expect(staticRes.floorEquity).toBe(48000);
      expect(staticRes.ddRemaining).toBe(2400);
      expect(staticRes.status).toBe('safe');

      const eodRes = evaluateLiveAccountRisk(
        {
          id: 'a1',
          balance: 50000,
          riskProfile: normalizeRiskProfile({
            enabled: true,
            drawdownType: 'eod_trailing',
            maxDrawdownAmount: 2000,
          }),
        },
        baseTrades,
        { todayDate: '2026-04-02' }
      );
      // EOD peak after Day 1 closed was 51,000 -> floor = 49,000 -> remaining = 1,400
      expect(eodRes.referencePeak).toBe(51000);
      expect(eodRes.floorEquity).toBe(49000);
      expect(eodRes.ddRemaining).toBe(1400);

      const intradayRes = evaluateLiveAccountRisk(
        {
          id: 'a1',
          balance: 50000,
          riskProfile: normalizeRiskProfile({
            enabled: true,
            drawdownType: 'intraday_trailing',
            maxDrawdownAmount: 2000,
          }),
        },
        baseTrades,
        { todayDate: '2026-04-02' }
      );
      // Intraday peak was 51,500 -> floor = 49,500 -> remaining = 900 -> 55% used
      expect(intradayRes.referencePeak).toBe(51500);
      expect(intradayRes.floorEquity).toBe(49500);
      expect(intradayRes.ddRemaining).toBe(900);
      expect(intradayRes.ddUsed).toBe(1100);
    });

    it('triggers daily loss breach, consistency warning, trade cap, and tilt streak alerts', () => {
      const account = {
        id: 'prop-1',
        balance: 50000,
        riskProfile: {
          enabled: true,
          drawdownType: 'static',
          maxDrawdownAmount: 3000,
          dailyLossLimit: 1000,
          profitTarget: 3000,
          consistencyMaxDayPct: 40,
          maxTradesPerDay: 2,
          tiltLossStreak: 3,
          warningThresholdPct: 75,
        },
      };

      const trades = [
        // Huge green day = $2,500 net
        { id: '1', date: '2026-04-01', entryTime: '09:30', pnl: 2510, commission: 10 },
        // Today: 3 losing trades totaling -$1,050 net (breaches $1,000 DLL, >2 trades/day, 3-loss streak)
        { id: '2', date: '2026-04-02', entryTime: '09:35', pnl: -345, commission: 5 },
        { id: '3', date: '2026-04-02', entryTime: '10:05', pnl: -345, commission: 5 },
        { id: '4', date: '2026-04-02', entryTime: '10:35', pnl: -345, commission: 5 },
      ];

      const res = evaluateLiveAccountRisk(account, trades, { todayDate: '2026-04-02' });
      expect(res.status).toBe('breached');
      expect(res.todayPnl).toBe(-1050);
      expect(res.dailyRemaining).toBe(-50);
      expect(res.consistencyBreach).toBe(true);
      expect(res.tiltTriggered).toBe(true);
      expect(res.consecutiveLosses).toBe(3);

      const codes = res.alerts.map((a) => a.code);
      expect(codes).toContain('daily_loss_breach');
      expect(codes).toContain('consistency_warn');
      expect(codes).toContain('max_trades_breach');
      expect(codes).toContain('tilt_streak');
    });
  });

  describe('detectCorrelatedCopyRisk', () => {
    it('flags same-symbol same-direction positions opened across multiple accounts in the same window', () => {
      const accounts = [
        { id: 'a1', name: 'Apex-1' },
        { id: 'a2', name: 'Apex-2' },
        { id: 'a3', name: 'Topstep-1' },
      ];
      const trades = [
        { accountId: 'a1', date: '2026-04-02', entryTime: '09:32', symbol: 'NQ', direction: 'Long', pnl: -400, commission: 4 },
        { accountId: 'a2', date: '2026-04-02', entryTime: '09:35', symbol: 'nq', direction: 'Long', pnl: -400, commission: 4 },
        { accountId: 'a3', date: '2026-04-02', entryTime: '11:10', symbol: 'ES', direction: 'Short', pnl: 200, commission: 2 },
      ];

      const groups = detectCorrelatedCopyRisk(accounts, trades);
      expect(groups).toHaveLength(1);
      expect(groups[0]).toMatchObject({
        date: '2026-04-02',
        symbol: 'NQ',
        direction: 'Long',
        accountCount: 2,
        accountNames: ['Apex-1', 'Apex-2'],
        combinedPnl: -808,
      });
    });
  });

  describe('computeCashRoiStats', () => {
    it('calculates net prop cashflow and ROI percentage accurately', () => {
      const stats = computeCashRoiStats([
        { type: 'eval_fee', amount: 150 },
        { type: 'reset_fee', amount: 100 },
        { type: 'fee_refund', amount: 50 },
        { type: 'payout', amount: 1200 },
        { type: 'deposit', amount: 500 },
        { type: 'withdrawal', amount: 200 },
      ]);

      expect(stats.evalFees).toBe(150);
      expect(stats.resetFees).toBe(100);
      expect(stats.totalFees).toBe(250);
      expect(stats.totalPayouts).toBe(1200);
      expect(stats.refunds).toBe(50);
      // Net prop cashflow = payouts (1200) + refunds (50) - fees (250) = 1000
      expect(stats.netPropCashflow).toBe(1000);
      // ROI = 1000 / 250 * 100 = 400%
      expect(stats.roiPct).toBe(400);
      // Net all = 1200 + 200 + 50 - 250 - 500 = 700
      expect(stats.netAllCashflow).toBe(700);
    });
  });

  describe('computeTradeManagementMetrics', () => {
    it('computes MFE capture %, MAE/Risk %, and tightened vs widened stop drift', () => {
      const tightenedLong = computeTradeManagementMetrics({
        direction: 'Long',
        entryPrice: 20000,
        exitPrice: 20030,
        initialStopLoss: 19980,
        stopLoss: 20005, // tightened +25 points in favor
        mfe: 40,
        mae: 10,
        slPoints: 20,
        pnl: 600,
        commission: 5,
      });

      expect(tightenedLong.captureRatioPct).toBe(75); // 30 / 40
      expect(tightenedLong.maeToRiskPct).toBe(50); // 10 / 20
      expect(tightenedLong.stopMoved).toBe(true);
      expect(tightenedLong.stopDriftPoints).toBe(25);
      expect(tightenedLong.netPnl).toBe(595);

      const widenedShort = computeTradeManagementMetrics({
        direction: 'Short',
        entryPrice: 5000,
        exitPrice: 5015,
        initialStopLoss: 5010,
        stopLoss: 5020, // widened -10 points against short
        mfe: 5,
        mae: 20,
        slPoints: 10,
        pnl: -750,
        commission: 4,
      });

      expect(widenedShort.stopMoved).toBe(true);
      expect(widenedShort.stopDriftPoints).toBe(-10);
      expect(widenedShort.maeToRiskPct).toBe(200);
    });
  });
});
