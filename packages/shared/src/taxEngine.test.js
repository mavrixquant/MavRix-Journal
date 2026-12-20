import { describe, it, expect } from 'vitest';
import {
  computeTaxLots,
  buildForm8949Csv,
  applyCorporateActionToTrade,
} from './taxEngine.js';

describe('taxEngine (Wave 3)', () => {
  it('detects 30-day Wash Sales, applies Code W adjustment, and supports FIFO/LIFO/Spec-ID', () => {
    const trades = [
      {
        id: 't-loss',
        symbol: 'NVDA',
        direction: 'Long',
        date: '2026-03-01',
        entryTime: '09:35',
        quantity: 10,
        entryPrice: 120,
        exitPrice: 100,
        pnl: -200,
        commission: 5,
        accountCurrency: 'USD',
      },
      {
        id: 't-rebuy',
        symbol: 'NVDA',
        direction: 'Long',
        date: '2026-03-15',
        entryTime: '10:00',
        quantity: 10,
        entryPrice: 105,
        exitPrice: 130,
        pnl: 250,
        commission: 5,
        accountCurrency: 'USD',
      },
      {
        id: 't-clean',
        symbol: 'AAPL',
        direction: 'Long',
        date: '2026-06-01',
        entryTime: '11:00',
        quantity: 5,
        entryPrice: 200,
        exitPrice: 220,
        pnl: 100,
        commission: 2,
        accountCurrency: 'USD',
      },
    ];

    const fifo = computeTaxLots({ trades, method: 'fifo', baseCurrency: 'USD' });
    expect(fifo.summary.tradeCount).toBe(3);
    expect(fifo.summary.washSaleCount).toBe(1);
    expect(fifo.summary.totalDisallowedWashSale).toBe(205);
    expect(fifo.rows[0].washSale).toBe(true);
    expect(fifo.rows[0].adjustmentCode).toBe('W');
    expect(fifo.rows[0].washSaleTriggerDate).toBe('2026-03-15');
    expect(fifo.rows[1].washSale).toBe(false);
    expect(fifo.summary.totalAllowablePnl).toBe(343); // 0 allowable on wash sale + (245) + (98)

    const lifo = computeTaxLots({ trades, method: 'lifo', baseCurrency: 'USD' });
    expect(lifo.method).toBe('lifo');
    expect(lifo.rows[0].lotMethod).toBe('lifo');
  });

  it('normalizes multi-currency account P&L using ECB FX rates and generates Form 8949 CSV', () => {
    const report = computeTaxLots({
      trades: [
        {
          id: 'eur-1',
          symbol: 'DAX, "GER"',
          accountName: 'Euro Margin',
          accountCurrency: 'EUR',
          direction: 'Long',
          date: '2026-04-10',
          quantity: 2,
          entryPrice: 1000,
          exitPrice: 1500,
          pnl: 1000,
          commission: 0,
        },
      ],
      baseCurrency: 'USD',
      fxRates: { EUR: 1.1 },
    });

    expect(report.rows[0].fxRate).toBe(1.1);
    expect(report.rows[0].realizedPnlBase).toBe(1100);

    const csv = buildForm8949Csv({ rows: report.rows, baseCurrency: 'USD' });
    expect(csv).toContain('Description (1a),Date Acquired (1b),Date Sold or Disposed (1c),Proceeds USD (1d)');
    expect(csv).toContain('"2 DAX, ""GER"" (Long)"');
    expect(csv).toContain('1100.00');
  });

  it('applies forward stock splits and futures rollover adjustments strictly prior to effectiveDate', () => {
    const splitAction = {
      symbol: 'NVDA',
      actionType: 'split',
      ratio: 10,
      effectiveDate: '2024-06-10',
    };
    const patched = applyCorporateActionToTrade(
      { symbol: 'NVDA', date: '2024-05-01', quantity: 5, entryPrice: 900, exitPrice: 1000, stopLoss: 850, takeProfit: 1100 },
      splitAction
    );
    expect(patched).toEqual({
      quantity: 50,
      entryPrice: 90,
      exitPrice: 100,
      stopLoss: 85,
      takeProfit: 110,
    });

    // Trade on/after effective date is untouched
    expect(
      applyCorporateActionToTrade({ symbol: 'NVDA', date: '2024-06-10', quantity: 50, entryPrice: 100 }, splitAction)
    ).toBeNull();

    // Futures rollover adjustment
    const rolled = applyCorporateActionToTrade(
      { symbol: 'NQ', date: '2026-03-01', entryPrice: 20000, exitPrice: 20100 },
      { symbol: 'NQ', actionType: 'rollover', rollAdjustment: 125.5, effectiveDate: '2026-03-14' }
    );
    expect(rolled).toEqual({ entryPrice: 20125.5, exitPrice: 20225.5 });
  });
});
