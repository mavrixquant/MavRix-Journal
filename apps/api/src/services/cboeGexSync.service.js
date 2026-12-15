// ============================================================================
// Automated Free CBOE GEX Sync Service
//
// Fetches free, keyless CBOE delayed options chains (_NDX, _SPX, SPY, QQQ),
// computes Call Wall, Put Wall, Zero-Gamma Flip & key gamma nodes via
// Black-Scholes gamma, scales futures proxies (NQ from _NDX, ES from _SPX),
// and stores them cleanly in `gex_days`.
//
// SAFETY: NEVER overwrites a `gex_days` row created/edited manually by an admin
// (`uploadedBy` not starting with `'auto:'`).
// ============================================================================

import { prisma } from '../lib/prisma.js';
import { isHealthCheckActive } from '../lib/healthCheckMode.js';
import { broadcastToAll } from '../lib/broadcaster.js';
import { computeGammaLevelsFromChain } from '../lib/cboeGex.js';
import { getQuote as getYahooQuote } from '../lib/marketData/yahooProvider.js';

const CBOE_OPTIONS_BASE =
  process.env.CBOE_OPTIONS_BASE_URL ||
  'https://cdn.cboe.com/api/global/delayed_quotes/options';
const CBOE_SYNC_INTERVAL_MS = Number(process.env.CBOE_GEX_SYNC_INTERVAL_MS || 15 * 60_000);
const AUTO_UPLOADER_TAG = 'auto:cboe';
const EMPTY_ENSURE_COOLDOWN_MS = 2 * 60_000;

const CBOE_BROWSER_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  Origin: 'https://www.cboe.com',
  Referer: 'https://www.cboe.com/delayed_quotes/spx/quote_table',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const YAHOO_TICKER_MAP = {
  _NDX: '^NDX',
  _SPX: '^SPX',
  SPY: 'SPY',
  QQQ: 'QQQ',
};

export const CBOE_GEX_TARGETS = [
  { cboeTicker: '_NDX', targetSymbol: 'NQ', futuresYahoo: 'NQ=F' },
  { cboeTicker: '_SPX', targetSymbol: 'ES', futuresYahoo: 'ES=F' },
  { cboeTicker: '_SPX', targetSymbol: 'SPX', futuresYahoo: null },
  { cboeTicker: '_NDX', targetSymbol: 'NDX', futuresYahoo: null },
  { cboeTicker: 'SPY', targetSymbol: 'SPY', futuresYahoo: null },
  { cboeTicker: 'QQQ', targetSymbol: 'QQQ', futuresYahoo: null },
];

let timer = null;
let syncInFlight = null;
let lastEmptyEnsureAt = 0;

let yahooAuthCache = { cookie: '', crumb: '', expiresAt: 0 };

const syncStatus = {
  enabled: false,
  running: false,
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: null,
  lastSummary: null,
};

export function nyMarketDateIso(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export async function fetchCboeChain(cboeTicker, fetchImpl = fetch) {
  const url = `${CBOE_OPTIONS_BASE}/${encodeURIComponent(cboeTicker)}.json`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetchImpl(url, {
      headers: CBOE_BROWSER_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`CBOE ${cboeTicker} HTTP ${res.status}`);
    }
    const json = await res.json();
    if (!json?.data?.options?.length) {
      throw new Error(`CBOE ${cboeTicker} returned empty options chain`);
    }
    return json;
  } finally {
    clearTimeout(timeout);
  }
}

async function getYahooAuth(fetchImpl = fetch) {
  const now = Date.now();
  if (yahooAuthCache.crumb && yahooAuthCache.expiresAt > now) {
    return yahooAuthCache;
  }

  const ua = CBOE_BROWSER_HEADERS['User-Agent'];
  const cRes = await fetchImpl('https://fc.yahoo.com', {
    headers: { 'User-Agent': ua },
  });
  const rawCookies =
    typeof cRes.headers?.getSetCookie === 'function'
      ? cRes.headers.getSetCookie()
      : [];
  const cookie = rawCookies.map((c) => String(c).split(';')[0]).filter(Boolean).join('; ');

  const crRes = await fetchImpl('https://query2.finance.yahoo.com/v1/test/getcrumb', {
    headers: { 'User-Agent': ua, Cookie: cookie },
  });
  if (!crRes.ok) {
    throw new Error(`Yahoo crumb HTTP ${crRes.status}`);
  }
  const crumb = (await crRes.text()).trim();
  if (!crumb) throw new Error('Empty Yahoo crumb');

  yahooAuthCache = { cookie, crumb, expiresAt: now + 25 * 60_000 };
  return yahooAuthCache;
}

function mapYahooContractsToCboeOptions(chainBlock) {
  const out = [];
  for (const list of [chainBlock?.calls, chainBlock?.puts]) {
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      if (!c?.contractSymbol) continue;
      out.push({
        option: String(c.contractSymbol).trim().toUpperCase(),
        open_interest: Number(c.openInterest) || 0,
        iv: Number(c.impliedVolatility) || 0,
      });
    }
  }
  return out;
}

export async function fetchYahooOptionsChainFallback(cboeTicker, fetchImpl = fetch) {
  const yahooSym = YAHOO_TICKER_MAP[cboeTicker] || cboeTicker;
  const auth = await getYahooAuth(fetchImpl);
  const ua = CBOE_BROWSER_HEADERS['User-Agent'];
  const base = `https://query2.finance.yahoo.com/v7/finance/options/${encodeURIComponent(yahooSym)}`;

  const firstRes = await fetchImpl(`${base}?crumb=${encodeURIComponent(auth.crumb)}`, {
    headers: { 'User-Agent': ua, Cookie: auth.cookie },
  });
  if (!firstRes.ok) {
    throw new Error(`Yahoo options ${yahooSym} HTTP ${firstRes.status}`);
  }
  const firstJson = await firstRes.json();
  const root = firstJson?.optionChain?.result?.[0];
  const spot = Number(root?.quote?.regularMarketPrice);
  if (!Number.isFinite(spot) || spot <= 0) {
    throw new Error(`Yahoo options ${yahooSym} missing spot price`);
  }

  const options = [];
  const firstBlock = root?.options?.[0];
  if (firstBlock) {
    options.push(...mapYahooContractsToCboeOptions(firstBlock));
  }

  // Fetch up to 5 more front expirations within 45 DTE to capture monthly/weekly walls
  const nowSec = Math.floor(Date.now() / 1000);
  const maxExpSec = nowSec + 45 * 86_400;
  const firstExp = Number(firstBlock?.expirationDate || 0);
  const extraExpiries = (Array.isArray(root?.expirationDates) ? root.expirationDates : [])
    .map(Number)
    .filter((ts) => Number.isFinite(ts) && ts > nowSec && ts <= maxExpSec && ts !== firstExp)
    .slice(0, 5);

  const extraChains = await Promise.all(
    extraExpiries.map(async (expTs) => {
      try {
        const r = await fetchImpl(
          `${base}?date=${expTs}&crumb=${encodeURIComponent(auth.crumb)}`,
          { headers: { 'User-Agent': ua, Cookie: auth.cookie } }
        );
        if (!r.ok) return null;
        const j = await r.json();
        return j?.optionChain?.result?.[0]?.options?.[0] || null;
      } catch {
        return null;
      }
    })
  );

  for (const blk of extraChains) {
    if (blk) options.push(...mapYahooContractsToCboeOptions(blk));
  }

  return {
    source: 'yahoo_options',
    data: {
      current_price: spot,
      options,
    },
  };
}

export async function upsertAutoGexDay({
  date,
  symbol,
  levels,
  converted,
  sourceTimezone = 'America/New_York',
  prismaClient = prisma,
}) {
  return prismaClient.$transaction(async (tx) => {
    const existing = await tx.gexDay.findUnique({
      where: { date_symbol: { date, symbol } },
    });

    // Never overwrite admin-curated or manually edited GEX rows
    if (existing && !String(existing.uploadedBy || '').startsWith('auto:')) {
      return { action: 'skipped_manual', symbol, date };
    }

    const blCount = levels.filter((l) => l.type === 'BL').length;
    const gexCount = levels.filter((l) => l.type === 'GEX').length;
    const otherCount = levels.length - blCount - gexCount;

    const data = {
      date,
      symbol,
      levels,
      converted,
      levelCount: levels.length,
      blCount,
      gexCount,
      otherCount,
      sourceTimezone,
      uploadedBy: AUTO_UPLOADER_TAG,
    };

    if (existing) {
      await tx.gexDay.update({
        where: { date_symbol: { date, symbol } },
        data,
      });
      return { action: 'updated', symbol, date, levelCount: levels.length };
    }

    await tx.gexDay.create({ data });
    return { action: 'created', symbol, date, levelCount: levels.length };
  });
}

export async function syncCboeGexNow({
  fetchImpl = fetch,
  getQuoteImpl = getYahooQuote,
  prismaClient = prisma,
} = {}) {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    syncStatus.running = true;
    syncStatus.lastRunAt = new Date().toISOString();
    syncStatus.lastError = null;

    const date = nyMarketDateIso();
    const chainCache = new Map();
    const futuresQuoteCache = new Map();
    const results = [];

    try {
      for (const target of CBOE_GEX_TARGETS) {
        try {
          if (!chainCache.has(target.cboeTicker)) {
            let chainPayload;
            try {
              chainPayload = await fetchCboeChain(target.cboeTicker, fetchImpl);
            } catch (cboeErr) {
              console.warn(
                `[cboe-gex] primary feed failed for ${target.cboeTicker} (${cboeErr?.message || cboeErr}); trying Yahoo options fallback`
              );
              chainPayload = await fetchYahooOptionsChainFallback(target.cboeTicker, fetchImpl);
            }
            chainCache.set(target.cboeTicker, chainPayload);
          }
          const payload = chainCache.get(target.cboeTicker);

          let futuresSpot = null;
          if (target.futuresYahoo) {
            if (!futuresQuoteCache.has(target.futuresYahoo)) {
              const q = await getQuoteImpl(target.futuresYahoo).catch(() => null);
              futuresQuoteCache.set(target.futuresYahoo, q?.price ?? null);
            }
            futuresSpot = futuresQuoteCache.get(target.futuresYahoo);
          }

          const computed = computeGammaLevelsFromChain(payload, {
            symbol: target.cboeTicker,
            targetSymbol: target.targetSymbol,
            futuresSpot,
          });

          if (!computed.ok) {
            results.push({
              symbol: target.targetSymbol,
              action: 'skipped_invalid',
              reason: computed.reason,
            });
            continue;
          }

          const saved = await upsertAutoGexDay({
            date,
            symbol: target.targetSymbol,
            levels: computed.levels,
            converted: computed.converted,
            prismaClient,
          });
          results.push(saved);
        } catch (err) {
          results.push({
            symbol: target.targetSymbol,
            action: 'error',
            error: err?.message || String(err),
          });
        }
      }

      const changedCount = results.filter(
        (r) => r.action === 'created' || r.action === 'updated'
      ).length;
      const errors = results.filter((r) => r.action === 'error');

      if (changedCount > 0) {
        console.log(`[cboe-gex] synced ${changedCount} symbol(s) for ${date}`);
        try {
          broadcastToAll('invalidate', { keys: [['gex']] });
        } catch {
          /* ignore */
        }
      }
      if (errors.length > 0) {
        const msg = errors.map((e) => `${e.symbol}: ${e.error}`).join('; ');
        console.warn(`[cboe-gex] ${errors.length} target(s) failed: ${msg}`);
        if (changedCount === 0) {
          syncStatus.lastError = msg;
        }
      }

      if (changedCount > 0 || errors.length === 0) {
        syncStatus.lastSuccessAt = new Date().toISOString();
      }
      syncStatus.lastSummary = { date, results };
      return { ok: errors.length < results.length, date, results };
    } catch (err) {
      syncStatus.lastError = err?.message || String(err);
      throw err;
    } finally {
      syncStatus.running = false;
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export async function ensureGexPopulatedIfEmpty({ force = false } = {}) {
  const now = Date.now();
  if (!force && now - lastEmptyEnsureAt < EMPTY_ENSURE_COOLDOWN_MS) {
    return null;
  }
  lastEmptyEnsureAt = now;
  return syncCboeGexNow();
}

export function getCboeGexStatus() {
  return { ...syncStatus };
}

export function startCboeGexSync() {
  if (timer) return;
  syncStatus.enabled = true;

  // Initial sync shortly after boot so GEX levels are ready quickly
  const bootTimer = setTimeout(() => {
    if (!isHealthCheckActive()) {
      void syncCboeGexNow().catch((err) =>
        console.warn('[cboe-gex] initial sync failed:', err?.message || err)
      );
    }
  }, 3_000);
  if (typeof bootTimer.unref === 'function') bootTimer.unref();

  timer = setInterval(() => {
    if (!isHealthCheckActive()) {
      void syncCboeGexNow().catch((err) =>
        console.warn('[cboe-gex] scheduled sync failed:', err?.message || err)
      );
    }
  }, CBOE_SYNC_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
}

export function stopCboeGexSync() {
  syncStatus.enabled = false;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
