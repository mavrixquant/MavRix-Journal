import {
  computeRealizedR,
  computePlaybookAdherence,
  getBehaviorTagMeta,
} from './constants.js';

export const VALID_SHARE_TYPES = new Set(['performance', 'trades', 'trade']);
export const VALID_PERIODS = new Set(['all', 'month', '30d', '90d', 'ytd', 'custom']);

export const PERIOD_LABELS = Object.freeze({
  all: 'All Time',
  month: 'This Month',
  '30d': 'Last 30 Days',
  '90d': 'Last 90 Days',
  ytd: 'Year to Date',
  custom: 'Custom Range',
});

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PUBLIC_TRADES = 500;

const SESSION_RANGES = [
  { name: 'Asia', start: 1080, end: 120 },
  { name: 'London', start: 120, end: 300 },
  { name: 'NY Pre-Market', start: 300, end: 510 },
  { name: 'NY AM', start: 510, end: 660 },
  { name: 'NY Lunch', start: 660, end: 810 },
  { name: 'NY PM', start: 810, end: 960 },
  { name: 'After Hours', start: 960, end: 1080 },
];

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_DAILY_CALENDAR_DAYS = 730;

function weekdayOfIso(iso) {
  if (!ISO_DATE_RE.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(dt.getTime()) ? null : dt.getUTCDay();
}

export function sanitizeReportPhotoUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return null;
}

export function normalizeShareType(shareType) {
  return VALID_SHARE_TYPES.has(shareType) ? shareType : 'performance';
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

function entryTimeOf(trade) {
  return typeof trade?.entryTime === 'string' && trade.entryTime
    ? trade.entryTime
    : typeof trade?.entry === 'string' && trade.entry
      ? trade.entry
      : null;
}

function exitTimeOf(trade) {
  return typeof trade?.exitTime === 'string' && trade.exitTime
    ? trade.exitTime
    : typeof trade?.exit === 'string' && trade.exit
      ? trade.exit
      : null;
}

function directionOf(trade) {
  const raw = trade?.direction ?? trade?.dir;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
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

export function computeGradeAndScore({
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

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function buildSanitizedTradeRow(t, { index, baseCap, hideAmounts, includeNotes, userTagMap }) {
  const net = netPnlOf(t);
  const dateStr = String(t.date || '').slice(0, 10);
  const entryTime = entryTimeOf(t);
  const exitTime = exitTimeOf(t);
  const dur = durationMinutes(entryTime, exitTime);
  const sess = sessionOf(entryTime);
  const sym = String(t.symbol || 'Unspecified').trim().toUpperCase() || 'UNSPECIFIED';
  const dir = directionOf(t);
  const stratName =
    typeof t.strategy?.name === 'string' && t.strategy.name.trim()
      ? t.strategy.name.trim()
      : typeof t.strategyName === 'string' && t.strategyName.trim()
        ? t.strategyName.trim()
        : null;

  const adherence = t.strategy ? computePlaybookAdherence(t.strategy, t.playbookChecks) : null;
  const realizedR = computeRealizedR(t);

  const behaviorTagLabels = Array.isArray(t.behaviorTags)
    ? t.behaviorTags
        .map((id) => getBehaviorTagMeta(id)?.label || null)
        .filter(Boolean)
    : [];

  const customTagNames = Array.isArray(t.customTagIds) && userTagMap
    ? t.customTagIds
        .map((id) => (typeof userTagMap[id] === 'string' ? userTagMap[id] : userTagMap[id]?.name || null))
        .filter(Boolean)
    : [];

  const notes =
    includeNotes && typeof t.notes === 'string' && t.notes.trim()
      ? t.notes.trim().slice(0, 2000)
      : null;

  return {
    index,
    date: dateStr,
    entryTime,
    exitTime,
    durationMinutes: dur,
    symbol: sym,
    direction: dir,
    strategyName: stratName,
    session: sess,
    outcome: net > 0 ? 'W' : net < 0 ? 'L' : 'B',
    netPnl: hideAmounts ? null : net,
    netPct: baseCap > 0 ? +((net / baseCap) * 100).toFixed(2) : null,
    realizedR: realizedR != null && Number.isFinite(realizedR) ? +realizedR.toFixed(2) : null,
    executionScore: Number.isInteger(t.executionScore) ? t.executionScore : null,
    adherencePct: adherence?.pct ?? null,
    adherenceSummary: adherence && adherence.total > 0 ? `${adherence.checked}/${adherence.total}` : null,
    entryPrice: numOrNull(t.entryPrice),
    exitPrice: numOrNull(t.exitPrice),
    stopLoss: numOrNull(t.stopLoss),
    takeProfit: numOrNull(t.takeProfit),
    quantity: numOrNull(t.quantity),
    behaviorTags: behaviorTagLabels,
    customTags: customTagNames,
    ...(notes ? { notes } : {}),
  };
}

export function buildReportCardPayload({
  user,
  account = null,
  accounts = [],
  trades = [],
  userTagMap = null,
  shareType = 'performance',
  period = 'all',
  dateFrom = null,
  dateTo = null,
  tradeIds = null,
  hideAmounts = false,
  showAccountName = true,
  includeTrades = false,
  includeNotes = false,
  includeCalendar = true,
  includeEquityCurve = true,
  includeBreakdowns = true,
  snapshotOnly = false,
  title = '',
  now = new Date(),
}) {
  const safeShareType = normalizeShareType(shareType);
  const requestedPeriod = normalizePeriod(period);
  const range =
    safeShareType === 'performance' && requestedPeriod === 'custom'
      ? sanitizeDateRange(dateFrom, dateTo)
      : { dateFrom: null, dateTo: null };
  const safePeriod =
    safeShareType === 'performance' && requestedPeriod === 'custom' && !range.dateFrom && !range.dateTo
      ? 'all'
      : requestedPeriod;
  const cutoff = safeShareType === 'performance' && safePeriod !== 'custom'
    ? periodCutoffDate(safePeriod, now)
    : null;

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
  const displayName =
    (typeof user?.displayName === 'string' && user.displayName.trim()) ||
    fullName ||
    user?.username ||
    'Trader';
  const trader = {
    displayName,
    firstName: user?.firstName || null,
    lastName: user?.lastName || null,
    username: user?.username || null,
    photoUrl: sanitizeReportPhotoUrl(user?.photoUrl || user?.photoURL),
  };

  const scopeAccounts = account ? [account] : (accounts || []);
  const startingBalance = scopeAccounts.reduce((s, a) => {
    const b = Number(a?.balance);
    return s + (Number.isFinite(b) && b > 0 ? b : 0);
  }, 0);
  const baseCap = startingBalance > 0 ? startingBalance : 0;

  const selectedIdSet = Array.isArray(tradeIds) && tradeIds.length > 0 ? new Set(tradeIds) : null;

  const filtered = (trades || [])
    .filter((t) => {
      const dateStr = typeof t.date === 'string' ? t.date.slice(0, 10) : '';
      if (!dateStr) return false;
      if (safeShareType === 'trade' || safeShareType === 'trades') {
        if (selectedIdSet) return selectedIdSet.has(t.id);
        return true;
      }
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
      return parseMinutes(entryTimeOf(a)) - parseMinutes(entryTimeOf(b));
    });

  const effectiveIncludeTrades =
    safeShareType === 'trades' ? true : safeShareType === 'trade' ? false : !!includeTrades;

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
  const dayMap = new Map();
  const strategyMap = new Map();
  const weekdayMap = new Map();
  const symbolMap = new Map();
  const sessionMap = new Map();
  const form = [];
  const rawTradeRows = effectiveIncludeTrades ? [] : null;
  let singleTradeRow = null;

  for (let i = 0; i < filtered.length; i += 1) {
    const t = filtered[i];
    const net = netPnlOf(t);
    const dateStr = String(t.date).slice(0, 10);
    const entryTime = entryTimeOf(t);
    const exitTime = exitTimeOf(t);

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

    totalDuration += durationMinutes(entryTime, exitTime);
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

    const sess = sessionOf(entryTime);
    if (!sessionMap.has(sess)) {
      sessionMap.set(sess, { session: sess, trades: 0, wins: 0, net: 0 });
    }
    const ssRow = sessionMap.get(sess);
    ssRow.trades += 1;
    if (net > 0) ssRow.wins += 1;
    ssRow.net += net;

    if (!dayMap.has(dateStr)) {
      dayMap.set(dateStr, {
        date: dateStr,
        trades: 0,
        wins: 0,
        losses: 0,
        breakeven: 0,
        net: 0,
        symbols: new Set(),
      });
    }
    const dRow = dayMap.get(dateStr);
    dRow.trades += 1;
    if (net > 0) dRow.wins += 1;
    else if (net < 0) dRow.losses += 1;
    else dRow.breakeven += 1;
    dRow.net += net;
    if (sym && sym !== 'UNSPECIFIED') dRow.symbols.add(sym);

    const stratLabel =
      typeof t.strategy?.name === 'string' && t.strategy.name.trim()
        ? t.strategy.name.trim()
        : typeof t.strategyName === 'string' && t.strategyName.trim()
          ? t.strategyName.trim()
          : 'Untagged';
    if (!strategyMap.has(stratLabel)) {
      strategyMap.set(stratLabel, { strategy: stratLabel, trades: 0, wins: 0, net: 0 });
    }
    const stRow = strategyMap.get(stratLabel);
    stRow.trades += 1;
    if (net > 0) stRow.wins += 1;
    stRow.net += net;

    const wd = weekdayOfIso(dateStr);
    if (wd !== null) {
      if (!weekdayMap.has(wd)) {
        weekdayMap.set(wd, {
          index: wd,
          day: WEEKDAY_NAMES[wd],
          trades: 0,
          wins: 0,
          net: 0,
        });
      }
      const wRow = weekdayMap.get(wd);
      wRow.trades += 1;
      if (net > 0) wRow.wins += 1;
      wRow.net += net;
    }

    if (rawTradeRows) {
      rawTradeRows.push(
        buildSanitizedTradeRow(t, {
          index: i + 1,
          baseCap,
          hideAmounts: !!hideAmounts,
          includeNotes: !!includeNotes,
          userTagMap,
        })
      );
    }

    if (safeShareType === 'trade' && i === 0) {
      singleTradeRow = buildSanitizedTradeRow(t, {
        index: 1,
        baseCap,
        hideAmounts: !!hideAmounts,
        includeNotes: !!includeNotes,
        userTagMap,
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

  const dailyReturns = [...dayMap.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_DAILY_CALENDAR_DAYS)
    .map((d) => ({
      date: d.date,
      trades: d.trades,
      wins: d.wins,
      losses: d.losses,
      breakeven: d.breakeven,
      winRate: d.trades ? +((d.wins / d.trades) * 100).toFixed(1) : 0,
      netPnl: hideAmounts ? null : +d.net.toFixed(2),
      netPct: baseCap > 0 ? +((d.net / baseCap) * 100).toFixed(2) : null,
      symbols: [...d.symbols].slice(0, 5),
    }));

  const strategyBreakdown = [...strategyMap.values()]
    .sort((a, b) => b.net - a.net || b.trades - a.trades)
    .slice(0, 6)
    .map((s) => ({
      strategy: s.strategy,
      trades: s.trades,
      wins: s.wins,
      winRate: s.trades ? +((s.wins / s.trades) * 100).toFixed(1) : 0,
      netPnl: hideAmounts ? null : +s.net.toFixed(2),
      netPct: baseCap > 0 ? +((s.net / baseCap) * 100).toFixed(2) : null,
    }));

  const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
  const dayOfWeekBreakdown = weekdayOrder
    .filter((idx) => weekdayMap.has(idx))
    .map((idx) => {
      const w = weekdayMap.get(idx);
      return {
        index: w.index,
        day: w.day,
        trades: w.trades,
        wins: w.wins,
        winRate: w.trades ? +((w.wins / w.trades) * 100).toFixed(1) : 0,
        netPnl: hideAmounts ? null : +w.net.toFixed(2),
        netPct: baseCap > 0 ? +((w.net / baseCap) * 100).toFixed(2) : null,
      };
    });

  const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 80) : '';
  const defaultTitle =
    safeShareType === 'trade'
      ? singleTradeRow
        ? `${singleTradeRow.symbol}${singleTradeRow.direction ? ` · ${singleTradeRow.direction}` : ''} Trade Breakdown`
        : 'Shared Trade Breakdown'
      : safeShareType === 'trades'
        ? `${tradeCount} Selected ${tradeCount === 1 ? 'Trade' : 'Trades'} Report`
        : 'Trading Report Card';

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

  const periodLabel =
    safeShareType === 'trade'
      ? singleTradeRow?.date
        ? fmtShortDate(singleTradeRow.date)
        : 'Single Trade'
      : safeShareType === 'trades'
        ? `${tradeCount} Selected ${tradeCount === 1 ? 'Trade' : 'Trades'}`
        : formatPeriodLabel(safePeriod, range.dateFrom, range.dateTo);

  return {
    trader,
    meta: {
      title: cleanTitle || defaultTitle,
      shareType: safeShareType,
      period: safePeriod,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
      periodLabel,
      accountName: accountLabel,
      accountType: account?.type || (scopeAccounts.length === 1 ? scopeAccounts[0].type : 'Portfolio'),
      currency: account?.currency || scopeAccounts[0]?.currency || 'USD',
      hideAmounts: !!hideAmounts,
      showAccountName: !!showAccountName,
      includeTrades: effectiveIncludeTrades,
      includeNotes: !!includeNotes,
      includeCalendar: includeCalendar !== false,
      includeEquityCurve: includeEquityCurve !== false,
      includeBreakdowns: includeBreakdowns !== false,
      snapshotOnly: !!snapshotOnly,
      totalTradesIncluded: includedTrades.length,
      tradesTruncated: Boolean(effectiveIncludeTrades && filtered.length > MAX_PUBLIC_TRADES),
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
    singleTrade: singleTradeRow,
    equityCurve: downsampleCurve(equityRaw),
    dailyReturns,
    monthlyReturns,
    topSymbols,
    strategyBreakdown,
    sessionBreakdown,
    dayOfWeekBreakdown,
    recentForm: form.slice(-14),
    trades: includedTrades,
  };
}
