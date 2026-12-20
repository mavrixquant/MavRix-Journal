// ============================================================================
// Free Keyless Stooq Daily Equities / ETF / Index Historical Provider
// Endpoint: https://stooq.com/q/d/l/?s={ticker}&i=d
//
// Zero API keys. Provides 20+ years of clean daily OHLCV history as a free
// fallback alongside Yahoo Finance for US equities, ETFs, and spot indices.
// ============================================================================

import { HttpError } from '../../middleware/error.js';
import { get as cacheGet, set as cacheSet } from './cache.js';

const STOOQ_BASE_URL = process.env.STOOQ_BASE_URL || 'https://stooq.com/q/d/l/';
const REQUEST_TIMEOUT_MS = Number(process.env.STOOQ_TIMEOUT_MS || 12_000);

export const STOOQ_SYMBOL_MAP = {
  SPY:  'spy.us',
  QQQ:  'qqq.us',
  IWM:  'iwm.us',
  DIA:  'dia.us',
  GLD:  'gld.us',
  USO:  'uso.us',
  NVDA: 'nvda.us',
  AAPL: 'aapl.us',
  TSLA: 'tsla.us',
  MSFT: 'msft.us',
  US500: '^spx',
  US100: '^ndq',
};

export function parseStooqCsv(csvText) {
  const lines = String(csvText || '').trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  const bars = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',').map((s) => s.trim());
    if (parts.length < 5) continue;
    const [date, o, h, l, c, v] = parts;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const open = Number(o);
    const high = Number(h);
    const low = Number(l);
    const close = Number(c);
    const volume = Number(v || 0);
    if (![open, high, low, close].every(Number.isFinite)) continue;
    bars.push({
      time: date,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) && volume > 0 ? volume : 0,
    });
  }
  return bars.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
}

export async function getBars(symbol, interval, opts = {}) {
  if (interval !== '1d') {
    throw new HttpError(400, `Stooq supports daily (1d) bars only (requested ${interval})`);
  }

  const key = String(symbol || '').trim().toUpperCase();
  const stooqSym = STOOQ_SYMBOL_MAP[key] || `${key.toLowerCase()}.us`;
  const fetchImpl = opts.fetchImpl || fetch;
  const useCache = !opts.fetchImpl;
  const cacheKey = `stooq:${stooqSym}:1d`;

  let allBars = useCache ? cacheGet(cacheKey) : null;
  if (!allBars) {
    const url = `${STOOQ_BASE_URL}?s=${encodeURIComponent(stooqSym)}&i=d`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, {
        headers: { 'User-Agent': 'MavRixJournal/1.0' },
        signal: controller.signal,
      });
      if (!res.ok) throw new HttpError(res.status, `Stooq HTTP ${res.status}`);
      const csv = await res.text();
      allBars = parseStooqCsv(csv);
      if (useCache && allBars.length > 0) {
        cacheSet(cacheKey, allBars, 30 * 60_000);
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw new HttpError(504, 'Stooq request timed out');
      if (err instanceof HttpError) throw err;
      throw new HttpError(502, `Stooq failed: ${err?.message || 'unknown'}`);
    } finally {
      clearTimeout(timer);
    }
  }

  const fromDate = opts.from ? new Date(opts.from).toISOString().slice(0, 10) : null;
  const toDate = opts.to ? new Date(opts.to).toISOString().slice(0, 10) : null;
  return allBars.filter((b) => (!fromDate || b.time >= fromDate) && (!toDate || b.time <= toDate));
}

export async function getQuote(symbol, opts = {}) {
  const bars = await getBars(symbol, '1d', opts);
  if (bars.length < 2) return null;
  const latest = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  return {
    symbol: String(symbol || '').toUpperCase(),
    price: latest.close,
    previousClose: prev.close,
    change: +(latest.close - prev.close).toFixed(4),
    changePct: +(((latest.close - prev.close) / (prev.close || 1)) * 100).toFixed(3),
    provider: 'Stooq',
    updatedAt: Date.now(),
  };
}
