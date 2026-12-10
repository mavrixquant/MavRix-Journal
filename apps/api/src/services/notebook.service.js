import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';

export const STARTER_CHECKLIST = [
  {
    text: 'Mark previous day high/low & overnight range',
    category: 'Pre-Market',
  },
  {
    text: 'Review high-impact economic news & release times',
    category: 'Pre-Market',
  },
  {
    text: 'Define primary market bias & invalidation level',
    category: 'Pre-Market',
  },
  {
    text: 'Confirm max daily loss & position sizing rules',
    category: 'Risk',
  },
  {
    text: 'Execute only A+ setups matching playbook rules',
    category: 'Execution',
  },
  {
    text: 'Mindset check: rested, calm, zero impulse trading',
    category: 'Psychology',
  },
];

const notify = (userId) =>
  broadcastToUser(userId, 'invalidate', {
    keys: [['notebook']],
  });

function normalizeArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeChecks(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (v === true) out[k] = true;
  }
  return out;
}

export function serializeEntry(row, fallbackDate = '') {
  if (!row) {
    return {
      date: fallbackDate,
      bias: '',
      watchlist: [],
      keyLevels: [],
      morningPlan: '',
      eodReview: '',
      lessons: '',
      disciplineRating: null,
      checklistChecks: {},
      updatedAt: null,
    };
  }
  return {
    date: row.date,
    bias: row.bias || '',
    watchlist: normalizeArray(row.watchlist),
    keyLevels: normalizeArray(row.keyLevels),
    morningPlan: row.morningPlan || '',
    eodReview: row.eodReview || '',
    lessons: row.lessons || '',
    disciplineRating: row.disciplineRating ?? null,
    checklistChecks: normalizeChecks(row.checklistChecks),
    updatedAt: row.updatedAt,
  };
}

function serializeChecklistItem(item) {
  return {
    id: item.id,
    text: item.text,
    category: item.category,
    sortOrder: item.sortOrder,
    isActive: !!item.isActive,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function netTradePnl(trade) {
  const gross = Number(trade?.pnl) || 0;
  const rawComm = Number(trade?.commission);
  const comm = Number.isFinite(rawComm) && rawComm > 0 ? rawComm : 0;
  return +(gross - comm).toFixed(2);
}

function serializeDayTrade(t) {
  const netPnl = netTradePnl(t);
  const result = netPnl > 0 ? 'win' : netPnl < 0 ? 'loss' : 'breakeven';
  return {
    id: t.id,
    accountId: t.accountId,
    accountName: t.account?.name || '',
    accountType: t.account?.type || '',
    strategyId: t.strategyId || null,
    strategyName: t.strategy?.name || '',
    strategy: t.strategy
      ? {
          id: t.strategy.id,
          name: t.strategy.name,
          color: t.strategy.color,
          status: t.strategy.status,
          direction: t.strategy.direction,
          playbook: t.strategy.playbook && typeof t.strategy.playbook === 'object' ? t.strategy.playbook : {},
        }
      : null,
    date: t.date,
    entryTime: t.entryTime,
    exitTime: t.exitTime,
    direction: t.direction,
    symbol: t.symbol,
    entryPrice: t.entryPrice ?? null,
    exitPrice: t.exitPrice ?? null,
    takeProfit: t.takeProfit ?? null,
    stopLoss: t.stopLoss ?? null,
    quantity: t.quantity ?? null,
    mae: t.mae ?? null,
    mfe: t.mfe ?? null,
    slPoints: t.slPoints ?? null,
    pnl: t.pnl,
    commission: t.commission,
    netPnl,
    result,
    notes: t.notes || '',
    behaviorTags: Array.isArray(t.behaviorTags) ? t.behaviorTags : [],
    customTagIds: Array.isArray(t.customTagIds) ? t.customTagIds : [],
    executionScore: t.executionScore ?? null,
    playbookChecks: normalizeChecks(t.playbookChecks),
  };
}

function handlePrismaMissingTable(err) {
  if (err?.code === 'P2021' || err?.code === 'P2022') {
    throw new HttpError(
      503,
      'Notebook database tables are not migrated yet. Run Prisma migrations on the API database.'
    );
  }
  throw err;
}

async function ensureStarterChecklist(userId) {
  try {
    const existingCount = await prisma.preTradeChecklistItem.count({
      where: { userId },
    });
    if (existingCount > 0) return;

    await prisma.preTradeChecklistItem.createMany({
      data: STARTER_CHECKLIST.map((item, idx) => ({
        userId,
        text: item.text,
        category: item.category,
        sortOrder: idx,
        isActive: true,
      })),
    });
  } catch (err) {
    handlePrismaMissingTable(err);
  }
}

export async function getMonthSummary(userId, month) {
  try {
    const [rows, activeItems, monthTrades] = await Promise.all([
      prisma.dailyNotebookEntry.findMany({
        where: {
          userId,
          date: { startsWith: `${month}-` },
        },
        select: {
          date: true,
          bias: true,
          watchlist: true,
          keyLevels: true,
          morningPlan: true,
          eodReview: true,
          lessons: true,
          disciplineRating: true,
          checklistChecks: true,
          updatedAt: true,
        },
      }),
      prisma.preTradeChecklistItem.findMany({
        where: { userId, isActive: true },
        select: { id: true },
      }),
      prisma.trade.findMany({
        where: {
          date: { startsWith: `${month}-` },
          account: {
            userId,
            type: { in: ['Live', 'Demo'] },
          },
        },
        select: {
          date: true,
          pnl: true,
          commission: true,
        },
      }),
    ]);

    const activeIds = new Set(activeItems.map((item) => item.id));
    const totalActive = activeIds.size;
    const entries = {};

    for (const row of rows) {
      const checks = normalizeChecks(row.checklistChecks);
      let checkedCount = 0;
      for (const id of Object.keys(checks)) {
        if (checks[id] && activeIds.has(id)) {
          checkedCount += 1;
        }
      }

      const watchlist = normalizeArray(row.watchlist);
      const keyLevels = normalizeArray(row.keyLevels);
      const hasPlan = Boolean(
        (row.bias && row.bias.trim()) ||
          watchlist.length > 0 ||
          keyLevels.length > 0 ||
          (row.morningPlan && row.morningPlan.trim())
      );
      const hasReview = Boolean(
        (row.eodReview && row.eodReview.trim()) ||
          (row.lessons && row.lessons.trim()) ||
          row.disciplineRating != null
      );

      if (hasPlan || hasReview || checkedCount > 0) {
        entries[row.date] = {
          date: row.date,
          bias: row.bias || '',
          hasPlan,
          hasReview,
          checkedCount,
          totalActive,
          updatedAt: row.updatedAt,
        };
      }
    }

    const pnlByDate = {};
    for (const t of monthTrades) {
      if (!t.date) continue;
      const cur = pnlByDate[t.date] || { netPnl: 0, count: 0, wins: 0 };
      const net = netTradePnl(t);
      cur.netPnl = +(cur.netPnl + net).toFixed(2);
      cur.count += 1;
      if (net > 0) cur.wins += 1;
      pnlByDate[t.date] = cur;
    }

    return { month, entries, pnlByDate };
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}

function buildAccountScopeWhere(userId, scope = 'live_demo') {
  if (scope === 'all') return { userId };
  if (scope && scope !== 'live_demo') return { userId, id: scope };
  return { userId, type: { in: ['Live', 'Demo'] } };
}

export async function getEntry(userId, date, { scope = 'live_demo' } = {}) {
  const normalizedScope = typeof scope === 'string' && scope.trim() ? scope.trim() : 'live_demo';
  try {
    const [row, dayTradesRaw] = await Promise.all([
      prisma.dailyNotebookEntry.findUnique({
        where: { userId_date: { userId, date } },
      }),
      prisma.trade.findMany({
        where: {
          date,
          account: buildAccountScopeWhere(userId, normalizedScope),
        },
        include: {
          account: { select: { id: true, name: true, type: true } },
          strategy: {
            select: {
              id: true,
              name: true,
              color: true,
              status: true,
              direction: true,
              playbook: true,
            },
          },
        },
        orderBy: [{ entryTime: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const dayTrades = dayTradesRaw.map(serializeDayTrade);
    const scored = dayTrades.filter((t) => typeof t.executionScore === 'number');
    const avgTradeScore =
      scored.length > 0
        ? +(scored.reduce((s, t) => s + t.executionScore, 0) / scored.length).toFixed(2)
        : null;

    return {
      entry: serializeEntry(row, date),
      dayTrades,
      scope: normalizedScope,
      avgTradeScore,
    };
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}

export async function upsertEntry(userId, date, payload) {
  const cleanChecks = normalizeChecks(payload.checklistChecks);
  const data = {
    bias: payload.bias ?? '',
    watchlist: payload.watchlist ?? [],
    keyLevels: payload.keyLevels ?? [],
    morningPlan: payload.morningPlan ?? '',
    eodReview: payload.eodReview ?? '',
    lessons: payload.lessons ?? '',
    disciplineRating: payload.disciplineRating ?? null,
    checklistChecks: cleanChecks,
  };

  try {
    const row = await prisma.dailyNotebookEntry.upsert({
      where: { userId_date: { userId, date } },
      create: {
        userId,
        date,
        ...data,
      },
      update: data,
    });

    notify(userId);
    return serializeEntry(row, date);
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}

export async function listChecklist(userId) {
  await ensureStarterChecklist(userId);
  try {
    const rows = await prisma.preTradeChecklistItem.findMany({
      where: { userId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(serializeChecklistItem);
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}

export async function createChecklistItem(userId, data) {
  await ensureStarterChecklist(userId);
  try {
    const last = await prisma.preTradeChecklistItem.findFirst({
      where: { userId },
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });

    const item = await prisma.preTradeChecklistItem.create({
      data: {
        userId,
        text: data.text,
        category: data.category ?? 'Pre-Market',
        isActive: data.isActive ?? true,
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    });

    notify(userId);
    return serializeChecklistItem(item);
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}

export async function updateChecklistItem(userId, id, patch) {
  try {
    const existing = await prisma.preTradeChecklistItem.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!existing) throw new HttpError(404, 'Checklist item not found');

    const data = {};
    if (patch.text !== undefined) data.text = patch.text;
    if (patch.category !== undefined) data.category = patch.category;
    if (patch.isActive !== undefined) data.isActive = patch.isActive;

    const updated = await prisma.preTradeChecklistItem.update({
      where: { id },
      data,
    });

    notify(userId);
    return serializeChecklistItem(updated);
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}

export async function deleteChecklistItem(userId, id) {
  try {
    const existing = await prisma.preTradeChecklistItem.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!existing) throw new HttpError(404, 'Checklist item not found');

    await prisma.preTradeChecklistItem.delete({ where: { id } });
    notify(userId);
    return { ok: true };
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}

export async function reorderChecklist(userId, orderedIds) {
  try {
    const rows = await prisma.preTradeChecklistItem.findMany({
      where: { userId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true },
    });

    const existingIds = new Set(rows.map((r) => r.id));
    const seen = new Set();
    const normalized = [];

    for (const id of orderedIds) {
      if (existingIds.has(id) && !seen.has(id)) {
        seen.add(id);
        normalized.push(id);
      }
    }
    for (const r of rows) {
      if (!seen.has(r.id)) normalized.push(r.id);
    }

    await prisma.$transaction(
      normalized.map((id, idx) =>
        prisma.preTradeChecklistItem.update({
          where: { id },
          data: { sortOrder: idx },
        })
      )
    );

    notify(userId);
    return listChecklist(userId);
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}

export async function resetChecklistDefaults(userId) {
  try {
    await prisma.$transaction([
      prisma.preTradeChecklistItem.deleteMany({ where: { userId } }),
      prisma.preTradeChecklistItem.createMany({
        data: STARTER_CHECKLIST.map((item, idx) => ({
          userId,
          text: item.text,
          category: item.category,
          sortOrder: idx,
          isActive: true,
        })),
      }),
    ]);

    notify(userId);
    const rows = await prisma.preTradeChecklistItem.findMany({
      where: { userId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(serializeChecklistItem);
  } catch (err) {
    return handlePrismaMissingTable(err);
  }
}
