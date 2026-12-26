import crypto from 'node:crypto';
import {
  VALID_PERIODS,
  PERIOD_LABELS,
  VALID_SHARE_TYPES,
  normalizeShareType,
  normalizePeriod,
  sanitizeDateRange,
  formatPeriodLabel,
  sanitizeReportPhotoUrl,
  buildReportCardPayload,
} from '@mavrix/shared';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';

export {
  VALID_PERIODS,
  PERIOD_LABELS,
  VALID_SHARE_TYPES,
  normalizeShareType,
  normalizePeriod,
  sanitizeDateRange,
  formatPeriodLabel,
  buildReportCardPayload,
};

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const MAX_TRADE_SELECTION = 500;

const TRADE_SELECT = {
  id: true,
  accountId: true,
  date: true,
  entryTime: true,
  exitTime: true,
  symbol: true,
  direction: true,
  entryPrice: true,
  exitPrice: true,
  stopLoss: true,
  takeProfit: true,
  slPoints: true,
  quantity: true,
  pnl: true,
  commission: true,
  executionScore: true,
  behaviorTags: true,
  customTagIds: true,
  playbookChecks: true,
  notes: true,
  source: true,
  strategy: { select: { name: true, playbook: true } },
};

function computeMonthlyHeatmapAndVerified(trades = [], hideAmounts = false) {
  const byMonth = new Map();
  let brokerSyncedCount = 0;
  for (const t of trades) {
    if (t.source === 'broker_sync') brokerSyncedCount += 1;
    const ym = String(t.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    const net = (Number(t.pnl) || 0) - Math.max(0, Number(t.commission) || 0);
    const cur = byMonth.get(ym) || { ym, netPnl: 0, trades: 0, wins: 0 };
    cur.trades += 1;
    if (net > 0) cur.wins += 1;
    cur.netPnl = Math.round((cur.netPnl + net) * 100) / 100;
    byMonth.set(ym, cur);
  }
  const monthlyHeatmap = [...byMonth.values()]
    .sort((a, b) => a.ym.localeCompare(b.ym))
    .map((m) => ({
      ym: m.ym,
      trades: m.trades,
      winRatePct: m.trades ? Math.round((m.wins / m.trades) * 100) : 0,
      netPnl: hideAmounts ? null : m.netPnl,
      positive: m.netPnl >= 0,
    }));

  const verifiedSeal = trades.length > 0 && brokerSyncedCount === trades.length;
  return {
    monthlyHeatmap,
    verifiedSeal,
    brokerSyncedCount,
    totalCount: trades.length,
  };
}

function cleanTradeIdList(tradeIds) {
  if (!Array.isArray(tradeIds)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of tradeIds) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || id.length > 64 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_TRADE_SELECTION) break;
  }
  return out;
}

async function loadUserTagMap(userId) {
  if (typeof prisma.userTag?.findMany !== 'function') return {};
  try {
    const rows = await prisma.userTag.findMany({
      where: { userId },
      select: { id: true, name: true },
    });
    const map = {};
    for (const r of rows || []) {
      map[r.id] = r;
    }
    return map;
  } catch {
    return {};
  }
}

async function loadOwnerScope(userId, accountId, tradeIds = []) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      username: true,
      photoUrl: true,
      isBanned: true,
    },
  });
  if (!user) throw new HttpError(404, 'User not found');

  const cleanIds = cleanTradeIdList(tradeIds);

  if (cleanIds.length > 0) {
    const trades = await prisma.trade.findMany({
      where: {
        id: { in: cleanIds },
        account: { userId },
      },
      select: TRADE_SELECT,
      orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
    });
    if (!trades.length) {
      throw new HttpError(404, 'Selected trades were not found');
    }

    const accountIds = [...new Set(trades.map((t) => t.accountId).filter(Boolean))];
    let accounts = [];
    if (accountIds.length > 0) {
      accounts = await prisma.account.findMany({
        where: { id: { in: accountIds }, userId },
        orderBy: { createdAt: 'asc' },
      });
    }
    const account = accounts.length === 1 ? accounts[0] : null;
    const userTagMap = await loadUserTagMap(userId);
    return { user, account, accounts, trades, userTagMap, cleanIds };
  }

  let account = null;
  let accounts;
  if (accountId) {
    account = await prisma.account.findFirst({
      where: { id: accountId, userId },
    });
    if (!account) throw new HttpError(404, 'Account not found');
    accounts = [account];
  } else {
    accounts = await prisma.account.findMany({
      where: { userId, type: { not: 'Backtest' } },
      orderBy: { createdAt: 'asc' },
    });
    if (accounts.length === 0) {
      accounts = await prisma.account.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
    }
  }

  const accountIds = accounts.map((a) => a.id);
  const trades = accountIds.length
    ? await prisma.trade.findMany({
        where: { accountId: { in: accountIds } },
        select: TRADE_SELECT,
        orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
      })
    : [];

  const userTagMap = await loadUserTagMap(userId);
  return { user, account, accounts, trades, userTagMap, cleanIds: [] };
}

function resolveOptions(opts = {}) {
  const shareType = normalizeShareType(opts.shareType);
  const tradeIds = cleanTradeIdList(opts.tradeIds);
  const requestedPeriod = normalizePeriod(opts.period);
  const { dateFrom, dateTo } =
    shareType === 'performance' && requestedPeriod === 'custom'
      ? sanitizeDateRange(opts.dateFrom, opts.dateTo)
      : { dateFrom: null, dateTo: null };
  const period =
    shareType === 'performance' && requestedPeriod === 'custom' && !dateFrom && !dateTo
      ? 'all'
      : requestedPeriod;
  const hideAmounts = Boolean(opts.hideAmounts);
  const showAccountName = opts.showAccountName !== false;
  const includeTrades =
    shareType === 'trades' ? true : shareType === 'trade' ? false : Boolean(opts.includeTrades);
  const includeNotes = Boolean(opts.includeNotes);
  const includeCalendar = opts.includeCalendar !== false;
  const includeEquityCurve = opts.includeEquityCurve !== false;
  const includeBreakdowns = opts.includeBreakdowns !== false;
  const snapshotOnly =
    opts.snapshotOnly !== undefined
      ? Boolean(opts.snapshotOnly)
      : shareType === 'trades' || shareType === 'trade';
  const title = typeof opts.title === 'string' ? opts.title.trim().slice(0, 80) : '';
  const accountId = opts.accountId || null;

  return {
    shareType,
    tradeIds,
    period,
    dateFrom,
    dateTo,
    hideAmounts,
    showAccountName,
    includeTrades,
    includeNotes,
    includeCalendar,
    includeEquityCurve,
    includeBreakdowns,
    snapshotOnly,
    title,
    accountId,
  };
}

export async function getPreviewReport(userId, opts = {}) {
  const cfg = resolveOptions(opts);
  if ((cfg.shareType === 'trade' || cfg.shareType === 'trades') && cfg.tradeIds.length === 0) {
    throw new HttpError(400, 'Select at least one trade to preview');
  }
  if (cfg.shareType === 'trade' && cfg.tradeIds.length > 1) {
    cfg.tradeIds = [cfg.tradeIds[0]];
  }

  const { user, account, accounts, trades, userTagMap } = await loadOwnerScope(
    userId,
    cfg.accountId,
    cfg.tradeIds
  );

  const report = buildReportCardPayload({
    user,
    account,
    accounts,
    trades,
    userTagMap,
    shareType: cfg.shareType,
    period: cfg.period,
    dateFrom: cfg.dateFrom,
    dateTo: cfg.dateTo,
    tradeIds: cfg.tradeIds,
    hideAmounts: cfg.hideAmounts,
    showAccountName: cfg.showAccountName,
    includeTrades: cfg.includeTrades,
    includeNotes: cfg.includeNotes,
    includeCalendar: cfg.includeCalendar,
    includeEquityCurve: cfg.includeEquityCurve,
    includeBreakdowns: cfg.includeBreakdowns,
    snapshotOnly: cfg.snapshotOnly,
    title: cfg.title,
  });

  const extra = computeMonthlyHeatmapAndVerified(trades, cfg.hideAmounts);
  return {
    ...report,
    tearSheet: {
      verifiedSeal: extra.verifiedSeal,
      brokerSyncedCount: extra.brokerSyncedCount,
      totalCount: extra.totalCount,
      monthlyHeatmap: opts.includeHeatmap !== false ? extra.monthlyHeatmap : [],
    },
  };
}

const TEARSHEET_COLUMNS = ['verifiedSeal', 'mentorEnabled', 'includeHeatmap', 'expiresAt'];
let warnedMissingTearSheetColumns = false;

function isMissingTearSheetColumnError(err) {
  if (!err || err.code !== 'P2022') return false;
  const col = String(err.meta?.column || '');
  const msg = String(err.message || '');
  return TEARSHEET_COLUMNS.some((name) => col.includes(name) || msg.includes(name));
}

function warnMissingTearSheetColumnsOnce() {
  if (warnedMissingTearSheetColumns) return;
  warnedMissingTearSheetColumns = true;
  console.warn(
    '[reports] shared_reports tear-sheet columns (verifiedSeal/mentorEnabled/includeHeatmap/expiresAt) are missing in DB; continuing with legacy schema until migration runs.'
  );
}

// Used only when PostgreSQL lacks the newer shared_reports tear-sheet columns so
// Prisma's SELECT/RETURNING clause does not re-trigger P2022.
const LEGACY_SHARE_SELECT = {
  id: true,
  token: true,
  userId: true,
  accountId: true,
  title: true,
  shareType: true,
  period: true,
  dateFrom: true,
  dateTo: true,
  tradeIds: true,
  hideAmounts: true,
  showAccountName: true,
  includeTrades: true,
  includeNotes: true,
  snapshotOnly: true,
  snapshot: true,
  viewCount: true,
  revokedAt: true,
  createdAt: true,
  updatedAt: true,
  account: { select: { id: true, name: true, type: true } },
};

const LEGACY_PUBLIC_SHARE_SELECT = {
  ...LEGACY_SHARE_SELECT,
  account: true,
  user: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      username: true,
      photoUrl: true,
      isBanned: true,
    },
  },
};

function serializeShareRow(row) {
  const tradeIds = Array.isArray(row.tradeIds) ? row.tradeIds : [];
  const snapTear = row.snapshot?.tearSheet || {};
  return {
    id: row.id,
    token: row.token,
    accountId: row.accountId,
    shareType: normalizeShareType(row.shareType),
    title: row.title || 'Trading Report Card',
    period: row.period,
    dateFrom: row.dateFrom || null,
    dateTo: row.dateTo || null,
    tradeIds,
    tradeCount:
      tradeIds.length > 0
        ? tradeIds.length
        : row.snapshot?.metrics?.tradeCount ?? null,
    hideAmounts: !!row.hideAmounts,
    showAccountName: !!row.showAccountName,
    includeTrades: !!row.includeTrades,
    includeNotes: !!row.includeNotes,
    snapshotOnly: !!row.snapshotOnly,
    verifiedSeal: row.verifiedSeal !== undefined ? !!row.verifiedSeal : !!snapTear.verifiedSeal,
    mentorEnabled: row.mentorEnabled !== undefined ? !!row.mentorEnabled : !!snapTear.mentorEnabled,
    includeHeatmap: row.includeHeatmap !== undefined ? row.includeHeatmap !== false : true,
    expiresAt: row.expiresAt || null,
    viewCount: row.viewCount ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    account: row.account
      ? { id: row.account.id, name: row.account.name, type: row.account.type }
      : null,
  };
}

export async function createShareLink(userId, opts = {}) {
  const cfg = resolveOptions(opts);
  if ((cfg.shareType === 'trade' || cfg.shareType === 'trades') && cfg.tradeIds.length === 0) {
    throw new HttpError(400, 'Select at least one trade to share');
  }
  if (cfg.shareType === 'trade' && cfg.tradeIds.length > 1) {
    cfg.tradeIds = [cfg.tradeIds[0]];
  }

  const { user, account, accounts, trades, userTagMap, cleanIds } = await loadOwnerScope(
    userId,
    cfg.accountId,
    cfg.tradeIds
  );

  const persistedTradeIds =
    cfg.shareType === 'trade' || cfg.shareType === 'trades'
      ? trades.map((t) => t.id).filter(Boolean)
      : [];
  const effectiveTradeIds = persistedTradeIds.length > 0 ? persistedTradeIds : cleanIds;

  const report = buildReportCardPayload({
    user,
    account,
    accounts,
    trades,
    userTagMap,
    shareType: cfg.shareType,
    period: cfg.period,
    dateFrom: cfg.dateFrom,
    dateTo: cfg.dateTo,
    tradeIds: effectiveTradeIds,
    hideAmounts: cfg.hideAmounts,
    showAccountName: cfg.showAccountName,
    includeTrades: cfg.includeTrades,
    includeNotes: cfg.includeNotes,
    includeCalendar: cfg.includeCalendar,
    includeEquityCurve: cfg.includeEquityCurve,
    includeBreakdowns: cfg.includeBreakdowns,
    snapshotOnly: cfg.snapshotOnly,
    title: cfg.title,
  });

  const extra = computeMonthlyHeatmapAndVerified(trades, cfg.hideAmounts);
  const mentorEnabled = Boolean(opts.mentorEnabled);
  const includeHeatmap = opts.includeHeatmap !== false;
  const expiresAt = opts.expiresInDays && Number(opts.expiresInDays) > 0
    ? new Date(Date.now() + Number(opts.expiresInDays) * 86_400_000)
    : null;

  const enrichedReport = {
    ...report,
    tearSheet: {
      verifiedSeal: extra.verifiedSeal,
      brokerSyncedCount: extra.brokerSyncedCount,
      totalCount: extra.totalCount,
      monthlyHeatmap: includeHeatmap ? extra.monthlyHeatmap : [],
      mentorEnabled,
    },
  };

  const token = crypto.randomBytes(24).toString('base64url');

  const baseData = {
    token,
    userId,
    accountId: account ? account.id : null,
    shareType: cfg.shareType,
    title: report.meta.title,
    period: cfg.period,
    dateFrom: cfg.dateFrom,
    dateTo: cfg.dateTo,
    tradeIds: effectiveTradeIds,
    hideAmounts: cfg.hideAmounts,
    showAccountName: cfg.showAccountName,
    includeTrades: cfg.includeTrades,
    includeNotes: cfg.includeNotes,
    snapshotOnly: cfg.snapshotOnly,
    snapshot: enrichedReport,
  };

  let created;
  try {
    created = await prisma.sharedReport.create({
      data: {
        ...baseData,
        verifiedSeal: extra.verifiedSeal,
        mentorEnabled,
        includeHeatmap,
        expiresAt,
      },
      include: {
        account: { select: { id: true, name: true, type: true } },
      },
    });
  } catch (err) {
    if (!isMissingTearSheetColumnError(err)) throw err;
    warnMissingTearSheetColumnsOnce();
    created = await prisma.sharedReport.create({
      data: baseData,
      select: LEGACY_SHARE_SELECT,
    });
  }

  return {
    share: serializeShareRow(created),
    report: enrichedReport,
  };
}

export async function listUserShares(userId) {
  let rows;
  try {
    rows = await prisma.sharedReport.findMany({
      where: { userId, revokedAt: null },
      include: {
        account: { select: { id: true, name: true, type: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  } catch (err) {
    if (!isMissingTearSheetColumnError(err)) throw err;
    warnMissingTearSheetColumnsOnce();
    rows = await prisma.sharedReport.findMany({
      where: { userId, revokedAt: null },
      select: LEGACY_SHARE_SELECT,
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }
  return rows.map(serializeShareRow);
}

export async function revokeShareLink(userId, shareId) {
  const existing = await prisma.sharedReport.findUnique({
    where: { id: shareId },
    select: { id: true, userId: true, revokedAt: true },
  });
  if (!existing || existing.userId !== userId) {
    throw new HttpError(404, 'Share link not found');
  }
  if (!existing.revokedAt) {
    await prisma.sharedReport.update({
      where: { id: shareId },
      data: { revokedAt: new Date() },
      select: { id: true },
    });
  }
  return { ok: true, id: shareId };
}

function hydrateSnapshotWithSafeUser(snap, user) {
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return {
    ...snap,
    trader: {
      displayName: fullName || user.username || snap.trader?.displayName || 'Trader',
      firstName: user.firstName || null,
      lastName: user.lastName || null,
      username: user.username || null,
      photoUrl: sanitizeReportPhotoUrl(user.photoUrl) || snap.trader?.photoUrl || null,
    },
  };
}

export async function getPublicReportByToken(token) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
    throw new HttpError(404, 'Report card not found');
  }

  let record;
  try {
    record = await prisma.sharedReport.findUnique({
      where: { token },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            username: true,
            photoUrl: true,
            isBanned: true,
          },
        },
        account: true,
      },
    });
  } catch (err) {
    if (!isMissingTearSheetColumnError(err)) throw err;
    warnMissingTearSheetColumnsOnce();
    record = await prisma.sharedReport.findUnique({
      where: { token },
      select: LEGACY_PUBLIC_SHARE_SELECT,
    });
  }

  if (!record || record.revokedAt || !record.user || record.user.isBanned) {
    throw new HttpError(404, 'Report card not found or link has been revoked');
  }
  if (record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
    throw new HttpError(404, 'This tearsheet link has expired');
  }

  const shareType = normalizeShareType(record.shareType);
  let report = null;

  // Frozen snapshot mode guarantees what was shared never mutates unexpectedly.
  if (record.snapshotOnly && record.snapshot && typeof record.snapshot === 'object') {
    report = hydrateSnapshotWithSafeUser(record.snapshot, record.user);
  }

  if (!report) {
    try {
      const recordTradeIds = cleanTradeIdList(record.tradeIds);
      let accounts = [];
      let account = null;
      let trades = [];

      if ((shareType === 'trade' || shareType === 'trades') && recordTradeIds.length > 0) {
        trades = await prisma.trade.findMany({
          where: {
            id: { in: recordTradeIds },
            account: { userId: record.user.id },
          },
          select: TRADE_SELECT,
          orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
        });
        const accIds = [...new Set(trades.map((t) => t.accountId).filter(Boolean))];
        if (accIds.length > 0) {
          accounts = await prisma.account.findMany({
            where: { id: { in: accIds }, userId: record.user.id },
            orderBy: { createdAt: 'asc' },
          });
          if (accounts.length === 1) account = accounts[0];
        }
      } else {
        if (record.accountId && record.account) {
          account = record.account;
          accounts = [record.account];
        } else if (!record.accountId) {
          accounts = await prisma.account.findMany({
            where: { userId: record.user.id, type: { not: 'Backtest' } },
            orderBy: { createdAt: 'asc' },
          });
          if (accounts.length === 0) {
            accounts = await prisma.account.findMany({
              where: { userId: record.user.id },
              orderBy: { createdAt: 'asc' },
            });
          }
        }
        const accountIds = accounts.map((a) => a.id);
        if (accountIds.length > 0) {
          trades = await prisma.trade.findMany({
            where: { accountId: { in: accountIds } },
            select: TRADE_SELECT,
            orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
          });
        }
      }

      if (trades.length > 0 || (accounts.length > 0 && shareType === 'performance')) {
        const userTagMap = await loadUserTagMap(record.user.id);
        report = buildReportCardPayload({
          user: record.user,
          account,
          accounts,
          trades,
          userTagMap,
          shareType,
          period: record.period,
          dateFrom: record.dateFrom || record.snapshot?.meta?.dateFrom || null,
          dateTo: record.dateTo || record.snapshot?.meta?.dateTo || null,
          tradeIds: recordTradeIds,
          hideAmounts: record.hideAmounts,
          showAccountName: record.showAccountName,
          includeTrades: Boolean(record.includeTrades),
          includeNotes: Boolean(record.includeNotes),
          includeCalendar: record.snapshot?.meta?.includeCalendar !== false,
          includeEquityCurve: record.snapshot?.meta?.includeEquityCurve !== false,
          includeBreakdowns: record.snapshot?.meta?.includeBreakdowns !== false,
          snapshotOnly: Boolean(record.snapshotOnly),
          title: record.title,
        });
        const liveExtra = computeMonthlyHeatmapAndVerified(trades, Boolean(record.hideAmounts));
        const showLiveHeatmap =
          record.includeHeatmap !== undefined
            ? record.includeHeatmap !== false
            : Boolean(record.snapshot?.tearSheet?.monthlyHeatmap?.length);
        report = {
          ...report,
          tearSheet: {
            verifiedSeal: liveExtra.verifiedSeal,
            brokerSyncedCount: liveExtra.brokerSyncedCount,
            totalCount: liveExtra.totalCount,
            monthlyHeatmap: showLiveHeatmap ? liveExtra.monthlyHeatmap : [],
            mentorEnabled:
              record.mentorEnabled !== undefined
                ? Boolean(record.mentorEnabled)
                : Boolean(record.snapshot?.tearSheet?.mentorEnabled),
          },
        };
      }
    } catch {
      report = null;
    }
  }

  if (!report && record.snapshot && typeof record.snapshot === 'object') {
    report = hydrateSnapshotWithSafeUser(record.snapshot, record.user);
  }

  if (!report) {
    throw new HttpError(404, 'Report card not found');
  }

  prisma.sharedReport
    .update({
      where: { id: record.id },
      data: { viewCount: { increment: 1 } },
    })
    .catch(() => {});

  const snapTear = record.snapshot?.tearSheet || {};
  const verifiedSeal =
    record.verifiedSeal !== undefined ? Boolean(record.verifiedSeal) : Boolean(snapTear.verifiedSeal);
  const mentorEnabled =
    record.mentorEnabled !== undefined ? Boolean(record.mentorEnabled) : Boolean(snapTear.mentorEnabled);

  return {
    report: {
      ...report,
      tearSheet: report.tearSheet || {
        verifiedSeal,
        mentorEnabled,
        monthlyHeatmap: [],
      },
      share: {
        token: record.token,
        shareType,
        verifiedSeal,
        mentorEnabled,
        expiresAt: record.expiresAt || null,
        createdAt: record.createdAt,
        viewCount: (record.viewCount ?? 0) + 1,
      },
    },
  };
}

export async function getPublicTearSheetByHandle(rawHandle) {
  const handle = String(rawHandle || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(handle)) {
    throw new HttpError(404, 'Tearsheet not found');
  }

  const user = await prisma.user.findUnique({
    where: { username: handle },
    select: { id: true, isBanned: true },
  });
  if (!user || user.isBanned) throw new HttpError(404, 'Tearsheet not found');

  let latestShare;
  try {
    latestShare = await prisma.sharedReport.findFirst({
      where: {
        userId: user.id,
        revokedAt: null,
        shareType: 'performance',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: [{ verifiedSeal: 'desc' }, { createdAt: 'desc' }],
      select: { token: true },
    });
  } catch (err) {
    if (!isMissingTearSheetColumnError(err)) throw err;
    warnMissingTearSheetColumnsOnce();
    latestShare = await prisma.sharedReport.findFirst({
      where: {
        userId: user.id,
        revokedAt: null,
        shareType: 'performance',
      },
      orderBy: [{ createdAt: 'desc' }],
      select: { token: true },
    });
  }

  if (!latestShare) {
    throw new HttpError(404, 'No active public tearsheet published for this handle');
  }
  return getPublicReportByToken(latestShare.token);
}

// ---------------------------------------------------------------------------
// Mentor Annotation Mode (Owner + Optional Public Mentor Link Annotations)
// ---------------------------------------------------------------------------
export async function listPublicReportAnnotations(token) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
    throw new HttpError(404, 'Report not found');
  }
  let report;
  try {
    report = await prisma.sharedReport.findUnique({
      where: { token },
      select: { id: true, revokedAt: true, expiresAt: true, mentorEnabled: true },
    });
  } catch (err) {
    if (!isMissingTearSheetColumnError(err)) throw err;
    warnMissingTearSheetColumnsOnce();
    report = await prisma.sharedReport.findUnique({
      where: { token },
      select: { id: true, revokedAt: true },
    });
  }
  if (!report || report.revokedAt || (report.expiresAt && new Date(report.expiresAt) < new Date())) {
    throw new HttpError(404, 'Report not found or expired');
  }
  if (!report.mentorEnabled) return { annotations: [], mentorEnabled: false };

  const annotations = await prisma.tradeAnnotation.findMany({
    where: { sharedReportId: report.id },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  return { annotations, mentorEnabled: true };
}

export async function createPublicReportAnnotation(token, payload) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
    throw new HttpError(404, 'Report not found');
  }
  let report;
  try {
    report = await prisma.sharedReport.findUnique({
      where: { token },
      select: { id: true, userId: true, revokedAt: true, expiresAt: true, mentorEnabled: true },
    });
  } catch (err) {
    if (!isMissingTearSheetColumnError(err)) throw err;
    warnMissingTearSheetColumnsOnce();
    report = await prisma.sharedReport.findUnique({
      where: { token },
      select: { id: true, userId: true, revokedAt: true },
    });
  }
  if (!report || report.revokedAt || (report.expiresAt && new Date(report.expiresAt) < new Date())) {
    throw new HttpError(404, 'Report not found or expired');
  }
  if (!report.mentorEnabled) {
    throw new HttpError(403, 'Mentor annotations are disabled for this tearsheet');
  }

  const trade = await prisma.trade.findFirst({
    where: { id: payload.tradeId, account: { userId: report.userId } },
    select: { id: true },
  });
  if (!trade) throw new HttpError(404, 'Trade not found on this report');

  const count = await prisma.tradeAnnotation.count({ where: { sharedReportId: report.id } });
  if (count >= 100) throw new HttpError(400, 'Annotation limit reached for this report');

  return prisma.tradeAnnotation.create({
    data: {
      tradeId: trade.id,
      sharedReportId: report.id,
      authorName: payload.authorName,
      comment: payload.comment,
      pinTimestamp: payload.pinTimestamp || null,
    },
  });
}

export async function listTradeAnnotationsForOwner(userId, tradeId) {
  const trade = await prisma.trade.findFirst({
    where: { id: tradeId, account: { userId } },
    select: { id: true },
  });
  if (!trade) throw new HttpError(404, 'Trade not found');

  return prisma.tradeAnnotation.findMany({
    where: { tradeId },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
}

export async function createTradeAnnotationForOwner(userId, tradeId, payload) {
  const trade = await prisma.trade.findFirst({
    where: { id: tradeId, account: { userId } },
    select: { id: true },
  });
  if (!trade) throw new HttpError(404, 'Trade not found');

  return prisma.tradeAnnotation.create({
    data: {
      tradeId: trade.id,
      userId,
      authorName: payload.authorName,
      comment: payload.comment,
      pinTimestamp: payload.pinTimestamp || null,
    },
  });
}

export async function deleteTradeAnnotationForOwner(userId, annotationId) {
  const row = await prisma.tradeAnnotation.findFirst({
    where: {
      id: annotationId,
      trade: { account: { userId } },
    },
    select: { id: true },
  });
  if (!row) throw new HttpError(404, 'Annotation not found');
  await prisma.tradeAnnotation.delete({ where: { id: annotationId } });
  return { ok: true };
}

