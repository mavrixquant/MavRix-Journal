// ============================================================================
// Automated Free CBOE / Yahoo Delayed GEX & Options Analytics Sync Service
//
// Fetches free, keyless CBOE delayed options chains (with automatic Yahoo
// Finance options chain fallback), computes Call Wall, Put Wall, Zero-Gamma
// Flip, Dealer Delta (DEX), Expected Move, Max Pain, IV Skew, and Delayed
// Unusual Options Flow, scales futures proxies (NQ from _NDX, ES from _SPX),
// and archives daily snapshots in PostgreSQL (`gex_days`).
//
// GOVERNANCE & SAFETY:
// - NEVER overwrites a `gex_days` row created/edited manually by an admin OR
//   explicitly marked `isLocked = true`.
// - Dynamically obeys Admin `gexConfig` (pause/resume, cadence, US market
//   hours gating, DTE depth, strike band, retention days, enabled symbols).
// - Exposes cooldown-guarded (`60s` per-symbol) user refresh with in-flight
//   request coalescing so concurrent refreshes never hammer upstream feeds.
// ============================================================================

import {
  DEFAULT_GEX_CONFIG,
  GEX_SYMBOLS,
  GEX_SYMBOL_META,
  normalizeGexConfig,
} from '@mavrix/shared';
import { prisma } from '../lib/prisma.js';
import { isHealthCheckActive } from '../lib/healthCheckMode.js';
import { broadcastToAll } from '../lib/broadcaster.js';
import { computeGammaLevelsFromChain } from '../lib/cboeGex.js';
import { getQuote as getYahooQuote } from '../lib/marketData/yahooProvider.js';
import { getSetting } from '../lib/settings.js';

const CBOE_OPTIONS_BASE =
  process.env.CBOE_OPTIONS_BASE_URL ||
  'https://cdn.cboe.com/api/global/delayed_quotes/options';
const DEFAULT_INTERVAL_MS = Number(process.env.CBOE_GEX_SYNC_INTERVAL_MS || 15 * 60_000);
const AUTO_UPLOADER_TAG = 'auto:cboe';
const EMPTY_ENSURE_COOLDOWN_MS = 2 * 60_000;
export const USER_REFRESH_COOLDOWN_MS = 60_000;

const CBOE_BROWSER_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  Origin: 'https://www.cboe.com',
  Referer: 'https://www.cboe.com/delayed_quotes/spx/quote_table',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const YAHOO_TICKER_MAP = Object.fromEntries(
  GEX_SYMBOLS.map((sym) => [GEX_SYMBOL_META[sym].cboeTicker, GEX_SYMBOL_META[sym].yahooTicker])
);

export const CBOE_GEX_TARGETS = GEX_SYMBOLS.map((sym) => ({
  cboeTicker: GEX_SYMBOL_META[sym].cboeTicker,
  targetSymbol: sym,
  futuresYahoo: GEX_SYMBOL_META[sym].futuresYahoo || null,
}));

let timer = null;
let syncInFlight = null;
let lastEmptyEnsureAt = 0;
let lastPurgeDate = null;
let activeIntervalMs = DEFAULT_INTERVAL_MS;

const userRefreshLastAt = new Map(); // symbol -> epoch ms
const userRefreshInFlight = new Map(); // symbol -> Promise

let yahooAuthCache = { cookie: '', crumb: '', expiresAt: 0 };

const syncStatus = {
  enabled: false,
  running: false,
  lastRunAt: null,
  lastSuccessAt: null,
  nextSyncAt: null,
  lastError: null,
  lastSkippedReason: null,
  lastSummary: null,
  config: { ...DEFAULT_GEX_CONFIG },
};

async function getSafeGexConfig() {
  try {
    const raw = await getSetting('gexConfig');
    const norm = normalizeGexConfig(raw);
    syncStatus.config = norm;
    return norm;
  } catch {
    return normalizeGexConfig(syncStatus.config || DEFAULT_GEX_CONFIG);
  }
}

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

export function isUsMarketHoursNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const weekday = parts.find((p) => p.type === 'weekday')?.value;
  if (weekday === 'Sat' || weekday === 'Sun') return false;
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  const mins = hour * 60 + minute;
  // 08:00 ET (pre-market open prep) to 17:30 ET (post-close settlement)
  return mins >= 8 * 60 && mins <= 17 * 60 + 30;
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
    return {
      source: 'cboe_delayed',
      ...json,
    };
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
  const cookie = rawCookies
    .map((c) => String(c).split(';')[0])
    .filter(Boolean)
    .join('; ');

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
        volume: Number(c.volume) || 0,
        bid: Number(c.bid) || 0,
        ask: Number(c.ask) || 0,
        last_trade_price: Number(c.lastPrice) || 0,
        iv: Number(c.impliedVolatility) || 0,
      });
    }
  }
  return out;
}

export async function fetchYahooOptionsChainFallback(
  cboeTicker,
  fetchImpl = fetch,
  maxDteDays = 45
) {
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
  const marketTimeSec = Number(root?.quote?.regularMarketTime);
  if (!Number.isFinite(spot) || spot <= 0) {
    throw new Error(`Yahoo options ${yahooSym} missing spot price`);
  }

  const options = [];
  const firstBlock = root?.options?.[0];
  if (firstBlock) {
    options.push(...mapYahooContractsToCboeOptions(firstBlock));
  }

  // Fetch up to 5 more front expirations within maxDteDays to capture weekly/monthly walls
  const nowSec = Math.floor(Date.now() / 1000);
  const maxExpSec = nowSec + maxDteDays * 86_400;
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
      timestamp:
        Number.isFinite(marketTimeSec) && marketTimeSec > 0
          ? new Date(marketTimeSec * 1000).toISOString()
          : new Date().toISOString(),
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
  sourceProvider = 'cboe_delayed',
  chainTimestamp = null,
  spotPrice = null,
  futuresSpot = null,
  scaleRatio = null,
  summary = null,
  analytics = null,
  flowSignals = null,
  prismaClient = prisma,
}) {
  return prismaClient.$transaction(async (tx) => {
    const existing = await tx.gexDay.findUnique({
      where: { date_symbol: { date, symbol } },
    });

    // Never overwrite admin-curated, manually edited, or locked GEX rows
    if (
      existing &&
      (existing.isLocked === true || !String(existing.uploadedBy || '').startsWith('auto:'))
    ) {
      return { action: 'skipped_manual', symbol, date };
    }

    // Never overwrite a healthy snapshot with a degenerate/zero-OI chain
    const incomingOi =
      (Number(summary?.totalCallOi) || 0) + (Number(summary?.totalPutOi) || 0);
    const incomingStrikes = Number(summary?.activeStrikes) || 0;
    const isDegenerate =
      !Array.isArray(levels) ||
      levels.length < 2 ||
      (summary != null && (incomingOi <= 0 || incomingStrikes < 3));
    if (existing && isDegenerate) {
      return {
        action: 'skipped_degenerate',
        symbol,
        date,
        reason: 'Incoming options chain had zero OI or too few strikes; kept existing snapshot',
      };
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
      sourceProvider,
      chainTimestamp: chainTimestamp ? new Date(chainTimestamp) : null,
      spotPrice: Number.isFinite(spotPrice) ? spotPrice : null,
      futuresSpot: Number.isFinite(futuresSpot) ? futuresSpot : null,
      scaleRatio: Number.isFinite(scaleRatio) ? scaleRatio : null,
      summary: summary || null,
      analytics: analytics || null,
      flowSignals: flowSignals || null,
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

export async function purgeOldAutoGexDays(retentionDays = 365, prismaClient = prisma) {
  const daysNum = Number(retentionDays);
  if (!Number.isFinite(daysNum) || daysNum <= 0) {
    return { deleted: 0, skipped: true };
  }
  if (!prismaClient?.gexDay || typeof prismaClient.gexDay.deleteMany !== 'function') {
    return { deleted: 0, skipped: true };
  }

  const cutoffMs = Date.now() - daysNum * 86_400_000;
  const cutoffDate = nyMarketDateIso(new Date(cutoffMs));

  const res = await prismaClient.gexDay.deleteMany({
    where: {
      date: { lt: cutoffDate },
      isLocked: false,
      uploadedBy: { startsWith: 'auto:' },
    },
  });
  return { deleted: res?.count || 0, cutoffDate, skipped: false };
}

export async function syncCboeGexNow({
  fetchImpl = fetch,
  getQuoteImpl = getYahooQuote,
  prismaClient = prisma,
  targetSymbols = null,
  manual = false,
  respectMarketHours = false,
} = {}) {
  const isSingleTargetOverride = Array.isArray(targetSymbols) && targetSymbols.length > 0;
  if (syncInFlight && !isSingleTargetOverride) return syncInFlight;

  const runSync = async () => {
    const cfg = await getSafeGexConfig();

    if (respectMarketHours && !manual) {
      if (!cfg.syncEnabled) {
        syncStatus.lastSkippedReason = 'paused_by_admin';
        return { ok: true, skipped: true, reason: 'paused_by_admin', date: nyMarketDateIso(), results: [] };
      }
      if (cfg.marketHoursOnly && !isUsMarketHoursNow()) {
        syncStatus.lastSkippedReason = 'outside_us_market_hours';
        return { ok: true, skipped: true, reason: 'outside_us_market_hours', date: nyMarketDateIso(), results: [] };
      }
    }

    syncStatus.lastSkippedReason = null;
    syncStatus.running = true;
    syncStatus.lastRunAt = new Date().toISOString();
    syncStatus.lastError = null;

    const date = nyMarketDateIso();
    const chainCache = new Map();
    const futuresQuoteCache = new Map();
    const results = [];

    const activeSymbolSet = new Set(
      isSingleTargetOverride ? targetSymbols.map((s) => String(s).toUpperCase()) : cfg.enabledSymbols
    );
    const activeTargets = CBOE_GEX_TARGETS.filter((t) => activeSymbolSet.has(t.targetSymbol));

    try {
      for (const target of activeTargets) {
        try {
          if (!chainCache.has(target.cboeTicker)) {
            let chainPayload;
            try {
              chainPayload = await fetchCboeChain(target.cboeTicker, fetchImpl);
            } catch (cboeErr) {
              console.warn(
                `[cboe-gex] primary feed failed for ${target.cboeTicker} (${cboeErr?.message || cboeErr}); trying Yahoo options fallback`
              );
              chainPayload = await fetchYahooOptionsChainFallback(
                target.cboeTicker,
                fetchImpl,
                cfg.maxDteDays
              );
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
            maxDteDays: cfg.maxDteDays,
            strikeBandPct: cfg.strikeBandPct,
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
            sourceProvider: computed.sourceProvider,
            chainTimestamp: computed.chainTimestamp,
            spotPrice: computed.spot,
            futuresSpot: computed.futuresSpot,
            scaleRatio: computed.scaleRatio,
            summary: computed.summary,
            analytics: computed.analytics,
            flowSignals: computed.flowSignals,
            prismaClient,
          });
          const warnings = computed.summary?.dataQuality?.warnings || [];
          if (warnings.length > 0) {
            console.warn(`[cboe-gex] ${target.targetSymbol} quality notice: ${warnings.join(' | ')}`);
          }

          results.push({
            ...saved,
            provider: computed.sourceProvider,
            contractsScanned: computed.summary?.contractsScanned || 0,
            qualityStatus: computed.summary?.dataQuality?.status || 'ok',
            warnings,
          });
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
      if (!isSingleTargetOverride) {
        syncStatus.lastSummary = { date, results };
      }

      // Run retention sweep once per NY trading date during full auto syncs
      if (!isSingleTargetOverride && cfg.retentionDays > 0 && lastPurgeDate !== date) {
        lastPurgeDate = date;
        void purgeOldAutoGexDays(cfg.retentionDays, prismaClient).catch(() => null);
      }

      return { ok: errors.length < results.length, date, results };
    } catch (err) {
      syncStatus.lastError = err?.message || String(err);
      throw err;
    } finally {
      syncStatus.running = false;
      if (!isSingleTargetOverride) syncInFlight = null;
    }
  };

  if (isSingleTargetOverride) {
    return runSync();
  }
  syncInFlight = runSync();
  return syncInFlight;
}

export async function syncSingleSymbolNow(symbol) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!GEX_SYMBOLS.includes(sym)) {
    throw new Error(`Unsupported GEX symbol: ${symbol}`);
  }
  return syncCboeGexNow({ targetSymbols: [sym], manual: true });
}

export function getUserRefreshCooldownRemaining(symbol) {
  const sym = String(symbol || '').trim().toUpperCase();
  const lastAt = userRefreshLastAt.get(sym) || 0;
  const elapsed = Date.now() - lastAt;
  if (elapsed >= USER_REFRESH_COOLDOWN_MS) return 0;
  return Math.ceil((USER_REFRESH_COOLDOWN_MS - elapsed) / 1000);
}

export function getCooldownMap() {
  const map = {};
  for (const sym of GEX_SYMBOLS) {
    const rem = getUserRefreshCooldownRemaining(sym);
    if (rem > 0) map[sym] = rem;
  }
  return map;
}

export async function requestUserGexRefresh(symbol, opts = {}) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!GEX_SYMBOLS.includes(sym)) {
    throw new Error(`Invalid symbol: ${symbol}`);
  }

  if (userRefreshInFlight.has(sym)) {
    return userRefreshInFlight.get(sym);
  }

  const remaining = getUserRefreshCooldownRemaining(sym);
  if (remaining > 0) {
    return {
      ok: true,
      synced: false,
      symbol: sym,
      cooldownRemainingSec: remaining,
      status: getCboeGexStatus(),
    };
  }

  const p = (async () => {
    try {
      const res = await syncCboeGexNow({
        ...opts,
        targetSymbols: [sym],
        manual: true,
      });
      userRefreshLastAt.set(sym, Date.now());
      return {
        ok: res.ok,
        synced: true,
        symbol: sym,
        date: res.date,
        results: res.results,
        cooldownRemainingSec: Math.ceil(USER_REFRESH_COOLDOWN_MS / 1000),
        status: getCboeGexStatus(),
      };
    } finally {
      userRefreshInFlight.delete(sym);
    }
  })();

  userRefreshInFlight.set(sym, p);
  return p;
}

export async function runGexFeedDiagnostics(fetchImpl = fetch, getQuoteImpl = getYahooQuote) {
  const checks = [];

  // 1. CBOE CDN probe (_SPX and _NDX)
  for (const ticker of ['_SPX', '_NDX']) {
    const t0 = Date.now();
    try {
      const chain = await fetchCboeChain(ticker, fetchImpl);
      const count = chain?.data?.options?.length || 0;
      const spot = Number(chain?.data?.current_price) || null;
      checks.push({
        id: `cboe:${ticker}`,
        label: `CBOE Delayed Chain (${ticker})`,
        provider: 'cboe_delayed',
        ok: count > 0,
        latencyMs: Date.now() - t0,
        detail: `${count.toLocaleString()} contracts · Spot ${spot ?? '—'}`,
      });
    } catch (err) {
      checks.push({
        id: `cboe:${ticker}`,
        label: `CBOE Delayed Chain (${ticker})`,
        provider: 'cboe_delayed',
        ok: false,
        latencyMs: Date.now() - t0,
        detail: err?.message || String(err),
      });
    }
  }

  // 2. Yahoo Futures Basis Quote probe (NQ=F, ES=F)
  for (const fut of ['NQ=F', 'ES=F']) {
    const t0 = Date.now();
    try {
      const q = await getQuoteImpl(fut);
      const price = Number(q?.price);
      checks.push({
        id: `yahoo:${fut}`,
        label: `Yahoo Futures Basis (${fut})`,
        provider: 'yahoo_quote',
        ok: Number.isFinite(price) && price > 0,
        latencyMs: Date.now() - t0,
        detail: Number.isFinite(price) ? `Live quote ${price}` : 'Missing price',
      });
    } catch (err) {
      checks.push({
        id: `yahoo:${fut}`,
        label: `Yahoo Futures Basis (${fut})`,
        provider: 'yahoo_quote',
        ok: false,
        latencyMs: Date.now() - t0,
        detail: err?.message || String(err),
      });
    }
  }

  // 3. Yahoo Options Fallback probe (^SPX)
  {
    const t0 = Date.now();
    try {
      const fb = await fetchYahooOptionsChainFallback('_SPX', fetchImpl, 30);
      const count = fb?.data?.options?.length || 0;
      checks.push({
        id: 'yahoo_options:_SPX',
        label: 'Yahoo Options Fallback (^SPX)',
        provider: 'yahoo_options',
        ok: count > 0,
        latencyMs: Date.now() - t0,
        detail: `${count.toLocaleString()} fallback contracts · Spot ${fb?.data?.current_price ?? '—'}`,
      });
    } catch (err) {
      checks.push({
        id: 'yahoo_options:_SPX',
        label: 'Yahoo Options Fallback (^SPX)',
        provider: 'yahoo_options',
        ok: false,
        latencyMs: Date.now() - t0,
        detail: err?.message || String(err),
      });
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    ok: checks.some((c) => c.ok),
    checks,
  };
}

export async function ensureGexPopulatedIfEmpty({ force = false } = {}) {
  const now = Date.now();
  if (!force && now - lastEmptyEnsureAt < EMPTY_ENSURE_COOLDOWN_MS) {
    return null;
  }
  lastEmptyEnsureAt = now;
  return syncCboeGexNow({ manual: true });
}

export function getCboeGexStatus() {
  return {
    ...syncStatus,
    intervalMinutes: syncStatus.config?.intervalMinutes ?? Math.round(activeIntervalMs / 60_000),
    marketHoursOnly: syncStatus.config?.marketHoursOnly ?? false,
    enabledSymbols: syncStatus.config?.enabledSymbols ?? DEFAULT_GEX_CONFIG.enabledSymbols,
    isUsMarketHoursNow: isUsMarketHoursNow(),
  };
}

function scheduleIntervalLoop(intervalMs) {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  activeIntervalMs = intervalMs;
  syncStatus.nextSyncAt = syncStatus.enabled
    ? new Date(Date.now() + intervalMs).toISOString()
    : null;

  timer = setInterval(() => {
    syncStatus.nextSyncAt = syncStatus.enabled
      ? new Date(Date.now() + intervalMs).toISOString()
      : null;
    if (!isHealthCheckActive()) {
      void syncCboeGexNow({ respectMarketHours: true }).catch((err) =>
        console.warn('[cboe-gex] scheduled sync failed:', err?.message || err)
      );
    }
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
}

export async function rescheduleCboeGexSync(nextConfig = null) {
  const cfg = nextConfig ? normalizeGexConfig(nextConfig) : await getSafeGexConfig();
  syncStatus.config = cfg;
  syncStatus.enabled = cfg.syncEnabled;
  if (!cfg.syncEnabled) {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    syncStatus.nextSyncAt = null;
    return getCboeGexStatus();
  }
  const intervalMs = Math.max(5, Number(cfg.intervalMinutes || 15)) * 60_000;
  scheduleIntervalLoop(intervalMs);
  return getCboeGexStatus();
}

export function startCboeGexSync() {
  if (timer) return;
  syncStatus.enabled = true;

  void getSafeGexConfig().then((cfg) => {
    syncStatus.enabled = cfg.syncEnabled;
    if (cfg.syncEnabled) {
      const intervalMs = Math.max(5, Number(cfg.intervalMinutes || 15)) * 60_000;
      scheduleIntervalLoop(intervalMs);
    }
  });

  // Initial sync shortly after boot so GEX levels are ready quickly
  const bootTimer = setTimeout(() => {
    if (!isHealthCheckActive()) {
      void syncCboeGexNow({ respectMarketHours: true }).catch((err) =>
        console.warn('[cboe-gex] initial sync failed:', err?.message || err)
      );
    }
  }, 3_000);
  if (typeof bootTimer.unref === 'function') bootTimer.unref();
}

export function stopCboeGexSync() {
  syncStatus.enabled = false;
  syncStatus.nextSyncAt = null;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
