// ============================================================================
// Pro Trader Risk Engine, Portfolio Consolidation, Execution Metrics & Cash ROI
// Shared pure calculations for both @mavrix/api and @mavrix/web.
// ============================================================================

export const PORTFOLIO_ALL_LIVE_ID = '__ALL_LIVE__';
export const PORTFOLIO_ALL_DEMO_ID = '__ALL_DEMO__';

export function isPortfolioAccountId(accountId) {
  return accountId === PORTFOLIO_ALL_LIVE_ID || accountId === PORTFOLIO_ALL_DEMO_ID;
}

export function getPortfolioAccountType(accountId) {
  if (accountId === PORTFOLIO_ALL_LIVE_ID) return 'Live';
  if (accountId === PORTFOLIO_ALL_DEMO_ID) return 'Demo';
  return null;
}

export const DRAWDOWN_TYPES = ['static', 'eod_trailing', 'intraday_trailing'];

export const ATTACHMENT_TAGS = ['setup', 'entry', 'exit', 'outcome', 'context'];

export const CASH_EVENT_TYPES = [
  'eval_fee',
  'reset_fee',
  'payout',
  'deposit',
  'withdrawal',
  'fee_refund',
];

export const DEFAULT_RISK_PROFILE = {
  enabled: false,
  firmLabel: '',
  planName: '',
  drawdownType: 'static',
  maxDrawdownAmount: null,
  dailyLossLimit: null,
  profitTarget: null,
  consistencyMaxDayPct: null,
  maxTradesPerDay: null,
  tiltLossStreak: 3,
  warningThresholdPct: 75,
};

const toNum = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export function normalizeRiskProfile(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_RISK_PROFILE };
  const ddType = DRAWDOWN_TYPES.includes(raw.drawdownType) ? raw.drawdownType : 'static';
  const warnRaw = toNum(raw.warningThresholdPct);
  const tiltRaw = toNum(raw.tiltLossStreak);
  const maxTradesRaw = toNum(raw.maxTradesPerDay);
  const consistencyRaw = toNum(raw.consistencyMaxDayPct);

  return {
    enabled: Boolean(raw.enabled),
    firmLabel: String(raw.firmLabel || '').trim().slice(0, 80),
    planName: String(raw.planName || '').trim().slice(0, 80),
    drawdownType: ddType,
    maxDrawdownAmount: toNum(raw.maxDrawdownAmount),
    dailyLossLimit: toNum(raw.dailyLossLimit),
    profitTarget: toNum(raw.profitTarget),
    consistencyMaxDayPct: consistencyRaw && consistencyRaw > 0 && consistencyRaw <= 100 ? consistencyRaw : null,
    maxTradesPerDay: maxTradesRaw && maxTradesRaw >= 1 ? Math.round(maxTradesRaw) : null,
    tiltLossStreak: tiltRaw && tiltRaw >= 1 ? Math.round(tiltRaw) : 3,
    warningThresholdPct: warnRaw && warnRaw >= 25 && warnRaw <= 99 ? warnRaw : 75,
  };
}

export function tradeNetAmount(trade) {
  if (!trade || typeof trade !== 'object') return 0;
  const gross = Number(trade.pnl) || 0;
  const comm = Number(trade.commission);
  return round2(gross - (Number.isFinite(comm) && comm > 0 ? comm : 0));
}

function getIsoDateToday() {
  return new Date().toISOString().slice(0, 10);
}

function sortTradesChronologically(trades) {
  return [...(Array.isArray(trades) ? trades : [])].sort((a, b) => {
    const da = String(a?.date || '');
    const db = String(b?.date || '');
    if (da !== db) return da.localeCompare(db);
    const ea = String(a?.entry || a?.entryTime || '');
    const eb = String(b?.entry || b?.entryTime || '');
    return ea.localeCompare(eb);
  });
}

/**
 * Evaluates live or demo account risk against prop-firm / personal rules.
 * Supports static, EOD-trailing, and intraday-trailing high-water mark drawdown.
 */
export function evaluateLiveAccountRisk(account, trades, { todayDate, extraPnl = 0 } = {}) {
  const profile = normalizeRiskProfile(account?.riskProfile);
  if (!account) return null;

  const startingBalance = Number(account.balance) || 0;
  const sorted = sortTradesChronologically(trades);
  const effectiveToday = todayDate || (sorted.length > 0 ? sorted[sorted.length - 1].date : getIsoDateToday());

  let equity = startingBalance;
  let peakIntradayEquity = startingBalance;
  let peakEodBalance = startingBalance;

  const dayMap = new Map();
  let consecutiveLosses = 0;

  for (const t of sorted) {
    const net = tradeNetAmount(t);
    const d = String(t?.date || effectiveToday).slice(0, 10);
    if (!dayMap.has(d)) {
      dayMap.set(d, { pnl: 0, trades: 0 });
    }
    const dayEntry = dayMap.get(d);
    dayEntry.pnl = round2(dayEntry.pnl + net);
    dayEntry.trades += 1;

    equity = round2(equity + net);
    if (equity > peakIntradayEquity) {
      peakIntradayEquity = equity;
    }

    if (net < 0) consecutiveLosses += 1;
    else if (net > 0) consecutiveLosses = 0;
  }

  // Compute EOD peaks chronologically across closed days
  let runningDayBalance = startingBalance;
  const orderedDays = [...dayMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  for (const [dayKey, info] of orderedDays) {
    runningDayBalance = round2(runningDayBalance + info.pnl);
    // For historical closed days (strictly before todayDate if todayDate is explicitly active), advance EOD HWM
    if (dayKey < effectiveToday && runningDayBalance > peakEodBalance) {
      peakEodBalance = runningDayBalance;
    }
  }
  if (runningDayBalance > peakEodBalance && !todayDate) {
    peakEodBalance = runningDayBalance;
  }

  const currentEquity = round2(equity + Number(extraPnl || 0));
  const netProfit = round2(currentEquity - startingBalance);

  // Determine drawdown baseline according to drawdownType
  let referencePeak = startingBalance;
  if (profile.drawdownType === 'intraday_trailing') {
    referencePeak = Math.max(peakIntradayEquity, currentEquity);
  } else if (profile.drawdownType === 'eod_trailing') {
    referencePeak = peakEodBalance;
  }

  const maxDd = profile.maxDrawdownAmount && profile.maxDrawdownAmount > 0 ? profile.maxDrawdownAmount : null;
  const floorEquity = maxDd != null ? round2(referencePeak - maxDd) : null;
  const ddUsed = maxDd != null ? Math.max(0, round2(referencePeak - currentEquity)) : 0;
  const ddRemaining = maxDd != null ? round2(currentEquity - floorEquity) : null;
  const ddUsedPct = maxDd != null && maxDd > 0 ? Math.min(100, round2((ddUsed / maxDd) * 100)) : 0;

  // Today metrics
  const todayStats = dayMap.get(effectiveToday) || { pnl: 0, trades: 0 };
  const todayPnl = round2(todayStats.pnl + Number(extraPnl || 0));
  const todayTrades = todayStats.trades;
  const dailyUsed = Math.max(0, round2(-todayPnl));
  const dll = profile.dailyLossLimit && profile.dailyLossLimit > 0 ? profile.dailyLossLimit : null;
  const dailyRemaining = dll != null ? round2(dll - dailyUsed) : null;
  const dailyUsedPct = dll != null && dll > 0 ? Math.min(100, round2((dailyUsed / dll) * 100)) : 0;

  // Consistency (Best Day % of positive total net profit)
  let bestDayDate = null;
  let bestDayPnl = 0;
  for (const [d, info] of orderedDays) {
    if (info.pnl > bestDayPnl) {
      bestDayPnl = info.pnl;
      bestDayDate = d;
    }
  }
  const consistencyPct =
    netProfit > 0 && bestDayPnl > 0 ? round2((bestDayPnl / netProfit) * 100) : 0;
  const consistencyBreach =
    profile.consistencyMaxDayPct != null &&
    netProfit > 0 &&
    consistencyPct > profile.consistencyMaxDayPct;

  // Profit target
  const target = profile.profitTarget && profile.profitTarget > 0 ? profile.profitTarget : null;
  const targetProgressPct = target != null ? Math.max(0, Math.min(100, round2((netProfit / target) * 100))) : null;
  const targetHit = target != null && netProfit >= target;

  // Daily trade cap & tilt streak
  const tradeCountBreach = profile.maxTradesPerDay != null && todayTrades > profile.maxTradesPerDay;
  const tradeCountWarn = profile.maxTradesPerDay != null && todayTrades === profile.maxTradesPerDay;
  const tiltTriggered = profile.tiltLossStreak != null && consecutiveLosses >= profile.tiltLossStreak;

  // Overall status & alerts
  const warnRatio = profile.warningThresholdPct || 75;
  const alerts = [];

  if (profile.enabled) {
    if (maxDd != null) {
      if (ddRemaining <= 0) {
        alerts.push({ code: 'max_dd_breach', severity: 'breach', label: 'Max drawdown breached' });
      } else if (ddUsedPct >= warnRatio) {
        alerts.push({ code: 'max_dd_warn', severity: 'warning', label: `Drawdown at ${ddUsedPct.toFixed(0)}%` });
      }
    }
    if (dll != null) {
      if (dailyRemaining <= 0) {
        alerts.push({ code: 'daily_loss_breach', severity: 'breach', label: 'Daily loss limit breached' });
      } else if (dailyUsedPct >= warnRatio) {
        alerts.push({ code: 'daily_loss_warn', severity: 'warning', label: `Daily loss at ${dailyUsedPct.toFixed(0)}%` });
      }
    }
    if (consistencyBreach) {
      alerts.push({
        code: 'consistency_warn',
        severity: 'warning',
        label: `Best day (${consistencyPct.toFixed(0)}%) exceeds ${profile.consistencyMaxDayPct}% cap`,
      });
    }
    if (tradeCountBreach) {
      alerts.push({
        code: 'max_trades_breach',
        severity: 'breach',
        label: `Daily trade cap exceeded (${todayTrades}/${profile.maxTradesPerDay})`,
      });
    } else if (tradeCountWarn) {
      alerts.push({
        code: 'max_trades_warn',
        severity: 'warning',
        label: `Reached daily trade cap (${todayTrades}/${profile.maxTradesPerDay})`,
      });
    }
    if (tiltTriggered) {
      alerts.push({
        code: 'tilt_streak',
        severity: 'warning',
        label: `${consecutiveLosses} consecutive losses`,
      });
    }
  }

  let status = 'safe';
  if (alerts.some((a) => a.severity === 'breach')) status = 'breached';
  else if (alerts.some((a) => a.severity === 'warning')) status = 'caution';

  return {
    enabled: profile.enabled,
    profile,
    status,
    startingBalance,
    currentEquity,
    netProfit,
    referencePeak,
    floorEquity,
    ddUsed,
    ddRemaining,
    ddUsedPct,
    todayDate: effectiveToday,
    todayPnl,
    todayTrades,
    dailyUsed,
    dailyRemaining,
    dailyUsedPct,
    bestDayDate,
    bestDayPnl,
    consistencyPct,
    consistencyBreach,
    target,
    targetProgressPct,
    targetHit,
    consecutiveLosses,
    tiltTriggered,
    alerts,
  };
}

/**
 * Detects correlated simultaneous exposure across multiple accounts (prop copy-trade concentration risk).
 * Groups by date + symbol + direction + entry hour/time window to flag identical multi-account exposure.
 */
export function detectCorrelatedCopyRisk(accounts, trades) {
  const accMap = new Map((Array.isArray(accounts) ? accounts : []).map((a) => [a.id, a]));
  const buckets = new Map();

  for (const t of Array.isArray(trades) ? trades : []) {
    if (!t?.accountId || !t?.symbol || !t?.date) continue;
    const entryMin = String(t.entryTime || t.entry || '00:00').slice(0, 4); // 10-min bucket e.g. "09:3"
    const dir = String(t.direction || t.dir || '').toLowerCase();
    const sym = String(t.symbol || '').toUpperCase().trim();
    if (!sym || !dir) continue;
    const key = `${t.date}|${sym}|${dir}|${entryMin}`;
    if (!buckets.has(key)) {
      buckets.set(key, {
        date: t.date,
        symbol: sym,
        direction: dir === 'short' ? 'Short' : 'Long',
        timeWindow: `${entryMin}0`,
        accountIds: new Set(),
        accountNames: [],
        combinedPnl: 0,
        tradeCount: 0,
      });
    }
    const b = buckets.get(key);
    if (!b.accountIds.has(t.accountId)) {
      b.accountIds.add(t.accountId);
      b.accountNames.push(accMap.get(t.accountId)?.name || t.accountName || t.accountId);
    }
    b.combinedPnl = round2(b.combinedPnl + tradeNetAmount(t));
    b.tradeCount += 1;
  }

  return [...buckets.values()]
    .filter((b) => b.accountIds.size >= 2)
    .map((b) => ({
      date: b.date,
      symbol: b.symbol,
      direction: b.direction,
      timeWindow: b.timeWindow,
      accountCount: b.accountIds.size,
      accountNames: b.accountNames,
      combinedPnl: b.combinedPnl,
      tradeCount: b.tradeCount,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.accountCount - a.accountCount)
    .slice(0, 25);
}

/**
 * Computes Prop-Firm Challenge ROI & Cash Flow summary from AccountCashEvent rows.
 */
export function computeCashRoiStats(events) {
  const list = Array.isArray(events) ? events : [];
  let evalFees = 0;
  let resetFees = 0;
  let totalFees = 0;
  let totalPayouts = 0;
  let deposits = 0;
  let withdrawals = 0;
  let refunds = 0;

  for (const ev of list) {
    const amt = Math.abs(Number(ev?.amount) || 0);
    switch (ev?.type) {
      case 'eval_fee':
        evalFees += amt;
        totalFees += amt;
        break;
      case 'reset_fee':
        resetFees += amt;
        totalFees += amt;
        break;
      case 'payout':
        totalPayouts += amt;
        break;
      case 'deposit':
        deposits += amt;
        break;
      case 'withdrawal':
        withdrawals += amt;
        break;
      case 'fee_refund':
        refunds += amt;
        break;
      default:
        break;
    }
  }

  const netPropCashflow = round2(totalPayouts + refunds - totalFees);
  const netAllCashflow = round2(totalPayouts + withdrawals + refunds - totalFees - deposits);
  const roiPct = totalFees > 0 ? round2((netPropCashflow / totalFees) * 100) : null;

  return {
    evalFees: round2(evalFees),
    resetFees: round2(resetFees),
    totalFees: round2(totalFees),
    totalPayouts: round2(totalPayouts),
    deposits: round2(deposits),
    withdrawals: round2(withdrawals),
    refunds: round2(refunds),
    netPropCashflow,
    netAllCashflow,
    roiPct,
    eventCount: list.length,
  };
}

/**
 * Computes execution management diagnostics for a trade:
 * - Profit capture ratio = realized price move / MFE (for trades with positive MFE)
 * - Stop tightness ratio = MAE / Risk (for trades with slPoints or stopLoss)
 * - Stop drift (initialStopLoss vs final stopLoss)
 */
export function computeTradeManagementMetrics(trade) {
  if (!trade || typeof trade !== 'object') {
    return {
      captureRatioPct: null,
      maeToRiskPct: null,
      stopMoved: false,
      stopDriftPoints: null,
      netPnl: 0,
      grossPnl: 0,
      commission: 0,
    };
  }

  const grossPnl = round2(Number(trade.pnl) || 0);
  const commRaw = Number(trade.commission);
  const commission = Number.isFinite(commRaw) && commRaw > 0 ? round2(commRaw) : 0;
  const netPnl = round2(grossPnl - commission);

  const dir = String(trade.direction || trade.dir || '').toLowerCase();
  const entry = Number(trade.entryPrice);
  const exit = Number(trade.exitPrice);
  const sl = Number(trade.stopLoss);
  const initialSl = Number(trade.initialStopLoss);
  const mfe = Number(trade.mfe);
  const mae = Number(trade.mae);
  const slPoints = Number(trade.slPoints);

  let riskPoints = null;
  if (Number.isFinite(slPoints) && slPoints > 0) {
    riskPoints = slPoints;
  } else if (Number.isFinite(entry) && Number.isFinite(sl) && entry !== sl) {
    riskPoints = Math.abs(entry - sl);
  } else if (Number.isFinite(entry) && Number.isFinite(initialSl) && entry !== initialSl) {
    riskPoints = Math.abs(entry - initialSl);
  }

  let realizedPoints = null;
  if (Number.isFinite(entry) && Number.isFinite(exit)) {
    realizedPoints = dir === 'short' ? entry - exit : exit - entry;
  }

  let captureRatioPct = null;
  if (Number.isFinite(mfe) && mfe > 0 && realizedPoints !== null) {
    captureRatioPct = round2((realizedPoints / mfe) * 100);
  }

  let maeToRiskPct = null;
  if (Number.isFinite(mae) && mae >= 0 && riskPoints != null && riskPoints > 0) {
    maeToRiskPct = round2((mae / riskPoints) * 100);
  }

  let stopMoved = false;
  let stopDriftPoints = null;
  if (Number.isFinite(initialSl) && Number.isFinite(sl) && initialSl !== sl) {
    stopMoved = true;
    // Positive drift means tightened in trade favor; negative means widened risk
    stopDriftPoints = round2(dir === 'short' ? initialSl - sl : sl - initialSl);
  }

  return {
    captureRatioPct,
    maeToRiskPct,
    stopMoved,
    stopDriftPoints,
    riskPoints: riskPoints != null ? round2(riskPoints) : null,
    realizedPoints: realizedPoints != null ? round2(realizedPoints) : null,
    netPnl,
    grossPnl,
    commission,
  };
}
