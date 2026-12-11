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
  strategy: { select: { name: true, playbook: true } },
};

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

  return buildReportCardPayload({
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
    snapshotOnly: cfg.snapshotOnly,
    title: cfg.title,
  });
}

function serializeShareRow(row) {
  const tradeIds = Array.isArray(row.tradeIds) ? row.tradeIds : [];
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
    snapshotOnly: cfg.snapshotOnly,
    title: cfg.title,
  });

  const token = crypto.randomBytes(24).toString('base64url');

  const created = await prisma.sharedReport.create({
    data: {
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
      snapshot: report,
    },
    include: {
      account: { select: { id: true, name: true, type: true } },
    },
  });

  return {
    share: serializeShareRow(created),
    report,
  };
}

export async function listUserShares(userId) {
  const rows = await prisma.sharedReport.findMany({
    where: { userId, revokedAt: null },
    include: {
      account: { select: { id: true, name: true, type: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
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

  const record = await prisma.sharedReport.findUnique({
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

  if (!record || record.revokedAt || !record.user || record.user.isBanned) {
    throw new HttpError(404, 'Report card not found or link has been revoked');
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
          snapshotOnly: Boolean(record.snapshotOnly),
          title: record.title,
        });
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

  return {
    report: {
      ...report,
      share: {
        token: record.token,
        shareType,
        createdAt: record.createdAt,
        viewCount: (record.viewCount ?? 0) + 1,
      },
    },
  };
}
