// Free-feed orderflow utilities:
// 1. Keyless Binance public L2 + aggTrade stream mapping for supported crypto pairs.
// 2. Bar-estimated footprint clusters and delta imbalance metrics for Equities, Futures,
//    and FX when Level 2 feeds are unavailable without a commercial vendor subscription.

const BINANCE_USDT_BASES = new Set([
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'AVAX', 'ADA', 'LINK', 'LTC', 'MATIC', 'DOT',
]);

export function resolveBinanceStreamPair(symbol) {
  const clean = String(symbol || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return null;

  for (const suffix of ['USDT', 'USD', 'USDC', 'BUSD']) {
    if (clean.endsWith(suffix) && clean.length > suffix.length) {
      const base = clean.slice(0, -suffix.length);
      if (BINANCE_USDT_BASES.has(base)) return `${base.toLowerCase()}usdt`;
    }
  }
  if (BINANCE_USDT_BASES.has(clean)) {
    return `${clean.toLowerCase()}usdt`;
  }
  return null;
}

export function estimateBarDelta(bar) {
  const open = Number(bar?.open);
  const high = Number(bar?.high);
  const low = Number(bar?.low);
  const close = Number(bar?.close);
  const volume = Math.max(0, Number(bar?.volume) || 0);
  if (!Number.isFinite(close) || !Number.isFinite(open)) {
    return { volume: 0, buyVol: 0, sellVol: 0, delta: 0 };
  }
  const range = high - low;
  let buyRatio;
  if (Number.isFinite(range) && range > 1e-9) {
    buyRatio = Math.max(0.05, Math.min(0.95, (close - low) / range));
  } else {
    buyRatio = close >= open ? 0.75 : 0.25;
  }
  const buyVol = volume * buyRatio;
  const sellVol = volume - buyVol;
  return {
    volume,
    buyVol,
    sellVol,
    delta: buyVol - sellVol,
  };
}

/**
 * Computes bar-estimated footprint candles + aggregate price cluster rows from free OHLCV bars.
 */
export function buildBarEstimatedFootprint(bars, { barLimit = 10, priceBins = 16 } = {}) {
  const slice = Array.isArray(bars) ? bars.slice(-Math.max(1, barLimit)) : [];
  if (!slice.length) {
    return { bars: [], clusters: [], totalDelta: 0, maxClusterVol: 0 };
  }

  let minP = Infinity;
  let maxP = -Infinity;
  let runningDelta = 0;

  const candleRows = slice.map((b) => {
    const est = estimateBarDelta(b);
    runningDelta += est.delta;
    const hi = Number(b.high);
    const lo = Number(b.low);
    if (Number.isFinite(lo) && lo < minP) minP = lo;
    if (Number.isFinite(hi) && hi > maxP) maxP = hi;
    return {
      time: b.time,
      open: Number(b.open),
      high: hi,
      low: lo,
      close: Number(b.close),
      volume: est.volume,
      buyVol: est.buyVol,
      sellVol: est.sellVol,
      delta: est.delta,
      cumDelta: runningDelta,
      imbalancePct: est.volume > 0 ? ((est.buyVol - est.sellVol) / est.volume) * 100 : 0,
    };
  });

  if (!Number.isFinite(minP) || !Number.isFinite(maxP) || maxP <= minP) {
    return {
      bars: candleRows,
      clusters: [],
      totalDelta: runningDelta,
      maxClusterVol: 0,
    };
  }

  const count = Math.max(6, Math.min(32, priceBins));
  const step = (maxP - minP) / count;
  const bins = Array.from({ length: count }, (_, idx) => ({
    priceLow: minP + idx * step,
    priceHigh: minP + (idx + 1) * step,
    priceMid: minP + (idx + 0.5) * step,
    buyVol: 0,
    sellVol: 0,
    totalVol: 0,
    delta: 0,
    imbalanceSide: null,
  }));

  for (const row of candleRows) {
    const loIdx = Math.max(0, Math.min(count - 1, Math.floor((row.low - minP) / step)));
    const hiIdx = Math.max(0, Math.min(count - 1, Math.floor((row.high - minP) / step)));
    const span = Math.max(1, hiIdx - loIdx + 1);
    const bSlice = row.buyVol / span;
    const sSlice = row.sellVol / span;
    for (let i = loIdx; i <= hiIdx; i++) {
      bins[i].buyVol += bSlice;
      bins[i].sellVol += sSlice;
      bins[i].totalVol += bSlice + sSlice;
      bins[i].delta += bSlice - sSlice;
    }
  }

  let maxClusterVol = 0;
  for (const bin of bins) {
    if (bin.totalVol > maxClusterVol) maxClusterVol = bin.totalVol;
    if (bin.buyVol > bin.sellVol * 1.65 && bin.totalVol > 0) bin.imbalanceSide = 'buy';
    else if (bin.sellVol > bin.buyVol * 1.65 && bin.totalVol > 0) bin.imbalanceSide = 'sell';
  }

  return {
    bars: [...candleRows].reverse(),
    clusters: [...bins].reverse(),
    totalDelta: runningDelta,
    maxClusterVol,
  };
}
