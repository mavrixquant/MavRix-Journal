import { prisma } from '../lib/prisma.js';
import { sanitizeSafeHttpUrl, triggerNewsSeedIfEmpty } from '../lib/newsSync.js';

function serializeNewsItem(row) {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary || '',
    url: sanitizeSafeHttpUrl(row.url) || '#',
    source: row.source,
    category: row.category,
    symbols: Array.isArray(row.symbols) ? row.symbols : [],
    currencies: Array.isArray(row.currencies) ? row.currencies : [],
    impact: row.impact,
    publishedAt: row.publishedAt,
  };
}

export async function listMarketNews({
  category,
  impact,
  symbol,
  currency,
  q,
  limit = 40,
  before,
} = {}) {
  const where = {};

  if (category && category !== 'all') {
    where.category = category;
  }
  if (impact && impact !== 'all') {
    where.impact = impact;
  }
  if (symbol) {
    where.symbols = { has: String(symbol).trim().toUpperCase() };
  }
  if (currency) {
    where.currencies = { has: String(currency).trim().toUpperCase() };
  }
  if (before) {
    const dt = new Date(before);
    if (!Number.isNaN(dt.getTime())) {
      where.publishedAt = { lt: dt };
    }
  }
  if (q && String(q).trim()) {
    const term = String(q).trim();
    where.OR = [
      { title: { contains: term, mode: 'insensitive' } },
      { summary: { contains: term, mode: 'insensitive' } },
      { source: { contains: term, mode: 'insensitive' } },
    ];
  }

  const take = Math.max(1, Math.min(100, Number(limit) || 40));

  let rows = [];
  let totalHighToday = 0;
  try {
    [rows, totalHighToday] = await Promise.all([
      prisma.marketNewsItem.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      }),
      prisma.marketNewsItem.count({
        where: {
          impact: 'high',
          publishedAt: { gte: new Date(Date.now() - 24 * 3600_000) },
        },
      }),
    ]);

    if (rows.length === 0 && Object.keys(where).length === 0) {
      triggerNewsSeedIfEmpty();
    }
  } catch (err) {
    if (err?.code !== 'P2021') throw err;
  }

  const hasMore = rows.length > take;
  const pageRows = hasMore ? rows.slice(0, take) : rows;
  const items = pageRows.map(serializeNewsItem);
  const nextCursor =
    hasMore && items.length > 0
      ? new Date(items[items.length - 1].publishedAt).toISOString()
      : null;

  return {
    items,
    hasMore,
    nextCursor,
    meta: {
      highImpact24h: totalHighToday,
    },
  };
}

export async function getNewsOverviewStats() {
  try {
    const [totalCount, highCount24h, latest] = await Promise.all([
      prisma.marketNewsItem.count(),
      prisma.marketNewsItem.count({
        where: {
          impact: 'high',
          publishedAt: { gte: new Date(Date.now() - 24 * 3600_000) },
        },
      }),
      prisma.marketNewsItem.findFirst({
        orderBy: { publishedAt: 'desc' },
        select: { publishedAt: true },
      }),
    ]);

    if (totalCount === 0) {
      triggerNewsSeedIfEmpty();
    }

    return {
      totalCount,
      highCount24h,
      latestPublishedAt: latest?.publishedAt || null,
    };
  } catch (err) {
    if (err?.code === 'P2021') {
      return {
        totalCount: 0,
        highCount24h: 0,
        latestPublishedAt: null,
      };
    }
    throw err;
  }
}
