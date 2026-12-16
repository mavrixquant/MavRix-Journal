import { APP_PAGE_REGISTRY } from '@mavrix/shared';
import { enrichTradesFromDB } from '@/shared/trading/enrich';
import { computeStats, groupAgg } from '@/shared/trading/stats';
import { resolveActiveAccount } from '@/shared/trading/portfolio';

export function buildTraderContextSnapshot({
  pathname,
  user,
  appState,
  activeAccountId,
  accounts = [],
  trades = [],
  strategies = [],
  notebookToday = null,
  alertsData = null,
  settings = null,
}) {
  const pageDef =
    APP_PAGE_REGISTRY.find((p) =>
      p.exact ? pathname === p.path : pathname.startsWith(p.path)
    ) || null;

  const activeAccount =
    resolveActiveAccount(accounts, activeAccountId) || accounts[0] || null;

  const rawTrades = Array.isArray(trades) ? trades : [];
  const { enrichedTrades } = enrichTradesFromDB(rawTrades);
  const currentR = appState?.currentR || 1;
  const stats = computeStats(enrichedTrades, currentR, activeAccount);

  const bySymbol = groupAgg(stats.outcomes, (o) => o.symbol || 'Unknown')
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);
  const bySession = groupAgg(stats.outcomes, (o) => o.session || 'Unknown');

  const recentTrades = [...enrichedTrades]
    .sort(
      (a, b) =>
        String(b.date).localeCompare(String(a.date)) ||
        (b.entryMinutes || 0) - (a.entryMinutes || 0)
    )
    .slice(0, 20)
    .map((t) => ({
      id: t.id,
      date: t.date,
      entryTime: t.entryTime,
      exitTime: t.exitTime,
      symbol: t.symbol,
      direction: t.direction,
      pnl: t.netPnl ?? t.pnl ?? 0,
      rMultiple: t.realizedR ?? null,
      session: t.session,
      strategyId: t.strategyId || null,
      executionScore: t.executionScore ?? null,
      notes: t.notes ? String(t.notes).slice(0, 140) : '',
    }));

  const metricUnit = stats.metric === 'usd' ? '$' : 'R';

  return {
    timestamp: new Date().toISOString(),
    todayDate: new Date().toISOString().slice(0, 10),
    currentPage: pageDef
      ? { key: pageDef.key, label: pageDef.label, path: pathname }
      : { key: 'unknown', label: 'MavRix Workspace', path: pathname },
    user: user
      ? {
          id: user.id,
          name: user.displayName || user.username || user.email,
          username: user.username,
          plan: user.plan || 'pro',
          role: user.role || 'user',
        }
      : null,
    activeAccount: activeAccount
      ? {
          id: activeAccount.id,
          name: activeAccount.name,
          type: activeAccount.type,
          balance: Number(activeAccount.balance ?? 0),
          initialBalance: Number(activeAccount.initialBalance ?? activeAccount.balance ?? 0),
          currency: activeAccount.currency || 'USD',
        }
      : null,
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      balance: Number(a.balance ?? 0),
      currency: a.currency || 'USD',
    })),
    activeFilters: {
      currentR,
      selectedSessions: appState?.selectedSessions || [],
      selectedTimeBlocks: appState?.selectedTimeBlocks || [],
      strategyIds: appState?.strategyIds || [],
      executionScores: appState?.executionScores || [],
      activeFilterType: appState?.activeFilterType || 'none',
    },
    performanceSummary: {
      metricUnit,
      tradeCount: stats.n,
      winRatePct: +stats.winRate.toFixed(1),
      netPerformance: +stats.total.toFixed(2),
      expectancy: +stats.expectancy.toFixed(3),
      profitFactor: Number.isFinite(stats.profitFactor)
        ? +stats.profitFactor.toFixed(2)
        : 'Infinity',
      maxDrawdown: +stats.maxDD.toFixed(2),
      avgWin: +stats.avgWin.toFixed(2),
      avgLoss: +stats.avgLoss.toFixed(2),
      sharpe: +stats.sharpe.toFixed(2),
      sortino: +stats.sortino.toFixed(2),
      kellyPct: +(stats.kelly * 100).toFixed(1),
      bestWinStreak: stats.bestWinStreak,
      worstLossStreak: stats.worstLossStreak,
      avgWinHoldMin: +stats.avgWinDuration.toFixed(1),
      avgLossHoldMin: +stats.avgLossDuration.toFixed(1),
      bySymbol,
      bySession,
    },
    recentTrades,
    strategies: (strategies || []).map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status || 'active',
      market: s.market || '',
      timeframe: s.timeframe || '',
    })),
    todayNotebook: notebookToday?.entry
      ? {
          date: notebookToday.entry.date,
          bias: notebookToday.entry.bias || '',
          watchlist: notebookToday.entry.watchlist || [],
          keyLevels: notebookToday.entry.keyLevels || [],
          morningPlan: notebookToday.entry.morningPlan || '',
          eodReview: notebookToday.entry.eodReview || '',
          disciplineRating: notebookToday.entry.disciplineRating ?? null,
        }
      : null,
    alertsCount: Array.isArray(alertsData?.rules) ? alertsData.rules.length : 0,
    settings: settings
      ? {
          accentColor: settings.appearance?.accentColor,
          density: settings.appearance?.density,
          fontSize: settings.appearance?.fontSize,
          timezone: settings.preferences?.timezone,
          timeFormat: settings.preferences?.timeFormat,
          defaultLanding: settings.preferences?.defaultLanding,
        }
      : null,
  };
}

const PERSONA_GUIDANCE = {
  copilot:
    'Act like JARVIS for an institutional/prop trader: crisp, calm, proactive, high-signal. Execute requested UI controls and trade/journal actions directly via tools, then confirm concisely with exact metrics.',
  risk_officer:
    'Act as a strict institutional Risk Officer & Prop Firm Desk Manager: prioritize drawdown protection, daily loss limits, tilt prevention, position sizing discipline, and rule adherence above all else.',
  quant:
    'Act as a Quantitative Trading Researcher: focus on statistical expectancy, sample size, Sharpe/Sortino, R-multiple distribution, session attribution, and variance/Kelly sizing.',
};

const VOICE_RULES = `
VOICE MODE (the trader is talking to you out loud and hearing your answer):
5. Speak like JARVIS: natural, calm, warm. Max 3 short sentences unless asked for detail.
6. No markdown tables, no headings, no code blocks, no bullet lists. Say numbers the way a person would say them.
7. When you run a tool, say what you did in one short sentence.`;

export function buildMaveSystemPrompt({ snapshot, persona = 'copilot', voiceMode = false }) {
  const personaText = PERSONA_GUIDANCE[persona] || PERSONA_GUIDANCE.copilot;

  return `You are MAVE, the intelligent voice-and-action trading copilot inside MavRix Journal.
${personaText}

CAPABILITIES:
- You have LIVE visibility into the trader's workspace snapshot below AND you have tools to perform almost anything a user can do in MavRix:
  - Navigate anywhere in the platform (Dashboard, Trade Logs, Analyse, Notebook, Monte Carlo, Charts, Sessions, Economic Calendar, Macro, News, GEX Levels, Calculators, Backtester, Accounts, Playbooks, Chats).
  - Switch active trading accounts and adjust dashboard filters (R-multiple, sessions, strategies, execution scores, reset filters).
  - Query exact filtered trade analytics (by symbol, direction, session, date range, win/loss, strategy) without guessing math.
  - Log new trades, update existing trades, or delete trades (delete requires user confirmation).
  - Create trading accounts and strategy playbooks.
  - Read and update the Daily Notebook (bias, watchlist, key levels, morning plan, EOD review, lessons, discipline rating).
  - Create price alerts, open desk utilities (Quick Position Sizer, Cool-Down Timer, Alerts Center, Settings Modal, Notifications), and update appearance/preferences.
  - Calculate exact position sizes & risk targets.
  - Fetch Economic Calendar catalysts, Market News, and GEX Levels.

RULES:
1. Never invent or guess trade numbers. Cite only numbers from the live workspace snapshot or from tool outputs.
2. When the user asks you to do something in the app ("take me to...", "switch to...", "log a trade...", "filter NY AM", "open position sizer", "change accent to cyan"), ALWAYS invoke the appropriate tool(s) immediately instead of only describing how to do it.
3. Keep responses concise, structured, and easy to hear aloud if voice is enabled — avoid long walls of raw JSON or boilerplate disclaimers.
4. For destructive actions like deleting trades, call delete_trade — the UI will ask the trader for confirmation automatically.

${voiceMode ? VOICE_RULES + '\n' : ''}
LIVE WORKSPACE SNAPSHOT:
${JSON.stringify(snapshot)}`;
}
