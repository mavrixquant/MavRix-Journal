import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { writeAudit } from '../lib/audit.js';
import { pushNotificationBulk } from './notifications.service.js';
import {
  serializeGexLevels,
  GEX_DEFAULT_TIMEZONE,
  GEX_SYMBOLS,
  DEFAULT_GEX_SYMBOL,
} from '@mavrix/shared';

function resolveSymbol(symbol) {
  const s = String(symbol || '').trim().toUpperCase();
  if (GEX_SYMBOLS.includes(s)) return s;
  return DEFAULT_GEX_SYMBOL;
}

const resolveSourceType = (row) =>
  String(row?.uploadedBy || '').startsWith('auto:') ? 'cboe_auto' : 'manual';

const serializeListItem = (row) => ({
  date: row.date,
  symbol: row.symbol,
  levelCount: row.levelCount,
  blCount: row.blCount,
  gexCount: row.gexCount,
  otherCount: row.otherCount,
  sourceType: resolveSourceType(row),
  sourceProvider: row.sourceProvider || 'cboe_delayed',
  chainTimestamp: row.chainTimestamp || null,
  spotPrice: row.spotPrice ?? null,
  futuresSpot: row.futuresSpot ?? null,
  scaleRatio: row.scaleRatio ?? null,
  summary: row.summary || null,
  flowCount: Array.isArray(row.flowSignals) ? row.flowSignals.length : 0,
  isLocked: Boolean(row.isLocked),
  uploadedBy: row.uploadedBy,
  uploadedAt: row.updatedAt,
  createdAt: row.createdAt,
});

const serializeFull = (row) => ({
  id: row.id,
  date: row.date,
  symbol: row.symbol,
  levels: row.levels,
  converted: row.converted,
  levelCount: row.levelCount,
  blCount: row.blCount,
  gexCount: row.gexCount,
  otherCount: row.otherCount,
  sourceTimezone: row.sourceTimezone,
  sourceType: resolveSourceType(row),
  sourceProvider: row.sourceProvider || 'cboe_delayed',
  chainTimestamp: row.chainTimestamp || null,
  spotPrice: row.spotPrice ?? null,
  futuresSpot: row.futuresSpot ?? null,
  scaleRatio: row.scaleRatio ?? null,
  summary: row.summary || null,
  analytics: row.analytics || null,
  flowSignals: row.flowSignals || null,
  isLocked: Boolean(row.isLocked),
  uploadedBy: row.uploadedBy,
  createdAt: row.createdAt,
  uploadedAt: row.updatedAt,
});

export async function listAdminGexDays(symbol) {
  const s = resolveSymbol(symbol);
  const rows = await prisma.gexDay.findMany({
    where: { symbol: s },
    orderBy: { date: 'desc' },
  });
  return rows.map(serializeListItem);
}

export async function listAdminGexArchive({
  symbol = 'ALL',
  search = '',
  locked = 'all',
  limit = 200,
} = {}) {
  const where = {};
  const upperSym = String(symbol || 'ALL').trim().toUpperCase();
  if (upperSym !== 'ALL' && GEX_SYMBOLS.includes(upperSym)) {
    where.symbol = upperSym;
  }
  const q = String(search || '').trim();
  if (q) {
    where.date = { contains: q };
  }
  if (locked === 'locked' || locked === true || locked === 'true') {
    where.isLocked = true;
  } else if (locked === 'unlocked' || locked === false || locked === 'false') {
    where.isLocked = false;
  }

  const take = Math.min(500, Math.max(10, Number(limit) || 200));
  const [rows, allGrouped] = await Promise.all([
    prisma.gexDay.findMany({
      where,
      orderBy: [{ date: 'desc' }, { symbol: 'asc' }],
      take,
    }),
    prisma.gexDay.findMany({
      distinct: ['symbol'],
      orderBy: [{ symbol: 'asc' }, { date: 'desc' }],
      select: {
        symbol: true,
        date: true,
        updatedAt: true,
        sourceProvider: true,
        spotPrice: true,
        futuresSpot: true,
        summary: true,
        isLocked: true,
      },
    }),
  ]);

  const countsGrouped = await prisma.gexDay.groupBy({
    by: ['symbol'],
    _count: { _all: true },
  });
  const countMap = Object.fromEntries(countsGrouped.map((g) => [g.symbol, g._count._all]));

  const symbolStats = {};
  for (const sym of GEX_SYMBOLS) {
    const latest = allGrouped.find((r) => r.symbol === sym) || null;
    symbolStats[sym] = {
      count: countMap[sym] || 0,
      latestDate: latest?.date || null,
      latestUpdatedAt: latest?.updatedAt || null,
      sourceProvider: latest?.sourceProvider || null,
      spotPrice: latest?.spotPrice ?? null,
      futuresSpot: latest?.futuresSpot ?? null,
      summary: latest?.summary || null,
      isLocked: Boolean(latest?.isLocked),
    };
  }

  return {
    days: rows.map(serializeListItem),
    symbolStats,
  };
}

export async function getAdminGexDay(date, symbol) {
  const s = resolveSymbol(symbol);
  const row = await prisma.gexDay.findUnique({
    where: { date_symbol: { date, symbol: s } },
  });
  if (!row) throw new HttpError(404, `No GEX data for ${s} · ${date}`);
  return serializeFull(row);
}

export async function toggleGexDayLock(actor, date, symbol, isLocked) {
  const s = resolveSymbol(symbol);
  const existing = await prisma.gexDay.findUnique({
    where: { date_symbol: { date, symbol: s } },
  });
  if (!existing) throw new HttpError(404, `No GEX data for ${s} · ${date}`);

  const updated = await prisma.gexDay.update({
    where: { date_symbol: { date, symbol: s } },
    data: { isLocked: Boolean(isLocked) },
  });

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: isLocked ? 'gex.lock' : 'gex.unlock',
    targetType: 'gex_day',
    targetId: `${s}:${date}`,
    metadata: { symbol: s, date, isLocked: Boolean(isLocked) },
    req: actor.req,
  });

  return serializeFull(updated);
}


// ---------------------------------------------------------------------------
// Admin export — dump GEX data for download.
//
// `scope`:
//   'symbol' → every day for the active symbol (default; matches the table)
//   'all'    → every day for every GEX symbol, grouped per symbol
// `format`:
//   'json'   → self-describing JSON payload (levels, counts, metadata)
//   'text'   → TradingView pipe-string per day (TYPE|PRICE|LABEL;…)
//   'csv'    → flat row per level (date,symbol,type,price,label)
// ---------------------------------------------------------------------------

const EXPORT_FORMATS = ['json', 'text', 'csv'];

function serializeExportRow(row) {
  return {
    id: row.id,
    date: row.date,
    symbol: row.symbol,
    levels: row.levels,
    converted: row.converted,
    levelCount: row.levelCount,
    blCount: row.blCount,
    gexCount: row.gexCount,
    otherCount: row.otherCount,
    sourceTimezone: row.sourceTimezone,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt,
    uploadedAt: row.updatedAt,
  };
}

export async function exportAdminGex(symbol, { scope = 'symbol', format = 'json' } = {}) {
  const fmt = EXPORT_FORMATS.includes(format) ? format : 'json';
  const wantAll = scope === 'all';

  const fetchRows = async (sym) => {
    const rows = await prisma.gexDay.findMany({
      where: { symbol: sym },
      orderBy: { date: 'asc' },
    });
    return rows.map(serializeExportRow);
  };

  const stamp = new Date().toISOString();
  const filenameBase = wantAll ? `mavrix-gex-all` : `mavrix-gex-${resolveSymbol(symbol)}`;

  if (wantAll) {
    const bySymbol = {};
    for (const sym of GEX_SYMBOLS) bySymbol[sym] = await fetchRows(sym);

    if (fmt === 'json') {
      const payload = {
        kind: 'mavrix.gex.export',
        exportedAt: stamp,
        scope: 'all',
        symbols: GEX_SYMBOLS,
        data: bySymbol,
      };
      return { filename: `${filenameBase}.json`, mime: 'application/json', content: JSON.stringify(payload, null, 2) };
    }

    if (fmt === 'csv') {
      const lines = ['date,symbol,type,price,label'];
      for (const sym of GEX_SYMBOLS) {
        for (const day of bySymbol[sym]) {
          for (const lvl of day.levels) {
            lines.push([day.date, sym, lvl.type, lvl.price, csvEscape(lvl.label)].join(','));
          }
        }
      }
      return { filename: `${filenameBase}.csv`, mime: 'text/csv', content: lines.join('\n') };
    }

    // text — TradingView pipe-string per day
    const chunks = [];
    for (const sym of GEX_SYMBOLS) {
      chunks.push(`# ${sym} — ${bySymbol[sym].length} day(s)`);
      for (const day of bySymbol[sym]) chunks.push(`${day.date}|${day.converted}`);
    }
    return { filename: `${filenameBase}.txt`, mime: 'text/plain', content: chunks.join('\n') };
  }

  const rows = await fetchRows(resolveSymbol(symbol));

  if (fmt === 'json') {
    const payload = {
      kind: 'mavrix.gex.export',
      exportedAt: stamp,
      scope: 'symbol',
      symbol: resolveSymbol(symbol),
      count: rows.length,
      days: rows,
    };
    return { filename: `${filenameBase}.json`, mime: 'application/json', content: JSON.stringify(payload, null, 2) };
  }

  if (fmt === 'csv') {
    const lines = ['date,symbol,type,price,label'];
    for (const day of rows) {
      for (const lvl of day.levels) {
        lines.push([day.date, day.symbol, lvl.type, lvl.price, csvEscape(lvl.label)].join(','));
      }
    }
    return { filename: `${filenameBase}.csv`, mime: 'text/csv', content: lines.join('\n') };
  }

  // text — TradingView pipe-string per day
  const chunks = rows.map((d) => `${d.date}|${d.converted}`);
  return { filename: `${filenameBase}.txt`, mime: 'text/plain', content: chunks.join('\n') };
}

function csvEscape(value) {
  const s = String(value ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}


export async function upsertGexDay(actor, payload, { overwrite = false } = {}) {
  const {
    date,
    levels,
    converted,
    sourceTimezone,
    symbol: rawSymbol,
    isLocked,
  } = payload;
  const symbol = resolveSymbol(rawSymbol);

  const expected = serializeGexLevels(levels);
  if (expected !== converted) {
    throw new HttpError(
      400,
      'Converted string does not match the levels array. ' +
        'The request may have been tampered with or corrupted.'
    );
  }

  // Wrap in transaction to prevent TOCTOU race (B1 fix)
  const wasUpdate = await prisma.$transaction(async (tx) => {
    const existing = await tx.gexDay.findUnique({
      where: { date_symbol: { date, symbol } },
    });

    if (existing && !overwrite) {
      const err = new HttpError(
        409,
        `GEX data for ${symbol} · ${date} already exists. Confirm overwrite to replace it.`
      );
      err.details = {
        existing: {
          date: existing.date,
          symbol: existing.symbol,
          levelCount: existing.levelCount,
          blCount: existing.blCount,
          gexCount: existing.gexCount,
          uploadedAt: existing.updatedAt,
        },
      };
      throw err;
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
      sourceTimezone: sourceTimezone || GEX_DEFAULT_TIMEZONE,
      uploadedBy: actor.id,
      isLocked: typeof isLocked === 'boolean' ? isLocked : existing?.isLocked ?? true,
    };

    if (existing) {
      await tx.gexDay.update({
        where: { date_symbol: { date, symbol } },
        data,
      });
      return true; // was update
    } else {
      await tx.gexDay.create({ data });
      return false; // was create
    }
  });

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: wasUpdate ? 'gex.overwrite' : 'gex.create',
    targetType: 'gex_day',
    targetId: `${symbol}:${date}`,
    metadata: {
      symbol,
      date,
      levelCount: levels.length,
      blCount: wasUpdate ? undefined : levels.filter((l) => l.type === 'BL').length,
      gexCount: wasUpdate ? undefined : levels.filter((l) => l.type === 'GEX').length,
      otherCount: wasUpdate ? undefined : levels.length - levels.filter((l) => l.type === 'BL').length - levels.filter((l) => l.type === 'GEX').length,
      previousLevelCount: wasUpdate ? undefined : null,
    },
    req: actor.req,
  });

  // Notify every Pro user (GEX is a Pro feature) + admins. Fire-and-forget.
  try {
    const recipients = await prisma.user.findMany({
      where: {
        isBanned: false,
        OR: [{ plan: 'pro' }, { role: { in: ['admin', 'superadmin'] } }],
      },
      select: { id: true },
    });
    await pushNotificationBulk(
      recipients.map((u) => u.id),
      {
        type: 'gex_update',
        section: 'common',
        title: `New ${symbol} GEX levels uploaded`,
        body: `Fresh ${symbol} gamma-exposure levels are available for ${date}.`,
        data: { symbol, date },
      }
    );
  } catch (err) {
    console.error('[notify] gex bulk push failed:', err?.message || err);
  }

  // Fetch the row to return (outside transaction for read)
  const row = await prisma.gexDay.findUnique({
    where: { date_symbol: { date, symbol } },
  });
  return serializeFull(row);
}


export async function deleteGexDay(actor, date, symbol) {
  const s = resolveSymbol(symbol);
  const existing = await prisma.gexDay.findUnique({
    where: { date_symbol: { date, symbol: s } },
  });
  if (!existing) throw new HttpError(404, `No GEX data for ${s} · ${date}`);

  await prisma.gexDay.delete({
    where: { date_symbol: { date, symbol: s } },
  });

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'gex.delete',
    targetType: 'gex_day',
    targetId: `${s}:${date}`,
    metadata: {
      symbol: s,
      date,
      levelCount: existing.levelCount,
      blCount: existing.blCount,
      gexCount: existing.gexCount,
    },
    req: actor.req,
  });

  return { ok: true };
}