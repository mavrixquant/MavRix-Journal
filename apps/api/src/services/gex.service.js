import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { GEX_SYMBOLS, DEFAULT_GEX_SYMBOL } from '@mavrix/shared';
import {
  ensureGexPopulatedIfEmpty,
  getCboeGexStatus,
  getCooldownMap,
  requestUserGexRefresh,
} from './cboeGexSync.service.js';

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
  isLocked: Boolean(row.isLocked),
  uploadedAt: row.updatedAt,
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
  createdAt: row.createdAt,
  uploadedAt: row.updatedAt,
});

export async function listGexDays(symbol) {
  const s = resolveSymbol(symbol);
  let rows = await prisma.gexDay.findMany({
    where: { symbol: s },
    orderBy: { date: 'desc' },
  });
  if (
    rows.length === 0 &&
    process.env.CBOE_GEX_SYNC_ENABLED !== 'false' &&
    process.env.NODE_ENV !== 'test'
  ) {
    await ensureGexPopulatedIfEmpty().catch(() => null);
    rows = await prisma.gexDay.findMany({
      where: { symbol: s },
      orderBy: { date: 'desc' },
    });
  }
  return rows.map(serializeListItem);
}

export async function getGexDay(date, symbol) {
  const s = resolveSymbol(symbol);
  const row = await prisma.gexDay.findUnique({
    where: { date_symbol: { date, symbol: s } },
  });
  if (!row) throw new HttpError(404, `No GEX data for ${s} · ${date}`);
  return serializeFull(row);
}

export async function getPublicGexStatus() {
  const engine = getCboeGexStatus();
  const cooldownRemainingBySymbol = getCooldownMap();

  const grouped = await prisma.gexDay.groupBy({
    by: ['symbol'],
    _count: { _all: true },
    _max: { date: true, updatedAt: true },
  });

  const storedBySymbol = {};
  for (const g of grouped) {
    storedBySymbol[g.symbol] = {
      count: g._count._all,
      latestDate: g._max.date || null,
      latestUpdatedAt: g._max.updatedAt || null,
    };
  }

  return {
    enabled: engine.enabled,
    running: engine.running,
    lastRunAt: engine.lastRunAt,
    lastSuccessAt: engine.lastSuccessAt,
    nextSyncAt: engine.nextSyncAt,
    lastSkippedReason: engine.lastSkippedReason,
    intervalMinutes: engine.intervalMinutes,
    marketHoursOnly: engine.marketHoursOnly,
    isUsMarketHoursNow: engine.isUsMarketHoursNow,
    enabledSymbols: engine.enabledSymbols,
    cooldownRemainingBySymbol,
    storedBySymbol,
  };
}

export async function refreshGexForUser(symbol) {
  const s = resolveSymbol(symbol);
  const res = await requestUserGexRefresh(s);
  const row = res.date
    ? await prisma.gexDay.findUnique({
        where: { date_symbol: { date: res.date, symbol: s } },
      })
    : await prisma.gexDay.findFirst({
        where: { symbol: s },
        orderBy: { date: 'desc' },
      });

  const status = await getPublicGexStatus();
  return {
    ok: res.ok,
    synced: Boolean(res.synced),
    symbol: s,
    date: row?.date || res.date || null,
    cooldownRemainingSec: res.cooldownRemainingSec || 0,
    status,
    day: row ? serializeFull(row) : null,
  };
}