// ============================================================================
// Optional Env-Keyed Alpaca Market Data Provider (US Equities & ETFs)
// Activated ONLY when ALPACA_API_KEY and ALPACA_API_SECRET are configured.
// Free Paper/Basic plan uses feed=iex (200 req/min).
// ============================================================================

import { env } from '../../config/env.js';
import { HttpError } from '../../middleware/error.js';
import { get as cacheGet, set as cacheSet } from './cache.js';

const ALPACA_INTERVAL_MAP = {
  '1m':  '1Min',
  '5m':  '5Min',
  '15m': '15Min',
  '1h':  '1Hour',
  '4h':  '4Hour',
  '1d':  '1Day',
};

export function isAlpacaConfigured() {
  return Boolean(env.marketData.alpacaApiKey && env.marketData.alpacaApiSecret);
}

function getHeaders() {
  return {
    'APCA-API-KEY-ID': env.marketData.alpacaApiKey,
    'APCA-API-SECRET-KEY': env.marketData.alpacaApiSecret,
    Accept: 'application/json',
  };
}

export async function getBars(symbol, interval, opts = {}) {
  if (!isAlpacaConfigured()) {
    throw new HttpError(402, 'Alpaca API credentials not configured');
  }
  const timeframe = ALPACA_INTERVAL_MAP[interval];
  if (!timeframe) throw new HttpError(400, `Alpaca: unsupported interval "${interval}"`);

  const sym = String(symbol || '').trim().toUpperCase();
  const { from, to, fetchImpl = fetch } = opts;
  const cacheKey = `alpaca:${sym}:${timeframe}:${from?.getTime() || 0}:${to?.getTime() || 0}`;
  if (!opts.fetchImpl) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  const baseUrl = env.marketData.alpacaBaseUrl || 'https://data.alpaca.markets';
  const isDaily = interval === '1d';
  const bars = [];
  let pageToken = null;

  for (let page = 0; page < 10; page++) {
    const url = new URL(`/v2/stocks/${encodeURIComponent(sym)}/bars`, baseUrl);
    url.searchParams.set('timeframe', timeframe);
    url.searchParams.set('adjustment', 'split');
    url.searchParams.set('feed', 'iex');
    url.searchParams.set('limit', '10000');
    if (from) url.searchParams.set('start', from.toISOString());
    if (to) url.searchParams.set('end', to.toISOString());
    if (pageToken) url.searchParams.set('page_token', pageToken);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    let data;
    try {
      const res = await fetchImpl(url.toString(), { headers: getHeaders(), signal: controller.signal });
      if (res.status === 429) throw new HttpError(429, 'Alpaca rate limit reached');
      if (!res.ok) throw new HttpError(res.status, `Alpaca HTTP ${res.status}`);
      data = await res.json();
    } finally {
      clearTimeout(timer);
    }

    for (const b of data?.bars || []) {
      const ts = new Date(b.t);
      if (Number.isNaN(ts.getTime())) continue;
      bars.push({
        time: isDaily ? ts.toISOString().slice(0, 10) : Math.floor(ts.getTime() / 1000),
        open: Number(b.o),
        high: Number(b.h),
        low: Number(b.l),
        close: Number(b.c),
        volume: Number(b.v) || 0,
      });
    }

    if (!data?.next_page_token) break;
    pageToken = data.next_page_token;
  }

  if (!opts.fetchImpl) {
    cacheSet(cacheKey, bars, 60_000);
  }
  return bars;
}

export async function getQuote(symbol, opts = {}) {
  if (!isAlpacaConfigured()) return null;
  const sym = String(symbol || '').trim().toUpperCase();
  const cacheKey = `alpaca-quote:${sym}`;
  if (!opts.fetchImpl) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  const baseUrl = env.marketData.alpacaBaseUrl || 'https://data.alpaca.markets';
  const url = new URL(`/v2/stocks/${encodeURIComponent(sym)}/snapshot`, baseUrl);
  url.searchParams.set('feed', 'iex');

  const fetchImpl = opts.fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetchImpl(url.toString(), { headers: getHeaders(), signal: controller.signal });
    if (!res.ok) return null;
    const snap = await res.json();
    const price = Number(snap?.latestTrade?.p ?? snap?.dailyBar?.c);
    const prev = Number(snap?.prevDailyBar?.c);
    if (!Number.isFinite(price)) return null;
    const previousClose = Number.isFinite(prev) && prev > 0 ? prev : null;
    const quote = {
      symbol: sym,
      price,
      previousClose,
      change: previousClose != null ? +(price - previousClose).toFixed(4) : null,
      changePct: previousClose ? +(((price - previousClose) / previousClose) * 100).toFixed(3) : null,
      currency: 'USD',
      exchange: 'IEX',
      instrumentType: 'EQUITY',
      dayHigh: Number.isFinite(Number(snap?.dailyBar?.h)) ? Number(snap.dailyBar.h) : null,
      dayLow: Number.isFinite(Number(snap?.dailyBar?.l)) ? Number(snap.dailyBar.l) : null,
      volume: Number.isFinite(Number(snap?.dailyBar?.v)) ? Number(snap.dailyBar.v) : null,
      marketState: null,
      updatedAt: Date.now(),
    };
    if (!opts.fetchImpl) cacheSet(cacheKey, quote, 30_000);
    return quote;
  } finally {
    clearTimeout(timer);
  }
}
