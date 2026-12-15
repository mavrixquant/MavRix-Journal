// ============================================================================
// Free Market & Macro News Sync Service
//
// Aggregates public RSS/Atom financial & central bank news feeds (zero API keys):
//   - ForexLive (FX & macro)
//   - FXStreet (FX & commodities)
//   - CNBC Markets (US macro & equities)
//   - Federal Reserve Press Releases (USD central bank)
//   - ECB Press Releases (EUR central bank)
//   - CoinDesk (Crypto)
// Optional upgrade:
//   - Finnhub General Market News when FINNHUB_API_KEY is set
//
// Security:
//   - Strips all HTML & decodes entities to plain text before DB persistence
//   - Validates every URL strictly for http: / https: without credentials
//   - Deduplicates by deterministic SHA-256 externalId
// ============================================================================

import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { broadcastToAll } from './broadcaster.js';
import { isHealthCheckActive } from './healthCheckMode.js';

const DEFAULT_INTERVAL_MS = Number(process.env.NEWS_SYNC_INTERVAL_MS || 5 * 60_000);
const FETCH_TIMEOUT_MS = Number(process.env.NEWS_FETCH_TIMEOUT_MS || 12_000);
const RETENTION_DAYS = Number(process.env.NEWS_RETENTION_DAYS || 30);

export const PUBLIC_NEWS_FEEDS = [
  {
    id: 'forexlive',
    source: 'ForexLive',
    url: 'https://www.forexlive.com/feed/news',
    defaultCategory: 'forex',
    defaultCurrencies: ['USD'],
  },
  {
    id: 'fxstreet',
    source: 'FXStreet',
    url: 'https://www.fxstreet.com/rss/news',
    defaultCategory: 'forex',
    defaultCurrencies: ['USD', 'EUR'],
  },
  {
    id: 'cnbc_markets',
    source: 'CNBC Markets',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258',
    defaultCategory: 'macro',
    defaultCurrencies: ['USD'],
  },
  {
    id: 'fed',
    source: 'Federal Reserve',
    url: 'https://www.federalreserve.gov/feeds/press_all.xml',
    defaultCategory: 'central_bank',
    defaultCurrencies: ['USD'],
  },
  {
    id: 'ecb',
    source: 'ECB',
    url: 'https://www.ecb.europa.eu/rss/press.html',
    defaultCategory: 'central_bank',
    defaultCurrencies: ['EUR'],
  },
  {
    id: 'coindesk',
    source: 'CoinDesk',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
    defaultCategory: 'crypto',
    defaultCurrencies: ['USD'],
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
  // Second pass handles double-encoded tags (e.g. &lt;p&gt;...)
  text = text.replace(/<[^>]*>/g, ' ');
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
  ['USD', /\b(usd|dollar|fed|fomc|powell|u\.s\.|us treasury|nonfarm|payroll|cpi|pce)\b/i],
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
  if (/\b(fomc|federal reserve|ecb|bank of england|bank of japan|rba|boc|snb|central bank|interest rate|monetary policy|powell|lagarde)\b/i.test(hay)) {
    category = 'central_bank';
  } else if (/\b(bitcoin|ethereum|crypto|solana|btc|eth|stablecoin|defi|binance|coinbase|blockchain)\b/i.test(hay)) {
    category = 'crypto';
  } else if (/\b(eur\/usd|gbp\/usd|usd\/jpy|eurusd|gbpusd|usdjpy|forex|fx market|currency)\b/i.test(hay)) {
    category = 'forex';
  } else if (/\b(nasdaq|s&p\s*500|dow jones|nvidia|apple|tesla|microsoft|earnings|ipo|stock market|equities)\b/i.test(hay)) {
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

export function parseRssXml(xmlText, feedMeta = {}) {
  const xml = String(xmlText || '');
  if (!xml) return [];

  const source = feedMeta.source || 'Market Wire';
  const items = [];
  const itemMatches = xml.match(/<(item|entry)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];

  for (const block of itemMatches) {
    const rawTitle = extractTagValue(block, ['title']);
    const title = stripHtmlAndDecode(rawTitle, 260);
    if (!title) continue;

    const rawLink = extractTagValue(block, ['link']) || extractAtomLink(block) || extractTagValue(block, ['id', 'guid']);
    const url = sanitizeSafeHttpUrl(stripHtmlAndDecode(rawLink, 1000));
    if (!url) continue;

    const rawDesc = extractTagValue(block, ['description', 'summary', 'content:encoded', 'content']);
    const summary = stripHtmlAndDecode(rawDesc, 420);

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
    });
  }

  return items;
}

async function fetchFeedText(url, fetchImpl = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json',
        'User-Agent': 'MavRixJournal/1.0 (+https://mavrix.app)',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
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
      const url = sanitizeSafeHttpUrl(r?.url);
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

export function getNewsSyncStatus() {
  return {
    ...syncStatus,
    feedHealth: [...syncStatus.feedHealth],
  };
}

export async function runNewsSyncOnce({
  fetchImpl = fetch,
  prismaClient = prisma,
  finnhubApiKey = process.env.FINNHUB_API_KEY || '',
} = {}) {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    syncStatus.running = true;
    syncStatus.lastRunAt = new Date().toISOString();
    syncStatus.lastError = null;

    try {
      const feedResults = await Promise.all(
        PUBLIC_NEWS_FEEDS.map(async (feed) => {
          try {
            const xml = await fetchFeedText(feed.url, fetchImpl);
            const parsed = parseRssXml(xml, feed);
            return { id: feed.id, source: feed.source, ok: true, count: parsed.length, items: parsed };
          } catch (err) {
            return {
              id: feed.id,
              source: feed.source,
              ok: false,
              count: 0,
              error: err?.message || 'Fetch failed',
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
          feedResults.push({ id: 'finnhub', source: 'Finnhub', ok: true, count: finnhubItems.length });
        }
      }

      // Deduplicate in-batch by externalId
      const byId = new Map();
      for (const item of collected) {
        if (!byId.has(item.externalId)) byId.set(item.externalId, item);
      }
      const uniqueItems = [...byId.values()];

      let created = 0;
      if (uniqueItems.length > 0) {
        const res = await prismaClient.marketNewsItem.createMany({
          data: uniqueItems,
          skipDuplicates: true,
        });
        created = res?.count ?? 0;
      }

      // Prune headlines older than retention window
      const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000);
      await prismaClient.marketNewsItem.deleteMany({
        where: { publishedAt: { lt: cutoff } },
      });

      syncStatus.lastSuccessAt = new Date().toISOString();
      syncStatus.lastFetched = uniqueItems.length;
      syncStatus.lastCreated = created;
      syncStatus.feedHealth = feedResults.map(({ items: _omit, ...rest }) => rest);

      if (created > 0) {
        try {
          broadcastToAll('news:new', { count: created, ts: Date.now() });
          broadcastToAll('invalidate', { keys: [['news']] });
        } catch {
          /* ignore */
        }
      }

      return {
        ok: true,
        fetched: uniqueItems.length,
        created,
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
  }, 12_000);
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
