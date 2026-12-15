// ============================================================================
// Optional Env-Keyed Twelve Data Provider (FX / Equities / Crypto Fallback)
// Activated ONLY when TWELVE_DATA_API_KEY is configured (800 req/day free tier).
// ============================================================================

import { env } from '../../config/env.js';
import { HttpError } from '../../middleware/error.js';
import { get as cacheGet, set as cacheSet } from './cache.js';

const TD_INTERVAL_MAP = {
  '1m':  '1min',
  '5m':  '5min',
  '15m': '15min',
  '1h':  '1h',
  '4h':  '4h',
  '1d':  '1day',
};

export function isTwelveDataConfigured() {
  return Boolean(env.marketData.twelveDataApiKey);
}

export async function getBars(symbol, interval, opts = {}) {
  if (!isTwelveDataConfigured()) {
    throw new HttpError(402, 'Twelve Data API key not configured');
  }
  const tdInterval = TD_INTERVAL_MAP[interval];
  if (!tdInterval) throw new HttpError(400, `Twelve Data: unsupported interval "${interval}"`);

  const baseUrl = env.marketData.twelveDataBaseUrl || 'https://api.twelvedata.com';
  const url = new URL('/time_series', baseUrl);
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('interval', tdInterval);
  url.searchParams.set('outputsize', '5000');
  url.searchParams.set('apikey', env.marketData.twelveDataApiKey);
  if (opts.from) url.searchParams.set('start_date', opts.from.toISOString());
  if (opts.to) url.searchParams.set('end_date', opts.to.toISOString());

  const cacheKey = `twelvedata:${symbol}:${tdInterval}:${opts.from?.getTime() || 0}:${opts.to?.getTime() || 0}`;
  if (!opts.fetchImpl) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  const fetchImpl = opts.fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetchImpl(url.toString(), { signal: controller.signal });
    if (res.status === 429) throw new HttpError(429, 'Twelve Data rate limit reached');
    if (!res.ok) throw new HttpError(res.status, `Twelve Data HTTP ${res.status}`);
    const data = await res.json();
    if (data?.status === 'error') {
      throw new HttpError(data.code === 429 ? 429 : 502, `Twelve Data: ${data.message || 'error'}`);
    }

    const isDaily = interval === '1d';
    const bars = [];
    for (const row of data?.values || []) {
      const dt = new Date(row.datetime.includes('T') ? row.datetime : `${row.datetime}Z`);
      if (Number.isNaN(dt.getTime())) continue;
      const open = Number(row.open);
      const high = Number(row.high);
      const low = Number(row.low);
      const close = Number(row.close);
      if (![open, high, low, close].every(Number.isFinite)) continue;
      bars.push({
        time: isDaily ? dt.toISOString().slice(0, 10) : Math.floor(dt.getTime() / 1000),
        open,
        high,
        low,
        close,
        volume: Number(row.volume) || 0,
      });
    }
    bars.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    if (!opts.fetchImpl) cacheSet(cacheKey, bars, 60_000);
    return bars;
  } finally {
    clearTimeout(timer);
  }
}

export async function getQuote(symbol, opts = {}) {
  if (!isTwelveDataConfigured()) return null;
  const cacheKey = `twelvedata-quote:${symbol}`;
  if (!opts.fetchImpl) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  const baseUrl = env.marketData.twelveDataBaseUrl || 'https://api.twelvedata.com';
  const url = new URL('/quote', baseUrl);
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('apikey', env.marketData.twelveDataApiKey);

  const fetchImpl = opts.fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetchImpl(url.toString(), { signal: controller.signal });
    if (!res.ok) return null;
    const d = await res.json();
    const price = Number(d?.close);
    if (!Number.isFinite(price)) return null;
    const prev = Number(d?.previous_close);
    const previousClose = Number.isFinite(prev) && prev > 0 ? prev : null;
    const quote = {
      symbol,
      price,
      previousClose,
      change: Number.isFinite(Number(d?.change)) ? Number(d.change) : null,
      changePct: Number.isFinite(Number(d?.percent_change)) ? Number(d.percent_change) : null,
      currency: d?.currency ?? 'USD',
      exchange: d?.exchange ?? null,
      instrumentType: null,
      dayHigh: Number.isFinite(Number(d?.high)) ? Number(d.high) : null,
      dayLow: Number.isFinite(Number(d?.low)) ? Number(d.low) : null,
      volume: Number.isFinite(Number(d?.volume)) ? Number(d.volume) : null,
      marketState: d?.is_market_open ? 'REGULAR' : 'CLOSED',
      updatedAt: Date.now(),
    };
    if (!opts.fetchImpl) cacheSet(cacheKey, quote, 60_000);
    return quote;
  } finally {
    clearTimeout(timer);
  }
}
