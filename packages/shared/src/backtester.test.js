import { describe, it, expect } from 'vitest';
import {
  getPointValue,
  getAssetSpec,
  computeBacktestPnl,
  computeSpreadSlippagePrice,
  computeOvernightSwap,
  propFirmConfigSchema,
} from './backtester.js';

describe('shared/backtester - Multi-Asset Specs & Simulation', () => {
  describe('getPointValue & getAssetSpec', () => {
    it('returns exact pointValue for futures contracts & strips month suffixes', () => {
      expect(getPointValue('NQ')).toBe(20);
      expect(getPointValue('ES')).toBe(50);
      expect(getPointValue('MNQ')).toBe(2);
      expect(getPointValue('CL')).toBe(1000);
      expect(getPointValue('NQM24')).toBe(20);
      expect(getPointValue('ESU23!')).toBe(50);
    });

    it('supports Forex, Metals, Indices, Equities, and Crypto without throwing', () => {
      expect(getPointValue('EURUSD')).toBe(100000);
      expect(getPointValue('XAUUSD')).toBe(100);
      expect(getPointValue('US100')).toBe(1);
      expect(getPointValue('NVDA')).toBe(1);
      expect(getPointValue('BTCUSD')).toBe(1);
      expect(getPointValue('USDJPY', { price: 150 })).toBeCloseTo(100000 / 150, 4);
      expect(getAssetSpec('EURUSD').assetClass).toBe('forex');
      expect(getAssetSpec('SPY').qtyUnit).toBe('shares');
    });

    it('falls back safely for unlisted equities and throws on empty symbol', () => {
      expect(getPointValue('PLTR')).toBe(1);
      expect(() => getPointValue('')).toThrow('Symbol is required');
    });
  });

  describe('computeBacktestPnl', () => {
    it('computes P&L for futures, forex, metals, equities & crypto', () => {
      expect(computeBacktestPnl({
        side: 'long', entryPrice: 100, exitPrice: 105, quantity: 2, symbol: 'NQ',
      })).toBe(200);

      expect(computeBacktestPnl({
        side: 'short', entryPrice: 100, exitPrice: 95, quantity: 1, symbol: 'ES',
      })).toBe(250);

      // 0.1 lot EURUSD +50 pips (+0.0050) => $500
      expect(computeBacktestPnl({
        side: 'long', entryPrice: 1.0800, exitPrice: 1.0850, quantity: 0.1, symbol: 'EURUSD',
      })).toBe(50);

      // 1 lot XAUUSD +$12 => $1,200
      expect(computeBacktestPnl({
        side: 'long', entryPrice: 2600, exitPrice: 2612, quantity: 1, symbol: 'XAUUSD',
      })).toBe(1200);

      // 20 shares NVDA +$5 => $100
      expect(computeBacktestPnl({
        side: 'long', entryPrice: 130, exitPrice: 135, quantity: 20, symbol: 'NVDA',
      })).toBe(100);

      // 0.5 BTCUSD -$1000 => -$500
      expect(computeBacktestPnl({
        side: 'long', entryPrice: 90000, exitPrice: 89000, quantity: 0.5, symbol: 'BTCUSD',
      })).toBe(-500);
    });
  });

  describe('spread, slippage & overnight swap simulation', () => {
    it('applies half-spread and slippage adversely on entry and exit', () => {
      const longEntry = computeSpreadSlippagePrice({
        side: 'long', action: 'entry', rawPrice: 20000, symbol: 'NQ', spreadTicks: 2, slippageTicks: 1,
      });
      // NQ tick = 0.25 -> halfSpread = 0.25, slip = 0.25 -> +0.50
      expect(longEntry).toBe(20000.5);

      const longExit = computeSpreadSlippagePrice({
        side: 'long', action: 'exit', rawPrice: 20010, symbol: 'NQ', spreadTicks: 2, slippageTicks: 1,
      });
      expect(longExit).toBe(20009.5);
    });

    it('calculates overnight swap fees across UTC day boundaries', () => {
      const swap = computeOvernightSwap({
        side: 'long',
        quantity: 2,
        entryTime: '2026-10-01T14:00:00Z',
        exitTime: '2026-10-03T10:00:00Z',
        swapLongPerDay: -4.5,
        swapShortPerDay: -1.5,
      });
      // 2 UTC rollovers * 2 lots * -4.5 = -18
      expect(swap).toBe(-18);
    });
  });

  describe('propFirmConfigSchema validation', () => {
    it('validates required fields for percentage mode', () => {
      const valid = {
        firmName: 'FTMO',
        accountSize: 100000,
        profitTargetMode: 'pct',
        profitTargetPct: 10,
        maxDailyLossMode: 'pct',
        maxDailyLossPct: 5,
        maxTotalLossMode: 'pct',
        maxTotalLossPct: 10,
      };
      expect(() => propFirmConfigSchema.parse(valid)).not.toThrow();
    });

    it('requires usd amounts when mode is usd', () => {
      const invalid = {
        firmName: 'FTMO',
        accountSize: 100000,
        profitTargetMode: 'usd',
        maxDailyLossMode: 'pct',
        maxDailyLossPct: 5,
        maxTotalLossMode: 'pct',
        maxTotalLossPct: 10,
      };
      expect(() => propFirmConfigSchema.parse(invalid)).toThrow();
    });
  });
});