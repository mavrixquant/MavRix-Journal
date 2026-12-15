// ============================================================================
// Free Keyless Frankfurter ECB FX Reference Rate Provider
// Endpoint: https://api.frankfurter.dev/v1/...
//
// Zero API keys, zero hard rate limits. Used as official ECB daily fallback
// for Quant FX Strength and Macro Cross-Asset Correlations.
// ============================================================================

import { get as cacheGet, set as cacheSet } from './cache.js';

const FRANKFURTER_BASE_URL =
  process.env.FRANKFURTER_BASE_URL || 'https://api.frankfurter.dev/v1';
const REQUEST_TIMEOUT_MS = Number(process.env.FRANKFURTER_TIMEOUT_MS || 10_000);

const SUPPORTED_CCYS = new Set([
  'EUR', 'USD', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD',
  'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'TRY', 'ZAR',
  'MXN', 'BRL', 'INR', 'KRW', 'SGD', 'HKD', 'CNY',
]);

export function parseFxPair(pair) {
  const clean = String(pair || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (clean.length !== 6) return null;
  const base = clean.slice(0, 3);
  const quote = clean.slice(3, 6);
  if (!SUPPORTED_CCYS.has(base) || !SUPPORTED_CCYS.has(quote) || base === quote) {
    return null;
  }
  return { pair: clean, base, quote };
}

async function fetchJson(url, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Frankfurter HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function getDailySeries(pair, lookbackDays = 60, opts = {}) {
  const parsed = parseFxPair(pair);
  if (!parsed) return [];

  const fetchImpl = opts.fetchImpl || fetch;
  const useCache = !opts.fetchImpl;
  const days = Math.max(7, Math.min(365, Number(lookbackDays) || 60));
  const cacheKey = `frankfurter:series:${parsed.pair}:${days}`;
  if (useCache) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  const end = new Date();
  const start = new Date(end.getTime() - (days + 10) * 86_400_000);
  const fromIso = start.toISOString().slice(0, 10);
  const toIso = end.toISOString().slice(0, 10);
  const url = `${FRANKFURTER_BASE_URL}/${fromIso}..${toIso}?base=${parsed.base}&symbols=${parsed.quote}`;

  const data = await fetchJson(url, fetchImpl);
  const rates = data?.rates || {};
  const entries = Object.entries(rates)
    .map(([date, obj]) => ({
      time: date,
      close: Number(obj?.[parsed.quote]),
    }))
    .filter((r) => Number.isFinite(r.close) && r.close > 0)
    .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
    .map((r) => ({
      time: r.time,
      open: r.close,
      high: r.close,
      low: r.close,
      close: r.close,
      volume: 0,
    }));

  if (useCache && entries.length > 0) {
    cacheSet(cacheKey, entries, 30 * 60_000);
  }
  return entries;
}

export async function getLatestFxQuote(pair, opts = {}) {
  const parsed = parseFxPair(pair);
  if (!parsed) return null;

  const useCache = !opts.fetchImpl;
  const cacheKey = `frankfurter:quote:${parsed.pair}`;
  if (useCache) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  const series = await getDailySeries(parsed.pair, 10, opts);
  if (series.length < 2) return null;

  const latest = series[series.length - 1];
  const prev = series[series.length - 2];
  if (!prev.close || prev.close <= 0) return null;

  const change = +(latest.close - prev.close).toFixed(6);
  const changePct = +(((latest.close - prev.close) / prev.close) * 100).toFixed(3);
  const quote = {
    pair: parsed.pair,
    symbol: parsed.pair,
    price: latest.close,
    previousClose: prev.close,
    change,
    changePct,
    date: latest.time,
    provider: 'Frankfurter',
    updatedAt: Date.now(),
  };

  if (useCache) {
    cacheSet(cacheKey, quote, 5 * 60_000);
  }
  return quote;
}
