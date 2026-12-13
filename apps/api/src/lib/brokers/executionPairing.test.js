import { describe, it, expect } from 'vitest';
import {
  formatIsoToAccountDateTime,
  normalizeClosedTrade,
  pairExecutionsFifo,
  buildFuzzyReconcileSignature,
} from './executionPairing.js';

describe('executionPairing', () => {
  describe('formatIsoToAccountDateTime', () => {
    it('converts UTC timestamp into target account timezone', () => {
      // 2026-03-10 13:35:00Z = 09:35:00 EDT (America/New_York observes DST starting March 8, 2026)
      const res = formatIsoToAccountDateTime('2026-03-10T13:35:00.000Z', 'America/New_York');
      expect(res).toEqual({ date: '2026-03-10', time: '09:35:00' });
    });

    it('falls back safely on invalid timezone strings', () => {
      const res = formatIsoToAccountDateTime('2026-03-10T13:35:00.000Z', 'Mars/Olympus');
      expect(res).toEqual({ date: '2026-03-10', time: '13:35:00' });
    });
  });

  describe('normalizeClosedTrade', () => {
    it('normalizes webhook closed trade payloads and strips oversized fields', () => {
      const normalized = normalizeClosedTrade(
        {
          externalTradeId: 'mt5_99123',
          symbol: 'eurusd',
          direction: 'SELL',
          openedAt: '2026-04-01T12:00:00Z',
          closedAt: '2026-04-01T14:15:30Z',
          entryPrice: 1.08425,
          exitPrice: 1.08115,
          quantity: 2.5,
          pnl: 775.456,
          commission: -14.5,
          notes: 'EA auto-exit at TP1',
        },
        'UTC'
      );

      expect(normalized).toMatchObject({
        externalBrokerId: 'mt5_99123',
        date: '2026-04-01',
        entryTime: '12:00:00',
        exitTime: '14:15:30',
        direction: 'Short',
        symbol: 'EURUSD',
        entryPrice: 1.08425,
        exitPrice: 1.08115,
        quantity: 2.5,
        pnl: 775.46,
        commission: 14.5,
        notes: 'EA auto-exit at TP1',
      });
    });

    it('returns null when externalTradeId is missing', () => {
      expect(normalizeClosedTrade({ symbol: 'ES', pnl: 100 })).toBeNull();
    });
  });

  describe('pairExecutionsFifo', () => {
    it('pairs long scale-in and partial exits FIFO with pro-rated commissions and broker PnL', () => {
      const executions = [
        {
          externalFillId: 'f1',
          symbol: 'NQ',
          side: 'BUY',
          quantity: 2,
          price: 20000,
          commission: 4.0,
          multiplier: 20,
          timestamp: '2026-03-10T14:30:00Z',
        },
        {
          externalFillId: 'f2',
          symbol: 'NQ',
          side: 'SELL',
          quantity: 1,
          price: 20025,
          commission: 2.0,
          realizedPnl: 500,
          multiplier: 20,
          timestamp: '2026-03-10T14:40:00Z',
        },
        {
          externalFillId: 'f3',
          symbol: 'NQ',
          side: 'SELL',
          quantity: 1,
          price: 20040,
          commission: 2.0,
          realizedPnl: 800,
          multiplier: 20,
          timestamp: '2026-03-10T14:50:00Z',
        },
      ];

      const { closedTrades, remainingOpenLots } = pairExecutionsFifo(executions, [], {
        timeZone: 'America/New_York',
      });

      expect(remainingOpenLots).toHaveLength(0);
      expect(closedTrades).toHaveLength(2);
      expect(closedTrades[0]).toMatchObject({
        externalBrokerId: 'f1__f2_1',
        direction: 'Long',
        symbol: 'NQ',
        date: '2026-03-10',
        entryTime: '10:30:00',
        exitTime: '10:40:00',
        quantity: 1,
        entryPrice: 20000,
        exitPrice: 20025,
        pnl: 500,
        commission: 4, // 2.0 half entry + 2.0 exit
      });
      expect(closedTrades[1]).toMatchObject({
        externalBrokerId: 'f1__f3_2',
        quantity: 1,
        pnl: 800,
        commission: 4,
      });
    });

    it('handles position reversal (Short -> flip Long) and carries unpaired leftover lot across sync runs', () => {
      const firstBatch = [
        {
          externalFillId: 's1',
          symbol: 'ES',
          side: 'SELL',
          quantity: 2,
          price: 5200,
          commission: 4,
          multiplier: 50,
          timestamp: '2026-03-11T15:00:00Z',
        },
        {
          externalFillId: 'b1',
          symbol: 'ES',
          side: 'BUY',
          quantity: 3, // closes 2 Short, opens 1 Long
          price: 5190,
          commission: 6,
          multiplier: 50,
          timestamp: '2026-03-11T15:20:00Z',
        },
      ];

      const run1 = pairExecutionsFifo(firstBatch, []);
      expect(run1.closedTrades).toHaveLength(1);
      expect(run1.closedTrades[0]).toMatchObject({
        direction: 'Short',
        quantity: 2,
        entryPrice: 5200,
        exitPrice: 5190,
        pnl: 1000, // (5200 - 5190) * 2 * 50
        commission: 8, // 4 entry + 4 (2/3 * 6) exit
      });
      expect(run1.remainingOpenLots).toHaveLength(1);
      expect(run1.remainingOpenLots[0]).toMatchObject({
        externalFillId: 'b1',
        side: 'BUY',
        remainingQty: 1,
        price: 5190,
      });

      // Next sync batch arrives with closing fill AND re-sent b1 overlap fill (must ignore b1 duplicate)
      const secondBatch = [
        ...firstBatch.slice(1),
        {
          externalFillId: 's2',
          symbol: 'ES',
          side: 'SELL',
          quantity: 1,
          price: 5205,
          commission: 2,
          multiplier: 50,
          timestamp: '2026-03-11T16:00:00Z',
        },
      ];

      const run2 = pairExecutionsFifo(secondBatch, run1.remainingOpenLots);
      expect(run2.remainingOpenLots).toHaveLength(0);
      expect(run2.closedTrades).toHaveLength(1);
      expect(run2.closedTrades[0]).toMatchObject({
        direction: 'Long',
        quantity: 1,
        entryPrice: 5190,
        exitPrice: 5205,
        pnl: 750, // (5205 - 5190) * 1 * 50
      });
    });
  });

  describe('buildFuzzyReconcileSignature', () => {
    it('creates identical signatures for legacy CSV trade and normalized broker trade', () => {
      const csvRow = {
        date: '2026-03-10',
        symbol: 'nq',
        direction: 'Long',
        pnl: 500,
        quantity: 1,
      };
      const syncedRow = {
        date: '2026-03-10',
        symbol: 'NQ',
        direction: 'Long',
        pnl: 500.0,
        quantity: 1.0,
      };
      expect(buildFuzzyReconcileSignature(csvRow)).toBe(buildFuzzyReconcileSignature(syncedRow));
    });
  });
});
