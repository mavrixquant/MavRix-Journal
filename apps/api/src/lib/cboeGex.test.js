import { describe, expect, it } from 'vitest';
import {
  computeGammaLevelsFromChain,
  computeOptionGamma,
  computeZeroGammaCurve,
  isStandardOptionRoot,
  nyWallClockToUtcMs,
  parseChainTimestamp,
  parseCboeOptionSymbol,
  parseLastTradeTimeEt,
  utcMsToNyDateIso,
} from './cboeGex.js';
import { upsertAutoGexDay } from '../services/cboeGexSync.service.js';

describe('cboeGex timestamp & DST helpers', () => {
  it('parses CBOE top-level UTC timestamp without shifting by -05:00', () => {
    const fallback = Date.parse('2026-12-25T04:00:00Z');
    expect(parseChainTimestamp('2026-12-25 01:04:48', fallback)).toBe('2026-12-25T01:04:48.000Z');
  });

  it('converts NY EST and EDT wall-clock expiries accurately to UTC', () => {
    // Winter EST (-05:00): 16:00 ET == 21:00 UTC
    expect(new Date(nyWallClockToUtcMs('2026-12-28', 16, 0, 0)).toISOString()).toBe('2026-12-28T21:00:00.000Z');
    // Summer EDT (-04:00): 16:00 ET == 20:00 UTC
    expect(new Date(nyWallClockToUtcMs('2026-07-15', 16, 0, 0)).toISOString()).toBe('2026-07-15T20:00:00.000Z');
    expect(parseLastTradeTimeEt('2026-12-24T13:20:00')).toBe('2026-12-24T18:20:00.000Z');
    expect(utcMsToNyDateIso(Date.parse('2026-12-25T02:00:00Z'))).toBe('2026-12-24');
  });

  it('filters standard OCC roots and rejects binary/flex/adjusted roots', () => {
    expect(parseCboeOptionSymbol('B1SPY261224C00750000')?.root).toBe('B1SPY');
    expect(isStandardOptionRoot('SPY', 'SPY')).toBe(true);
    expect(isStandardOptionRoot('B1SPY', 'SPY')).toBe(false);
    expect(isStandardOptionRoot('SPXW', '_SPX')).toBe(true);
    expect(isStandardOptionRoot('SPXO', '_SPX')).toBe(false);
    expect(isStandardOptionRoot('NDXP', '_NDX')).toBe(true);
    expect(isStandardOptionRoot('VIXW', '_VIX')).toBe(true);
  });
});

describe('computeGammaLevelsFromChain accuracy & safety', () => {
  const nowMs = Date.parse('2026-12-28T15:00:00Z'); // Monday 10:00 ET

  const makeOpt = (code, { oi = 1000, vol = 200, iv = 0.16, gamma = 0.005, bid = 5, ask = 5.4, delta = 0.5 } = {}) => ({
    option: code,
    open_interest: oi,
    volume: vol,
    iv,
    gamma,
    bid,
    ask,
    last_trade_price: (bid + ask) / 2,
    delta,
  });

  it('excludes expired contracts, non-standard roots, and bogus IV outliers', () => {
    const payload = {
      source: 'cboe_delayed',
      timestamp: '2026-12-28 14:45:00',
      data: {
        current_price: 500,
        last_trade_time: '2026-12-28T09:45:00',
        options: [
          // Expired prior-week contract with blown-up 535% IV
          makeOpt('SPY261224P00500000', { oi: 99999, iv: 5.35, bid: 0, ask: 0 }),
          // Non-standard binary option
          makeOpt('B1SPY261228C00500000', { oi: 50000, iv: 0.18 }),
          // Active 0DTE (2026-12-28)
          makeOpt('SPY261228C00505000', { oi: 5000, iv: 0.15, delta: 0.35 }),
          makeOpt('SPY261228P00495000', { oi: 5000, iv: 0.17, delta: -0.35 }),
          // Active 1DTE (2026-12-29) — must NOT be placed in 0DTE bucket!
          makeOpt('SPY261229C00510000', { oi: 4000, iv: 0.14, delta: 0.25 }),
          makeOpt('SPY261229P00490000', { oi: 6000, iv: 0.18, delta: -0.25 }),
          // Active monthly (2027-01-15)
          makeOpt('SPY270115C00520000', { oi: 8000, iv: 0.13, delta: 0.22 }),
          makeOpt('SPY270115P00480000', { oi: 9000, iv: 0.19, delta: -0.24 }),
        ],
      },
    };

    const res = computeGammaLevelsFromChain(payload, { symbol: 'SPY', nowMs });
    expect(res.ok).toBe(true);
    expect(res.chainTimestamp).toBe('2026-12-28T14:45:00.000Z');
    expect(res.summary.dataQuality.filteredExpiredCount).toBe(1);
    expect(res.summary.dataQuality.filteredNonStandardCount).toBe(1);
    // Only 2026-12-28 strikes should land in zeroDte (NOT 2026-12-29!)
    const zeroStrikes = res.analytics.buckets.zeroDte.map((r) => r.strike);
    expect(zeroStrikes).toEqual([495, 505]);
    // Clean ATM IV should stay realistic (~13-20%, nowhere near 535%)
    for (const row of res.analytics.ivSkew) {
      if (row.callIv != null) expect(row.callIv).toBeLessThan(30);
      if (row.putIv != null) expect(row.putIv).toBeLessThan(30);
    }
    expect(res.analytics.gexCurve.length).toBeGreaterThan(20);
  });

  it('derives regime from net GEX sign when no zero-gamma flip exists', () => {
    const payload = {
      source: 'cboe_delayed',
      timestamp: '2026-12-28 14:45:00',
      data: {
        current_price: 15,
        options: [
          makeOpt('VIX270120P00014000', { oi: 50000, iv: 0.65, bid: 1.0, ask: 1.2, delta: -0.3 }),
          makeOpt('VIX270120P00015000', { oi: 60000, iv: 0.65, bid: 1.6, ask: 1.8, delta: -0.45 }),
          makeOpt('VIX270120P00016000', { oi: 70000, iv: 0.65, bid: 2.3, ask: 2.5, delta: -0.6 }),
        ],
      },
    };
    const res = computeGammaLevelsFromChain(payload, { symbol: '_VIX', targetSymbol: 'VIX', nowMs });
    expect(res.ok).toBe(true);
    expect(res.summary.netGexTotal).toBeLessThan(0);
    expect(res.summary.hasGammaFlip).toBe(false);
    expect(res.summary.zeroGamma).toBeNull();
    expect(res.summary.regime).toBe('negative_gamma');
    expect(res.summary.dataQuality.isVolatilityIndex).toBe(true);
  });

  it('rejects corrupt out-of-range futures basis scaling', () => {
    const payload = {
      source: 'cboe_delayed',
      timestamp: '2026-12-28 14:45:00',
      data: {
        current_price: 6000,
        options: [
          makeOpt('SPXW261229C06050000', { oi: 5000, iv: 0.14 }),
          makeOpt('SPXW261229P05950000', { oi: 5000, iv: 0.16 }),
          makeOpt('SPXW261229C06000000', { oi: 6000, iv: 0.15 }),
        ],
      },
    };
    // Bad 20% wrong futures quote (7200 vs 6000) must be ignored
    const bad = computeGammaLevelsFromChain(payload, {
      symbol: '_SPX',
      targetSymbol: 'ES',
      futuresSpot: 7200,
      nowMs,
    });
    expect(bad.ok).toBe(true);
    expect(bad.scaleRatio).toBe(1);
    expect(bad.futuresSpot).toBeNull();
    expect(bad.summary.dataQuality.warnings.some((w) => w.includes('futures basis'))).toBe(true);

    // Normal ~0.8% carry (6048 vs 6000) should scale cleanly
    const good = computeGammaLevelsFromChain(payload, {
      symbol: '_SPX',
      targetSymbol: 'ES',
      futuresSpot: 6048,
      nowMs,
    });
    expect(good.scaleRatio).toBeCloseTo(1.008, 4);
    expect(good.futuresSpot).toBe(6048);
  });

  it('computes accurate aggregate flip crossing on synthetic put-below / call-above chain', () => {
    const contracts = [
      { strike: 95, timeYears: 0.05, iv: 0.2, fallbackGamma: 0, oi: 20000, sign: -1 },
      { strike: 105, timeYears: 0.05, iv: 0.2, fallbackGamma: 0, oi: 20000, sign: 1 },
    ];
    const { hasFlip, zeroGammaRaw } = computeZeroGammaCurve(contracts, {
      spot: 100,
      divYield: 0.013,
      spanPct: 0.12,
      steps: 40,
    });
    expect(hasFlip).toBe(true);
    expect(zeroGammaRaw).toBeGreaterThan(98);
    expect(zeroGammaRaw).toBeLessThan(102);
    expect(computeOptionGamma({ spot: 100, strike: 100, timeYears: 0.05, iv: 0.2 })).toBeGreaterThan(0);
  });

  it('refuses to overwrite healthy stored snapshot with degenerate zero-OI chain', async () => {
    let updated = false;
    const mockPrisma = {
      $transaction: async (fn) =>
        fn({
          gexDay: {
            findUnique: async () => ({ date: '2026-12-28', symbol: 'SPX', isLocked: false, uploadedBy: 'auto:cboe' }),
            update: async () => { updated = true; },
            create: async () => { updated = true; },
          },
        }),
    };

    const res = await upsertAutoGexDay({
      date: '2026-12-28',
      symbol: 'SPX',
      levels: [{ type: 'GEX', price: 6000, label: 'Call Wall' }, { type: 'GEX', price: 5900, label: 'Put Wall' }],
      converted: 'GEX|6000|Call Wall;GEX|5900|Put Wall',
      summary: { totalCallOi: 0, totalPutOi: 0, activeStrikes: 1 },
      prismaClient: mockPrisma,
    });
    expect(res.action).toBe('skipped_degenerate');
    expect(updated).toBe(false);
  });
});
