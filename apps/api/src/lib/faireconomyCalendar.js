// ============================================================================
// Free Keyless Faireconomy / ForexFactory Economic Calendar Fallback
//
// Endpoints:
//   - https://nfs.faireconomy.media/ff_calendar_thisweek.json
//   - https://nfs.faireconomy.media/ff_calendar_nextweek.json
//
// Rate-limit discipline:
//   Faireconomy caps clients at ~2 requests per 5 minutes. We enforce a 5-min
//   minimum fetch gap AND cache normalized results for 60 minutes in memory.
// ============================================================================

const THIS_WEEK_URL =
  process.env.FAIRECONOMY_THIS_WEEK_URL || 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const NEXT_WEEK_URL =
  process.env.FAIRECONOMY_NEXT_WEEK_URL || 'https://nfs.faireconomy.media/ff_calendar_nextweek.json';

const CACHE_TTL_MS = 60 * 60_000;
const MIN_FETCH_GAP_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 12_000;

const CURRENCY_TO_COUNTRY = {
  USD: 'US',
  EUR: 'EU',
  GBP: 'GB',
  JPY: 'JP',
  AUD: 'AU',
  CAD: 'CA',
  CHF: 'CH',
  NZD: 'NZ',
  CNY: 'CN',
};

const feedCache = new Map(); // url -> { data, fetchedAt, lastAttemptAt }

export function clearFaireconomyCache() {
  feedCache.clear();
}

function normalizeImpact(rawImpact) {
  const v = String(rawImpact || '').trim().toLowerCase();
  if (v === 'high') return 'high';
  if (v === 'medium') return 'medium';
  return 'low';
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function nullIfEmpty(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

export function normalizeFaireconomyItem(item) {
  if (!item || typeof item !== 'object') return null;
  const title = nullIfEmpty(item.title);
  if (!title) return null;

  const parsedDate = item.date ? new Date(item.date) : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime())) return null;

  const currency = String(item.country || '').trim().toUpperCase().slice(0, 8);
  const date = parsedDate.toISOString().slice(0, 10);
  const hh = String(parsedDate.getUTCHours()).padStart(2, '0');
  const mm = String(parsedDate.getUTCMinutes()).padStart(2, '0');
  const timeUtc = `${hh}:${mm}`;
  const externalId = `ff:${date}:${timeUtc}:${currency || 'GLB'}:${slugify(title)}`;

  const rawImpact = String(item.impact || '').trim().toLowerCase();
  const eventType = rawImpact === 'holiday' ? 'holiday' : 'indicator';

  return {
    externalId,
    eventId: externalId,
    date,
    timeUtc,
    dateTimeUtc: parsedDate,
    period: null,
    countryCode: CURRENCY_TO_COUNTRY[currency] || currency.slice(0, 2),
    currency,
    event: title,
    impact: normalizeImpact(item.impact),
    eventType,
    sector: null,
    unit: null,
    multiplier: null,
    digits: null,
    actual: nullIfEmpty(item.actual),
    forecast: nullIfEmpty(item.forecast),
    previous: nullIfEmpty(item.previous),
    revisedPrevious: null,
    revision: null,
    timeMode: null,
    sourceUrl: 'https://www.forexfactory.com/calendar',
    source: 'faireconomy',
  };
}

async function fetchSingleFeed(url, { fetchImpl = fetch, force = false } = {}) {
  const now = Date.now();
  const cached = feedCache.get(url);

  if (!force && cached) {
    if (now - cached.fetchedAt < CACHE_TTL_MS && Array.isArray(cached.data)) {
      return cached.data;
    }
    if (now - cached.lastAttemptAt < MIN_FETCH_GAP_MS) {
      return Array.isArray(cached.data) ? cached.data : [];
    }
  }

  feedCache.set(url, {
    data: cached?.data ?? null,
    fetchedAt: cached?.fetchedAt ?? 0,
    lastAttemptAt: now,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MavRixJournal/1.0',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Faireconomy HTTP ${res.status}`);
    }
    const json = await res.json();
    if (!Array.isArray(json)) {
      throw new Error('Faireconomy returned non-array payload');
    }
    const normalized = json.map(normalizeFaireconomyItem).filter(Boolean);
    feedCache.set(url, { data: normalized, fetchedAt: Date.now(), lastAttemptAt: now });
    return normalized;
  } catch (err) {
    if (Array.isArray(cached?.data)) {
      return cached.data;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchFaireconomyWeekEvents({
  includeNextWeek = true,
  fromDate = null,
  toDate = null,
  fetchImpl = fetch,
  force = false,
} = {}) {
  const urls = includeNextWeek ? [THIS_WEEK_URL, NEXT_WEEK_URL] : [THIS_WEEK_URL];
  const results = await Promise.allSettled(
    urls.map((u) => fetchSingleFeed(u, { fetchImpl, force }))
  );

  const merged = [];
  const seen = new Set();
  let hadSuccess = false;
  let firstError = null;

  for (const r of results) {
    if (r.status === 'fulfilled') {
      hadSuccess = true;
      for (const ev of r.value) {
        if (seen.has(ev.externalId)) continue;
        seen.add(ev.externalId);
        merged.push(ev);
      }
    } else if (!firstError) {
      firstError = r.reason;
    }
  }

  if (!hadSuccess && firstError) {
    throw firstError;
  }

  if (fromDate || toDate) {
    const fromMs = fromDate ? new Date(fromDate).getTime() : -Infinity;
    const toMs = toDate ? new Date(toDate).getTime() : Infinity;
    return merged.filter((ev) => {
      const t = ev.dateTimeUtc.getTime();
      return t >= fromMs && t <= toMs;
    });
  }

  return merged;
}
