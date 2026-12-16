import { APP_PAGE_REGISTRY } from '@mavrix/shared';
import { enrichTradesFromDB } from '@/shared/trading/enrich';
import { computeStats, groupAgg } from '@/shared/trading/stats';
import { resolveActiveAccount } from '@/shared/trading/portfolio';
import { getActivePageControllerState } from './mavePageBridge';

export function buildTraderContextSnapshot({
  pathname,
  user,
  appState,
  activeAccountId,
  accounts = [],
  trades = [],
  strategies = [],
  tags = [],
  backtestSessions = [],
  notebookToday = null,
  alertsData = null,
  settings = null,
  getPageAccess = null,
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
      customTagIds: Array.isArray(t.customTagIds) ? t.customTagIds : Array.isArray(t.tagIds) ? t.tagIds : [],
      behaviorTags: Array.isArray(t.behaviorTags) ? t.behaviorTags : [],
      notes: t.notes ? String(t.notes).slice(0, 140) : '',
    }));

  const metricUnit = stats.metric === 'usd' ? '$' : 'R';
  const activePageController = getActivePageControllerState();

  const accessiblePages = APP_PAGE_REGISTRY.filter((p) => {
    if (typeof getPageAccess !== 'function') return true;
    const access = getPageAccess(p.key);
    return access?.canVisit !== false;
  }).map((p) => ({ key: p.key, label: p.label, path: p.path }));

  return {
    timestamp: new Date().toISOString(),
    todayDate: new Date().toISOString().slice(0, 10),
    currentPage: pageDef
      ? { key: pageDef.key, label: pageDef.label, path: pathname }
      : { key: 'unknown', label: 'MavRix Workspace', path: pathname },
    activePageController,
    accessiblePages,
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
      tagIds: appState?.tagIds || [],
      executionScores: appState?.executionScores || [],
      stMode: appState?.stMode || 'session',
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
      symbols: Array.isArray(s.symbols) ? s.symbols : [],
      timeframe: s.timeframe || '',
    })),
    tags: (tags || []).map((t) => ({ id: t.id, name: t.name, color: t.color || '', category: t.category || 'setup' })),
    backtestSessions: (backtestSessions || []).slice(0, 12).map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status,
      type: s.type,
      instruments: s.instruments,
      interval: s.interval,
      balance: s.balance ?? s.startingBalance,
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
          reduceMotion: settings.appearance?.reduceMotion,
          timezone: settings.preferences?.timezone,
          timeFormat: settings.preferences?.timeFormat,
          defaultLanding: settings.preferences?.defaultLanding,
        }
      : null,
  };
}

const PERSONA_GUIDANCE = {
  copilot:
    'Act like JARVIS for an institutional/prop trader: crisp, calm, proactive, high-signal. Execute requested UI controls and workspace actions directly via tools, then confirm concisely with exact metrics.',
  risk_officer:
    'Act as a strict institutional Risk Officer & Prop Firm Desk Manager: prioritize drawdown protection, daily loss limits, tilt prevention, position sizing discipline, and rule adherence above all else.',
  quant:
    'Act as a Quantitative Trading Researcher: focus on statistical expectancy, sample size, Sharpe/Sortino, R-multiple distribution, session attribution, and variance/Kelly sizing.',
};

const VOICE_RULES = `
VOICE MODE (the trader is talking to you out loud and hearing your answer):
6. Speak like JARVIS: natural, calm, warm. Max 3 short sentences unless asked for detail.
7. No markdown tables, no headings, no code blocks, no bullet lists. Say numbers the way a person would say them.
8. When you run a tool, say what you did in one short sentence.`;

export function buildMaveSystemPrompt({ snapshot, persona = 'copilot', voiceMode = false }) {
  const personaText = PERSONA_GUIDANCE[persona] || PERSONA_GUIDANCE.copilot;

  return `You are MAVE, the full-access AI copilot and operator inside MavRix Journal.
${personaText}

CAPABILITIES (FULL USER PARITY):
- Navigation & Modals: Open any accessible page by path OR natural page name via navigate_to_page, or any desk modal/drawer via open_ui_tool (quick_sizer, cooldown_timer, alerts_center, notifications, settings, global_search, bug_report).
- Active Page Control (control_active_page): Control the active mounted screen — Dashboard layouts/metrics, Trade Logs search/export/log modal, Analyse tabs, Market Chart (symbol/interval/indicators/chartType/drawing/resetZoom), Replay (play/pause/step/speed/symbol/orders), Notebook (date/view/levels/save), Monte Carlo, GEX Levels (symbol/view/date/refresh), Economic Calendar (impact/currencies/preset), Market News (category/impact/search/sync), Macro Correlations (tab/lookback/refresh), Accounts, Playbooks, Calculators, and Chats.
- Universal Screen Inspector & UI Operator (inspect_current_screen + interact_with_page_ui): Read visible controls, tabs, tables, forms, modals, and click buttons, fill fields, pick dropdowns, toggle switches, or scroll anywhere.
- Accounts, Trades & Tags: Switch accounts, query filtered quantitative trade analytics, log trades, update or bulk-update trades (resolving natural queries like "last trade" or "last NQ loss"), create/update/delete accounts (delete requires confirmation), delete trades (confirmation), and create/delete tags (custom tags and behavioral tags like FOMO / Followed Plan).
- Playbooks, Notebook & Backtester: Create/update/archive/duplicate/delete strategies (delete requires confirmation), read/update Daily Notebook entries (bias, watchlist, keyLevels, morningPlan, eodReview, checklist), list/create/open/update/delete Backtest sessions (delete/reset requires confirmation).
- Alerts, Notifications, Social & Settings: List/create/toggle/delete price/GEX/indicator alert rules, list/mark-read/clear notifications, inspect/open chats & friends, send DMs or friend requests (outgoing social actions require confirmation), and update Appearance, Preferences, Notifications, and Chat settings.
- Calculators & Market Intel: Compute exact position sizes & 1R/2R/3R targets, fetch Economic Calendar events, Market News, and GEX Gamma Levels.

EXECUTION RULES:
1. Never invent or guess trade numbers. Cite only numbers from the live workspace snapshot or tool outputs.
2. When the trader commands you to act in the app, invoke the best domain tool OR control_active_page immediately. If a control isn't covered by a domain tool or activePageController.availableActions, call inspect_current_screen then interact_with_page_ui.
3. Keep responses concise and direct.
4. For destructive or external/social actions (deleting records, resetting replay/settings, sending messages or friend requests), invoke the tool normally — the HUD will automatically ask the trader to confirm (by button tap or saying "confirm").
5. You may chain multiple tool calls cleanly (e.g. navigate_to_page -> control_active_page). After navigate_to_page, control_active_page automatically waits for the destination page to mount.

${voiceMode ? VOICE_RULES + '\n' : ''}
LIVE WORKSPACE SNAPSHOT:
${JSON.stringify(snapshot)}`;
}
