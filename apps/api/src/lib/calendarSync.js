
import { prisma } from './prisma.js';
import { broadcastToAll } from './broadcaster.js';
import { fetchFaireconomyWeekEvents } from './faireconomyCalendar.js';


function getConfig() {
  return {
    enabled: process.env.CALENDAR_SYNC_ENABLED !== 'false',
    intervalMs: Number(process.env.CALENDAR_SYNC_INTERVAL_MS || 60_000),
    forwardDays: Number(process.env.CALENDAR_FORWARD_DAYS || 45),
    backwardDays: Number(process.env.CALENDAR_BACKWARD_DAYS || 30),
    chunkDays: Number(process.env.CALENDAR_CHUNK_DAYS || 7),
    fetchTimeoutMs: Number(process.env.CALENDAR_FETCH_TIMEOUT_MS || 15_000),
    baseUrl: process.env.BIQUOTE_BASE_URL || 'https://biquote.io',
  };
}


function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(d, n) {
  const out = new Date(d);
  out.setUTCDate(out.getUTCDate() + n);
  return out;
}

function deriveDateParts(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return {
      dateTimeUtc: now,
      date: isoDate(now),
      timeUtc: '00:00',
    };
  }
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return {
    dateTimeUtc: d,
    date: isoDate(d),
    timeUtc: `${hh}:${mm}`,
  };
}

function nullIfEmpty(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

function sanitizeHttpUrl(v) {
  const s = nullIfEmpty(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    // Ignore non-http(s) or malformed URLs
  }
  return null;
}


async function fetchCalendarRange(fromIso, toIso, baseUrl, timeoutMs) {
  const url =
    `${baseUrl}/api/calendar` +
    `?from=${encodeURIComponent(fromIso)}` +
    `&to=${encodeURIComponent(toIso)}` +
    `&limit=500`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Biquote request timed out after ${timeoutMs}ms`, { cause: err });
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after') || 60);
    const err = new Error(`Biquote rate-limited; retry after ${retryAfter}s`);
    err.retryAfterMs = retryAfter * 1000;
    throw err;
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Biquote ${res.status}: ${text.slice(0, 200)}`);
  }

  const data = await res.json();
  if (!Array.isArray(data)) {
    throw new Error('Biquote returned non-array payload');
  }
  return data;
}

async function fetchAllChunks(fromDate, toDate, cfg) {
  const allRows = [];
  const seen = new Set();

  let cursor = new Date(fromDate);
  const end = new Date(toDate);

  let chunkIndex = 0;
  while (cursor <= end) {
    chunkIndex++;
    const chunkEndRaw = addDays(cursor, cfg.chunkDays - 1);
    const chunkEnd = chunkEndRaw > end ? end : chunkEndRaw;

    const rows = await fetchCalendarRange(
      isoDate(cursor),
      isoDate(chunkEnd),
      cfg.baseUrl,
      cfg.fetchTimeoutMs
    );

    for (const row of rows) {
      if (!row || !row.id) continue;
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      allRows.push(row);
    }

    cursor = addDays(chunkEnd, 1);
  }

  return { rows: allRows, chunks: chunkIndex };
}


function normalizeImpact(rawImpact) {
  const v = String(rawImpact || '').trim().toLowerCase();
  if (v === 'high' || v === '3') return 'high';
  if (v === 'medium' || v === '2') return 'medium';
  return 'low';
}

function mapBiquoteRow(row) {
  const externalId = nullIfEmpty(row.id);
  if (!externalId) return null;

  const { date, timeUtc, dateTimeUtc } = deriveDateParts(row.time);
  const impact = normalizeImpact(row.importance);

  return {
    externalId,
    eventId: nullIfEmpty(row.eventId),
    date,
    timeUtc,
    dateTimeUtc,
    period: row.period ? new Date(row.period) : null,
    countryCode: (row.countryCode || '').toUpperCase(),
    currency: (row.currency || '').toUpperCase(),
    event: row.name || '(unnamed event)',
    impact,
    eventType: nullIfEmpty(row.type),
    sector: nullIfEmpty(row.sector),
    unit: nullIfEmpty(row.unit),
    multiplier: nullIfEmpty(row.multiplier),
    digits: Number.isFinite(row.digits) ? Number(row.digits) : null,
    actual: nullIfEmpty(row.actual),
    forecast: nullIfEmpty(row.forecast),
    previous: nullIfEmpty(row.previous),
    revisedPrevious: nullIfEmpty(row.revisedPrevious),
    revision: Number.isFinite(row.revision) ? Number(row.revision) : null,
    timeMode: nullIfEmpty(row.timeMode),
    sourceUrl: sanitizeHttpUrl(row.sourceUrl),
    source: nullIfEmpty(row.source) || 'biquote',
  };
}


async function upsertEventsBatched(mappedRows) {
  if (mappedRows.length === 0) return { created: 0, updated: 0 };

  const seen = new Set();
  const mapped = [];
  for (const m of mappedRows) {
    if (!m || !m.externalId) continue;
    if (seen.has(m.externalId)) continue;
    seen.add(m.externalId);
    mapped.push(m);
  }
  if (mapped.length === 0) return { created: 0, updated: 0 };

  const externalIds = mapped.map((m) => m.externalId);
  const existing = await prisma.economicEvent.findMany({
    where: { externalId: { in: externalIds } },
    select: {
      externalId: true,
      actual: true,
      forecast: true,
      previous: true,
    },
  });
  const existingMap = new Map(existing.map((e) => [e.externalId, e]));

  const toCreate = [];
  const toUpdate = [];

  for (const m of mapped) {
    const prev = existingMap.get(m.externalId);
    if (!prev) {
      toCreate.push(m);
    } else {
      const materialChange =
        prev.actual !== m.actual ||
        prev.forecast !== m.forecast ||
        prev.previous !== m.previous;
      if (materialChange) toUpdate.push(m);
    }
  }

  let created = 0;
  if (toCreate.length > 0) {
    const now = new Date();
    const result = await prisma.economicEvent.createMany({
      data: toCreate.map((m) => ({ ...m, fetchedAt: now })),
      skipDuplicates: true,
    });
    created = result.count;
  }

  let updated = 0;
  if (toUpdate.length > 0) {
    const now = new Date();
    await prisma.$transaction(
      toUpdate.map((m) =>
        prisma.economicEvent.update({
          where: { externalId: m.externalId },
          data: { ...m, fetchedAt: now },
        })
      )
    );
    updated = toUpdate.length;
  }

  return { created, updated };
}

async function pruneOldEvents(backwardDays) {
  const cutoff = addDays(new Date(), -backwardDays);
  const result = await prisma.economicEvent.deleteMany({
    where: { dateTimeUtc: { lt: cutoff } },
  });
  return result.count;
}


// ---------------------------------------------------------------------------
// Auto-sync after news.
//
// For each HIGH-impact economic event today, we schedule two extra syncs:
//   • T + 45s  (initial post-release numbers)
//   • T + 90s  (revisions / corrections)
// This complements the regular 60s background poll so freshly-released
// numbers land within ~1.5 minutes instead of the next regular tick.
//
// `newsSyncTimers` maps externalId -> [timeoutHandle,...]. Entries are
// removed when the 2nd timer fires (or on stop). All timers are cleared
// on stopCalendarSync() so restarts / shutdowns don't leak handles.
// ---------------------------------------------------------------------------
const NEWS_SYNC_DELAY_MS = 45_000;
const newsSyncTimers = new Map();

function scheduleNewsSyncsForToday() {
  (async () => {
    try {
      const now   = new Date();
      const start = new Date(now); start.setUTCHours(0, 0, 0, 0);
      const end   = new Date(now); end.setUTCHours(23, 59, 59, 999);

      const events = await prisma.economicEvent.findMany({
        where: {
          dateTimeUtc: { gte: start, lte: end },
          impact: 'high',
        },
        select: { externalId: true, dateTimeUtc: true },
      });

      const nowMs = Date.now();
      let scheduled = 0;

      for (const ev of events) {
        if (newsSyncTimers.has(ev.externalId)) continue;

        const t0       = ev.dateTimeUtc.getTime();
        const firstAt  = t0 + NEWS_SYNC_DELAY_MS;
        const secondAt = t0 + 2 * NEWS_SYNC_DELAY_MS;
        if (secondAt < nowMs) continue;

        const handles = [];
        if (firstAt >= nowMs) {
          handles.push(setTimeout(() => {
            console.log(`[calendar-news] sync #1 for ${ev.externalId}`);
            runCalendarSyncOnce().catch((err) =>
              console.error('[calendar-news] sync #1 failed:', err?.message || err)
            );
          }, firstAt - nowMs));
        }
        if (secondAt >= nowMs) {
          handles.push(setTimeout(() => {
            console.log(`[calendar-news] sync #2 for ${ev.externalId}`);
            runCalendarSyncOnce()
              .catch((err) =>
                console.error('[calendar-news] sync #2 failed:', err?.message || err)
              )
              .finally(() => newsSyncTimers.delete(ev.externalId));
          }, secondAt - nowMs));
        }
        if (handles.length > 0) {
          newsSyncTimers.set(ev.externalId, handles);
          scheduled += 1;
        }
      }

      if (scheduled > 0) {
        console.log(`[calendar-news] scheduled ${scheduled} post-news sync pair(s)`);
      }
    } catch (err) {
      console.error('[calendar-news] schedule failed:', err?.message || err);
    }
  })();
}

function clearNewsSyncTimers() {
  for (const handles of newsSyncTimers.values()) {
    for (const h of handles) clearTimeout(h);
  }
  newsSyncTimers.clear();
}


let syncInFlight = false;

export async function runCalendarSyncOnce({ fromDate, toDate } = {}) {
  if (syncInFlight) {
    return { skipped: true, reason: 'sync already in flight' };
  }
  syncInFlight = true;

  const cfg = getConfig();
  const startedAt = Date.now();

  try {
    const from = fromDate ? new Date(fromDate) : addDays(new Date(), -cfg.backwardDays);
    const to = toDate ? new Date(toDate) : addDays(new Date(), cfg.forwardDays);

    let mappedRows = [];
    let chunks = 0;
    let source = 'biquote';

    try {
      const biquoteRes = await fetchAllChunks(from, to, cfg);
      chunks = biquoteRes.chunks;
      mappedRows = biquoteRes.rows.map(mapBiquoteRow).filter(Boolean);
    } catch (biquoteErr) {
      console.warn(`[calendar] Biquote sync failed, falling back to Faireconomy: ${biquoteErr.message}`);
      const ffEvents = await fetchFaireconomyWeekEvents({ fromDate: from, toDate: to });
      mappedRows = ffEvents;
      source = 'faireconomy';
    }

    // If Biquote returned nothing at all, try Faireconomy for current/next week
    if (mappedRows.length === 0) {
      try {
        const ffEvents = await fetchFaireconomyWeekEvents({ fromDate: from, toDate: to });
        if (ffEvents.length > 0) {
          mappedRows = ffEvents;
          source = 'faireconomy';
        }
      } catch (ffErr) {
        console.warn(`[calendar] Faireconomy fallback failed: ${ffErr.message}`);
      }
    }

    const { created, updated } = await upsertEventsBatched(mappedRows);
    const pruned = (!fromDate && !toDate) ? await pruneOldEvents(cfg.backwardDays) : 0;

    if (created > 0 || updated > 0) {
      broadcastToAll('invalidate', { keys: [['calendar']] });
    }

    const elapsed = Date.now() - startedAt;
    console.log(
      `[calendar] sync ok (${source}) — chunks=${chunks} fetched=${mappedRows.length} created=${created} updated=${updated} pruned=${pruned} in ${elapsed}ms`
    );

    return {
      ok: true,
      source,
      chunks,
      fetched: mappedRows.length,
      created,
      updated,
      pruned,
      elapsedMs: elapsed,
    };
  } catch (err) {
    console.error('[calendar] sync failed:', err.message);
    return {
      ok: false,
      error: err.message,
      retryAfterMs: err.retryAfterMs || null,
    };
  } finally {
    syncInFlight = false;
  }
}


let running = false;
let currentTimeoutHandle = null;
let consecutiveFailures = 0;

async function tick() {
  if (!running) return;

  const res = await runCalendarSyncOnce();

  if (res?.ok) {
    consecutiveFailures = 0;
    scheduleNewsSyncsForToday();
  } else {
    consecutiveFailures++;
    const backoffMs = Math.min(300_000, 30_000 * consecutiveFailures);
    console.warn(
      `[calendar] ${consecutiveFailures} consecutive failures — next retry in ~${Math.round(backoffMs / 1000)}s`
    );
  }

  if (!running) return;

  const cfg = getConfig();
  const delay =
    res?.ok
      ? cfg.intervalMs
      : Math.min(300_000, 30_000 * consecutiveFailures);

  currentTimeoutHandle = setTimeout(tick, delay);
}

export function startCalendarSync() {
  const cfg = getConfig();

  if (!cfg.enabled) {
    console.log('[calendar] sync disabled via CALENDAR_SYNC_ENABLED=false');
    return;
  }

  if (running) {
    console.log('[calendar] sync already running; ignoring start()');
    return;
  }

  running = true;
  consecutiveFailures = 0;

  console.log(
    `[calendar] sync started — interval ${cfg.intervalMs}ms, chunk ${cfg.chunkDays}d, ` +
      `window -${cfg.backwardDays}d/+${cfg.forwardDays}d`
  );

  tick();
  scheduleNewsSyncsForToday();
}

export function stopCalendarSync() {
  if (!running) return;
  running = false;
  if (currentTimeoutHandle) {
    clearTimeout(currentTimeoutHandle);
    currentTimeoutHandle = null;
  }
  clearNewsSyncTimers();
  console.log('[calendar] sync stopped');
}
