import { describe, it, expect } from 'vitest';
import { evaluateCustomFormula, validateCustomFormula } from './customFormula.js';
import { supertrend, barEstimatedCvd, rsiDivergence, adr, pivots } from './indicators.js';
import { buildBarEstimatedFootprint, estimateBarDelta, resolveBinanceStreamPair } from './orderflow.js';

function makeSampleBars(count = 40) {
  const bars = [];
  for (let i = 0; i < count; i++) {
    const base = 100 + Math.sin(i * 0.35) * 6 + i * 0.25;
    bars.push({
      time: 1733000000 + i * 3600,
      open: Number((base - 0.5).toFixed(2)),
      high: Number((base + 1.8).toFixed(2)),
      low: Number((base - 1.6).toFixed(2)),
      close: Number((base + (i % 2 === 0 ? 0.9 : -0.7)).toFixed(2)),
      volume: 1000 + i * 50,
    });
  }
  return bars;
}

describe('Wave 2 Safe Custom Formula Evaluator', () => {
  it('evaluates valid arithmetic, MA, ATR, and conditional expressions', () => {
    const bars = makeSampleBars(30);
    expect(validateCustomFormula('(close - sma(close, 3)) / atr(2)')).toEqual({ ok: true });
    const out = evaluateCustomFormula('(close - sma(close, 3)) / atr(2)', bars);
    expect(out.length).toBeGreaterThan(20);
    expect(Number.isFinite(out[out.length - 1].value)).toBe(true);

    const tern = evaluateCustomFormula('close > ema(close, 5) ? 1 : -1', bars);
    expect(tern.every((pt) => pt.value === 1 || pt.value === -1)).toBe(true);
  });

  it('rejects arbitrary JS globals, eval, Function, property access, and unknown functions', () => {
    const dangerousInputs = [
      'window.location',
      'document.cookie',
      'globalThis.process',
      'Function("return 1")()',
      'eval("1+1")',
      'fetch("https://evil.example")',
      'close + unknownFn(close, 5)',
      'close.constructor',
    ];
    for (const expr of dangerousInputs) {
      const v = validateCustomFormula(expr);
      expect(v.ok).toBe(false);
      expect(typeof v.error).toBe('string');
      expect(() => evaluateCustomFormula(expr, makeSampleBars(10))).toThrow();
    }
  });
});

describe('Wave 2 Indicators & Bar-Estimated Orderflow', () => {
  it('computes Supertrend, Pivots, ADR, Bar-Estimated CVD, and RSI Divergence', () => {
    const bars = makeSampleBars(45);

    const st = supertrend(bars, 10, 3);
    expect(st.length).toBeGreaterThan(20);
    expect(['#18D49E', '#F45866']).toContain(st[0].color);

    const piv = pivots(bars, 'classic');
    expect(piv.pp.length).toBeGreaterThan(0);

    const adrSeries = adr(bars, 14);
    expect(adrSeries).toHaveLength(bars.length);
    expect(adrSeries[adrSeries.length - 1].value).toBeGreaterThan(0);

    const cvd = barEstimatedCvd(bars);
    expect(cvd.v).toHaveLength(bars.length);
    expect(cvd.d).toHaveLength(bars.length);

    const div = rsiDivergence(bars, 14);
    expect(div.v.length).toBeGreaterThan(20);
    expect(div.sig.length).toBe(div.v.length);
  });

  it('resolves Binance spot pairs for keyless WS and estimates footprint clusters for free OHLCV feeds', () => {
    expect(resolveBinanceStreamPair('BTCUSD')).toBe('btcusdt');
    expect(resolveBinanceStreamPair('ETHUSDT')).toBe('ethusdt');
    expect(resolveBinanceStreamPair('SOL')).toBe('solusdt');
    expect(resolveBinanceStreamPair('NQ')).toBeNull();
    expect(resolveBinanceStreamPair('AAPL')).toBeNull();

    const bar = { time: 1733000000, open: 100, high: 110, low: 100, close: 109, volume: 1000 };
    const est = estimateBarDelta(bar);
    expect(est.buyVol).toBeGreaterThan(est.sellVol);
    expect(est.delta).toBeGreaterThan(0);

    const fp = buildBarEstimatedFootprint(makeSampleBars(15), { barLimit: 10, priceBins: 12 });
    expect(fp.bars).toHaveLength(10);
    expect(fp.clusters).toHaveLength(12);
    expect(fp.maxClusterVol).toBeGreaterThan(0);
  });
});
