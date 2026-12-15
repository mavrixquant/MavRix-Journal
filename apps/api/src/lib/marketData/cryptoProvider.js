// ============================================================================
// Free Keyless Crypto Market Data Provider
// Primary:  Binance Public Market Data (data-api.binance.vision)
// Fallback: Coinbase Exchange Public API (api.exchange.coinbase.com)
//
// Zero API keys required. Supports native 1m/5m/15m/1h/4h/1d on Binance
// (1000 bars/req, multi-year history) and automatic pagination + Coinbase 4h
// aggregation fallback.
// ============================================================================

import { HttpError } from '../../middleware/error.js';
import { enqueueCrypto } from './queue.js';
import { get as cacheGet, set as cacheSet } from './cache.js';

const BINANCE_BASE_URL = process.env.BINANCE_DATA_BASE_URL || 'https://data-api.binance.vision';
const COINBASE_BASE_URL = process.env.COINBASE_EXCHANGE_BASE_URL || 'https://api.exchange.coinbase.com';
const REQUEST_TIMEOUT_MS = Number(process.env.CRYPTO_PROVIDER_TIMEOUT_MS || 12_000);

export const CRYPTO_SYMBOL_MAP = {
  BTCUSD:  { binance: 'BTCUSDT',  coinbase: 'BTC-USD',  label: 'Bitcoin' },
  ETHUSD:  { binance: 'ETHUSDT',  coinbase: 'ETH-USD',  label: 'Ethereum' },
  SOLUSD:  { binance: 'SOLUSDT',  coinbase: 'SOL-USD',  label: 'Solana' },
  XRPUSD:  { binance: 'XRPUSDT',  coinbase: 'XRP-USD',  label: 'Ripple' },
  ADAUSD:  { binance: 'ADAUSDT',  coinbase: 'ADA-USD',  label: 'Cardano' },
  DOGEUSD: { binance: 'DOGEUSDT', coinbase: 'DOGE-USD', label: 'Dogecoin' },
  AVAXUSD: { binance: 'AVAXUSDT', coinbase: 'AVAX-USD', label: 'Avalanche' },
};

const BINANCE_INTERVAL_MAP = {
  '1m':  { interval: '1m',  ms: 60_000 },
  '5m':  { interval: '5m',  ms: 5 * 60_000 },
  '15m': { interval: '15m', ms: 15 * 60_000 },
  '1h':  { interval: '1h',  ms: 60 * 60_000 },
  '4h':  { interval: '4h',  ms: 4 * 60 * 60_000 },
  '1d':  { interval: '1d',  ms: 24 * 60 * 60_000 },
};

const COINBASE_GRANULARITY_MAP = {
  '1m':  { sec: 60,    aggregate4h: false },
  '5m':  { sec: 300,   aggregate4h: false },
  '15m': { sec: 900,   aggregate4h: false },
  '1h':  { sec: 3600,  aggregate4h: false },
  '4h':  { sec: 3600,  aggregate4h: true },
  '1d':  { sec: 86400, aggregate4h: false },
};

const CACHE_TTL = {
  '1m':  30_000,
  '5m':  2 * 60_000,
  '15m': 5 * 60_000,
  '1h':  15 * 60_000,
  '4h':  30 * 60_000,
  '1d':  60 * 60_000,
};

const QUOTE_TTL_MS = 15_000;
const MAX_BINANCE_PAGES = 25;
const MAX_COINBASE_PAGES = 20;

export function resolveCryptoPair(symbolOrPair) {
  const raw = String(symbolOrPair || '').trim().toUpperCase();
  if (!raw) return null;
  if (CRYPTO_SYMBOL_MAP[raw]) return { code: raw, ...CRYPTO_SYMBOL_MAP[raw] };
  for (const [code, pair] of Object.entries(CRYPTO_SYMBOL_MAP)) {
    if (pair.binance === raw || pair.coinbase === raw) {
      return { code, ...pair };
    }
  }
  // Allow arbitrary *USD / *USDT pairs dynamically if valid alphanumeric
  if (/^[A-Z0-9]{2,10}USD$/.test(raw)) {
    const base = raw.slice(0, -3);
    return { code: raw, binance: `${base}USDT`, coinbase: `${base}-USD`, label: base };
  }
  if (/^[A-Z0-9]{2,10}USDT$/.test(raw)) {
    const base = raw.slice(0, -4);
    return { code: `${base}USD`, binance: raw, coinbase: `${base}-USD`, label: base };
  }
  return null;
}

async function fetchJsonWithTimeout(url, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MavRixJournal/1.0',
      },
      signal: controller.signal,
    });
    if (res.status === 429 || res.status === 418) {
      throw new HttpError(429, `Crypto provider rate limited (${res.status})`);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new HttpError(res.status, `Crypto HTTP ${res.status}: ${text.slice(0, 140)}`);
    }
    return await res.json();
  } catch (err) {
    if (err?.name === 'AbortError') throw new HttpError(504, 'Crypto request timed out');
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, `Crypto request failed: ${err?.message || 'unknown'}`);
  } finally {
    clearTimeout(timer);
  }
}

function mergeBucket(bucket) {
  let high = -Infinity;
  let low = Infinity;
  let volume = 0;
  for (const b of bucket) {
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
    volume += b.volume || 0;
  }
  return {
    time: bucket[0].time,
    open: bucket[0].open,
    high,
    low,
    close: bucket[bucket.length - 1].close,
    volume,
  };
}

export function aggregateTo4h(bars1h) {
  if (!Array.isArray(bars1h) || bars1h.length === 0) return [];
  const out = [];
  let bucket = [];
  let key = null;
  for (const b of bars1h) {
    const sec = typeof b.time === 'number' ? b.time : Math.floor(new Date(b.time).getTime() / 1000);
    const k = Math.floor(sec / (4 * 3600));
    if (key === null) key = k;
    if (k !== key) {
      out.push(mergeBucket(bucket));
      bucket = [];
      key = k;
    }
    bucket.push(b);
  }
  if (bucket.length) out.push(mergeBucket(bucket));
  return out;
}

export function normalizeBinanceKlines(rows, interval) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const isDaily = interval === '1d';
  const bars = [];
  for (const k of rows) {
    if (!Array.isArray(k) || k.length < 6) continue;
    const openMs = Number(k[0]);
    const open = Number(k[1]);
    const high = Number(k[2]);
    const low = Number(k[3]);
    const close = Number(k[4]);
    const volume = Number(k[5]) || 0;
    if (!Number.isFinite(openMs) || ![open, high, low, close].every(Number.isFinite)) continue;
    bars.push({
      time: isDaily ? new Date(openMs).toISOString().slice(0, 10) : Math.floor(openMs / 1000),
      open,
      high,
      low,
      close,
      volume,
    });
  }
  return bars;
}

export function normalizeCoinbaseCandles(rows, interval, { aggregate4h = false } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const isDaily = interval === '1d';
  const sorted = [...rows].sort((a, b) => Number(a[0]) - Number(b[0]));
  const bars = [];
  for (const c of sorted) {
    if (!Array.isArray(c) || c.length < 6) continue;
    const sec = Number(c[0]);
    const low = Number(c[1]);
    const high = Number(c[2]);
    const open = Number(c[3]);
    const close = Number(c[4]);
    const volume = Number(c[5]) || 0;
    if (!Number.isFinite(sec) || ![open, high, low, close].every(Number.isFinite)) continue;
    bars.push({
      time: isDaily ? new Date(sec * 1000).toISOString().slice(0, 10) : sec,
      open,
      high,
      low,
      close,
      volume,
    });
  }
  return aggregate4h ? aggregateTo4h(bars) : bars;
}

async function fetchBinanceBars(pair, interval, { from, to, fetchImpl }) {
  const spec = BINANCE_INTERVAL_MAP[interval];
  if (!spec) throw new HttpError(400, `Binance: unsupported interval "${interval}"`);

  const allRows = [];
  let cursorMs = from ? from.getTime() : null;
  const endMs = to ? to.getTime() : null;

  for (let page = 0; page < MAX_BINANCE_PAGES; page++) {
    const url = new URL('/api/v3/klines', BINANCE_BASE_URL);
    url.searchParams.set('symbol', pair.binance);
    url.searchParams.set('interval', spec.interval);
    url.searchParams.set('limit', '1000');
    if (cursorMs != null) url.searchParams.set('startTime', String(Math.floor(cursorMs)));
    if (endMs != null) url.searchParams.set('endTime', String(Math.floor(endMs)));

    const rows = await enqueueCrypto(() => fetchJsonWithTimeout(url, fetchImpl));
    if (!Array.isArray(rows) || rows.length === 0) break;

    allRows.push(...rows);
    if (!cursorMs || !endMs || rows.length < 1000) break;

    const lastOpenMs = Number(rows[rows.length - 1][0]);
    const nextCursor = lastOpenMs + spec.ms;
    if (!Number.isFinite(nextCursor) || nextCursor >= endMs || nextCursor <= cursorMs) break;
    cursorMs = nextCursor;
  }

  return normalizeBinanceKlines(allRows, interval);
}

async function fetchCoinbaseBars(pair, interval, { from, to, fetchImpl }) {
  const spec = COINBASE_GRANULARITY_MAP[interval];
  if (!spec) throw new HttpError(400, `Coinbase: unsupported interval "${interval}"`);

  const stepMs = spec.sec * 1000;
  const maxWindowMs = 300 * stepMs;
  const nowMs = Date.now();
  const startMs = from ? from.getTime() : nowMs - maxWindowMs;
  const endMs = to ? to.getTime() : nowMs;

  const collected = [];
  let cursor = startMs;
  for (let page = 0; page < MAX_COINBASE_PAGES && cursor < endMs; page++) {
    const windowEnd = Math.min(cursor + maxWindowMs, endMs);
    const url = new URL(`/products/${encodeURIComponent(pair.coinbase)}/candles`, COINBASE_BASE_URL);
    url.searchParams.set('granularity', String(spec.sec));
    url.searchParams.set('start', new Date(cursor).toISOString());
    url.searchParams.set('end', new Date(windowEnd).toISOString());

    const rows = await enqueueCrypto(() => fetchJsonWithTimeout(url, fetchImpl));
    if (Array.isArray(rows) && rows.length > 0) {
      collected.push(...rows);
    }
    cursor = windowEnd;
  }

  // Deduplicate by timestamp before normalizing
  const dedup = new Map();
  for (const r of collected) {
    if (Array.isArray(r) && r[0] != null) dedup.set(Number(r[0]), r);
  }
  return normalizeCoinbaseCandles([...dedup.values()], interval, { aggregate4h: spec.aggregate4h });
}

export async function getBars(symbol, interval, opts = {}) {
  const pair = resolveCryptoPair(symbol);
  if (!pair) throw new HttpError(404, `Crypto symbol "${symbol}" not supported`);
  if (!BINANCE_INTERVAL_MAP[interval]) {
    throw new HttpError(400, `Crypto: unsupported interval "${interval}"`);
  }

  const { from, to, fetchImpl } = opts;
  const useCache = !fetchImpl;
  const cacheKey = from && to
    ? `crypto:${pair.code}:${interval}:${from.getTime()}:${to.getTime()}`
    : `crypto:${pair.code}:${interval}:default`;

  if (useCache) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  let bars = null;
  let lastErr = null;

  try {
    bars = await fetchBinanceBars(pair, interval, { from, to, fetchImpl });
  } catch (err) {
    lastErr = err;
  }

  if (!bars || bars.length === 0) {
    try {
      const cbBars = await fetchCoinbaseBars(pair, interval, { from, to, fetchImpl });
      if (cbBars.length > 0 || !bars) bars = cbBars;
    } catch (cbErr) {
      if (!bars) throw lastErr || cbErr;
    }
  }

  if (useCache && bars) {
    cacheSet(cacheKey, bars, Math.min(CACHE_TTL[interval] ?? 60_000, 5 * 60_000));
  }
  return bars || [];
}

export async function getQuote(symbol, opts = {}) {
  const pair = resolveCryptoPair(symbol);
  if (!pair) throw new HttpError(404, `Crypto symbol "${symbol}" not supported`);

  const { fetchImpl } = opts;
  const useCache = !fetchImpl;
  const cacheKey = `crypto-quote:${pair.code}`;

  if (useCache) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  let quote = null;
  let binanceErr = null;

  try {
    const url = new URL('/api/v3/ticker/24hr', BINANCE_BASE_URL);
    url.searchParams.set('symbol', pair.binance);
    const data = await enqueueCrypto(() => fetchJsonWithTimeout(url, fetchImpl));

    const price = Number(data?.lastPrice);
    const prev = Number(data?.prevClosePrice);
    const open = Number(data?.openPrice);
    const previousClose = Number.isFinite(prev) && prev > 0 ? prev : (Number.isFinite(open) && open > 0 ? open : null);
    const change = Number.isFinite(Number(data?.priceChange))
      ? Number(data.priceChange)
      : (Number.isFinite(price) && previousClose != null ? +(price - previousClose).toFixed(6) : null);
    const changePct = Number.isFinite(Number(data?.priceChangePercent))
      ? +Number(data.priceChangePercent).toFixed(3)
      : (Number.isFinite(price) && previousClose ? +(((price - previousClose) / previousClose) * 100).toFixed(3) : null);

    if (Number.isFinite(price) && price > 0) {
      quote = {
        symbol: pair.code,
        price,
        previousClose,
        change,
        changePct,
        currency: 'USD',
        exchange: 'BINANCE',
        instrumentType: 'CRYPTO',
        dayHigh: Number.isFinite(Number(data?.highPrice)) ? Number(data.highPrice) : null,
        dayLow: Number.isFinite(Number(data?.lowPrice)) ? Number(data.lowPrice) : null,
        volume: Number.isFinite(Number(data?.volume)) ? Number(data.volume) : null,
        marketState: 'REGULAR',
        updatedAt: Date.now(),
      };
    }
  } catch (err) {
    binanceErr = err;
  }

  if (!quote) {
    try {
      const tickerUrl = new URL(`/products/${encodeURIComponent(pair.coinbase)}/ticker`, COINBASE_BASE_URL);
      const statsUrl = new URL(`/products/${encodeURIComponent(pair.coinbase)}/stats`, COINBASE_BASE_URL);
      const [ticker, stats] = await Promise.all([
        enqueueCrypto(() => fetchJsonWithTimeout(tickerUrl, fetchImpl)),
        enqueueCrypto(() => fetchJsonWithTimeout(statsUrl, fetchImpl)).catch(() => null),
      ]);

      const price = Number(ticker?.price);
      if (Number.isFinite(price) && price > 0) {
        const open = Number(stats?.open);
        const previousClose = Number.isFinite(open) && open > 0 ? open : null;
        const change = previousClose != null ? +(price - previousClose).toFixed(6) : null;
        const changePct = previousClose ? +(((price - previousClose) / previousClose) * 100).toFixed(3) : null;

        quote = {
          symbol: pair.code,
          price,
          previousClose,
          change,
          changePct,
          currency: 'USD',
          exchange: 'COINBASE',
          instrumentType: 'CRYPTO',
          dayHigh: Number.isFinite(Number(stats?.high)) ? Number(stats.high) : null,
          dayLow: Number.isFinite(Number(stats?.low)) ? Number(stats.low) : null,
          volume: Number.isFinite(Number(ticker?.volume)) ? Number(ticker.volume) : null,
          marketState: 'REGULAR',
          updatedAt: Date.now(),
        };
      }
    } catch (cbErr) {
      throw binanceErr || cbErr;
    }
  }

  if (!quote) {
    throw binanceErr || new HttpError(502, `No crypto quote returned for ${pair.code}`);
  }

  if (useCache) {
    cacheSet(cacheKey, quote, QUOTE_TTL_MS);
  }
  return quote;
}
