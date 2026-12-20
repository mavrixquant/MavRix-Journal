// ============================================================================
// Free Market & Macro News Sync Service
//
// Aggregates live-verified public RSS/Atom financial & central bank feeds
// (zero API keys required):
//   Primary Wires:
//     - InvestingLive (formerly ForexLive — FX & macro)
//     - CNBC Economy & CNBC Markets (US macro & equities)
//     - MarketWatch Realtime & Top Stories (equities & macro)
//     - Yahoo Finance Multi-Asset (S&P 500, EUR/USD, Gold, Bitcoin)
//     - Investing.com News (global macro)
//     - Federal Reserve Press Releases (USD central bank)
//     - ECB Press Releases (EUR central bank)
//     - Bank of England News (GBP central bank)
//     - CoinTelegraph (crypto)
//   Tightened Wire Fallbacks:
//     - Google News RSS (FX & Central Banks, finance-only query)
//     - Google News RSS (Macro, Indices, Commodities & Crypto, finance-only)
//   Optional upgrade:
//     - Finnhub General Market News when FINNHUB_API_KEY is set
//
// Reliability & Security:
//   - Conditional GET (ETag / If-Modified-Since) per feed
//   - Adaptive backoff/cooldowns on HTTP 429 / 403 / transient failures
//   - Strips tracking query params & deduplicates by canonical URL + title
//   - Strips all HTML & decodes entities (double-pass) before DB persistence
//   - Validates every URL strictly for http: / https: without credentials
//   - Deterministic SHA-256 externalId
// ============================================================================

import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { broadcastToAll } from './broadcaster.js';
import { isHealthCheckActive } from './healthCheckMode.js';

const DEFAULT_INTERVAL_MS = Number(process.env.NEWS_SYNC_INTERVAL_MS || 5 * 60_000);
const BOOT_SYNC_DELAY_MS = Number(process.env.NEWS_BOOT_DELAY_MS || 2_500);
const FETCH_TIMEOUT_MS = Number(process.env.NEWS_FETCH_TIMEOUT_MS || 12_000);
const RETENTION_DAYS = Number(process.env.NEWS_RETENTION_DAYS || 30);
const EMPTY_SEED_MIN_INTERVAL_MS = 60_000;

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'mc_cid',
  'mc_eid',
  'cmpid',
  'guccounter',
  'guce_referrer',
  'guce_referrer_sig',
  'ocid',
  'ref',
  'ref_src',
  'ref_url',
  'source',
  'src',
  'taid',
  'rss',
]);

export const PUBLIC_NEWS_FEEDS = [
  {
    id: 'investinglive',
    source: 'InvestingLive',
    url: 'https://investinglive.com/feed/news',
    defaultCategory: 'forex',
    defaultCurrencies: ['USD'],
    maxItems: 25,
  },
  {
    id: 'cnbc_economy',
    source: 'CNBC Economy',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258',
    defaultCategory: 'macro',
    defaultCurrencies: ['USD'],
    maxItems: 25,
  },
  {
    id: 'cnbc_markets',
    source: 'CNBC Markets',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664',
    defaultCategory: 'equities',
    defaultCurrencies: ['USD'],
    maxItems: 25,
  },
  {
    id: 'mw_realtime',
    source: 'MarketWatch',
    url: 'https://feeds.content.dowjones.io/public/rss/mw_realtimeheadlines',
    defaultCategory: 'equities',
    defaultCurrencies: ['USD'],
    maxItems: 15,
  },
  {
    id: 'mw_top',
    source: 'MarketWatch Top',
    url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories',
    defaultCategory: 'macro',
    defaultCurrencies: ['USD'],
    maxItems: 15,
  },
  {
    id: 'yahoo_multi',
    source: 'Yahoo Finance',
    url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC,EURUSD=X,GC=F,BTC-USD&region=US&lang=en-US',
    defaultCategory: 'macro',
    defaultCurrencies: ['USD'],
    maxItems: 20,
  },
  {
    id: 'investing_com',
    source: 'Investing.com',
    url: 'https://www.investing.com/rss/news.rss',
    defaultCategory: 'macro',
    defaultCurrencies: ['USD'],
    maxItems: 15,
  },
  {
    id: 'fed',
    source: 'Federal Reserve',
    url: 'https://www.federalreserve.gov/feeds/press_all.xml',
    defaultCategory: 'central_bank',
    defaultCurrencies: ['USD'],
    maxItems: 20,
  },
  {
    id: 'ecb',
    source: 'ECB',
    url: 'https://www.ecb.europa.eu/rss/press.html',
    defaultCategory: 'central_bank',
    defaultCurrencies: ['EUR'],
    maxItems: 15,
  },
  {
    id: 'boe',
    source: 'Bank of England',
    url: 'https://www.bankofengland.co.uk/rss/news',
    defaultCategory: 'central_bank',
    defaultCurrencies: ['GBP'],
    maxItems: 20,
  },
  {
    id: 'cointelegraph',
    source: 'CoinTelegraph',
    url: 'https://cointelegraph.com/rss',
    defaultCategory: 'crypto',
    defaultCurrencies: ['USD'],
    maxItems: 25,
  },
  {
    id: 'gnews_fx',
    source: 'FX Wire',
    url: 'https://news.google.com/rss/search?q=(EURUSD+OR+USDJPY+OR+GBPUSD+OR+DXY+OR+forex+OR+%22central+bank%22)+when:1d&hl=en-US&gl=US&ceid=US:en',
    defaultCategory: 'forex',
    defaultCurrencies: ['USD', 'EUR'],
    maxItems: 20,
    isAggregator: true,
    fallback: true,
  },
  {
    id: 'gnews_markets',
    source: 'Markets Wire',
    url: 'https://news.google.com/rss/search?q=(%22S%26P+500%22+OR+Nasdaq+OR+FOMC+OR+CPI+OR+%22Treasury+yield%22+OR+%22gold+price%22+OR+Bitcoin)+when:1d&hl=en-US&gl=US&ceid=US:en',
    defaultCategory: 'macro',
    defaultCurrencies: ['USD'],
    maxItems: 25,
    isAggregator: true,
    fallback: true,
  },
];

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
};

export function decodeHtmlEntities(input) {
  return String(input || '').replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_m, ent) => {
    if (ent.startsWith('#x') || ent.startsWith('#X')) {
      const cp = Number.parseInt(ent.slice(2), 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    }
    if (ent.startsWith('#')) {
      const cp = Number.parseInt(ent.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    }
    return NAMED_ENTITIES[ent.toLowerCase()] ?? ' ';
  });
}

export function stripHtmlAndDecode(raw, maxLen = 500) {
  let text = String(raw || '');
  text = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  text = text.replace(/<[^>]*>/g, ' ');
  text = decodeHtmlEntities(text);
  // Second pass handles double-encoded tags/entities (e.g. &lt;p&gt;... or &amp;amp;)
  text = text.replace(/<[^>]*>/g, ' ');
  if (/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/.test(text)) {
    text = decodeHtmlEntities(text).replace(/<[^>]*>/g, ' ');
  }
  text = text.replace(/\s+/g, ' ').trim();
  if (maxLen > 0 && text.length > maxLen) {
    return `${text.slice(0, maxLen - 1).trimEnd()}…`;
  }
  return text;
}

export function sanitizeSafeHttpUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function canonicalizeNewsUrl(rawUrl) {
  const safe = sanitizeSafeHttpUrl(rawUrl);
  if (!safe) return null;
  try {
    const u = new URL(safe);
    u.hash = '';
    const keysToDelete = [];
    for (const key of u.searchParams.keys()) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      u.searchParams.delete(key);
    }
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.replace(/\/+$/, '') || '/';
    }
    // Sort query params deterministically so reordered params map identically
    u.searchParams.sort();
    return u.toString();
  } catch {
    return safe;
  }
}

export function normalizeTitleKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/['’‘"“”`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 96);
}

function extractTagValue(block, tagNames) {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const m = block.match(re);
    if (m && m[1] != null) return m[1];
  }
  return '';
}

function extractAtomLink(block) {
  // Prefer rel="alternate" or link without rel, otherwise any href
  const linkTags = block.match(/<link\b[^>]*\/?>/gi) || [];
  let fallback = '';
  for (const tag of linkTags) {
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    const href = decodeHtmlEntities(hrefMatch[1].trim());
    if (/\brel\s*=\s*["']alternate["']/i.test(tag) || !/\brel\s*=/i.test(tag)) {
      return href;
    }
    if (!fallback) fallback = href;
  }
  return fallback;
}

const SYMBOL_PATTERNS = [
  ['BTCUSD', /\b(bitcoin|btc|btcusd|btcusdt)\b/i],
  ['ETHUSD', /\b(ethereum|ether|eth|ethusd|ethusdt)\b/i],
  ['SOLUSD', /\b(solana|solusd)\b/i],
  ['XAUUSD', /\b(gold|xau|xauusd|bullion)\b/i],
  ['XAGUSD', /\b(silver|xag|xagusd)\b/i],
  ['CL', /\b(wti|brent|crude oil|oil price|opec)\b/i],
  ['EURUSD', /\b(eur\/usd|eurusd)\b/i],
  ['GBPUSD', /\b(gbp\/usd|gbpusd|cable)\b/i],
  ['USDJPY', /\b(usd\/jpy|usdjpy)\b/i],
  ['AUDUSD', /\b(aud\/usd|audusd)\b/i],
  ['USDCAD', /\b(usd\/cad|usdcad)\b/i],
  ['DXY', /\b(dxy|dollar index)\b/i],
  ['NQ', /\b(nasdaq|nq|ndx|tech stocks)\b/i],
  ['ES', /\b(s&p\s*500|spx|spy|wall street)\b/i],
  ['QQQ', /\b(qqq|nasdaq-100|nasdaq 100)\b/i],
  ['SPY', /\b(spy|s&p\s*500)\b/i],
  ['NVDA', /\b(nvidia|nvda)\b/i],
  ['AAPL', /\b(apple|aapl)\b/i],
  ['TSLA', /\b(tesla|tsla)\b/i],
  ['MSFT', /\b(microsoft|msft)\b/i],
];

const CURRENCY_PATTERNS = [
  ['USD', /\b(usd|dollar|fed|fomc|powell|u\.s\.|us treasury|nonfarm|payroll|cpi|pce|dxy)\b/i],
  ['EUR', /\b(eur|euro|eurozone|ecb|lagarde|germany|bund)\b/i],
  ['GBP', /\b(gbp|pound|sterling|boe|bank of england|uk )\b/i],
  ['JPY', /\b(jpy|yen|boj|bank of japan|ueda|tokyo)\b/i],
  ['CHF', /\b(chf|swiss|snb)\b/i],
  ['CAD', /\b(cad|loonie|boc|bank of canada)\b/i],
  ['AUD', /\b(aud|aussie|rba)\b/i],
  ['NZD', /\b(nzd|kiwi|rbnz)\b/i],
  ['CNY', /\b(cny|yuan|pboc|china)\b/i],
];

const HIGH_IMPACT_RE =
  /\b(fomc|federal reserve|rate decision|interest rate|rate cut|rate hike|powell|lagarde|ueda|cpi|inflation|nonfarm|non-farm|payroll|nfp|gdp|pce|emergency|recession|tariff|default|bank run|sec approves|spot etf|flash crash|circuit breaker)\b/i;
const MEDIUM_IMPACT_RE =
  /\b(pmi|ism|retail sales|jobless claims|unemployment|treasury|yield|bond|opec|crude|gold|bitcoin|ethereum|earnings|guidance|central bank|ecb|boe|boj|rba|snb)\b/i;

export function classifyHeadline(title, summary = '', feedMeta = {}) {
  const hay = `${title} ${summary}`;

  let category = feedMeta.defaultCategory || 'macro';
  if (
    /\b(fomc|federal reserve|ecb|bank of england|bank of japan|rba|boc|snb|central bank|interest rate|monetary policy|powell|lagarde|ueda)\b/i.test(
      hay
    )
  ) {
    category = 'central_bank';
  } else if (
    /\b(bitcoin|ethereum|crypto|solana|btc|eth|stablecoin|defi|binance|coinbase|blockchain)\b/i.test(
      hay
    )
  ) {
    category = 'crypto';
  } else if (
    /\b(eur\/usd|gbp\/usd|usd\/jpy|eurusd|gbpusd|usdjpy|dxy|dollar index|forex|fx market|currency)\b/i.test(
      hay
    )
  ) {
    category = 'forex';
  } else if (
    /\b(nasdaq|s&p\s*500|dow jones|nvidia|apple|tesla|microsoft|earnings|ipo|stock market|equities)\b/i.test(
      hay
    )
  ) {
    category = 'equities';
  }

  let impact = 'low';
  if (HIGH_IMPACT_RE.test(hay)) impact = 'high';
  else if (MEDIUM_IMPACT_RE.test(hay)) impact = 'medium';

  const symbols = [];
  for (const [sym, rx] of SYMBOL_PATTERNS) {
    if (rx.test(hay)) symbols.push(sym);
  }

  const currencies = new Set(Array.isArray(feedMeta.defaultCurrencies) ? feedMeta.defaultCurrencies : []);
  for (const [cur, rx] of CURRENCY_PATTERNS) {
    if (rx.test(hay)) currencies.add(cur);
  }

  return {
    category,
    impact,
    symbols: symbols.slice(0, 6),
    currencies: [...currencies].slice(0, 5),
  };
}

export function buildExternalId(source, urlOrTitle) {
  return crypto
    .createHash('sha256')
    .update(`${String(source || '').trim()}:${String(urlOrTitle || '').trim()}`)
    .digest('hex')
    .slice(0, 32);
}

function stripAggregatorSuffix(title, publisher) {
  let out = String(title || '').trim();
  if (publisher) {
    const suffix = ` - ${publisher}`;
    if (out.endsWith(suffix) && out.length > suffix.length + 12) {
      out = out.slice(0, -suffix.length).trim();
    }
  }
  return out;
}

export function parseRssXml(xmlText, feedMeta = {}) {
  const xml = String(xmlText || '');
  if (!xml) return [];

  const defaultSource = feedMeta.source || 'Market Wire';
  const maxItems = Number(feedMeta.maxItems) > 0 ? Number(feedMeta.maxItems) : 50;
  const isAggregator = Boolean(feedMeta.isAggregator);
  const items = [];
  const itemMatches = xml.match(/<(item|entry)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];

  for (const block of itemMatches) {
    const rawPublisher = isAggregator ? stripHtmlAndDecode(extractTagValue(block, ['source']), 48) : '';
    const source = rawPublisher || defaultSource;

    const rawTitle = extractTagValue(block, ['title']);
    let title = stripHtmlAndDecode(rawTitle, 260);
    if (isAggregator && rawPublisher) {
      title = stripAggregatorSuffix(title, rawPublisher);
    }
    if (!title) continue;

    const rawLink =
      extractTagValue(block, ['link']) || extractAtomLink(block) || extractTagValue(block, ['id', 'guid']);
    const url = canonicalizeNewsUrl(stripHtmlAndDecode(rawLink, 1000));
    if (!url) continue;

    const rawDesc = extractTagValue(block, ['description', 'summary', 'content:encoded', 'content']);
    let summary = stripHtmlAndDecode(rawDesc, 420);
    // Google News descriptions often echo the headline verbatim with the publisher name
    if (isAggregator && summary) {
      const normTitle = normalizeTitleKey(title);
      const normSummary = normalizeTitleKey(summary);
      if (normSummary === normTitle || normSummary.startsWith(normTitle)) {
        summary = '';
      }
    }

    const rawDate = extractTagValue(block, ['pubDate', 'published', 'updated', 'dc:date']);
    const parsedMs = Date.parse(stripHtmlAndDecode(rawDate, 80));
    const publishedAt = Number.isFinite(parsedMs) ? new Date(parsedMs) : new Date();

    const { category, impact, symbols, currencies } = classifyHeadline(title, summary, feedMeta);

    items.push({
      externalId: buildExternalId(source, url),
      title,
      summary,
      url,
      source,
      category,
      symbols,
      currencies,
      impact,
      publishedAt,
      _fallback: Boolean(feedMeta.fallback),
    });

    if (items.length >= maxItems) break;
  }

  return items;
}

export function computeCooldownMs(httpStatus, consecutiveFailures, retryAfterHeader = null) {
  const n = Math.max(1, Number(consecutiveFailures) || 1);
  if (httpStatus === 429) {
    const parsedSec = Number.parseInt(String(retryAfterHeader || '').trim(), 10);
    if (Number.isFinite(parsedSec) && parsedSec > 0) {
      return Math.min(2 * 3600_000, Math.max(60_000, parsedSec * 1000));
    }
    return Math.min(2 * 3600_000, 10 * 60_000 * 2 ** (n - 1));
  }
  if (httpStatus === 403) {
    return Math.min(4 * 3600_000, 30 * 60_000 * 2 ** (n - 1));
  }
  return Math.min(60 * 60_000, 5 * 60_000 * 2 ** (n - 1));
}

async function fetchFeedConditional(url, prevState = {}, fetchImpl = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const headers = {
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json',
      'User-Agent': 'MavRixJournal/1.0 (+https://mavrix.app)',
    };
    if (prevState.etag) headers['If-None-Match'] = prevState.etag;
    if (prevState.lastModified) headers['If-Modified-Since'] = prevState.lastModified;

    const res = await fetchImpl(url, {
      headers,
      signal: controller.signal,
    });

    if (res.status === 304) {
      return {
        notModified: true,
        status: 304,
        etag: res.headers?.get?.('etag') || prevState.etag || null,
        lastModified: res.headers?.get?.('last-modified') || prevState.lastModified || null,
      };
    }

    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.httpStatus = res.status;
      err.retryAfter = res.headers?.get?.('retry-after') || null;
      throw err;
    }

    const xml = await res.text();
    return {
      notModified: false,
      status: res.status || 200,
      xml,
      etag: res.headers?.get?.('etag') || null,
      lastModified: res.headers?.get?.('last-modified') || null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchFinnhubOptionalNews(apiKey, fetchImpl = fetch) {
  if (!apiKey) return [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const u = new URL('https://finnhub.io/api/v1/news');
    u.searchParams.set('category', 'general');
    const res = await fetchImpl(u.toString(), {
      headers: {
        'X-Finnhub-Token': apiKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];

    const mapped = [];
    for (const r of rows.slice(0, 40)) {
      const title = stripHtmlAndDecode(r?.headline, 260);
      const url = canonicalizeNewsUrl(r?.url);
      if (!title || !url) continue;
      const summary = stripHtmlAndDecode(r?.summary, 420);
      const source = stripHtmlAndDecode(r?.source || 'Finnhub', 60) || 'Finnhub';
      const publishedAt = Number.isFinite(Number(r?.datetime))
        ? new Date(Number(r.datetime) * 1000)
        : new Date();
      const { category, impact, symbols, currencies } = classifyHeadline(title, summary, {
        defaultCategory: 'macro',
        defaultCurrencies: ['USD'],
      });
      mapped.push({
        externalId: buildExternalId(source, url),
        title,
        summary,
        url,
        source,
        category,
        symbols,
        currencies,
        impact,
        publishedAt,
        _fallback: false,
      });
    }
    return mapped;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

let timer = null;
let syncInFlight = null;
let lastEmptySeedAttemptMs = 0;

const feedRuntimeState = new Map();

const syncStatus = {
  enabled: false,
  running: false,
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: null,
  lastCreated: 0,
  lastFetched: 0,
  feedHealth: [],
};

export function resetNewsSyncStateForTests() {
  feedRuntimeState.clear();
  syncInFlight = null;
  lastEmptySeedAttemptMs = 0;
  syncStatus.enabled = false;
  syncStatus.running = false;
  syncStatus.lastRunAt = null;
  syncStatus.lastSuccessAt = null;
  syncStatus.lastError = null;
  syncStatus.lastCreated = 0;
  syncStatus.lastFetched = 0;
  syncStatus.feedHealth = [];
}

export function getNewsCoverageSummary(healthList = syncStatus.feedHealth) {
  const feeds = Array.isArray(healthList) ? healthList : [];
  const totalSources = feeds.length > 0 ? feeds.length : PUBLIC_NEWS_FEEDS.length;
  if (feeds.length === 0) {
    return { activeSources: 0, totalSources, cooldownSources: 0, degradedSources: 0 };
  }
  let activeSources = 0;
  let cooldownSources = 0;
  let degradedSources = 0;
  for (const f of feeds) {
    if (f.ok) activeSources += 1;
    else if (f.skipped || f.cooldownUntil) cooldownSources += 1;
    else degradedSources += 1;
  }
  return { activeSources, totalSources, cooldownSources, degradedSources };
}

export function getNewsSyncStatus() {
  const feedHealth = syncStatus.feedHealth.map((f) => ({ ...f }));
  return {
    ...syncStatus,
    coverage: getNewsCoverageSummary(feedHealth),
    feedHealth,
  };
}

export function deduplicateNewsBatch(items) {
  // Sort primary wires ahead of fallback aggregators, then newest-first
  const sorted = [...items].sort((a, b) => {
    const fbDiff = (a._fallback ? 1 : 0) - (b._fallback ? 1 : 0);
    if (fbDiff !== 0) return fbDiff;
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  const seenIds = new Set();
  const seenUrls = new Set();
  const seenTitles = new Set();
  const unique = [];

  for (const item of sorted) {
    const canonUrl = item.url || '';
    const titleKey = normalizeTitleKey(item.title);
    if (seenIds.has(item.externalId)) continue;
    if (canonUrl && seenUrls.has(canonUrl)) continue;
    if (titleKey && titleKey.length >= 18 && seenTitles.has(titleKey)) continue;

    seenIds.add(item.externalId);
    if (canonUrl) seenUrls.add(canonUrl);
    if (titleKey && titleKey.length >= 18) seenTitles.add(titleKey);

    const { _fallback, ...dbItem } = item;
    unique.push(dbItem);
  }
  return unique;
}

export async function runNewsSyncOnce({
  fetchImpl = fetch,
  prismaClient = prisma,
  finnhubApiKey = process.env.FINNHUB_API_KEY || '',
  feeds = PUBLIC_NEWS_FEEDS,
  force = false,
  nowMs = Date.now(),
  stateMap = feedRuntimeState,
} = {}) {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    syncStatus.running = true;
    syncStatus.lastRunAt = new Date(nowMs).toISOString();
    syncStatus.lastError = null;

    try {
      const feedResults = await Promise.all(
        feeds.map(async (feed) => {
          const prev = stateMap.get(feed.id) || {
            etag: null,
            lastModified: null,
            consecutiveFailures: 0,
            cooldownUntil: 0,
            lastAttemptAt: null,
            lastOkAt: null,
            lastHttpStatus: null,
            lastItemCount: 0,
            lastError: null,
          };

          if (!force && prev.cooldownUntil && nowMs < prev.cooldownUntil) {
            return {
              id: feed.id,
              source: feed.source,
              ok: false,
              skipped: true,
              status: prev.lastHttpStatus,
              count: 0,
              cooldownUntil: new Date(prev.cooldownUntil).toISOString(),
              lastOkAt: prev.lastOkAt,
              error: prev.lastError || 'Temporarily paused (cooldown)',
              items: [],
            };
          }

          const attemptIso = new Date(nowMs).toISOString();
          try {
            const resp = await fetchFeedConditional(feed.url, force ? {} : prev, fetchImpl);
            if (resp.notModified) {
              const nextState = {
                ...prev,
                etag: resp.etag,
                lastModified: resp.lastModified,
                consecutiveFailures: 0,
                cooldownUntil: 0,
                lastAttemptAt: attemptIso,
                lastOkAt: attemptIso,
                lastHttpStatus: 304,
                lastError: null,
              };
              stateMap.set(feed.id, nextState);
              return {
                id: feed.id,
                source: feed.source,
                ok: true,
                notModified: true,
                status: 304,
                count: prev.lastItemCount || 0,
                lastOkAt: attemptIso,
                items: [],
              };
            }

            const parsed = parseRssXml(resp.xml, feed);
            const nextState = {
              ...prev,
              etag: resp.etag,
              lastModified: resp.lastModified,
              consecutiveFailures: 0,
              cooldownUntil: 0,
              lastAttemptAt: attemptIso,
              lastOkAt: attemptIso,
              lastHttpStatus: resp.status,
              lastItemCount: parsed.length,
              lastError: null,
            };
            stateMap.set(feed.id, nextState);
            return {
              id: feed.id,
              source: feed.source,
              ok: true,
              status: resp.status,
              count: parsed.length,
              lastOkAt: attemptIso,
              items: parsed,
            };
          } catch (err) {
            const status = Number(err?.httpStatus) || null;
            const nextFailures = (prev.consecutiveFailures || 0) + 1;
            const cooldownMs = computeCooldownMs(status, nextFailures, err?.retryAfter);
            const cooldownUntilMs = nowMs + cooldownMs;
            const errMsg = err?.name === 'AbortError' ? 'Timeout' : err?.message || 'Fetch failed';
            const nextState = {
              ...prev,
              consecutiveFailures: nextFailures,
              cooldownUntil: cooldownUntilMs,
              lastAttemptAt: attemptIso,
              lastHttpStatus: status,
              lastError: errMsg,
            };
            stateMap.set(feed.id, nextState);
            return {
              id: feed.id,
              source: feed.source,
              ok: false,
              status,
              count: 0,
              cooldownUntil: new Date(cooldownUntilMs).toISOString(),
              lastOkAt: prev.lastOkAt,
              error: errMsg,
              items: [],
            };
          }
        })
      );

      const collected = feedResults.flatMap((r) => r.items);

      if (finnhubApiKey) {
        const finnhubItems = await fetchFinnhubOptionalNews(finnhubApiKey, fetchImpl);
        if (finnhubItems.length > 0) {
          collected.push(...finnhubItems);
          feedResults.push({
            id: 'finnhub',
            source: 'Finnhub',
            ok: true,
            status: 200,
            count: finnhubItems.length,
            lastOkAt: new Date(nowMs).toISOString(),
          });
        }
      }

      const uniqueItems = deduplicateNewsBatch(collected);

      let created = 0;
      if (uniqueItems.length > 0) {
        const res = await prismaClient.marketNewsItem.createMany({
          data: uniqueItems,
          skipDuplicates: true,
        });
        created = res?.count ?? 0;
      }

      // Prune headlines older than retention window
      const cutoff = new Date(nowMs - RETENTION_DAYS * 86_400_000);
      await prismaClient.marketNewsItem.deleteMany({
        where: { publishedAt: { lt: cutoff } },
      });

      const healthyCount = feedResults.filter((f) => f.ok).length;
      if (healthyCount > 0 || !syncStatus.lastSuccessAt) {
        syncStatus.lastSuccessAt = new Date(nowMs).toISOString();
      }
      syncStatus.lastFetched = uniqueItems.length;
      syncStatus.lastCreated = created;
      syncStatus.feedHealth = feedResults.map(({ items: _omit, ...rest }) => rest);

      if (created > 0) {
        try {
          broadcastToAll('news:new', { count: created, ts: nowMs });
          broadcastToAll('invalidate', { keys: [['news']] });
        } catch {
          /* ignore */
        }
      }

      return {
        ok: true,
        fetched: uniqueItems.length,
        created,
        coverage: getNewsCoverageSummary(syncStatus.feedHealth),
        feeds: syncStatus.feedHealth,
      };
    } catch (err) {
      if (err?.code === 'P2021') {
        syncStatus.lastError = 'market_news_items table pending migration';
        if (!syncStatus._warnedMissingTable) {
          syncStatus._warnedMissingTable = true;
          console.warn('[news-sync] market_news_items table unavailable yet; skipping DB persistence');
        }
      } else {
        syncStatus.lastError = err?.message || String(err);
      }
      return { ok: false, error: syncStatus.lastError };
    } finally {
      syncStatus.running = false;
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export function triggerNewsSeedIfEmpty() {
  if (process.env.NEWS_SYNC_ENABLED === 'false') return false;
  if (isHealthCheckActive()) return false;
  if (syncInFlight) return true;
  const now = Date.now();
  if (now - lastEmptySeedAttemptMs < EMPTY_SEED_MIN_INTERVAL_MS) return false;
  lastEmptySeedAttemptMs = now;
  void runNewsSyncOnce().catch((err) =>
    console.warn('[news-sync] empty-db seed failed:', err?.message || err)
  );
  return true;
}

export function startNewsSync() {
  if (timer) return;
  if (process.env.NEWS_SYNC_ENABLED === 'false') return;
  syncStatus.enabled = true;

  const boot = setTimeout(() => {
    if (!isHealthCheckActive()) {
      void runNewsSyncOnce().catch((err) =>
        console.warn('[news-sync] initial sync failed:', err?.message || err)
      );
    }
  }, BOOT_SYNC_DELAY_MS);
  if (typeof boot.unref === 'function') boot.unref();

  timer = setInterval(() => {
    if (!isHealthCheckActive()) {
      void runNewsSyncOnce().catch((err) =>
        console.warn('[news-sync] scheduled sync failed:', err?.message || err)
      );
    }
  }, DEFAULT_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
}

export function stopNewsSync() {
  syncStatus.enabled = false;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
