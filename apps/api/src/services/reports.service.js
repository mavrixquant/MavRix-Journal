import crypto from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';

export const VALID_PERIODS = new Set(['all', 'month', '30d', '90d', 'ytd', 'custom']);

export const PERIOD_LABELS = Object.freeze({
  all: 'All Time',
  month: 'This Month',
  '30d': 'Last 30 Days',
  '90d': 'Last 90 Days',
  ytd: 'Year to Date',
  custom: 'Custom Range',
});

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const SESSION_RANGES = [
  { name: 'Asia', start: 1080, end: 120 },
  { name: 'London', start: 120, end: 300 },
  { name: 'NY Pre-Market', start: 300, end: 510 },
  { name: 'NY AM', start: 510, end: 660 },
  { name: 'NY Lunch', start: 660, end: 810 },
  { name: 'NY PM', start: 810, end: 960 },
  { name: 'After Hours', start: 960, end: 1080 },
];

function sanitizePhotoUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return null;
}

export function normalizePeriod(period) {
  return VALID_PERIODS.has(period) ? period : 'all';
}

export function sanitizeDateRange(dateFrom, dateTo) {
  const clean = (v) => (typeof v === 'string' && ISO_DATE_RE.test(v.trim()) ? v.trim() : null);
  let from = clean(dateFrom);
  let to = clean(dateTo);
  if (from && to && from > to) {
    [from, to] = [to, from];
  }
  return { dateFrom: from, dateTo: to };
}

function fmtShortDate(iso) {
  if (!iso || !ISO_DATE_RE.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatPeriodLabel(period, dateFrom, dateTo) {
  if (period === 'custom') {
    if (dateFrom && dateTo) {
      return dateFrom === dateTo
        ? fmtShortDate(dateFrom)
        : `${fmtShortDate(dateFrom)} – ${fmtShortDate(dateTo)}`;
    }
    if (dateFrom) return `From ${fmtShortDate(dateFrom)}`;
    if (dateTo) return `Through ${fmtShortDate(dateTo)}`;
    return 'Custom Range';
  }
  return PERIOD_LABELS[period] || 'All Time';
}

function parseMinutes(hhmm) {
  if (typeof hhmm !== 'string' || !hhmm.includes(':')) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function durationMinutes(entryTime, exitTime) {
  if (!entryTime || !exitTime) return 0;
  const eMin = parseMinutes(entryTime);
  const xMin = parseMinutes(exitTime);
  let d = xMin - eMin;
  if (d < 0) d += 24 * 60;
  return d;
}

function sessionOf(entryTime) {
  const min = parseMinutes(entryTime);
  for (const r of SESSION_RANGES) {
    if (r.start > r.end) {
      if (min >= r.start || min < r.end) return r.name;
    } else if (min >= r.start && min < r.end) {
      return r.name;
    }
  }
  return 'Asia';
}

function netPnlOf(trade) {
  const gross = Number(trade?.pnl) || 0;
  const rawComm = Number(trade?.commission);
  const comm = Number.isFinite(rawComm) && rawComm > 0 ? rawComm : 0;
  return +(gross - comm).toFixed(2);
}

function periodCutoffDate(period, now = new Date()) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const pad = (n) => String(n).padStart(2, '0');

  if (period === 'month') {
    return `${y}-${pad(m + 1)}-01`;
  }
  if (period === 'ytd') {
    return `${y}-01-01`;
  }
  if (period === '30d' || period === '90d') {
    const days = period === '30d' ? 30 : 90;
    const cutoff = new Date(Date.UTC(y, m, d - days));
    return `${cutoff.getUTCFullYear()}-${pad(cutoff.getUTCMonth() + 1)}-${pad(cutoff.getUTCDate())}`;
  }
  return null;
}

function computeGradeAndScore({
  tradeCount,
  winRate,
  profitFactor,
  expectancyPct,
  maxDrawdownPct,
  netPct,
}) {
  if (!tradeCount) {
    return { score: null, grade: '—', summary: 'No executed trades in this period yet.' };
  }

  const wrScore = Math.min(28, Math.max(0, (winRate / 70) * 28));
  const finitePf = profitFactor === Infinity ? 3.5 : Math.min(3.5, Math.max(0, profitFactor || 0));
  const pfScore = Math.min(32, (finitePf / 2.5) * 32);
  const retScore =
    netPct != null
      ? Math.min(22, Math.max(0, ((netPct + 5) / 25) * 22))
      : expectancyPct != null
        ? Math.min(22, Math.max(0, ((expectancyPct + 0.5) / 2.5) * 22))
        : 12;
  const ddPenalty = maxDrawdownPct != null ? Math.min(18, Math.abs(maxDrawdownPct) * 0.75) : 5;
  const ddScore = Math.max(0, 18 - ddPenalty);
  const sampleFactor = tradeCount < 10 ? 0.85 : 1;

  const raw = Math.round(Math.min(99, Math.max(20, (wrScore + pfScore + retScore + ddScore) * sampleFactor)));

  let grade;
  if (raw >= 90) grade = 'A+';
  else if (raw >= 82) grade = 'A';
  else if (raw >= 74) grade = 'B+';
  else if (raw >= 64) grade = 'B';
  else if (raw >= 52) grade = 'C+';
  else if (raw >= 40) grade = 'C';
  else grade = 'D';

  const summary =
    raw >= 82
      ? 'High-discipline edge with strong profit factor and controlled drawdown.'
      : raw >= 64
        ? 'Positive expectancy profile with steady execution consistency.'
        : 'Developing sample — monitor risk sizing and setup selectivity.';

  return { score: raw, grade, summary };
}

function downsampleCurve(points, maxPoints = 120) {
  if (points.length <= maxPoints) return points;
  const out = [points[0]];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i += 1) {
    out.push(points[Math.round(i * step)]);
  }
  out.push(points[points.length - 1]);
  return out;
}

const MAX_PUBLIC_TRADES = 500;

export function buildReportCardPayload({
  user,
  account = null,
  accounts = [],
  trades = [],
  period = 'all',
  dateFrom = null,
  dateTo = null,
  hideAmounts = false,
  showAccountName = true,
  includeTrades = false,
  title = '',
  now = new Date(),
}) {
  const requestedPeriod = normalizePeriod(period);
  const range =
    requestedPeriod === 'custom'
      ? sanitizeDateRange(dateFrom, dateTo)
      : { dateFrom: null, dateTo: null };
  const safePeriod =
    requestedPeriod === 'custom' && !range.dateFrom && !range.dateTo ? 'all' : requestedPeriod;
  const cutoff = safePeriod === 'custom' ? null : periodCutoffDate(safePeriod, now);

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
  const trader = {
    displayName: fullName || user?.username || 'Trader',
    firstName: user?.firstName || null,
    lastName: user?.lastName || null,
    username: user?.username || null,
    photoUrl: sanitizePhotoUrl(user?.photoUrl),
  };

  const scopeAccounts = account ? [account] : accounts;
  const startingBalance = scopeAccounts.reduce((s, a) => {
    const b = Number(a?.balance);
    return s + (Number.isFinite(b) && b > 0 ? b : 0);
  }, 0);
  const baseCap = startingBalance > 0 ? startingBalance : 0;

  const filtered = trades
    .filter((t) => {
      const dateStr = typeof t.date === 'string' ? t.date.slice(0, 10) : '';
      if (!dateStr) return false;
      if (safePeriod === 'custom') {
        if (range.dateFrom && dateStr < range.dateFrom) return false;
        if (range.dateTo && dateStr > range.dateTo) return false;
        return true;
      }
      if (cutoff && dateStr < cutoff) return false;
      return true;
    })
    .sort((a, b) => {
      const d = String(a.date || '').localeCompare(String(b.date || ''));
      if (d !== 0) return d;
      return parseMinutes(a.entryTime) - parseMinutes(b.entryTime);
    });

  let netPnl = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let cum = 0;
  let peak = 0;
  let maxDD = 0;
  let bestWinStreak = 0;
  let worstLossStreak = 0;
  let runStreak = 0;
  let runType = null;
  let totalDuration = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  let bestTradePnl = null;
  let worstTradePnl = null;

  const equityRaw = [];
  const monthMap = new Map();
  const symbolMap = new Map();
  const sessionMap = new Map();
  const form = [];
  const rawTradeRows = includeTrades ? [] : null;

  for (let i = 0; i < filtered.length; i += 1) {
    const t = filtered[i];
    const net = netPnlOf(t);
    const dateStr = String(t.date).slice(0, 10);

    netPnl += net;
    cum += net;
    if (cum > peak) peak = cum;
    const dd = cum - peak;
    if (dd < maxDD) maxDD = dd;

    if (bestTradePnl === null || net > bestTradePnl) bestTradePnl = net;
    if (worstTradePnl === null || net < worstTradePnl) worstTradePnl = net;

    if (net > 0) {
      wins += 1;
      grossProfit += net;
      runStreak = runType === 'win' ? runStreak + 1 : 1;
      runType = 'win';
      bestWinStreak = Math.max(bestWinStreak, runStreak);
      form.push('W');
    } else if (net < 0) {
      losses += 1;
      grossLoss += Math.abs(net);
      runStreak = runType === 'loss' ? runStreak + 1 : 1;
      runType = 'loss';
      worstLossStreak = Math.max(worstLossStreak, runStreak);
      form.push('L');
    } else {
      breakeven += 1;
      form.push('B');
    }

    totalDuration += durationMinutes(t.entryTime, t.exitTime);
    if (Number.isInteger(t.executionScore)) {
      scoreSum += t.executionScore;
      scoreCount += 1;
    }

    const pct = baseCap > 0 ? +((cum / baseCap) * 100).toFixed(2) : null;
    equityRaw.push({
      i: i + 1,
      date: dateStr,
      pct,
      pnl: hideAmounts ? null : +cum.toFixed(2),
    });

    const mKey = dateStr.slice(0, 7);
    if (!monthMap.has(mKey)) {
      monthMap.set(mKey, { month: mKey, trades: 0, wins: 0, net: 0 });
    }
    const mRow = monthMap.get(mKey);
    mRow.trades += 1;
    if (net > 0) mRow.wins += 1;
    mRow.net += net;

    const sym = String(t.symbol || 'Unspecified').trim().toUpperCase() || 'UNSPECIFIED';
    if (!symbolMap.has(sym)) {
      symbolMap.set(sym, { symbol: sym, trades: 0, wins: 0, net: 0 });
    }
    const sRow = symbolMap.get(sym);
    sRow.trades += 1;
    if (net > 0) sRow.wins += 1;
    sRow.net += net;

    const sess = sessionOf(t.entryTime);
    if (!sessionMap.has(sess)) {
      sessionMap.set(sess, { session: sess, trades: 0, wins: 0, net: 0 });
    }
    const ssRow = sessionMap.get(sess);
    ssRow.trades += 1;
    if (net > 0) ssRow.wins += 1;
    ssRow.net += net;

    if (rawTradeRows) {
      const outcome = net > 0 ? 'W' : net < 0 ? 'L' : 'B';
      const dur = durationMinutes(t.entryTime, t.exitTime);
      const stratName =
        typeof t.strategy?.name === 'string' && t.strategy.name.trim()
          ? t.strategy.name.trim()
          : typeof t.strategyName === 'string' && t.strategyName.trim()
            ? t.strategyName.trim()
            : null;
      const dir =
        typeof t.direction === 'string' && t.direction.trim()
          ? t.direction.trim()
          : null;

      rawTradeRows.push({
        index: i + 1,
        date: dateStr,
        entryTime: typeof t.entryTime === 'string' && t.entryTime ? t.entryTime : null,
        exitTime: typeof t.exitTime === 'string' && t.exitTime ? t.exitTime : null,
        durationMinutes: dur,
        symbol: sym,
        direction: dir,
        strategyName: stratName,
        session: sess,
        outcome,
        netPnl: hideAmounts ? null : net,
        netPct: baseCap > 0 ? +((net / baseCap) * 100).toFixed(2) : null,
        executionScore: Number.isInteger(t.executionScore) ? t.executionScore : null,
      });
    }
  }

  const tradeCount = filtered.length;
  const winRate = tradeCount ? +((wins / tradeCount) * 100).toFixed(1) : 0;
  const profitFactor =
    grossLoss > 0 ? +(grossProfit / grossLoss).toFixed(2) : grossProfit > 0 ? null : 0;
  const avgWinVal = wins > 0 ? grossProfit / wins : 0;
  const avgLossVal = losses > 0 ? -(grossLoss / losses) : 0;
  const payoffRatio =
    avgLossVal !== 0 ? +(avgWinVal / Math.abs(avgLossVal)).toFixed(2) : avgWinVal > 0 ? null : 0;
  const expectancyVal = tradeCount > 0 ? netPnl / tradeCount : 0;

  const netPct = baseCap > 0 ? +((netPnl / baseCap) * 100).toFixed(2) : null;
  const expectancyPct = baseCap > 0 ? +((expectancyVal / baseCap) * 100).toFixed(2) : null;
  const maxDrawdownPct = baseCap > 0 ? +((maxDD / baseCap) * 100).toFixed(2) : null;

  const { score, grade, summary } = computeGradeAndScore({
    tradeCount,
    winRate,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0,
    expectancyPct,
    maxDrawdownPct,
    netPct,
  });

  const monthlyReturns = [...monthMap.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-12)
    .map((m) => ({
      month: m.month,
      trades: m.trades,
      wins: m.wins,
      winRate: m.trades ? +((m.wins / m.trades) * 100).toFixed(1) : 0,
      netPnl: hideAmounts ? null : +m.net.toFixed(2),
      netPct: baseCap > 0 ? +((m.net / baseCap) * 100).toFixed(2) : null,
    }));

  const topSymbols = [...symbolMap.values()]
    .sort((a, b) => b.net - a.net || b.trades - a.trades)
    .slice(0, 6)
    .map((s) => ({
      symbol: s.symbol,
      trades: s.trades,
      wins: s.wins,
      winRate: s.trades ? +((s.wins / s.trades) * 100).toFixed(1) : 0,
      netPnl: hideAmounts ? null : +s.net.toFixed(2),
      netPct: baseCap > 0 ? +((s.net / baseCap) * 100).toFixed(2) : null,
    }));

  const sessionBreakdown = [...sessionMap.values()]
    .sort((a, b) => b.trades - a.trades)
    .map((s) => ({
      session: s.session,
      trades: s.trades,
      wins: s.wins,
      winRate: s.trades ? +((s.wins / s.trades) * 100).toFixed(1) : 0,
      netPnl: hideAmounts ? null : +s.net.toFixed(2),
      netPct: baseCap > 0 ? +((s.net / baseCap) * 100).toFixed(2) : null,
    }));

  const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 80) : '';
  const accountLabel = account
    ? showAccountName
      ? account.name
      : `${account.type} Portfolio`
    : showAccountName
      ? 'Live & Demo Portfolio'
      : 'Verified Portfolio';

  const includedTrades = rawTradeRows
    ? rawTradeRows.slice(-MAX_PUBLIC_TRADES)
    : [];

  return {
    trader,
    meta: {
      title: cleanTitle || 'Trading Report Card',
      period: safePeriod,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
      periodLabel: formatPeriodLabel(safePeriod, range.dateFrom, range.dateTo),
      accountName: accountLabel,
      accountType: account?.type || (scopeAccounts.length === 1 ? scopeAccounts[0].type : 'Portfolio'),
      currency: account?.currency || scopeAccounts[0]?.currency || 'USD',
      hideAmounts: !!hideAmounts,
      showAccountName: !!showAccountName,
      includeTrades: !!includeTrades,
      totalTradesIncluded: includedTrades.length,
      tradesTruncated: Boolean(includeTrades && filtered.length > MAX_PUBLIC_TRADES),
      firstTradeDate: filtered[0]?.date ? String(filtered[0].date).slice(0, 10) : null,
      lastTradeDate: filtered[filtered.length - 1]?.date
        ? String(filtered[filtered.length - 1].date).slice(0, 10)
        : null,
      generatedAt: now.toISOString(),
    },
    metrics: {
      tradeCount,
      wins,
      losses,
      breakeven,
      winRate,
      profitFactor,
      isInfinitePF: grossLoss === 0 && grossProfit > 0,
      payoffRatio,
      netPnl: hideAmounts ? null : +netPnl.toFixed(2),
      netPct,
      grossProfit: hideAmounts ? null : +grossProfit.toFixed(2),
      grossLoss: hideAmounts ? null : +(-grossLoss).toFixed(2),
      avgWin: hideAmounts ? null : +avgWinVal.toFixed(2),
      avgLoss: hideAmounts ? null : +avgLossVal.toFixed(2),
      expectancy: hideAmounts ? null : +expectancyVal.toFixed(2),
      expectancyPct,
      maxDrawdown: hideAmounts ? null : +maxDD.toFixed(2),
      maxDrawdownPct,
      bestTradePnl: hideAmounts ? null : bestTradePnl != null ? +bestTradePnl.toFixed(2) : null,
      worstTradePnl: hideAmounts ? null : worstTradePnl != null ? +worstTradePnl.toFixed(2) : null,
      bestWinStreak,
      worstLossStreak,
      currentStreak: { type: runType, count: runStreak },
      avgHoldMinutes: tradeCount > 0 ? Math.round(totalDuration / tradeCount) : 0,
      avgExecutionScore: scoreCount > 0 ? +(scoreSum / scoreCount).toFixed(2) : null,
      startingBalance: hideAmounts ? null : baseCap > 0 ? +baseCap.toFixed(2) : null,
      score,
      grade,
      summary,
    },
    equityCurve: downsampleCurve(equityRaw),
    monthlyReturns,
    topSymbols,
    sessionBreakdown,
    recentForm: form.slice(-14),
    trades: includedTrades,
  };
}

async function loadOwnerScope(userId, accountId) {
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
        select: {
          date: true,
          entryTime: true,
          exitTime: true,
          symbol: true,
          direction: true,
          pnl: true,
          commission: true,
          executionScore: true,
          strategy: { select: { name: true } },
        },
        orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
      })
    : [];

  return { user, account, accounts, trades };
}

export async function getPreviewReport(userId, opts = {}) {
  const requestedPeriod = normalizePeriod(opts.period);
  const { dateFrom, dateTo } =
    requestedPeriod === 'custom'
      ? sanitizeDateRange(opts.dateFrom, opts.dateTo)
      : { dateFrom: null, dateTo: null };
  const period = requestedPeriod === 'custom' && !dateFrom && !dateTo ? 'all' : requestedPeriod;
  const hideAmounts = Boolean(opts.hideAmounts);
  const showAccountName = opts.showAccountName !== false;
  const includeTrades = Boolean(opts.includeTrades);
  const title = typeof opts.title === 'string' ? opts.title : '';
  const accountId = opts.accountId || null;

  const { user, account, accounts, trades } = await loadOwnerScope(userId, accountId);
  return buildReportCardPayload({
    user,
    account,
    accounts,
    trades,
    period,
    dateFrom,
    dateTo,
    hideAmounts,
    showAccountName,
    includeTrades,
    title,
  });
}

function serializeShareRow(row) {
  return {
    id: row.id,
    token: row.token,
    accountId: row.accountId,
    title: row.title || 'Trading Report Card',
    period: row.period,
    dateFrom: row.dateFrom || null,
    dateTo: row.dateTo || null,
    hideAmounts: !!row.hideAmounts,
    showAccountName: !!row.showAccountName,
    includeTrades: !!row.includeTrades,
    viewCount: row.viewCount ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    account: row.account
      ? { id: row.account.id, name: row.account.name, type: row.account.type }
      : null,
  };
}

export async function createShareLink(userId, opts = {}) {
  const requestedPeriod = normalizePeriod(opts.period);
  const { dateFrom, dateTo } =
    requestedPeriod === 'custom'
      ? sanitizeDateRange(opts.dateFrom, opts.dateTo)
      : { dateFrom: null, dateTo: null };
  const period = requestedPeriod === 'custom' && !dateFrom && !dateTo ? 'all' : requestedPeriod;
  const hideAmounts = Boolean(opts.hideAmounts);
  const showAccountName = opts.showAccountName !== false;
  const includeTrades = Boolean(opts.includeTrades);
  const title = typeof opts.title === 'string' ? opts.title.trim().slice(0, 80) : '';
  const accountId = opts.accountId || null;

  const { user, account, accounts, trades } = await loadOwnerScope(userId, accountId);
  const report = buildReportCardPayload({
    user,
    account,
    accounts,
    trades,
    period,
    dateFrom,
    dateTo,
    hideAmounts,
    showAccountName,
    includeTrades,
    title,
  });

  const token = crypto.randomBytes(24).toString('base64url');

  const created = await prisma.sharedReport.create({
    data: {
      token,
      userId,
      accountId: account ? account.id : null,
      title: report.meta.title,
      period,
      dateFrom,
      dateTo,
      hideAmounts,
      showAccountName,
      includeTrades,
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
    take: 25,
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

  let report;
  try {
    let accounts = [];
    let account = null;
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
      const trades = await prisma.trade.findMany({
        where: { accountId: { in: accountIds } },
        select: {
          date: true,
          entryTime: true,
          exitTime: true,
          symbol: true,
          direction: true,
          pnl: true,
          commission: true,
          executionScore: true,
          strategy: { select: { name: true } },
        },
        orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
      });

      report = buildReportCardPayload({
        user: record.user,
        account,
        accounts,
        trades,
        period: record.period,
        dateFrom: record.dateFrom || record.snapshot?.meta?.dateFrom || null,
        dateTo: record.dateTo || record.snapshot?.meta?.dateTo || null,
        hideAmounts: record.hideAmounts,
        showAccountName: record.showAccountName,
        includeTrades: Boolean(record.includeTrades),
        title: record.title,
      });
    }
  } catch {
    report = null;
  }

  if (!report && record.snapshot && typeof record.snapshot === 'object') {
    const snap = record.snapshot;
    const fullName = [record.user.firstName, record.user.lastName].filter(Boolean).join(' ').trim();
    report = {
      ...snap,
      trader: {
        displayName: fullName || record.user.username || snap.trader?.displayName || 'Trader',
        firstName: record.user.firstName || null,
        lastName: record.user.lastName || null,
        username: record.user.username || null,
        photoUrl: sanitizePhotoUrl(record.user.photoUrl) || snap.trader?.photoUrl || null,
      },
    };
  }

  if (!report) {
    throw new HttpError(404, 'Report card not found');
  }

  // Increment view counter cleanly without failing the response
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
        createdAt: record.createdAt,
        viewCount: (record.viewCount ?? 0) + 1,
      },
    },
  };
}
